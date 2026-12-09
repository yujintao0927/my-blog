function buildStreetCar(T, scene, drive) {
  const frame = new T.Group();
  frame.name = 'Night street van';
  scene.add(frame);
  const paint = (color, roughness=.78) => new T.MeshStandardMaterial({color,roughness});
  const ink = color => new T.MeshBasicMaterial({color});
  const cream=paint('#7c8862',.43);
  const ivory=paint('#d3bf8f',.49);
  const dark=paint('#293136');
  const tire=paint('#27292d');
  const rubber=paint('#41454a');
  const glass=paint('#354b42',.27);
  const paintRoof=paint('#546c52',.45);
  const metal=paint('#858879',.49);
  const grille=paint('#404a48',.70);
  const glow=ink('#ffe9b0');
  const back=ink('#ad311e');
  const stop=ink('#ff562e');
  const lamps=[];
  const box=new T.BoxGeometry(1,1,1);
  const wheel=new T.CylinderGeometry(1,1,1,14);

  function piece(parent,geometry,material,x,y,z,w,h,d) {
    const part=new T.Mesh(geometry,material);
    part.position.set(x,y,z);
    part.scale.set(w,h,d);
    parent.add(part);
    return part;
  }
  const cube=(parent,color,x,y,z,w,h,d)=>piece(parent,box,color,x,y,z,w,h,d);
  function flank(parent, material, contour, width) {
    const shape=new T.Shape();
    contour.forEach(([y,z],i)=>i?shape.lineTo(z,y):shape.moveTo(z,y));
    shape.closePath();
    const form=new T.ExtrudeGeometry(shape,{depth:width-.037,curveSegments:3,bevelEnabled:true,
      bevelThickness:.0185,bevelSize:.031,bevelSegments:2});
    const panel=piece(parent,form,material,width/2-.019,0,0,1,1,1);
    panel.rotation.y=-Math.PI/2;
    return panel;
  }

  flank(frame,cream,[[-.21,-.823],[.12,-.839],[.19,-.724],[.20,.47],[.18,.713],[.076,.83],[-.168,.839],[-.23,.705]],.965);
  flank(frame,cream,[[.14,-.675],[.44,-.619],[.574,-.465],[.57,.205],[.45,.345],[.14,.442]],.797);
  flank(frame,ivory,[[.515,-.567],[.575,-.511],[.616,-.362],[.623,.112],[.591,.250],[.535,.285]],.826);
  cube(frame,glass,0,.319,.429,.703,.242,.022).rotation.x=-.29;
  cube(frame,glass,0,.343,-.670,.674,.199,.023).rotation.x=.21;
  cube(frame,paintRoof,0,-.113,.847,.963,.098,.125);
  cube(frame,paintRoof,0,-.098,-.852,.954,.104,.111);
  cube(frame,metal,0,-.119,.914,.74,.039,.019);
  cube(frame,metal,0,-.107,-.910,.74,.032,.016);
  cube(frame,grille,0,.014,.847,.43,.15,.040);
  for(let i=-3;i<=3;i++) cube(frame,metal,i*.052,.019,.872,.017,.104,.008);
  for(const side of [-1,1]) {
    const x=side*.344;
    const head=piece(frame,wheel,glow,x,.047,.847,.075,.04,.074);
    head.rotation.x=Math.PI/2;
    const bezel=piece(frame,wheel,dark,x,.046,.823,.098,.031,.096);
    bezel.rotation.x=Math.PI/2;
    lamps.push(cube(frame,back,x,.025,-.862,.134,.095,.045));
    cube(frame,ivory,x,-.056,-.866,.122,.045,.035);
    cube(frame,dark,side*.475,.169,.315,.151,.059,.109);
    cube(frame,glass,side*.537,.180,.315,.027,.052,.080);
  }
  cube(frame,ivory,0,-.010,-.883,.22,.08,.035);
  cube(frame,cream,0,.195,.588,.59,.023,.251);
  const doors=[];
  for(const side of [-1,1]) {
    const door=new T.Group();
    door.position.set(side*.468,.087,.349);
    frame.add(door);
    cube(door,cream,0,-.074,-.238,.055,.295,.483);
    cube(door,glass,-side*.060,.257,-.245,.063,.201,.475).rotation.z=side*.168;
    cube(door,paintRoof,-side*.079,.360,-.265,.075,.043,.479);
    cube(door,dark,side*.032,.023,-.363,.018,.037,.133);
    cube(frame,glass,side*.378,.314,-.453,.052,.190,.234);
    doors.push({door,side});
  }
  for(let side of [-1,1]) for(let end of [-1,1]) {
    cube(frame,dark,side*.452,-.070,end*.594,.102,.27,.48);
  }

  const wheelModels=drive.mounts.map(mount=>{
    const pivot=new T.Group();
    frame.add(pivot);
    const spin=new T.Group();
    pivot.add(spin);
    const side=Math.sign(mount.x);
    const tyre=piece(spin,wheel,tire,0,0,0,.228,.155,.228);
    tyre.rotation.z=Math.PI/2;
    const rim=piece(spin,wheel,metal,side*.079,0,0,.139,.028,.139);
    rim.rotation.z=Math.PI/2;
    const hub=piece(spin,wheel,paintRoof,side*.100,0,0,.084,.035,.084);
    hub.rotation.z=Math.PI/2;
    for(let i=0;i<6;i++){
      const angle=i*Math.PI/3;
      const nut=piece(spin,wheel,ivory,side*.102,Math.cos(angle)*.10,Math.sin(angle)*.10,.013,.010,.013);
      nut.rotation.z=Math.PI/2;
    }
    for(let i=0;i<14;i++){
      const angle=i*Math.PI/7;
      const rib=cube(spin,rubber,0,Math.cos(angle)*.222,Math.sin(angle)*.222,.132,.023,.052);
      rib.rotation.x=angle;
    }
    return {pivot,spin,mount};
  });

  const projection = new T.Group();
  scene.add(projection);
  const aura=document.createElement('canvas');
  aura.width=aura.height=160;
  const ctx=aura.getContext('2d');
  const light=ctx.createRadialGradient(80,82,3,80,82,77);
  light.addColorStop(0,'rgba(239,182,108,.37)');
  light.addColorStop(.53,'rgba(239,181,104,.17)');
  light.addColorStop(1,'rgba(239,181,104,0)');
  ctx.fillStyle=light;
  ctx.fillRect(0,0,160,160);
  const beam=new T.MeshBasicMaterial({map:new T.CanvasTexture(aura),transparent:true,
    depthWrite:false,blending:T.AdditiveBlending});
  for(const side of [-1,1]){
    const puddle=piece(projection,new T.PlaneGeometry(1,1),beam,side*.35,.027,1.83,1.02,3.14,1);
    puddle.rotation.x=-Math.PI/2;
  }
  const shadow=document.createElement('canvas');
  shadow.width=shadow.height=64;
  const shade=shadow.getContext('2d');
  const fade=shade.createRadialGradient(32,32,11,32,32,31);
  fade.addColorStop(0,'rgba(5,10,14,.76)');
  fade.addColorStop(.59,'rgba(6,11,15,.50)');
  fade.addColorStop(1,'rgba(6,11,15,0)');
  shade.fillStyle=fade;
  shade.fillRect(0,0,64,64);
  const contact=new T.MeshBasicMaterial({map:new T.CanvasTexture(shadow),transparent:true,depthWrite:false});
  const patch=piece(projection,new T.PlaneGeometry(1,1),contact,0,.020,-.014,1.45,2.30,1);
  patch.rotation.x=-Math.PI/2;
  const headFill=new T.PointLight('#ffc881',1.45,4.9,2);
  headFill.position.set(0,.23,1.03);
  frame.add(headFill);

  const propMeshes=drive.props.map(({shape})=>{
    const color=paint(shape.color);
    const mesh=new T.Group();
    scene.add(mesh);
    if(shape.barrel){
      piece(mesh,wheel,color,0,0,0,shape.w/2,shape.h,shape.d/2);
      for(const y of [-.205,.184]) piece(mesh,wheel,metal,0,y,0,shape.w*.52,.041,shape.d*.52);
    }else{
      cube(mesh,color,0,0,0,shape.w,shape.h,shape.d);
      for(const edge of [-1,1]){
        for(const end of [-1,1]){
          cube(mesh,dark,edge*shape.w*.37,0,end*shape.d*.49,.048,shape.h,.032);
          cube(mesh,ivory,0,edge*shape.h*.35,end*shape.d*.50,shape.w*.97,.039,.022);
        }
      }
      for(const end of [-1,1]){
        cube(mesh,metal,end*shape.w*.498,-.03,0,.015,.048,.138);
      }
    }
    return mesh;
  });

  const sign=document.createElement('canvas');
  sign.width=256;
  sign.height=108;
  const tag=sign.getContext('2d');
  tag.fillStyle='#302c25';
  tag.beginPath();
  tag.roundRect(14,12,228,80,14);
  tag.fill();
  tag.strokeStyle='#dabb7e';
  tag.lineWidth=4;
  tag.stroke();
  tag.fillStyle='#f8e2b2';
  tag.font='700 44px "Segoe UI", sans-serif';
  tag.textAlign='center';
  tag.textBaseline='middle';
  tag.fillText('Enter',128,52);
  const prompt=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(sign),transparent:true,depthWrite:false}));
  prompt.scale.set(.91,.384,1);
  scene.add(prompt);

  const droplets=Array.from({length:26},()=>{
    const drop=piece(scene,box,ink('#889fa1'),0,0,0,.018,.024,.024);
    drop.visible=false;
    return {drop,age:0,vx:0,vy:0,vz:0};
  });
  let sprayClock=0;
  let nextDrop=0;
  function spray(dt,parked) {
    const {pose}=drive;
    for(const p of droplets){
      if(!p.drop.visible) continue;
      p.age-=dt;
      p.vy-=dt*4.5;
      p.drop.position.x+=p.vx*dt;
      p.drop.position.y+=p.vy*dt;
      p.drop.position.z+=p.vz*dt;
      if(p.age<=0 || p.drop.position.y<.022) p.drop.visible=false;
    }
    if(parked || !pose.grounded || pose.speed<2.1) return;
    sprayClock+=dt;
    if(sprayClock<.052-pose.skid*.024) return;
    sprayClock=0;
    const p=droplets[nextDrop++%droplets.length];
    const [s,c]=[Math.sin(pose.yaw),Math.cos(pose.yaw)];
    const side=nextDrop%2 ? .51 : -.51;
    p.drop.visible=true;
    p.drop.position.set(pose.x+c*side-s*.56,.057,pose.z-s*side-c*.56);
    p.vx=pose.vx*.29+c*side*(1.2+pose.skid*1.5);
    p.vz=pose.vz*.29-s*side*(1.2+pose.skid*1.5);
    p.vy=.34+Math.min(.48,pose.speed*.043);
    p.age=.18+pose.skid*.095;
  }

  function render({entry = false, parked = true, doorAngle = 0, doorSide = 1, brake = false, dt = 0} = {}) {
    const {pose,wheels}=drive;
    frame.position.set(pose.x,pose.y,pose.z);
    frame.quaternion.set(pose.q.x,pose.q.y,pose.q.z,pose.q.w);
    projection.position.set(pose.x,0,pose.z);
    projection.rotation.y=pose.yaw;
    contact.opacity=Math.max(.14,.81-(pose.y-.38)*.85);
    beam.opacity=parked ? .38 : .82;
    headFill.intensity=parked ? 1.4 : 3.2;
    for(const lamp of lamps) lamp.material=brake ? stop : back;
    for(const [i,{pivot,spin,mount}] of wheelModels.entries()){
      pivot.position.set(mount.x,mount.y-(wheels.wheelSuspensionLength(i) ?? .18),mount.z);
      pivot.rotation.y=wheels.wheelSteering(i) ?? 0;
      spin.rotation.x=-(wheels.wheelRotation(i) ?? 0);
    }
    for(const {door,side} of doors) door.rotation.y=side===doorSide ? -side*doorAngle : 0;
    for(const [i,{body}] of drive.props.entries()){
      const {x,y,z}=body.translation();
      const q=body.rotation();
      propMeshes[i].position.set(x,y,z);
      propMeshes[i].quaternion.set(q.x,q.y,q.z,q.w);
    }
    prompt.visible=entry;
    prompt.position.set(pose.x,pose.y+1,pose.z);
    spray(dt,parked);
  }

  return {render};
}
