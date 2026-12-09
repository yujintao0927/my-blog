// The surveyor and the open patrol buggy use the same small, flat-painted parts.
function islandModeler(T) {
  const box=new T.BoxGeometry(1,1,1);
  const sphere=new T.SphereGeometry(1,14,10);
  const drum=new T.CylinderGeometry(1,1,1,16);
  const upright=new T.Vector3(0,1,0);
  function group(parent,x=0,y=0,z=0) {
    const part=new T.Group();
    part.position.set(x,y,z);
    parent.add(part);
    return part;
  }
  function paint(color,roughness=.72,metalness=0) {
    return new T.MeshStandardMaterial({color,roughness,metalness});
  }
  function part(parent,geometry,material,x,y,z,w,h,d) {
    const mesh=new T.Mesh(geometry,material);
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    mesh.castShadow=true;
    parent.add(mesh);
    return mesh;
  }
  const block=(parent,material,...size)=>part(parent,box,material,...size);
  const oval=(parent,material,...size)=>part(parent,sphere,material,...size);
  const cylinder=(parent,material,...size)=>part(parent,drum,material,...size);
  function tube(parent,material,a,b,r) {
    const axis=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    const mesh=cylinder(parent,material,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,axis.length(),r);
    mesh.quaternion.setFromUnitVectors(upright,axis.normalize());
    return mesh;
  }
  // Keep articulated joints independent. Fasten identical rigid pieces into a single draw.
  function batch(root) {
    root.traverse(node=>{
      if (!node.isGroup) return;
      const sets=new Map();
      for (const mesh of node.children) {
        if (!mesh.isMesh || mesh.isInstancedMesh || mesh.material.transparent) continue;
        const key=mesh.geometry.id+'/'+mesh.material.id;
        if (!sets.has(key)) sets.set(key,[]);
        sets.get(key).push(mesh);
      }
      for (const meshes of sets.values()) {
        if (meshes.length<2) continue;
        const combined=new T.InstancedMesh(meshes[0].geometry,meshes[0].material,meshes.length);
        meshes.forEach((mesh,i)=>{
          mesh.updateMatrix();
          combined.setMatrixAt(i,mesh.matrix);
          node.remove(mesh);
        });
        combined.castShadow=true;
        node.add(combined);
      }
    });
  }
  return {group,paint,part,block,oval,cylinder,tube,batch};
}

function makeIslandSurveyor(T,parent,seated=false) {
  const {group,paint,part,block,oval,cylinder,tube,batch}=islandModeler(T);
  const root=group(parent);
  root.name=seated?'Seated island surveyor':'Island surveyor';
  const teal=paint('#197d83'), aqua=paint('#67bdae'), navy=paint('#253f51');
  const oilskin=paint('#f3ac46'), cream=paint('#f8e6b7'), hair=paint('#462f2d');
  const skin=paint('#b97653'), blush=paint('#dc956b'), rubber=paint('#344750');
  const glass=paint('#17434d',.23,.2), chrome=paint('#98c2b8',.37,.18);
  const hips=group(root,0,.66,0);
  const chest=group(hips,0,.01,0);
  const taper=new T.CylinderGeometry(.19,.227,.40,10);
  part(chest,taper,teal,0,.215,0,1,1,.78);
  oval(chest,aqua,0,.39,.025,.225,.094,.145);
  oval(chest,navy,0,-.014,0,.216,.089,.149);
  for (const side of [-1,1]) {
    // Contrasting webbing on the front and back of a short buoyancy vest.
    const x=side*.110;
    for (const z of [-.131,.139]) {
      block(chest,oilskin,x,.22,z,.092,.321,.036).rotation.z=-side*.075;
      block(chest,cream,x,.276,z*1.13,.082,.044,.014).rotation.z=-side*.075;
    }
  }
  block(chest,navy,0,.138,-.158,.315,.052,.022);
  block(chest,chrome,.016,.139,-.174,.054,.038,.016);
  // Radio clipped high enough to read above the collar, with its aerial behind the shoulder.
  block(chest,navy,.145,.345,.126,.092,.145,.064);
  tube(chest,rubber,[.167,.404,.139],[.194,.55,.148],.008);
  for(let i=0;i<3;i++) block(chest,chrome,.143,.348-i*.020,.166,.048,.004,.004);
  const head=group(chest,0,.445,-.004);
  oval(head,skin,0,.142,-.008,.15,.18,.146);
  oval(head,hair,0,.191,.035,.157,.145,.143);
  for (const side of [-1,1]) {
    oval(head,skin,side*.142,.128,.001,.029,.044,.033);
    oval(head,blush,side*.076,.112,-.131,.032,.023,.012);
    oval(head,hair,side*.056,.158,-.14,.014,.019,.01);
  }
  oval(head,blush,0,.124,-.144,.032,.027,.024);
  // A ribbed ochre watch cap, rolled brim and wind goggles.
  oval(head,oilskin,0,.263,.009,.166,.14,.157);
  cylinder(head,oilskin,0,.237,.007,.166,.065,.154);
  for(let i=0;i<16;i++) {
    const angle=i*Math.PI/8;
    oval(head,cream,Math.sin(angle)*.161,.244,Math.cos(angle)*.151+.008,.004,.023,.005);
  }
  for(const side of [-1,1]) {
    oval(head,navy,side*.071,.239,-.141,.079,.051,.024);
    oval(head,glass,side*.071,.24,-.162,.057,.033,.012);
    oval(head,chrome,side*.071-.014,.252,-.173,.016,.005,.004).rotation.z=-.29;
  }
  block(head,navy,0,.24,-.15,.034,.027,.025);
  const arms=[],legs=[];
  for(const side of [-1,1]) {
    const arm=group(chest,side*.198,.364,.002);
    oval(arm,teal,side*.028,-.087,0,.082,.115,.081);
    cylinder(arm,aqua,side*.041,-.146,0,.073,.037,.076);
    const elbow=group(arm,side*.042,-.176,0);
    oval(elbow,skin,0,-.073,-.012,.051,.102,.053);
    oval(elbow,skin,0,-.161,-.013,.051,.056,.047);
    arms.push({arm,elbow});
    const leg=group(hips,side*.102,-.005,0);
    oval(leg,navy,0,-.136,0,.085,.167,.095);
    const knee=group(leg,0,-.285,0);
    oval(knee,navy,0,-.118,.007,.069,.143,.071);
    const boot=group(knee,0,-.246,-.005);
    oval(boot,rubber,0,-.046,-.032,.076,.080,.111);
    block(boot,oilskin,0,-.100,-.037,.145,.026,.192);
    legs.push({leg,knee,boot});
  }
  if (seated) {
    hips.position.y=.2;
    chest.rotation.x=.085;
    legs.forEach(({leg,knee,boot})=>{leg.rotation.x=1.20;knee.rotation.x=-1.37;boot.rotation.x=.17;});
    arms.forEach(({arm,elbow},i)=>{arm.rotation.x=.64;arm.rotation.z=(i?1:-1)*.14;elbow.rotation.x=.77;});
  }
  batch(root);
  function animate(pose,time,motionScale) {
    const phase=pose.distance/pose.stride*Math.PI*2;
    const gait=pose.gait;
    chest.rotation.set(.045*gait,-Math.sin(phase)*.095*gait,Math.cos(phase)*.043*gait);
    hips.position.y=.66+.018*Math.cos(phase*2)*gait+.003*Math.sin(time*1.7)*motionScale;
    head.rotation.set(pose.headPitch,pose.headYaw,-chest.rotation.z*.48);
    for(const [i,{arm,elbow}] of arms.entries()) {
      const wave=Math.sin(phase+i*Math.PI);
      arm.rotation.x=-wave*.55*gait;
      elbow.rotation.x=.17+(.22+.19*wave)*gait;
      const {leg,knee,boot}=legs[i];
      leg.rotation.x=wave*.66*gait;
      knee.rotation.x=-Math.max(0,Math.cos(phase+i*Math.PI))*.83*gait;
      boot.rotation.x=-(leg.rotation.x+knee.rotation.x)*.75;
    }
  }
  return {root,head,animate};
}

