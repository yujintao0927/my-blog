function createNightDrive(R,map) {
  const world=new R.World({x:0,y:-12.8,z:0});
  world.numSolverIterations=7;
  const zero={x:0,y:0,z:0};
  const wheelRadius=.267, rest=.215, clearance=.54;
  const yawQuaternion=yaw=>({x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)});
  const {vertices,indices}=map.terrain;
  world.createCollider(R.ColliderDesc.trimesh(vertices,indices).setFriction(.85));
  function solid(x,y,z,w,h,d,rotation) {
    world.createCollider(R.ColliderDesc.cuboid(w/2,h/2,d/2).setTranslation(x,y,z)
      .setRotation(rotation).setFriction(.86).setRestitution(.06));
  }
  for(const a of map.walls) solid(a.x,a.y,a.z,a.w,a.h,a.d,yawQuaternion(a.yaw||0));
  for(const a of [...map.decks,...map.ramps]) {
    const yaw=a.yaw||0, pitch=a.pitch||0,half=a.h/2;
    const sy=Math.sin(yaw/2), cy=Math.cos(yaw/2), sx=Math.sin(-pitch/2), cx=Math.cos(-pitch/2);
    // Rotate the sloped slab about its top face, retaining the plan length and the wheel surface.
    solid(a.x+Math.sin(yaw)*Math.sin(pitch)*half,a.y-Math.cos(pitch)*half,
      a.z+Math.cos(yaw)*Math.sin(pitch)*half,a.w,a.h,a.d/Math.cos(pitch),
      {x:cy*sx,y:sy*cx,z:-sy*sx,w:cy*cx});
  }
  const start=map.parking;
  const chassis=world.createRigidBody(R.RigidBodyDesc.dynamic()
    .setTranslation(start.x,map.heightAt(start.x,start.z)+clearance,start.z)
    .setRotation(yawQuaternion(start.yaw)).setCcdEnabled(true).setCanSleep(false)
    .setLinearDamping(.16).setAngularDamping(1.48));
  world.createCollider(R.ColliderDesc.cuboid(.474,.13,.91).setTranslation(0,-.104,-.009)
    .setMass(70).setFriction(.52).setRestitution(.09),chassis);
  world.createCollider(R.ColliderDesc.cuboid(.414,.29,.32).setTranslation(0,.31,-.11)
    .setMass(2.8).setFriction(.55).setRestitution(.04),chassis);
  const wheels=world.createVehicleController(chassis);
  wheels.indexUpAxis=1;
  wheels.setIndexForwardAxis=2;
  const mounts=[{x:-.535,y:-.04,z:.657},{x:.535,y:-.04,z:.657},
    {x:-.535,y:-.04,z:-.638},{x:.535,y:-.04,z:-.638}];
  for(const [i,mount] of mounts.entries()) {
    wheels.addWheel(mount,{x:0,y:-1,z:0},{x:-1,y:0,z:0},rest,wheelRadius);
    wheels.setWheelSuspensionStiffness(i,43);
    wheels.setWheelMaxSuspensionTravel(i,.21);
    wheels.setWheelSuspensionCompression(i,4.8);
    wheels.setWheelSuspensionRelaxation(i,4.1);
    wheels.setWheelMaxSuspensionForce(i,5500);
    wheels.setWheelFrictionSlip(i,3.15);
    wheels.setWheelSideFrictionStiffness(i,i<2?1.33:1.28);
  }
  const props=map.props.map(shape=>{
    const spawn={x:shape.x,y:shape.y??map.heightAt(shape.x,shape.z)+shape.h/2+.01,z:shape.z};
    const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(spawn.x,spawn.y,spawn.z)
      .setLinearDamping(.23).setAngularDamping(.46).setCcdEnabled(true));
    const desc=shape.barrel ? R.ColliderDesc.cylinder(shape.h/2,shape.w/2) :
      R.ColliderDesc.cuboid(shape.w/2,shape.h/2,shape.d/2);
    world.createCollider(desc.setMass(shape.barrel?8:5.2).setFriction(.62),body);
    return {body,spawn,shape};
  });
  const pose={};
  let steering=0,upsideDown=0,checkpointAge=0,parkAge=0,locked=false;
  let checkpoint=start;
  function capture() {
    const at=chassis.translation(), q=chassis.rotation(), v=chassis.linvel();
    const frontX=2*(q.x*q.z+q.y*q.w);
    const frontZ=1-2*(q.x*q.x+q.y*q.y);
    Object.assign(pose,{x:at.x,y:at.y,z:at.z,q,vx:v.x,vz:v.z,vy:v.y,
      groundY:map.heightAt(at.x,at.z),yaw:Math.atan2(frontX,frontZ),upY:1-2*(q.x*q.x+q.z*q.z),
      speed:Math.hypot(v.x,v.z),forward:v.x*frontX+v.z*frontZ,side:v.x*frontZ-v.z*frontX,steering});
  }
  function place(x,z,yaw) {
    chassis.lockTranslations(false,true);
    chassis.lockRotations(false,true);
    locked=false;parkAge=0;
    chassis.setTranslation({x,y:map.heightAt(x,z)+clearance,z},true);
    chassis.setRotation(yawQuaternion(yaw),true);
    chassis.setLinvel(zero,true);
    chassis.setAngvel(zero,true);
    chassis.resetForces(true);
    chassis.resetTorques(true);
    steering=upsideDown=0;
    Object.assign(pose,{impact:0,skid:0,grounded:false});
    capture();
  }
  function recover() {
    place(checkpoint.x,checkpoint.z,checkpoint.yaw);
    checkpointAge=0;
  }
  function reset() {
    checkpoint=start;
    recover();
    for(const {body,spawn} of props) {
      body.setTranslation(spawn,true);
      body.setRotation(yawQuaternion(0),true);
      body.setLinvel(zero,true);
      body.setAngvel(zero,true);
    }
  }
  function clearForFoot(x,z,fromX,fromZ) {
    const ground=map.heightAt(x,z);
    for(const {body,shape} of props) {
      const at=body.translation();
      if (at.y-shape.h/2>ground+1.15 || at.y+shape.h/2<ground) continue;
      const dx=at.x-x,dz=at.z-z,distance=Math.hypot(dx,dz);
      const radius=(shape.barrel?shape.w:Math.hypot(shape.w,shape.d))*.5+.18;
      if (distance>=radius || distance>Math.hypot(at.x-fromX,at.z-fromZ)+.001) continue;
      if (distance>.025 && Math.hypot(x-fromX,z-fromZ)>.001) {
        body.applyImpulse({x:dx/distance*.17,y:0,z:dz/distance*.17},true);
      }
      return false;
    }
    return true;
  }
  function step(dt,{throttle=0,steer=0,brake=false,boost=false,parked=false}={}) {
    world.timestep=dt;
    if (!parked && locked) {
      chassis.lockTranslations(false,true);
      chassis.lockRotations(false,true);
      locked=false;
    }
    const limit=throttle<0?5.4:boost?21:13.8;
    const effort=Math.min(1,Math.max(0,(limit-pose.speed)/1.65));
    const counter=throttle*pose.forward<-.62;
    const drift=brake && Math.abs(steer)>.22 && pose.speed>3;
    // Reduce steering lock with speed; rear-wheel braking loosens the tail on purpose.
    const lock=(drift?.89:.76)/(1+pose.speed*.088);
    steering+=(-steer*lock-steering)*-Math.expm1(-dt*(steer?8.3:12.0));
    const power=throttle*(throttle<0?190:boost?392:278)*effort;
    for(let i=0;i<4;i++) {
      wheels.setWheelSteering(i,i<2?steering:0);
      wheels.setWheelEngineForce(i,counter||brake||parked?0:power*(i<2?.84:1));
      wheels.setWheelBrake(i,parked?8.0:counter?3.1:brake?(drift&&i<2?.62:3.8):throttle?0:.26);
      wheels.setWheelFrictionSlip(i,drift&&i>=2?1.20:3.15);
      wheels.setWheelSideFrictionStiffness(i,drift&&i>=2?.56:i<2?1.33:1.28);
    }
    const vx=pose.vx, vz=pose.vz, vy=pose.vy;
    wheels.updateVehicle(dt,R.QueryFilterFlags.EXCLUDE_DYNAMIC);
    world.step();
    capture();
    let contacts=0;
    for(let i=0;i<4;i++) if(wheels.wheelIsInContact(i)) contacts++;
    pose.grounded=contacts>=2;
    parkAge=parked && contacts===4 && pose.speed<.22 ? parkAge+dt : 0;
    if (parkAge>.35 && !locked) {
      chassis.setLinvel(zero,true);
      chassis.setAngvel(zero,true);
      chassis.lockTranslations(true,true);
      chassis.lockRotations(true,true);
      locked=true;
    }
    const jolt=Math.hypot(pose.vx-vx,pose.vz-vz,Math.max(0,pose.vy-vy)*.68);
    pose.impact=Math.max(0,pose.impact-2*dt,(jolt-.58)*.64);
    pose.skid=contacts ? Math.min(1,Math.max(0,(Math.abs(pose.side)-.48)*.42)) : 0;
    upsideDown=pose.upY<.32 ? upsideDown+dt : 0;
    checkpointAge+=dt;
    if(checkpointAge>.7 && contacts===4 && pose.upY>.87 && Math.abs(pose.vy)<2.4 &&
        map.canStand(pose.x,pose.z,1.45)) {
      checkpoint={x:pose.x,z:pose.z,yaw:pose.yaw};
      checkpointAge=0;
    }
    if(pose.y < (map.seaLevel??-1)-1.3 || upsideDown>2.6) recover();
  }
  reset();
  for(let i=0;i<80;i++) step(1/120,{parked:true});
  return {world,wheels,mounts,wheelRadius,props,pose,step,place,reset,recover,clearForFoot,heightAt:map.heightAt};
}
