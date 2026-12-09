function buildStreetCar(T,scene,drive) {
  const {group,paint,part,block,oval,cylinder,tube,batch}=islandModeler(T);
  const frame=group(scene);
  frame.name='Outrigger • open island rally buggy';
  const enamel=paint('#e65732',.36), stripe=paint('#f8df9e',.58);
  const weld=paint('#233c48',.42,.38), alloy=paint('#b4c7bd',.36,.47);
  const tire=paint('#26323a'), tread=paint('#344249'), seat=paint('#245c65');
  const lamp=new T.MeshBasicMaterial({color:'#ffe7a0'});
  const tail=new T.MeshBasicMaterial({color:'#aa382b'});
  const brakeLight=new T.MeshBasicMaterial({color:'#ff743e'});
  function shell(contour,width,material) {
    const shape=new T.Shape();
    contour.forEach(([z,y],i)=>i?shape.lineTo(z,y):shape.moveTo(z,y));
    shape.closePath();
    const mesh=part(frame,new T.ExtrudeGeometry(shape,{depth:width,bevelEnabled:false}),material,width/2,0,0,1,1,1);
    mesh.rotation.y=-Math.PI/2;
    return mesh;
  }
  // The nose and rear tub are separate so the through-cockpit stays visibly open.
  shell([[-.91,-.19],[-.80,-.24],[.77,-.22],[.98,-.09],[.94,-.025],[-.89,-.04]],.94,weld);
  shell([[.29,-.01],[.31,.109],[.58,.155],[.98,.057],[1.01,-.083],[.74,-.10]],.88,enamel);
  shell([[-.94,-.07],[-.94,.145],[-.81,.198],[-.49,.198],[-.41,.066],[-.51,-.08]],.86,enamel);
  block(frame,stripe,.23,.114,.779,.095,.011,.377).rotation.x=.239;
  block(frame,alloy,0,-.146,.943,.58,.105,.029).rotation.x=-.37;
  for(const side of [-1,1]) {
    // Welded roll hoop, braces and running boards are visible from both seats.
    const x=side*.455;
    tube(frame,weld,[x,-.10,-.62],[x,.78,-.43],.034);
    tube(frame,weld,[x,.78,-.43],[x,.83,.16],.036);
    tube(frame,weld,[x,.83,.16],[x,.09,.52],.032);
    tube(frame,weld,[x,-.09,-.72],[x,.75,-.43],.024);
    tube(frame,weld,[x,-.015,-.46],[x,.015,.43],.035);
    tube(frame,alloy,[x*1.22,-.16,-.4],[x*1.22,-.135,.39],.027);
    block(frame,enamel,x,-.025,-.012,.071,.156,.73);
    block(frame,stripe,x*1.084,.004,.018,.012,.033,.56);
    const backrest=block(frame,seat,side*.209,.195,-.298,.327,.389,.11);
    backrest.rotation.x=-.21;
    block(frame,seat,side*.209,.026,-.12,.338,.119,.35);
    block(frame,stripe,side*.209,.391,-.327,.207,.059,.09);
    tube(frame,alloy,[x,.24,.402],[side*.60,.29,.416],.012);
    block(frame,weld,side*.608,.305,.419,.103,.076,.046);
    block(frame,alloy,side*.608,.305,.392,.082,.052,.008);
  }
  for(const [y,z] of [[.78,-.43],[.83,.16],[-.04,.99],[.05,-.964]]) {
    tube(frame,weld,[-.493,y,z],[.493,y,z],.03);
  }
  tube(frame,weld,[-.41,.68,-.432],[.41,.14,-.521],.023);
  tube(frame,weld,[.41,.68,-.432],[-.41,.14,-.521],.023);
  // Short canvas roof tied across the cage. Forward edge is high enough to see the pilot.
  const canopy=block(frame,stripe,0,.835,-.20,.96,.033,.51);
  canopy.rotation.x=-.08;
  for(const side of [-1,1]) block(frame,enamel,side*.43,.864,-.19,.037,.018,.51).rotation.x=-.08;
  tube(frame,weld,[-.26,.864,.032],[.26,.864,.032],.025);
  for(const x of [-.197,-.066,.066,.197]) {
    const pod=cylinder(frame,weld,x,.898,.040,.056,.053,.056);
    pod.rotation.x=Math.PI/2;
    const lens=cylinder(frame,lamp,x,.898,.070,.044,.013,.044);
    lens.rotation.x=Math.PI/2;
  }
  const dash=block(frame,weld,0,.241,.305,.72,.13,.147);
  dash.rotation.x=.17;
  tube(frame,alloy,[-.198,.14,.29],[-.198,.245,.105],.022);
  const helm=cylinder(frame,weld,-.198,.263,.12,.093,.032,.093);
  helm.rotation.x=.81;
  const pilot=makeIslandSurveyor(T,frame,true);
  pilot.root.scale.setScalar(.86);
  pilot.root.position.set(-.202,-.067,-.169);
  pilot.root.rotation.y=Math.PI;
  for(const side of [-1,1]) {
    const x=side*.332;
    const cup=cylinder(frame,weld,x,.109,.929,.088,.073,.088);
    cup.rotation.x=Math.PI/2;
    const lens=cylinder(frame,lamp,x,.109,.969,.068,.013,.068);
    lens.rotation.x=Math.PI/2;
  }
  // Spare float / rescue board sits cross-braced above the engine, with tie-down straps.
  oval(frame,stripe,.045,.242,-.651,.388,.067,.203);
  for(const x of [-.17,.235]) block(frame,seat,x,.285,-.65,.041,.022,.334);
  const mast=group(frame,.446,.14,-.82);
  tube(mast,alloy,[0,0,0],[0,1.06,-.066],.009);
  const pennant=new T.Shape();
  pennant.moveTo(0,0);pennant.lineTo(.32,-.055);pennant.lineTo(0,-.131);pennant.closePath();
  const flag=part(mast,new T.ShapeGeometry(pennant),new T.MeshStandardMaterial({color:'#e66a38',side:2}),0,1.05,-.066,1,1,1);
  flag.rotation.y=1.16;
  const lamps=[-.335,.335].map(x=>block(frame,tail,x,.101,-.954,.109,.054,.022));
  const wheels=drive.mounts.map(mount=>{
    const pivot=group(frame), spin=group(pivot);
    const side=Math.sign(mount.x);
    const radius=drive.wheelRadius;
    // The raised mudguard is fixed to the chassis; the wheel moves independently beneath it.
    const profile=new T.Shape(),angles=[.36,.78,1.18,1.57,1.96,2.36,2.78];
    for(const [i,angle] of angles.entries()){
      const z=mount.z+Math.cos(angle)*.377,y=-.135+Math.sin(angle)*.335;
      if(i===0) profile.moveTo(z,y);else profile.lineTo(z,y);
    }
    for(const angle of [...angles].reverse()) profile.lineTo(mount.z+Math.cos(angle)*.362,-.16+Math.sin(angle)*.324);
    profile.closePath();
    const guard=part(frame,new T.ExtrudeGeometry(profile,{depth:.212,bevelEnabled:false}),
      enamel,mount.x+.106,0,0,1,1,1);
    guard.rotation.y=-Math.PI/2;
    for (const [material,x,r,w] of [[tire,0,radius,.207],[alloy,side*.104,radius*.58,.031],
        [enamel,side*.127,radius*.37,.016]]) {
      cylinder(spin,material,x,0,0,r,w,r).rotation.z=Math.PI/2;
    }
    for(let i=0;i<14;i++){
      const a=i*Math.PI/7;
      const lug=block(spin,tread,0,Math.cos(a)*(radius-.004),Math.sin(a)*(radius-.004),.21,.026,.066);
      lug.rotation.x=a;
      lug.rotateY((i%2?1:-1)*.18);
    }
    const outer=mount.x-side*.05;
    const upper=tube(frame,alloy,[side*.351,-.105,mount.z],[outer,-.19,mount.z],.016);
    const lower=tube(frame,weld,[side*.31,-.17,mount.z],[outer,-.21,mount.z],.024);
    const spring=tube(frame,enamel,[side*.362,.029,mount.z],[outer,-.17,mount.z],.036);
    return {pivot,spin,mount,links:[upper,lower,spring],outer};
  });
  // Keep the moving springs and brake lamps separate from the fixed runs of tubing.
  const suspension=group(frame);
  for (const wheel of wheels) for(const link of wheel.links) suspension.add(link);
  for(const wheel of wheels) batch(wheel.spin);
  const body=group(frame);
  for (const piece of [...frame.children]) {
    if (piece.isMesh && !lamps.includes(piece)) body.add(piece);
  }
  batch(body);
  const tracks=makeIslandTireTracks(T,scene,drive);
  const shadowRoot=group(scene);
  const shadow=islandContactShadow(T,shadowRoot,.78,1.15);
  const loose=drive.props.map(({shape})=>{
    const root=group(scene),color=paint(shape.color||'#c98d4c');
    if (shape.barrel) {
      cylinder(root,color,0,0,0,shape.w/2,shape.h,shape.d/2);
      for(const s of [-1,1]) cylinder(root,alloy,0,s*shape.h*.30,0,shape.w*.51,.034,shape.d*.51);
    } else {
      block(root,color,0,0,0,shape.w,shape.h,shape.d);
      for(const s of [-1,1]) block(root,stripe,s*shape.w*.28,.003,0,.034,shape.h+.012,shape.d+.012);
    }
    return root;
  });
  const axis=new T.Vector3(),up=new T.Vector3(0,1,0);
  function render({parked=true,brake=false}={}) {
    const p=drive.pose;
    frame.position.set(p.x,p.y,p.z);
    frame.quaternion.set(p.q.x,p.q.y,p.q.z,p.q.w);
    shadowRoot.position.set(p.x,p.groundY,p.z);
    shadowRoot.rotation.y=p.yaw;
    shadow.mesh.material.opacity=Math.max(.11,1-Math.max(0,p.y-p.groundY-.52)*.21);
    shadow.follow(p,drive.heightAt,p.groundY);
    pilot.root.visible=!parked;
    pilot.head.rotation.y=p.steering*.45;
    mast.rotation.x=Math.min(.25,p.speed*.014);
    flag.rotation.y=1.16+p.steering*.27;
    for(const lamp of lamps) lamp.material=brake?brakeLight:tail;
    for(const [i,w] of wheels.entries()) {
      const suspensionY=w.mount.y-(drive.wheels.wheelSuspensionLength(i) ?? .2);
      w.pivot.position.set(w.mount.x,suspensionY,w.mount.z);
      w.pivot.rotation.y=drive.wheels.wheelSteering(i) || 0;
      w.spin.rotation.x=-(drive.wheels.wheelRotation(i) || 0);
      for(const [j,link] of w.links.entries()) {
        const x0=Math.sign(w.outer)*[.351,.31,.362][j];
        const y0=[-.105,-.17,.029][j];
        axis.set(w.outer-x0,suspensionY-y0,0);
        link.position.set((x0+w.outer)/2,(y0+suspensionY)/2,w.mount.z);
        link.scale.y=axis.length();
        link.quaternion.setFromUnitVectors(up,axis.normalize());
      }
    }
    for(const [i,{body}] of drive.props.entries()){
      loose[i].position.copy(body.translation());
      const q=body.rotation();
      loose[i].quaternion.set(q.x,q.y,q.z,q.w);
    }
    tracks.update(!parked && p.grounded && p.speed>2.2 && (brake || p.skid>.34));
  }
  return {render,root:frame};
}