function buildVisitor(T,scene,walk) {
  const model=makeIslandSurveyor(T,scene);
  const contact=islandContactShadow(T,model.root,.34,.28);
  function render(time,motionScale) {
    const {pose}=walk;
    model.root.position.set(pose.x,pose.y,pose.z);
    model.root.rotation.y=pose.yaw;
    model.animate(pose,time,motionScale);
    contact.follow(pose,walk.heightAt,pose.y);
  }
  return {root:model.root,render};
}

// A soft elliptical contact patch follows the slope even when the sun is outside the shadow frustum.
// Vertices stay in the parent's horizontal frame so steep bridges and takeoffs read correctly.
function islandContactShadow(T,parent,width,length) {
  const local=[[0,0]],colors=[.03,.045,.05,.38],indices=[];
  const count=14;
  for(const [ring,opacity] of [[.62,.27],[1,0]]) {
    for(let i=0;i<count;i++) {
      const angle=2*Math.PI*i/count;
      local.push([width*ring*Math.cos(angle),length*ring*Math.sin(angle)]);
      colors.push(.03,.045,.05,opacity);
    }
  }
  for(let i=0;i<count;i++) {
    const a=1+i,b=1+(i+1)%count;
    indices.push(0,b,a,a,b,a+count,b,b+count,a+count);
  }
  const geometry=new T.BufferGeometry(),data=new Float32Array(local.length*3);
  const position=new T.BufferAttribute(data,3);
  position.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position',position);
  geometry.setAttribute('color',new T.BufferAttribute(new Float32Array(colors),4));
  geometry.setIndex(indices);
  const material=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:2,
    polygonOffset:true,polygonOffsetFactor:-2});
  const mesh=new T.Mesh(geometry,material);
  parent.add(mesh);
  mesh.frustumCulled=false;
  let lastX=Infinity,lastZ=Infinity,lastYaw=Infinity,lastY=Infinity;
  function follow(pose,heightAt,originY) {
    if(Math.hypot(pose.x-lastX,pose.z-lastZ)<.025 && Math.abs(pose.yaw-lastYaw)<.025 &&
      Math.abs(lastY-originY)<.015) return;
    lastX=pose.x;lastZ=pose.z;lastYaw=pose.yaw;lastY=originY;
    const c=Math.cos(pose.yaw),s=Math.sin(pose.yaw);
    for(let i=0;i<local.length;i++) {
      const [x,z]=local[i];
      const h=heightAt(pose.x+c*x+s*z,pose.z-s*x+c*z);
      position.setXYZ(i,x,Math.max(-.75,h-originY)+.052,z);
    }
    position.needsUpdate=true;
  }
  return {mesh,follow};
}
