/* Shoreline, moorings and navigation marks seen from the coastal road. */
function buildHarborScene(art,shop) {
  const {T,scene,model,group,panel,block,rod,paint,ink,glow}=art;
  const seaLevel=-.67;
  const coast={value:null},coastReady={value:0},clock={value:0};
  const ready=loadCoastalPanorama(T).then(texture=>{
    coast.value=texture;
    coastReady.value=texture ? 1 : 0;
  });
  function surface(vertexShader,source) {
    const material=new T.MeshBasicMaterial({fog:false});
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{coast,coastReady,clock});
      shader.vertexShader=vertexShader;
      shader.fragmentShader=source;
    };
    material.customProgramCacheKey=()=>source;
    return material;
  }
  const coastDirection=`
    vec3 harborLight(vec3 d,float blur){
      return coastalLight(vec3(.585*d.x+.811*d.z,d.y,-.811*d.x+.585*d.z),blur);
    }`;
  const output=`
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
  const dome=model(scene,new T.SphereGeometry(62,60,28).scale(-1,1,1),
    surface(`varying vec3 dir;
      void main(){dir=position;gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+dir,1.);}`,
      `varying vec3 dir;
      ${coastGLSL} ${coastDirection}
      void main(){gl_FragColor=vec4(harborLight(normalize(dir),0.),1.);
      ${output}`),0,0,0);
  dome.material.depthWrite=false;
  dome.renderOrder=-3;
  dome.frustumCulled=false;
  const sea=panel(scene,surface(`varying vec3 pos;
    void main(){pos=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);}`,
    `varying vec3 pos;uniform float clock;
    ${coastGLSL} ${coastDirection}
    void main(){
      vec2 p=pos.xz;
      vec3 eye=normalize(cameraPosition-pos);
      float w=sin(dot(p,vec2(.82,.46))+clock*.60)+.55*sin(p.y*.83-clock*.45);
      vec2 slope=vec2(.8,.4)*cos(p.x*1.14+p.y*.87+w+clock*.65)*.055
        +vec2(-.25,.94)*cos(p.y*3.52-p.x*.79+w-clock*1.04)*.029
        +vec2(.66,.78)*cos(dot(p,vec2(5.3,8.43))+2.3*w+clock*1.48)*.013;
      slope+=vec2(.28,.78)*cos(p.y*18.7+p.x*5.9+sin(p.x*2.+clock*.23)*3.+w-clock*2.25)
        *.016*(1.-smoothstep(22.,62.,distance(cameraPosition,pos)));
      vec3 reflection=reflect(-eye,normalize(vec3(slope.x,1.,slope.y)));
      vec3 horizon=harborLight(-eye,1.2);
      vec3 seaLight=harborLight(reflection,1.7);
      vec3 water=mix(vec3(.048,.164,.177),seaLight,.43+.48*pow(1.-eye.y,3.));
      // The low sun and navigation tower break up across the facets of the water.
      vec2 toward=vec2(12.6,-6.8)-p;
      float ray=dot(toward,reflection.xz)/max(.002,dot(reflection.xz,reflection.xz));
      float alt=ray*reflection.y;
      float gap=length(toward-ray*reflection.xz);
      if(ray>0. && alt>0. && alt<5.8){
        float width=mix(.94,.40,clamp(alt/5.,0.,1.));
        vec3 stripe=mix(vec3(.38,.31,.24),vec3(.31,.105,.058),step(2.42,alt)*step(alt,3.24));
        water=mix(water,stripe,(1.-smoothstep(width*.70,width+.10,gap))*.62);
      }
      float sun=pow(max(dot(reflection,normalize(vec3(.604,.054,-.795))),0.),780.);
      water+=vec3(1.,.62,.26)*sun*.72;
      float foam=abs(p.x-2.48)+sin(p.y*3.1+clock+w)*.058;
      water+=vec3(.11,.14,.13)*(1.-smoothstep(.02,.14,foam))*step(-8.3,p.y);
      gl_FragColor=vec4(mix(water,horizon,smoothstep(33.,77.,distance(cameraPosition,pos))),1.);
      ${output}`),0,seaLevel,-15,225,225);
  sea.rotation.x=-Math.PI/2;

  // All playable courts sit on one solid quay. The eastern edge opens out to the sea.
  const stone=paint('#a09d8a'), shutter=paint('#567575'), wood=paint('#79573f');
  const dark=paint('#424a49'), cream=paint('#e9d9b6'), red=paint('#ab4b38');
  const brass=paint('#b89a62',.45);
  const land=new T.Shape();
  harborShoreline.forEach(([x,z],i)=>i ? land.lineTo(x,-z) : land.moveTo(x,-z));
  land.closePath();
  const quay=model(scene,new T.ExtrudeGeometry(land,{depth:1.13,bevelEnabled:false}),stone,0,-1.15,0);
  quay.rotation.x=-Math.PI/2;
  for(let z=-7.65;z<6.7;z+=1.09) {
    block(scene,stone,2.29,-.01,z,.27,.14,1.06);
    block(scene,shutter,2.32,-.43,z,.17,.08,1.07);
  }
  const wetStone=paint('#637777');
  for(let i=0;i<16;i++){
    const x=2.78+i*.91;
    block(scene,i%4?wetStone:shutter,x,-.485,-8.30,.88,.28,.105);
    block(scene,stone,x,-.14,-8.30,.89,.35,.12);
  }
  // Mooring irons, cork floats and two rope fenders hang from the quay face.
  for(const x of [4.1,8.9,13.7]){
    cylinder(scene,wood,x,.22,-8.42,.105,.14,.48);
    cylinder(scene,cream,x,.44,-8.42,.15,.14,.06);
    rod(scene,dark,[x-.21,.1,-8.25],[x-.12,-.48,-8.14],.021);
    const tire=cylinder(scene,dark,x-.09,-.42,-8.13,.19,.19,.085);
    tire.rotation.x=Math.PI/2;
    const hub=cylinder(scene,wetStone,x-.09,-.42,-8.079,.09,.09,.013);
    hub.rotation.x=Math.PI/2;
  }
  // At the berth a sagging hawser outlines the water without hiding the horizon.
  const railX=2.22;
  for(let i=0;i<6;i++) {
    const z=6.1-i*2.6;
    rod(scene,wood,[railX,-.78,z],[railX,.68,z],.082);
    rod(scene,cream,[railX,.58,z],[railX,.69,z],.085);
    if(i===5) continue;
    rod(scene,dark,[railX,.52,z],[railX,.35,z-1.3],.018);
    rod(scene,dark,[railX,.35,z-1.3],[railX,.52,z-2.6],.018);
  }
  // Tidal landing behind the arrival point. Darker steps sit below the high-water mark.
  for(let i=0;i<4;i++) {
    const z=6.76+i*.39,h=-.12-i*.16;
    for(let j=0;j<8;j++) block(scene,i>1?wetStone:stone,-6.91+j*1.20,h-.37,z,1.19,.74,.43);
  }
  function cylinder(parent,mat,x,y,z,top,bottom,height,sides=28) {
    return model(parent,new T.CylinderGeometry(top,bottom,height,sides),mat,x,y,z);
  }
  const winch=group(scene,1.90,0,2.40);
  block(winch,wood,0,.075,0,.65,.15,1.82);
  const drum=group(winch,0,.42,0);
  const fibre=paint('#a48962');
  for(const u of [-.205,.205]){
    block(winch,shutter,u,.25,0,.10,.39,.39);
    const flange=cylinder(drum,shutter,u*.78,0,0,.29,.29,.036);
    flange.rotation.z=Math.PI/2;
  }
  for(let i=0;i<11;i++){
    const turn=cylinder(drum,fibre,-.145+i*.029,0,0,.22,.223,.026);
    turn.rotation.z=Math.PI/2;
  }
  rod(winch,dark,[-.34,.42,0],[.28,.42,0],.035);
  rod(winch,dark,[-.34,.42,0],[-.34,.61,.09],.026);
  rod(winch,wood,[-.45,.61,.09],[-.33,.61,.09],.035);
  rod(scene,fibre,[1.93,.53,2.23],[2.23,.32,2.05],.015);
  rod(scene,fibre,[2.23,.32,2.05],[4.36,-.18,1.56],.014);
  // The launch lies parallel to the wall. Narrow sections pinch the sheer at both ends.
  function hull(parent,palette,length,beam,open=false) {
    const positions=[],colors=[];
    const sections=[[-.5,.02,.26],[-.37,.69,.13],[-.17,.97,.05],[.2,1,.04],[.41,.77,.13],[.5,.42,.17]];
    function ring([at,width,rise]){
      return [[-1,.43],[-.94,.19],[-.61,-.10],[0,-.19],[.61,-.10],[.94,.19],[1,.43]]
        .map(([u,v])=>[u*width*beam,rise+v,at*length]);
    }
    function triangle(a,b,c,color){
      const rgb=new T.Color(color);
      positions.push(...a,...b,...c);
      for(let i=0;i<3;i++) colors.push(rgb.r,rgb.g,rgb.b);
    }
    const rings=sections.map(ring);
    for(let i=1;i<rings.length;i++){
      const a=rings[i-1],b=rings[i];
      for(let j=0;j<6;j++){
        const tint=j===0||j===5?palette: '#4b5851';
        triangle(a[j],a[j+1],b[j],tint);
        triangle(a[j+1],b[j+1],b[j],tint);
      }
      if(!open){
        triangle(a[0],b[0],a[6],'#ba986d');
        triangle(a[6],b[0],b[6],'#ba986d');
      }
      for(const edge of [0,6]){
        rod(parent,cream,a[edge],b[edge],.027);
        const stripe=p=>[p[0]*.983,p[1]-.061,p[2]];
        rod(parent,cream,stripe(a[edge]),stripe(b[edge]),.012);
      }
    }
    const end=rings.at(-1);
    for(let j=1;j<6;j++) triangle(end[0],end[j],end[j+1],palette);
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(positions),3));
    geometry.setAttribute('color',new T.BufferAttribute(new Float32Array(colors),3));
    geometry.computeVertexNormals();
    model(parent,geometry,new T.MeshStandardMaterial({vertexColors:true,side:2,roughness:.70}),0,0,0);
  }
  const moving=new Set();
  const boats=[];
  function sailboat(x,z,bearing,size,cloth) {
    const boat=group(scene,x,seaLevel,z,bearing);
    boat.scale.setScalar(size);
    moving.add(boat);boats.push(boat);
    hull(boat,'#825240',4.2,.76);
    block(boat,cream,0,.59,.22,.95,.32,1.35);
    block(boat,wood,0,.77,.22,1.03,.07,1.42);
    for(const side of [-1,1]) for(const z of [-.15,.28,.64]) {
      block(boat,shutter,side*.482,.63,z,.015,.14,.22);
    }
    rod(boat,wood,[0,.48,-.27],[0,5.24,-.27],.045);
    rod(boat,wood,[0,1.03,-.25],[0,1.10,1.69],.04);
    rod(boat,cream,[0,.60,-2.04],[0,5.15,-.27],.012);
    for(const side of [-1,1]) rod(boat,dark,[side*.65,.46,.28],[0,5.01,-.27],.009);
    function sail(head,tack,clew,material) {
      const verts=[],cols=[];
      function point(a,b) {
        const c=1-a-b;
        return [a*head[0]+b*tack[0]+c*clew[0]+.29*Math.sin(Math.PI*c)*(1-a),
          a*head[1]+b*tack[1]+c*clew[1],a*head[2]+b*tack[2]+c*clew[2]];
      }
      for(let row=0;row<7;row++){
        const a=row/7,n=(row+1)/7;
        const rgb=new T.Color(material).multiplyScalar(row===5?.79:1);
        const band=[point(a,0),point(a,1-a),point(n,1-n),point(n,0)];
        for(const i of [0,1,2,0,2,3]) {verts.push(...band[i]);cols.push(rgb.r,rgb.g,rgb.b);}
      }
      const geometry=new T.BufferGeometry();
      geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(verts),3));
      geometry.setAttribute('color',new T.BufferAttribute(new Float32Array(cols),3));
      geometry.computeVertexNormals();
      model(boat,geometry,new T.MeshStandardMaterial({vertexColors:true,side:2,roughness:.96}),0,0,0);
    }
    sail([0,4.99,-.21],[0,1.12,-.20],[.14,1.18,1.63],cloth);
    sail([0,4.44,-.51],[0,.79,-1.86],[.11,1.03,-.47],'#e8cfa9');
  }
  sailboat(6.45,-1.25,1.12,.67,'#c57d56');
  sailboat(17.0,-3.6,.78,.73,'#e8d7b6');
  sailboat(35,-18,-1.12,.78,'#e8d7b6');
  const launch=group(scene,4.35,seaLevel,3.28,-.19);
  hull(launch,'#426d6d',3.68,.65,true);
  for(const z of [-.58,.17,.91]) block(launch,wood,0,.38,z,.98,.069,.22);
  block(launch,wood,0,.08,0,.67,.1,2.58);
  rod(launch,cream,[-.45,.6,-.82],[.54,.68,.93],.03);
  moving.add(launch);boats.push(launch);
  // A small chart boat sits in the workshop arch, visible from the harbour path.
  const paper=buildWorkshopPaperBoat(art,shop);
  paper.position.set(.12,.86,.13);
  paper.scale.setScalar(.22);
  paper.rotation.y=-1.17;
  // Beyond the drafting desk a second aperture looks into the same bay as the room.
  block(shop,wood,.59,2.15,-2.27,1.37,.92,.12);
  panel(shop,surface(`varying vec2 aperture;
    void main(){aperture=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    `varying vec2 aperture;
    ${coastGLSL}
    void main(){
      vec3 direction=normalize(vec3((aperture.x-.76)*.93,(aperture.y-.43)*.58,-1.));
      gl_FragColor=vec4(coastalLight(direction,.3),1.);
      ${output}`),.59,2.15,-2.198,1.27,.80);
  block(shop,brass,.59,1.72,-2.15,1.40,.04,.14);
  // A canvas sunshade and the projecting boat sign can both be seen on approach.
  const ochre=paint('#b77b57',.92),linen=paint('#d9cbb1',.92);
  const shade=group(shop,0,3.12,.035);
  shade.rotation.x=.16;
  for(let i=0;i<13;i++) {
    const u=(i-6)*.221,cloth=i%2 ? ochre : linen;
    block(shade,cloth,u,0,.38,.221,.024,.76);
    block(shade,cloth,u,-.068,.747,.221,.14,.025);
  }
  rod(shade,wood,[-1.46,-.04,.72],[1.46,-.04,.72],.028);
  for(const u of [-1.32,1.32]) rod(shop,brass,[u,2.78,.04],[u,2.99,.74],.017);
  const sign=group(shop,-1.87,2.1,.50,-Math.PI/2);
  rod(shop,dark,[-1.87,2.72,.05],[-1.87,2.72,.85],.040);
  rod(shop,dark,[-1.87,2.46,.055],[-1.87,2.72,.69],.025);
  for(const u of [-.21,.21]) rod(sign,brass,[u,.37,0],[u,.63,0],.017);
  const signFace=art.canvas(384,384);
  signFace.fillStyle='#304b51';signFace.fillRect(0,0,384,384);
  signFace.strokeStyle='#cdb589';signFace.lineWidth=6;
  signFace.beginPath();signFace.arc(192,192,174,0,Math.PI*2);signFace.stroke();
  signFace.fillStyle='#f6e9c8';
  signFace.beginPath();signFace.moveTo(86,202);signFace.lineTo(175,167);
  signFace.lineTo(201,104);signFace.lineTo(215,173);signFace.lineTo(296,184);
  signFace.lineTo(247,227);signFace.lineTo(139,234);signFace.closePath();signFace.fill();
  signFace.strokeStyle='#637679';signFace.lineWidth=3;
  signFace.beginPath();signFace.moveTo(87,202);signFace.lineTo(210,187);signFace.lineTo(201,105);
  signFace.moveTo(210,187);signFace.lineTo(294,184);signFace.moveTo(210,187);signFace.lineTo(140,233);signFace.stroke();
  signFace.strokeStyle='#cdb589';signFace.lineWidth=4;
  signFace.beginPath();signFace.moveTo(112,255);signFace.quadraticCurveTo(143,242,177,252);
  signFace.quadraticCurveTo(212,260,251,246);signFace.stroke();
  const dial=cylinder(sign,brass,0,0,0,.37,.37,.059,40);
  dial.rotation.x=Math.PI/2;
  const artwork=new T.MeshBasicMaterial({map:art.texture(signFace),transparent:true});
  signFace.globalCompositeOperation='destination-in';signFace.fillStyle='white';
  signFace.beginPath();signFace.arc(192,192,188,0,2*Math.PI);signFace.fill();
  for(const side of [-1,1]){
    const face=panel(sign,artwork,0,0,side*.034,.74,.74);
    face.rotation.y=side<0?Math.PI:0;
  }

  const tower=group(scene,12.6,seaLevel,-6.8);
  // Limewash and oxide paint weather differently where each course meets the rain.
  function towerPaint(base) {
    const c=art.canvas(512,384);
    c.fillStyle=base;c.fillRect(0,0,512,384);
    let seed=927;
    function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
    for(let i=0;i<13500;i++){
      c.fillStyle=i%3?'rgba(53,53,40,.12)':'rgba(255,241,211,.28)';
      c.fillRect(random()*512,random()*384,random()*1.7+.4,random()*2+.6);
    }
    for(let j=1;j<4;j++){
      const y=j*96;
      c.fillStyle='rgba(66,58,47,.12)';c.fillRect(0,y,512,1.5);
      c.fillStyle='rgba(244,230,202,.19)';c.fillRect(0,y+2,512,1.3);
    }
    for(let i=0;i<88;i++){
      c.fillStyle='rgba(60,53,39,.035)';
      c.fillRect(random()*512,0,1+random()*6,random()*104);
    }
    const top=c.createLinearGradient(0,0,0,384);
    top.addColorStop(0,'rgba(63,55,44,.24)');top.addColorStop(.14,'rgba(63,55,44,0)');
    top.addColorStop(.83,'rgba(63,55,44,0)');top.addColorStop(1,'rgba(63,55,44,.16)');
    c.fillStyle=top;c.fillRect(0,0,512,384);
    return new T.MeshStandardMaterial({map:art.texture(c),roughness:.83});
  }
  const limewash=towerPaint('#e9ddbf'),oxide=towerPaint('#b44c36');
  const rocks=paint('#7e7970');
  for(let i=0;i<11;i++) {
    const a=i*2.4,r=.48+.15*(i%5);
    const rock=model(tower,new T.IcosahedronGeometry(1,0),rocks,Math.cos(a)*r,-.08,Math.sin(a)*r);
    rock.scale.set(.70,.30+.06*(i%3),.88);
  }
  cylinder(tower,stone,0,.36,0,1.05,1.30,.91);
  cylinder(tower,limewash,0,1.54,0,.70,.87,1.77);
  cylinder(tower,oxide,0,2.84,0,.61,.70,.84);
  cylinder(tower,limewash,0,3.74,0,.51,.61,.96);
  const landing=group(tower,0,0,0,-.71);
  block(landing,stone,0,1.21,.80,.43,.82,.09);
  block(landing,shutter,0,1.19,.86,.32,.70,.025);
  block(landing,cream,0,1.08,.883,.24,.025,.032);
  block(landing,stone,0,3.65,.57,.24,.32,.063);
  block(landing,dark,0,3.65,.611,.16,.23,.021);
  for(const x of [-.18,.18])
    rod(landing,dark,[x,.13,.98],[x,.91,.92],.027);
  for(let i=0;i<5;i++) rod(landing,wood,[-.18,.16+i*.16,.966-i*.009],[.18,.16+i*.16,.966-i*.009],.023);
  cylinder(tower,red,0,4.27,0,.70,.52,.13);
  cylinder(tower,dark,0,4.41,0,.72,.72,.14);
  cylinder(tower,ink('#f9d696'),0,4.86,0,.38,.38,.82,12);
  for(let i=0;i<8;i++) {
    const a=i*Math.PI/4,x=.40*Math.cos(a),z=.40*Math.sin(a);
    rod(tower,dark,[x,4.44,z],[x,5.26,z],.032);
    const b=(i+1)*Math.PI/4;
    rod(tower,dark,[x*1.63,4.72,z*1.63],[.65*Math.cos(b),4.72,.65*Math.sin(b)],.022);
    rod(tower,dark,[x*1.63,4.44,z*1.63],[x*1.63,4.72,z*1.63],.019);
  }
  cylinder(tower,red,0,5.44,0,.05,.62,.42,16);
  rod(tower,brass,[0,5.61,0],[0,5.96,0],.034);
  glow(tower,0,4.86,0,1.19,.85,.35);
  return {ready,moving,animate(t){
    clock.value=t;
    boats.forEach((boat,i)=>{
      boat.position.y=seaLevel+.035*Math.sin(t*.87+i);
      boat.rotation.z=.018*Math.sin(t*.71+i*1.9);
      boat.rotation.x=.009*Math.cos(t*.50+i);
    });
  }};
}
