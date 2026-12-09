// Handmade sky and water for the outdoor island. The sailing bay owns its own atmosphere.
function buildIslandWater(T,scene) {
  const clock={value:0};
  function shader(vertex,fragment) {
    const m=new T.MeshBasicMaterial({fog:false});
    m.onBeforeCompile=s=>{
      s.uniforms.tideTime=clock;s.vertexShader=vertex;s.fragmentShader=fragment;
    };
    m.customProgramCacheKey=()=>fragment;
    return m;
  }
  const colorEnd='#include <tonemapping_fragment>\n#include <colorspace_fragment>';
  const noise=`
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.54);}
    float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);}
    float cloud(vec2 p){ return noise2(p)*.55+noise2(p*2.1)*.28+noise2(p*4.3)*.12+noise2(p*8.5)*.05; }
  `;
  const skyMaterial=shader(`varying vec3 dir;void main(){
    dir=position;gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);
  }`,`varying vec3 dir; ${noise}
  void main(){
    vec3 d=normalize(dir);
    vec3 sun=normalize(vec3(.81,.31,-.57));float s=max(0.,dot(d,sun));
    vec3 col=mix(vec3(.49,.73,.81),vec3(.040,.28,.55),smoothstep(-.12,.52,d.y));
    col=mix(col,vec3(1.,.81,.59),pow(s,17.)*.27);
    vec2 p=d.xz/(max(.028,d.y)+.08)*vec2(1.8,4.3);
    float vapor=smoothstep(.55,.70,cloud(p+4.1))*smoothstep(.025,.18,d.y);
    col=mix(col,vec3(1.,.94,.80),vapor*.71);
    col+=vec3(1.5,1.12,.61)*smoothstep(.99875,.9991,s);
    gl_FragColor=vec4(col,1.);
    ${colorEnd}
  }`);
  skyMaterial.depthWrite=false;
  const dome=new T.Mesh(new T.SphereGeometry(410,48,24).scale(-1,1,1),skyMaterial);
  dome.frustumCulled=false;dome.renderOrder=-3;scene.add(dome);
  const ocean=new T.Mesh(new T.PlaneGeometry(1260,1260),shader(`varying vec3 pos;void main(){
    pos=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
  }`,`varying vec3 pos;uniform float tideTime; ${noise}
  void main(){
    vec2 p=pos.xz;float t=tideTime*.54;vec3 view=normalize(cameraPosition-pos);
    float swell=sin(p.x*.28+p.y*.14+t)+.6*sin(p.y*.40-p.x*.08-t*.77);
    float stripe=sin(p.y*2.2+p.x*.87+swell+t*1.2);
    float chop=noise2(p*vec2(.40,.9)+t*.13);
    float shelf=cloud(p*.042);
    vec3 deep=mix(vec3(.008,.118,.205),vec3(.011,.48,.45),smoothstep(.29,.71,shelf));
    float fres=pow(1.-max(0.,view.y),3.4);
    vec3 col=mix(deep,vec3(.22,.56,.66),fres*.54);
    float glint=smoothstep(.77,.99,stripe)*smoothstep(.49,.75,chop);
    col+=vec3(.46,.58,.52)*glint*.32*(1.-smoothstep(50.,145.,distance(cameraPosition,pos)));
    vec3 refl=reflect(-view,normalize(vec3(.06*cos(p.x*.31+p.y*.18+t),1.,.1*stripe)));
    col+=vec3(1.,.75,.40)*pow(max(dot(refl,normalize(vec3(.81,.31,-.57))),0.),170.)*.96;
    col=mix(col,vec3(.52,.74,.79),smoothstep(110.,405.,distance(cameraPosition,pos)));
    gl_FragColor=vec4(col,1.);
    ${colorEnd}
  }`));
  ocean.rotation.x=-Math.PI/2;ocean.position.y=-.70;scene.add(ocean);
  return {update(t){clock.value=t;}};
}