// Two rear contact patches lay ink on the physical ground while the tyres are sliding.
// A fixed-size ring keeps a lap's worth of marks without allocating new scene objects.
function makeIslandTireTracks(T,scene,drive) {
  const capacity=280;
  const positions=new Float32Array(capacity*18);
  const shape=new T.BufferGeometry();
  const buffer=new T.BufferAttribute(positions,3);
  buffer.setUsage(T.DynamicDrawUsage);
  shape.setAttribute('position',buffer);
  shape.setDrawRange(0,0);
  const mesh=new T.Mesh(shape,new T.MeshBasicMaterial({color:'#463c37',transparent:true,
    opacity:.34,depthWrite:false,side:2,polygonOffset:true,polygonOffsetFactor:-2}));
  scene.add(mesh);
  mesh.frustumCulled=false;
  let prior=null, slot=0, count=0;
  function update(sliding) {
    if(!sliding){prior=null;return;}
    const hits=[2,3].map(i=>drive.wheels.wheelIsInContact(i) && drive.wheels.wheelContactPoint(i));
    if(!hits[0] || !hits[1]) {prior=null;return;}
    const current=hits.map(p=>({x:p.x,y:p.y+.053,z:p.z}));
    if(prior){
      const dx=current[0].x-prior[0].x,dz=current[0].z-prior[0].z;
      const distance=Math.hypot(dx,dz);
      if(distance<.11) return;
      if(distance<2.8){
        const ox=dz/distance*.042,oz=-dx/distance*.042;
        for(let i=0;i<2;i++){
          const a=prior[i],b=current[i];
          positions.set([a.x-ox,a.y,a.z-oz,a.x+ox,a.y,a.z+oz,b.x-ox,b.y,b.z-oz,
            a.x+ox,a.y,a.z+oz,b.x+ox,b.y,b.z+oz,b.x-ox,b.y,b.z-oz],slot*18);
          slot=(slot+1)%capacity;
        }
        count=Math.min(capacity,count+2);
        shape.setDrawRange(0,count*6);
        buffer.needsUpdate=true;
      }
    }
    prior=current;
  }
  return {update};
}
