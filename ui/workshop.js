function buildFloatingWorkshop(art,kit) {
  const {T,group,model,paint,ink,rod}=art;
  const {round,oval,jade}=kit;
  const sailing=createWorkshopSailing();
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(48,1,.07,112);
  const clock={value:0};
  const trails={value:new Float32Array(48)};
  const lantern=ink('#ffe1a7');
  const stone=paint('#254b4d',.86);
  const lacquer=paint('#153b42',.57);
  const look=new T.Vector3();
  const wantedEye=new T.Vector3();
  const wantedLook=new T.Vector3();
  const point=new T.Vector3();
  const edge=new T.Vector3();
  let age=0;
  let focus=0;
  let initialized=false;

  scene.fog=new T.FogExp2('#387779',.033);
  scene.add(new T.HemisphereLight('#b7ded9','#39364d',2.1));
  const sun=new T.DirectionalLight('#ffd7af',2.25);
  sun.position.set(-12,9,-16);
  scene.add(sun);

  // The bundled Three exposes MeshBasicMaterial, whose shader can be specialized here.
  function surface(vertexShader,fragmentShader,uniforms={},options={}) {
    const material=new T.MeshBasicMaterial({fog:false,...options});
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms);
      shader.vertexShader=vertexShader;
      shader.fragmentShader=fragmentShader;
    };
    material.customProgramCacheKey=()=>fragmentShader;
    return material;
  }
  const sky=surface(`varying vec3 skyRay;
    void main(){ skyRay=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  `varying vec3 skyRay;
    void main(){
      vec3 dir=normalize(skyRay);
      vec3 dusk=vec3(.021,.064,.102);
      vec3 horizon=vec3(.235,.395,.388);
      float height=smoothstep(-.08,.50,dir.y);
      vec3 color=mix(horizon,dusk,height);
      float sun=distance(dir,normalize(vec3(-.34,.13,-1.)));
      color+=vec3(.44,.24,.14)*exp(-sun*4.4);
      color+=vec3(1.48,1.07,.64)*(1.-smoothstep(.027,.030,sun));
      float cloud=sin(dir.y*62.+sin(dir.x*9.)*1.2+cos(dir.z*14.));
      float cloudBreak=smoothstep(-.48,.60,sin(dir.x*13.+dir.y*25.)+sin(dir.x*31.-dir.z*8.)*.54);
      color+=vec3(.047,.049,.063)*smoothstep(.16,.98,cloud)*cloudBreak*(1.-smoothstep(.12,.36,dir.y));
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,{},{depthWrite:false});
  const globe=model(scene,new T.SphereGeometry(94,32,20).scale(-1,1,1),sky,0,0,0);
  globe.renderOrder=-2;

  const water=surface(`varying vec2 lake;varying vec3 worldPoint;
    void main(){
      vec4 world=modelMatrix*vec4(position,1.);lake=world.xz;worldPoint=world.xyz;
      gl_Position=projectionMatrix*viewMatrix*world;
    }`, `uniform float clock;uniform vec4 trails[12];varying vec2 lake;varying vec3 worldPoint;
    void main(){
      vec2 p=lake;
      float a=dot(p,vec2(1.48,2.12))+sin(p.x*.31+p.y*.28)*.76+clock*.96;
      float b=dot(p,vec2(-2.9,4.6))+sin(p.x*.90+p.y*.34)*.91-clock*1.37;
      float c=dot(p,vec2(5.1,1.6))+sin(p.x*.61)*1.2+clock*.62;
      vec2 slope=vec2(1.48,2.12)*cos(a)*.040+vec2(-2.9,4.6)*cos(b)*.016+
        vec2(5.1,1.6)*cos(c)*.010;
      vec3 normal=normalize(vec3(slope.x,1.,slope.y));
      vec3 eye=normalize(cameraPosition-worldPoint);
      vec3 reflection=reflect(-eye,normal);
      float fresnel=pow(1.-clamp(dot(normal,eye),0.,1.),3.7);
      vec3 color=mix(vec3(.015,.094,.133),vec3(.225,.40,.407),fresnel*.81);
      vec3 sun=normalize(vec3(-.34,.13,-1.));
      float glitter=pow(max(dot(sun,reflection),0.),37.);
      color+=vec3(.67,.37,.16)*glitter*.54;
      color+=vec3(.025,.057,.061)*pow(.5+.5*sin(b+sin(c)*1.8),13.)*(.3+glitter);

      // Read recent positions in the boat's own wake so turns leave a curved trail.
      float wake=0.;
      for(int i=0;i<12;i++){
        vec4 stamp=trails[i];
        if(stamp.z<0.) continue;
        vec2 offset=p-stamp.xy;
        vec2 back=vec2(-sin(stamp.w),cos(stamp.w));
        vec2 across=vec2(back.y,-back.x);
        float longitudinal=dot(offset,back);
        float lateral=abs(dot(offset,across));
        float reach=.13+stamp.z*.84;
        float wings=1.-smoothstep(.02,.13+stamp.z*.025,abs(lateral-reach-longitudinal*.42));
        float tip=1.-smoothstep(.17,.69+stamp.z*.16,abs(longitudinal-stamp.z*.44));
        float decay=(1.-smoothstep(.10,2.5,stamp.z));
        float grain=.59+.41*sin(a*2.9-c*3.1)*sin(a*2.9-c*3.1);
        wake=max(wake,wings*tip*decay*grain);
      }
      color=mix(color,vec3(.56,.83,.77),wake*.59);
      float distanceFade=smoothstep(31.,81.,length(cameraPosition.xz-p));
      color=mix(color,vec3(.245,.396,.384),distanceFade*.75);
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,{clock,trails});
  model(scene,new T.PlaneGeometry(255,255),water,0,-.045,0).rotation.x=-Math.PI/2;

  const outline=new T.IcosahedronGeometry(1,2);
  for(const [x,z,w,h,d,color] of [[-23,-20,8,4.4,4,'#22545c'],[-20,-35,12,5.2,6,'#314d65'],
    [-6,-48,15,5.8,7,'#425b70'],[11,-43,10,4.2,5,'#496873'],[26,-30,10,5.3,6,'#245760'],
    [-36,-3,14,5,8,'#32696c'],[32,-4,11,4.5,5,'#2c6065'],[8,31,8,2.7,4,'#305459']]) {
    const island=model(scene,outline,paint(color),x,-.5,z);
    island.scale.set(w,h,d);
    island.rotation.y=x*.38;
  }
  const bank=new T.IcosahedronGeometry(1,0);
  for(let i=0;i<44;i++) {
    const theta=i*Math.PI*2/44;
    const distance=1.015+(i%4)*.023;
    const rock=model(scene,bank,i%3===0?lacquer:stone,Math.cos(theta)*22*distance,-.135,
      Math.sin(theta)*26*distance-7);
    rock.scale.set(.36+(i%5)*.14,.32+(i%4)*.18,.53+(i%3)*.3);
    rock.rotation.y=i*1.17;
  }
  const mist=surface(`varying vec2 xy;
    void main(){xy=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  `uniform float clock;varying vec2 xy;
    void main(){
      vec2 q=xy*2.-1.;q.y+=sin(q.x*5.+clock*.12)*.16+sin(q.x*17.-clock*.21)*.057;
      float fade=pow(1.-smoothstep(.06,1.,dot(q,q)),2.);
      gl_FragColor=vec4(.23,.39,.38,fade*.55);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,{clock},{transparent:true,depthWrite:false,side:2});
  const plane=new T.PlaneGeometry(1,1);
  for(const [x,y,z,w,h,rotation] of [[-12,.7,-13,14,1.8,.30],[12,1.4,-15.2,13,3.6,-.32],
    [-16,1.25,-24,42,3.7,.22],[12,1.45,-31,39,4.1,-.27],[-8,1.9,-41,53,4.3,.13],
    [2,.42,15,43,1.6,.03]]) {
    const cloud=model(scene,plane,mist,x,y,z);
    cloud.scale.set(w,h,1);
    cloud.rotation.y=rotation;
  }

  function ellipseFrame(rx,ry,width,material,parent) {
    const rim=new T.Shape();
    rim.absellipse(0,0,rx+width,ry+width,0,Math.PI*2,false);
    const cutout=new T.Path();
    cutout.absellipse(0,0,rx,ry,0,Math.PI*2,true);
    rim.holes.push(cutout);
    return model(parent,new T.ExtrudeGeometry(rim,{depth:.15,bevelEnabled:true,
      bevelThickness:.035,bevelSize:.04,bevelSegments:2,curveSegments:32}),material,0,0,-.075);
  }

  const mirrors=workshopMirrors.map((data,index)=>{
    const rx=index===2?1.61:1.48;
    const ry=index===2?1.76:1.91;
    const mount=group(scene,data.x,2.34,data.z);
    const metal=paint(data.frame,.48);
    const enamel=paint(data.enamel,.33);
    ellipseFrame(rx+.14,ry+.14,.16,enamel,mount);
    ellipseFrame(rx,ry,.115,metal,mount);
    const glow={value:0};
    const glass=surface(`varying vec2 xy;
      void main(){xy=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    `uniform float clock;uniform float glow;varying vec2 xy;
      void main(){
        vec2 p=xy*2.-1.;
        float sweep=sin(p.y*9.+sin(p.x*5.+clock*.40)*1.9-clock*.84);
        float stripe=pow(max(0.,sin(p.x*5.+p.y*3.+clock*.75)),12.);
        vec3 water=mix(vec3(.024,.085,.12),vec3(.36,.66,.615),smoothstep(-.72,.8,p.y+.3*sweep));
        water+=vec3(.19,.16,.083)*stripe;
        vec3 depth=mix(vec3(.013,.050,.073),vec3(.066,.18,.23),smoothstep(-1.,.96,p.y));
        gl_FragColor=vec4(mix(water,depth,glow),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,{clock,glow});
    const pane=new T.Shape();
    pane.absellipse(0,0,rx,ry,0,Math.PI*2,false);
    const glassGeometry=new T.ShapeGeometry(pane,42);
    const uv=glassGeometry.getAttribute('uv');
    for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)/(2*rx)+.5,uv.getY(i)/(2*ry)+.5);
    model(mount,glassGeometry,glass,0,0,.017);
    for (const side of [-1,1]) {
      rod(mount,metal,[side*(rx+.10),-.93,-.075],[side*(rx+.40),-1.76,-.02],.042);
      oval(mount,metal,side*(rx+.44),-1.76,0,.093,.20,.089);
      oval(mount,index===0?lantern:enamel,side*(rx+.44),-1.72,.07,.048,.078,.04);
    }
    oval(mount,metal,0,ry+.22,.05,.27,.21,.11);
    const jewel=oval(mount,index===0?lantern:jade[index],0,ry+.24,.14,.126,.108,.072);
    round(mount,lacquer,0,-ry-.18,-.013,.71,.26,.48,.112);
    return {data,mount,jewel,jewelSize:jewel.scale.clone(),glow,rx,ry};
  });

  function face(parent,material,vertices) {
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(new Float32Array([...vertices].reverse().flat()),3));
    geometry.computeVertexNormals();
    return model(parent,geometry,material,0,0,0);
  }

  const boat=group(scene,0,0,0);
  const crease=paint('#b88963',.73);
  const paperLight=paint('#fff1ce',.84);
  const paperShade=paint('#ccba95',.82);
  const liner=paint('#8baca0',.81);
  const bow=[0,.42,-1.42], stern=[0,.32,1.13];
  const leftFront=[-.61,.235,-.46], leftBack=[-.47,.215,.59];
  const rightFront=[.61,.235,-.46], rightBack=[.47,.215,.59];
  const keelFront=[0,-.105,-.47], keelBack=[0,-.09,.55];
  const peak=[0,.86,-.10], creaseFront=[0,.235,-.74], creaseBack=[0,.209,.65];
  face(boat,paperShade,[bow,leftFront,keelFront, leftFront,leftBack,keelFront,
    leftBack,keelBack,keelFront, leftBack,stern,keelBack, bow,keelFront,rightFront,
    rightFront,keelFront,rightBack, rightBack,keelFront,keelBack, rightBack,keelBack,stern]);
  face(boat,liner,[bow,creaseFront,leftFront, bow,rightFront,creaseFront,
    leftFront,creaseFront,creaseBack,leftFront,creaseBack,leftBack,
    rightFront,creaseBack,creaseFront,rightFront,rightBack,creaseBack,
    leftBack,creaseBack,stern,rightBack,stern,creaseBack]);
  face(boat,paperLight,[creaseFront,peak,leftFront,leftFront,peak,leftBack,leftBack,peak,creaseBack]);
  face(boat,paperShade,[creaseFront,rightFront,peak,rightFront,rightBack,peak,rightBack,creaseBack,peak]);
  for(const rim of [[bow,leftFront,leftBack,stern],[bow,rightFront,rightBack,stern],[creaseFront,peak,creaseBack]]) {
    for(let i=1;i<rim.length;i++) rod(boat,crease,rim[i-1],rim[i],.011);
  }

  function enter() {
    sailing.reset();
    age=focus=0;
    initialized=false;
  }

  function project(object,x,y,z) {
    point.set(x,y,z);
    object.localToWorld(point);
    point.project(camera);
    return {x:(point.x+1)*50,y:(1-point.y)*50,z:point.z};
  }

  function render(renderer,aspect,dt,reduced) {
    const step=Math.min(dt,.075);
    if(!reduced) age+=step;
    clock.value=age;
    for(let i=0;i<12;i++) {
      const stamp=sailing.wake[i];
      const offset=i*4;
      trails.value[offset]=stamp?.x ?? 0;
      trails.value[offset+1]=stamp?.z ?? 0;
      trails.value[offset+2]=stamp?.age ?? -1;
      trails.value[offset+3]=stamp?.yaw ?? 0;
    }
    const {pose,viewing}=sailing;
    const headingX=Math.sin(pose.yaw), headingZ=-Math.cos(pose.yaw);
    boat.position.set(pose.x,.126+Math.sin(age*2.6+pose.z*.4)*.056,pose.z);
    boat.rotation.set(Math.sin(age*1.9)*.035, -pose.yaw,Math.sin(age*2.2+pose.x)*.060);
    const near=sailing.nearby();
    let selected;
    for(const mirror of mirrors) {
      const {mount,data,glow,jewel,jewelSize}=mirror;
      const chosen=data===viewing;
      if(chosen) selected=mirror;
      const facing=Math.atan2(pose.x-data.x,pose.z-data.z);
      const delta=facing-mount.rotation.y;
      const ease=!initialized||reduced ? 1 : -Math.expm1(-6.2*step);
      mount.rotation.y+=Math.atan2(Math.sin(delta),Math.cos(delta))*ease;
      mount.position.y=2.34+Math.sin(age*.9+data.x)*.104;
      glow.value+=(Number(chosen)-glow.value)*ease;
      jewel.scale.copy(jewelSize).multiplyScalar(near===data?1+.12*Math.sin(age*3.1):1);
    }

    const cameraReach=aspect<.8?6.6:5.50;
    wantedEye.set(pose.x-headingX*cameraReach+.56*Math.cos(pose.yaw),aspect<.8?3.76:3.05,
      pose.z-headingZ*cameraReach+.56*Math.sin(pose.yaw));
    wantedLook.set(pose.x+headingX*2.45,near?1.13:.73,pose.z+headingZ*2.45);
    if(selected) {
      const {mount,rx,ry}=selected;
      const tangent=Math.tan(camera.fov*Math.PI/360);
      const distance=Math.max(ry/(tangent*.76),rx/(tangent*aspect*.77));
      wantedLook.copy(mount.position);
      wantedEye.set(mount.position.x+Math.sin(mount.rotation.y)*distance,mount.position.y,
        mount.position.z+Math.cos(mount.rotation.y)*distance);
    }
    const ease=!initialized||reduced ? 1 : -Math.expm1(-(selected?7.4:6.3)*step);
    focus+=(Number(Boolean(selected))-focus)*ease;
    initialized=true;
    camera.position.lerp(wantedEye,ease);
    look.lerp(wantedLook,ease);
    camera.aspect=aspect;
    camera.lookAt(look);
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);

    if (selected && focus>.965) {
      const {mount,rx,ry}=selected;
      const center=project(mount,0,0,.05);
      edge.set(rx,ry,.05);
      mount.localToWorld(edge);
      edge.project(camera);
      return {reflection:{x:center.x,y:center.y,width:Math.abs((edge.x+1)*50-center.x)*2,
        height:Math.abs((1-edge.y)*50-center.y)*2}};
    }
    if (near && !selected && focus<.20) {
      const mirror=mirrors.find(item=>item.data===near);
      const place=project(mirror.mount,0,-.54,.14);
      if(place.z>0 && place.z<1 && place.x>4 && place.x<96 && place.y>3 && place.y<95) {
        const center=project(mirror.mount,0,0,.08);
        const rim=project(mirror.mount,mirror.rx,mirror.ry,.08);
        return {hint:{...place,title:near.title},target:{...center,
          rx:Math.abs(center.x-rim.x),ry:Math.abs(center.y-rim.y)}};
      }
    }
    return {};
  }
  return {enter,render,step:sailing.step,interact:sailing.open,close:sailing.close,
    get viewing(){return sailing.viewing;},get moving(){return sailing.moving;}};
}