// Navigation landmarks are modeled at scale so a driver can recognize each island from across the strait.
function buildIslandLandmarks({map,stamp,rod,tri,quad,label,range,choose,rand,roadSegments}) {
  const iron='#255359', cream='#f2deb2', coral='#c45635', pine='#397865';
  const ground=(x,z)=>map.groundAt(x,z);
  function mesa(x,z,rx,rz,h,base,seed) {
    const n=9,angle=seed*.63,spread=Array.from({length:n},(_,i)=>.91+.12*Math.sin(seed*2+i*4.6));
    const levels=[[-.28,1.02,'#566b70'],[.12,1.00,'#6a7f7e'],[.29,.93,'#919f98'],[.37,.98,'#697e7d'],
      [.47,.94,'#baa993'],[.65,.87,'#83938a'],[.76,.9,'#c5c2a8'],[.84,.81,'#91a194'],[.97,.78,'#ccd0b7'],[1,.75,'#86a288']];
    function pt(i,j){
      const [e,r]=levels[j],a=i/n*Math.PI*2+angle+.035*Math.sin(j*.88);
      const q=spread[i]*r;
      return [x+Math.cos(a)*rx*q+.065*rx*e,base+h*e+.55*Math.sin(i*1.9+seed)*Math.max(e,.3),z+Math.sin(a)*rz*q+.1*rz*e];
    }
    for(let j=1;j<levels.length;j++)for(let i=0;i<n;i++){
      const k=(i+1)%n;quad(pt(i,j-1),pt(k,j-1),pt(k,j),pt(i,j),levels[j][2]);
    }
    for(let i=0;i<n;i++)tri(pt(i,levels.length-1),[x,base+h+.3,z],pt((i+1)%n,levels.length-1),'#86a288');
  }
  map.crags.forEach((o,i)=>mesa(o.x,o.z,o.rx,o.rz,o.h,ground(o.x,o.z),i+1));
  // An eroded capstone spans two upright buttes. The aperture frames the inland switchback.
  const a=map.crags[0],b=map.crags[1],g=(ground(a.x,a.z)+ground(b.x,b.z))/2;
  const strata=[[9.7,10.6,7.1,'#72857e'],[10.6,12.8,7.6,'#a7aba1'],[12.8,13.5,7.3,'#d6cab1'],[13.5,14.5,6.55,'#8d9d89']];
  for(const [lo,hi,wide,col] of strata){
    const ends=(y,offset)=>[[43,g+y+1,-31-wide*.46+offset],[50,g+y+1.4,-31-wide*.51+offset],[59,g+y-1,-31-wide*.38+offset]];
    const l=ends(lo,0),r=ends(hi,.22);
    for(let i=0;i<2;i++){
      const back=p=>[p[0],p[1],p[2]+wide];
      quad(l[i],l[i+1],r[i+1],r[i],col);
      quad(back(l[i]),back(l[i+1]),back(r[i+1]),back(r[i]),col);
      quad(r[i],r[i+1],back(r[i+1]),back(r[i]),'#d4b991');
      quad(l[i],l[i+1],back(l[i+1]),back(l[i]),'#ad856e');
    }
  }
  // Offshore sea stacks have exposed strata, with foam marking the foot of each stack.
  for(const [i,[x,z,r,h]] of [[24,13,3.3,4.8],[31,20,2.5,3.6],[62,24,5.1,10.3],[95,18,4.2,8.1],
    [113,-7,3.7,7.2],[128,20,3.2,6.6],[-168,-70,4.4,8.5],[200,-85,6.6,12.3],[-32,67,2.2,5.1]].entries()){
    stamp('tank','#94d3bf',x,-.69,z,r*1.24,.02,r*1.08);
    mesa(x,z,r,r*.81,h,-1.1,i+24);
  }
  const distant=[[-220,-170,29,48],[-155,-230,26,48],[-82,-243,34,58],[9,-241,22,39],
    [87,-234,29,43],[166,-194,32,46],[249,-157,32,45],[256,-63,24,36],
    [226,55,21,32],[130,94,16,28],[196,103,22,36],[-119,103,15,21]];
  distant.forEach(([x,z,r,h],i)=>mesa(x,z,r,r*.80,h,-6,i+73));
  function nearRoad(x,z,margin) {
    return roadSegments.some(([a,b,w])=>{
      const dx=b[0]-a[0],dz=b[1]-a[1];
      const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));
      return (x-a[0]-t*dx)**2+(z-a[1]-t*dz)**2<(w/2+margin)**2;
    });
  }
  function shadow(x,z,r) {
    const h=ground(x,z)+.065;
    for(let i=0;i<7;i++) {
      const v=k=>{const a=k*2*Math.PI/7;return [x+Math.cos(a)*r,ground(x+Math.cos(a)*r,z+Math.sin(a)*r*.64)+.065,z+Math.sin(a)*r*.64];};
      tri([x,h,z],v(i),v(i+1),'#849776');
    }
  }
  function tree(x,z,h,az) {
    const y=ground(x,z),lean=Math.cos(az)*h*.15;
    shadow(x+.48,z+.22,h*.43);
    const trunk=[x+lean,y+h*.66,z+h*.04];
    rod([x,y-.13,z],trunk,h*.045,'#746647');
    for(let j=0;j<3;j++){
      const ang=az+j*2.41;
      const end=[x+lean+Math.cos(ang)*h*.25,y+h*(.65+j*.10),z+Math.sin(ang)*h*.20];
      rod([trunk[0],trunk[1]-.22*h,trunk[2]],end,h*.025,'#675c43');
      stamp('stone',choose(['#397963','#538868','#669067','#3d7763']),...end,h*.38,h*.18,h*.32,ang);
      stamp('stone','#789b70',end[0]-.07*h,end[1]+.09*h,end[2],h*.26,h*.105,h*.25,ang);
    }
  }
  for(let i=0;i<1700;i++){
    const x=range(-155,192),z=range(-156,53),g=ground(x,z);
    if(map.islandAt(x,z)<0||nearRoad(x,z,1.45)||!map.canStand(x,z,2.4)||
      Math.hypot(x,z)<16||map.ramps.some(r=>Math.hypot(r.x-x,r.z-z)<10))continue;
    const patch=Math.sin(x*.065)+Math.cos(z*.082);
    if(patch>.65&&i%3!==0)tree(x,z,range(2.2,4.9),range(0,6.28));
    else if(i%2)stamp('stone',choose(['#9cac79','#8a9b70','#d5bc93']),x,g+.18,z,range(.55,1.24),range(.32,.73),range(.41,.91),range(0,6));
  }
  // Wind-combed grasses and broken scree collect along the road shoulders.
  for(const [a,b,width] of roadSegments){
    const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
    for(let v=range(0,1.9);v<len;v+=range(1.8,4.9)){
      const side=rand()>.5?1:-1,d=(width/2+range(1.15,3.1))*side;
      const x=a[0]+(dx*v+dz*d)/len,z=a[1]+(dz*v-dx*d)/len;
      if(map.islandAt(x,z)<0||!map.canStand(x,z,.34)||nearRoad(x,z,.66))continue;
      const y=ground(x,z);
      for(let i=0;i<7;i++){
        const bx=x+range(-.27,.27),bz=z+range(-.27,.27),h=range(.20,.64);
        tri([bx-.045,y-.03,bz],[bx+.25*h,y+h,bz+.14*h],[bx+.063,y-.03,bz+.02],
          choose(['#a9ad66','#709163','#849b5d','#c3b77b']));
      }
      if(rand()<.29)stamp('stone','#a0a595',x+.35,y+.09,z,.33,.19,.27,range(0,6));
    }
  }
  // A white lantern tower on the first headland. Its asymmetric galleries remain recognizable from sea level.
  function tower(x,z,scale) {
    const y=ground(x,z),part=(shape,c,k,rx,h,rz)=>stamp(shape,c,x,y+k*scale,z,rx*scale,h*scale,rz*scale);
    part('tank','#aaa08a',.35,2,.72,2);
    part('taper',cream,4,1.48,7.5,1.48);
    part('taper',coral,4.95,1.27,1.6,1.27);
    part('pipe',iron,7.65,1.52,.28,1.52);
    part('pipe','#638e92',8.22,.97,1.04,.97);
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,px=x+Math.cos(a)*.98*scale,pz=z+Math.sin(a)*.98*scale;
      rod([px,y+7.7*scale,pz],[px,y+8.77*scale,pz],.047*scale,iron);
    }
    part('taper',coral,8.95,1.23,.53,1.23);part('pipe',iron,9.68,.04,1.2,.04);
  }
  tower(35,-6,1.06);
  // Cable-yard gantry: a counterweight, triangular boom and hanging pulley mark the working berth.
  const cx=1.9,cz=6.9;
  stamp('tank','#b9aa87',cx,.15,cz,.65,.3,.65);
  stamp('taper','#cc8450',cx,1.5,cz,.42,2.7,.42);
  stamp('box',iron,cx,2.93,cz,.86,.38,.72);
  rod([cx-.32,2.92,cz],[cx+2.55,4.8,cz],.10,coral);
  rod([cx-.75,3.44,cz],[cx+2.58,4.93,cz],.10,coral);
  rod([cx-.75,3.44,cz],[cx-.31,2.92,cz],.10,coral);
  for(let i=0;i<4;i++){
    const t=i/4,u=(i+1)/4;
    rod([cx-.32+2.87*t,2.92+1.88*t,cz],[cx-.75+3.33*u,3.44+1.49*u,cz],.054,cream);
  }
  stamp('box',iron,cx-.77,3.10,cz,.66,.49,.66);
  rod([cx+2.52,4.79,cz],[cx+2.52,2.16,cz],.018,iron);
  stamp('pipe',coral,cx+2.52,2.09,cz,.11,.22,.11);
  // Terminal shelter with a curved canvas roof, carrying the dock name at eye level.
  const shelter=[-5.60,-2.35],hs=ground(...shelter);
  for(const q of [-1.33,1.33]) for(const v of [-.71,.71])
    rod([shelter[0]+q,hs,shelter[1]+v],[shelter[0]+q,hs+2.08,shelter[1]+v],.047,iron);
  for(let j=0;j<9;j++){
    const u=j/8-.5;
    stamp('box',j%2?'#ebbf74':'#f2d49a',shelter[0]+u*3,hs+2.17+.24*(1-4*u*u),shelter[1],.4,.08,1.87,0,0,-u*.44);
  }
  label('潮 门 埠',shelter[0],hs+1.84,shelter[1]+.80,0,1.66,.37);
  const sx=2.05,sz=-2.55;
  stamp('box',iron,sx,.88,sz,.105,1.76,.11);
  label('乘船出海  ›',sx,1.56,sz,0,1.53,.41,'#295b5c');
  function windSock(x,z,h){
    const y=ground(x,z);
    rod([x,y,z],[x,y+h,z],.075,cream);
    rod([x,y+h-.08,z],[x+1.68,y+h-.31,z+.43],.11,coral);
    for(let i=0;i<3;i++)stamp('stone',i%2?cream:coral,x+.25+i*.52,y+h-i*.1,z+i*.14,.47,.19-i*.026,.20-i*.026,.18);
  }
  windSock(-10,9,3.4);windSock(-62,28.3,3.8);windSock(162,-25.5,4);windSock(72,-89,4);
  // Small chevrons repeat only at steep blind turns, connoting braking distance.
  for(const [x,z,angle] of [[-66,-100,.45],[-84,-89,-1.4],[100,-52,Math.PI],[-132,-34,1.4],[-57,-115,-.65]]){
    for(let n=-1;n<=1;n++){
      const px=x+Math.cos(angle)*n*1.45,pz=z-Math.sin(angle)*n*1.45,y=ground(px,pz);
      stamp('box','#957655',px,y+.63,pz,.09,1.25,.09);
      stamp('box',cream,px,y+1.16,pz,1.13,.65,.08,angle);
      for(const dir of [-1,1])stamp('box',coral,px,y+1.16+dir*.12,pz+.052,.63,.135,.07,angle,0,dir*.36);
    }
  }
}
