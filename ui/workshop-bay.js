/* Both sides of the workshop door use the same decoded coastal panorama. */
let coastalPanorama;
function loadCoastalPanorama(T) {
  if (coastalPanorama) return coastalPanorama;
  coastalPanorama=new Promise(resolve=>{
    const asset=document.createElement('script');
    asset.src='assets/workshop-coast.js';
    asset.onload=()=>{
      const image=new Image();
      image.onload=()=>{
        const texture=new T.CanvasTexture(image);
        texture.colorSpace=T.SRGBColorSpace;
        resolve(texture);
      };
      image.onerror=()=>{console.warn('海湾全景无法解码，使用渐变天空。');resolve(null);};
      image.src=workshopCoastImage;
    };
    asset.onerror=()=>{console.warn('海湾全景加载失败，使用渐变天空。');resolve(null);};
    document.head.append(asset);
  });

  return coastalPanorama;
}

const coastGLSL=`
    uniform sampler2D coast;
    uniform float coastReady;
    vec3 coastalLight(vec3 dir,float blur){
      dir=normalize(dir);
      float u=.5+atan(dir.x,-dir.z)/6.2831853;
      float v=.389+asin(clamp(dir.y,-1.,1.))*.97;
      vec3 sky=mix(vec3(.43,.39,.36),vec3(.095,.18,.31),smoothstep(0.,.55,dir.y));
      if(coastReady<.5) return sky;
      vec2 uv=vec2(u,clamp(v,.006,.994));
      // Adjacent fragments can straddle the longitude seam. Preserve their
      // angular separation so the sampler picks the same mip level on both sides.
      vec2 dx=dFdx(uv),dy=dFdy(uv);
      dx.x-=floor(dx.x+.5);
      dy.x-=floor(dy.x+.5);
      float footprint=exp2(blur);
      return textureGrad(coast,uv,dx*footprint,dy*footprint).rgb*.92;
    }
    vec3 workshopRadiance(vec3 dir){return coastalLight(dir,0.);}`;

/* One coastal panorama supplies the sky, reflections in the bay and the painted buoys. */
function buildWorkshopBay({T,scene,model,surface,clock,trails}) {
  const coast={value:null};
  const coastReady={value:0};
  const ready=loadCoastalPanorama(T).then(texture=>{
    coast.value=texture;
    coastReady.value=texture ? 1 : 0;
  });
  const sky=surface(`varying vec3 direction;
    void main(){
      direction=position;
      vec3 world=cameraPosition+position;
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    }`,`varying vec3 direction;
    ${coastGLSL}
    void main(){
      gl_FragColor=vec4(workshopRadiance(direction),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,{coast,coastReady},{depthWrite:false});
  const dome=model(scene,new T.SphereGeometry(1400,72,36).scale(-1,1,1),sky,0,0,0);
  dome.frustumCulled=false;
  dome.renderOrder=-2;

  const beaconPose={value:new Float32Array(9)};
  const boatPose={value:new T.Vector3()};
  const water=surface(`varying vec3 waterPoint;
    void main(){
      waterPoint=(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(waterPoint,1.);
    }`,`uniform float clock;
    uniform vec4 trails[12];
    uniform vec3 beaconPose[3];
    uniform vec3 boatPose;
    varying vec3 waterPoint;
    ${coastGLSL}

    // Cross-swell, wind chop and short capillary ripples run at different speeds.
    vec2 seaSlope(vec2 p,float dist){
      float field=sin(dot(p,vec2(.24,.19))+clock*.22)+.55*sin(p.y*.37-clock*.19);
      vec2 slope=vec2(.34,.84)*cos(dot(p,vec2(.54,1.31))+field+clock*.78)*.033;
      slope+=vec2(-.57,.78)*cos(dot(p,vec2(-1.7,2.3))+field*1.3-clock*1.18)*.024;
      float nearWave=1.-smoothstep(22.,100.,dist);
      slope+=vec2(.22,.94)*cos(dot(p,vec2(2.1,8.3))+field*3.3+clock*1.53)*.016*nearWave;
      slope+=vec2(-.43,.86)*cos(dot(p,vec2(-4.8,11.7))+sin(p.x*.79+p.y*1.2)*2.-clock*1.74)*.010*nearWave;
      return slope;
    }

    void main(){
      vec2 p=waterPoint.xz;
      vec3 eye=normalize(cameraPosition-waterPoint);
      float dist=length(cameraPosition-waterPoint);
      vec2 slope=seaSlope(p,dist);
      float wake=0.;
      for(int i=0;i<12;i++){
        vec4 stamp=trails[i];
        if(stamp.z<0.) continue;
        vec2 back=vec2(-sin(stamp.w),cos(stamp.w));
        vec2 side=vec2(back.y,-back.x);
        vec2 rel=p-stamp.xy;
        float along=dot(rel,back);
        float across=dot(rel,side);
        float crest=abs(across)-(.12+.67*stamp.z+along*.38);
        float envelope=(1.-smoothstep(.04,.32,abs(crest)))*
          (1.-smoothstep(.08,.8,abs(along-stamp.z*.50)))*(1.-smoothstep(.1,2.55,stamp.z));
        slope+=side*sign(across)*sin(crest*23.)*envelope*.065;
        wake=max(wake,envelope);
      }
      vec3 normal=normalize(vec3(-slope.x,1.,-slope.y));
      vec3 reflected=reflect(-eye,normal);
      vec3 radiance=coastalLight(reflected,2.25);
      // The painted hull and lantern cast short, broken bands on the waves.
      for(int i=0;i<3;i++){
        vec3 buoy=beaconPose[i].xyz;
        vec2 toBuoy=buoy.xz-p;
        float t=dot(toBuoy,reflected.xz)/max(dot(reflected.xz,reflected.xz),.001);
        if(t<=0. || t>38.) continue;
        vec2 miss=reflected.xz*t-toBuoy;
        float h=reflected.y*t-buoy.y;
        float radius=mix(.72,.23,smoothstep(.46,1.10,h));
        float silhouette=(1.-smoothstep(radius*.68,radius+.04,length(miss)))*
          (1.-smoothstep(1.98,2.43,h));
        vec3 paint=i==0?vec3(.32,.065,.042):i==1?vec3(.036,.18,.15):vec3(.41,.26,.058);
        radiance=mix(radiance,mix(paint,vec3(.37,.33,.24),smoothstep(.62,.91,h)),silhouette*.79);
        float lamp=exp(-dot(miss,miss)*27.-pow((h-2.4)*4.,2.));
        radiance+=vec3(.85,.44,.13)*lamp;
      }
      float grazing=1.-clamp(dot(normal,eye),0.,1.);
      float reflectivity=.22+.76*pow(grazing,2.4);
      vec3 deep=mix(vec3(.017,.066,.080),vec3(.035,.107,.113),.5+.5*sin(p.x*.21+sin(p.y*.35)));
      // The photographed sea contributes broad reflected colour; moving wave normals
      // provide local highlights and the near-field reflections of the instruments.
      vec3 seaward=-eye;
      seaward.y=-.38*(1.-exp(min(0.,seaward.y)*2.7))+slope.y*.065;
      vec3 seaColor=coastalLight(seaward,2.8);
      vec3 color=mix(mix(deep,seaColor,.46),radiance,reflectivity*.83);
      vec3 sunlight=normalize(vec3(-.294,.054,-.954));
      float sparkle=pow(max(dot(sunlight,reflected),0.),1850.);
      color+=vec3(.95,.48,.15)*sparkle*.55;
      vec2 hull=p-boatPose.xy;
      vec2 bow=vec2(sin(boatPose.z),-cos(boatPose.z));
      vec2 across=vec2(bow.y,-bow.x);
      vec2 keel=vec2(dot(hull,across),dot(hull,bow));
      float contact=length(keel/vec2(.53,1.36));
      color*=mix(.57,1.,smoothstep(.5,1.45,contact));
      // A rippled reflection of the hull anchors the cream paper at the waterline.
      if(contact<6. && reflected.y>.035){
        vec2 march=vec2(dot(reflected.xz,across),dot(reflected.xz,bow))/reflected.y;
        vec2 below=keel+march*.22;
        float breadth=.54*(1.-pow(min(abs(below.y)/1.48,1.),1.7));
        float paper=(1.-smoothstep(breadth, breadth+.045,abs(below.x)))*
          (1.-smoothstep(1.43,1.50,abs(below.y)));
        vec3 shadedPaper=color*.53+vec3(.051,.035,.018);
        color=mix(color,shadedPaper,paper*reflectivity*.64);
        float lip=1.-smoothstep(.012,.065,abs(contact-1.));
        color+=vec3(.015,.022,.019)*lip*(.4+.6*cos(keel.y*2.));
      }
      color+=vec3(.18,.23,.21)*wake*(.36+.64*abs(sin(p.y*29.+p.x*17.)));
      float horizon=smoothstep(72.,580.,dist);
      color=mix(color,workshopRadiance(-eye),horizon);
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,{coast,coastReady,clock,trails,boatPose,beaconPose});
  model(scene,new T.PlaneGeometry(2400,2400),water,0,-.045,0).rotation.x=-Math.PI/2;

  addWorkshopShoals(T,scene,model,surface);
  function place(boat,beacons){
    boatPose.value.set(boat.position.x,boat.position.z,-boat.rotation.y);
    for(const [i,{mount}] of beacons.entries()){
      const p=mount.position;
      const j=i*3;
      beaconPose.value[j]=p.x;
      beaconPose.value[j+1]=p.y;
      beaconPose.value[j+2]=p.z;
    }
  }
  return {ready,place};
}

/* Low, tide-worn ledges mark the navigable inlet. All outcrops use a single draw call. */
function addWorkshopShoals(T,scene,model,surface){
  const vertices=[];
  let seed=31;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  function outcrop(x,z,width,height,depth){
    const rings=[];
    const sides=12;
    const outline=Array.from({length:sides},()=>.8+random()*.3);
    for(const [radius,y] of [[1,-.22],[.89,.12],[.71,.63],[.30,.91]]){
      const ring=[];
      for(let n=0;n<sides;n++){
        const angle=n/sides*Math.PI*2;
        const dx=Math.cos(angle)*radius*outline[n];
        ring.push([x+width*dx+y*width*.21,height*(y+random()*.16-dx*.15),
          z+Math.sin(angle)*depth*radius*outline[n]]);
      }
      rings.push(ring);
    }
    for(let n=0;n<sides;n++){
      const next=(n+1)%sides;
      for(let r=1;r<rings.length;r++){
        const low=rings[r-1],high=rings[r];
        vertices.push(...low[n],...high[n],...low[next],...high[n],...high[next],...low[next]);
      }
      vertices.push(...rings[3][n],x+width*.19,height,z,...rings[3][next]);
    }
  }
  for(const [angle,span,size] of [[-1.14,.24,1.1],[1.29,.32,.82],[2.41,.28,.95],[-2.61,.21,1.2],[.48,.15,.60]]){
    for(let i=0;i<13;i++){
      const a=angle+(random()-.5)*span*2;
      const r=1.09+random()*.21;
      const scale=(.35+random()*.9)*size;
      outcrop(Math.sin(a)*22*r,-7-Math.cos(a)*26*r,scale*(1+random()),scale*(.34+random()*.43),scale*(1+random()));
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(vertices),3));
  geometry.computeVertexNormals();
  const material=surface(`varying vec3 pos;varying vec3 faceNormal;
    void main(){pos=position;faceNormal=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  `varying vec3 pos;varying vec3 faceNormal;
    void main(){
      float veins=sin(pos.x*17.+pos.y*53.+pos.z*11.+sin(pos.z*5.)*1.9+cos(pos.x*7.)*1.6);
      vec3 stone=mix(vec3(.073,.078,.076),vec3(.145,.139,.123),smoothstep(.4,1.,veins)*.14);
      stone*=mix(.39,1.,smoothstep(.012,.19,pos.y+.016*sin(pos.x*13.)));
      stone*=.75+.51*max(dot(normalize(faceNormal),normalize(vec3(-.31,.55,-.84))),0.);
      gl_FragColor=vec4(stone,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`);
  model(scene,geometry,material,0,0,0);
}
