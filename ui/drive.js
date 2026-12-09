// The renderer uses these same dimensions for the boards and the three raised joints.
const harborPierDeck = {
  startX:-2.59, spacing:.202, boardWidth:.194, count:34, z:-13.075, depth:4.28,
  height:.041, jointRise:.047, joints:[6,16,26],
  boardX(index) { return this.startX-index*this.spacing; }
};

function createNightDrive(R, map) {
  const world = new R.World({x: 0, y: -9.81, z: 0});
  world.numSolverIterations = 6;
  const zero = {x: 0, y: 0, z: 0};
  const wheelRadius = .226;
  const travel = .18;
  const clearance = .50;
  const yawRotation = yaw => ({x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2)});
  function fixed(x, y, z, w, h, d, rotation) {
    const desc = R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x,y,z)
      .setFriction(.82).setRestitution(.17);
    if (rotation) desc.setRotation(rotation);
    world.createCollider(desc);
  }
  fixed(0,-.12,-17,62,.24,66);
  for (const {axis, edge, start, end, outward} of map.edges) {
    const middle = (start + end) / 2;
    const length = end - start + .15;
    const border = edge + outward * .11;
    if (axis === 'x') fixed(border,1.13,middle,.22,2.26,length);
    else fixed(middle,1.13,border,length,2.26,.22);
  }
  for (const o of map.obstacles) {
    fixed((o.x1+o.x2)/2,.55,(o.z1+o.z2)/2,o.x2-o.x1,1.10,o.z2-o.z1);
  }
  const bump = map.bump;
  fixed(bump.x,bump.h / 2,bump.z,bump.w,bump.h,bump.d);
  const deck = harborPierDeck;
  const span = (deck.count-1)*deck.spacing;
  fixed(deck.startX-span/2,deck.height/2,deck.z,span+deck.boardWidth,deck.height,deck.depth);
  for (const joint of deck.joints) {
    fixed(deck.boardX(joint),deck.height+deck.jointRise/2,deck.z,deck.boardWidth,deck.jointRise,deck.depth);
  }
  for (const ramp of map.ramps) {
    const pitch = -Math.atan2(ramp.rise, ramp.d);
    const [s,c] = [Math.sin(pitch/2), Math.cos(pitch/2)];
    const [sy,cy] = [Math.sin(ramp.yaw/2), Math.cos(ramp.yaw/2)];
    fixed(ramp.x,Math.abs(ramp.rise)/2-.035,ramp.z,ramp.w,.075,Math.hypot(ramp.d,ramp.rise),
      {x:cy*s,y:sy*c,z:-sy*s,w:cy*c});
  }
  fixed(12.445,.125,-10.66,.28,.31,1.64);

  const truck = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(map.parking.x,clearance,map.parking.z)
    .setRotation(yawRotation(map.parking.yaw)).setLinearDamping(.27).setAngularDamping(1.57)
    .setCcdEnabled(true).setCanSleep(false));
  world.createCollider(R.ColliderDesc.cuboid(.47,.205,.83).setTranslation(0,-.027,0)
    .setMass(52).setFriction(.57).setRestitution(.22),truck);
  world.createCollider(R.ColliderDesc.cuboid(.355,.18,.365).setTranslation(0,.30,-.08)
    .setMass(3.1).setFriction(.64).setRestitution(.17),truck);
  const wheels = world.createVehicleController(truck);
  wheels.indexUpAxis = 1;
  wheels.setIndexForwardAxis = 2;
  const mounts = [
    {x: -.455, y: -.055, z: .56}, {x: .455, y: -.055, z: .56},
    {x: -.455, y: -.055, z: -.56}, {x: .455, y: -.055, z: -.56}
  ];
  for (const [i, mount] of mounts.entries()) {
    wheels.addWheel(mount,{x:0,y:-1,z:0},{x:-1,y:0,z:0},travel,wheelRadius);
    wheels.setWheelSuspensionStiffness(i,34);
    wheels.setWheelMaxSuspensionTravel(i,.12);
    wheels.setWheelSuspensionCompression(i,4.4);
    wheels.setWheelSuspensionRelaxation(i,4.1);
    wheels.setWheelMaxSuspensionForce(i,4200);
    wheels.setWheelFrictionSlip(i,2.55);
    wheels.setWheelSideFrictionStiffness(i, i < 2 ? 1.34 : 1.25);
  }
  const props = map.props.map(shape => {
    const spawn = {x: shape.x,y: shape.y ?? shape.h/2+.014,z: shape.z};
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(spawn.x,spawn.y,spawn.z)
      .setLinearDamping(.18).setAngularDamping(.37).setCcdEnabled(true));
    const collider = shape.barrel ? R.ColliderDesc.cylinder(shape.h/2,shape.w/2) :
      R.ColliderDesc.cuboid(shape.w/2,shape.h/2,shape.d/2);
    world.createCollider(collider.setMass(shape.barrel ? 8 : 4.6).setFriction(.68).setRestitution(.30),body);
    return {body, spawn, shape};
  });

  const pose = {x: 0,y: 0,z: 0,yaw: 0,speed: 0,forward: 0,steering: 0,impact: 0,skid: 0,grounded: false};
  let jumping = 0;
  let steering = 0;
  let upsideDown = 0;
  let checkpoint = map.parking;

  function capture() {
    const at = truck.translation();
    const q = truck.rotation();
    const v = truck.linvel();
    const frontX = 2 * (q.x*q.z + q.w*q.y);
    const frontZ = 1 - 2 * (q.x*q.x + q.y*q.y);
    const upY = 1 - 2 * (q.x*q.x + q.z*q.z);
    Object.assign(pose, {
      x:at.x,y:at.y,z:at.z,yaw:Math.atan2(frontX,frontZ),
      vx:v.x,vz:v.z,q,upY,speed:Math.hypot(v.x,v.z),forward:v.x*frontX+v.z*frontZ,
      side:v.x*frontZ-v.z*frontX,steering
    });
  }

  function place(x,z,yaw) {
    truck.setTranslation({x,y:clearance,z},true);
    truck.setRotation(yawRotation(yaw),true);
    truck.setLinvel(zero,true);
    truck.setAngvel(zero,true);
    truck.resetForces(true);
    truck.resetTorques(true);
    steering = upsideDown = jumping = 0;
    pose.impact = pose.skid = 0;
    capture();
  }

  function reset() {
    checkpoint = map.parking;
    place(checkpoint.x, checkpoint.z, checkpoint.yaw);
    for (const {body,spawn} of props) {
      body.setTranslation(spawn,true);
      body.setRotation(yawRotation(0),true);
      body.setLinvel(zero,true);
      body.setAngvel(zero,true);
    }
  }

  function clearForFoot(x,z,fromX,fromZ) {
    let clear=true;
    for(const {body,shape} of props) {
      const at=body.translation();
      if(at.y-shape.h*.5>.93) continue;
      const dx=at.x-x;
      const dz=at.z-z;
      const distance=Math.hypot(dx,dz);
      const radius=(shape.barrel ? shape.w : Math.hypot(shape.w,shape.d))*.5+.15;
      if(distance>=radius) continue;
      // Allow the visitor to back away when a crate has rolled into their footprint.
      if(distance>Math.hypot(at.x-fromX,at.z-fromZ)+.001) continue;
      clear=false;
      if(distance>.025 && Math.hypot(x-fromX,z-fromZ)>.001) {
        body.applyImpulse({x:dx/distance*.165,y:0,z:dz/distance*.165},true);
      }
    }
    return clear;
  }

  function step(dt, {throttle = 0, steer = 0, brake = false, boost = false, hop = false, parked = false} = {}) {
    world.timestep = dt;
    const contacts = mounts.filter((_,i) => wheels.wheelIsInContact(i)).length;
    const maxSpeed = throttle < 0 ? 3.35 : boost ? 9.35 : 6.65;
    const opposite = throttle * pose.forward < -.59;
    const speedLimit = Math.max(0, Math.min(1, (maxSpeed - pose.speed) / .88));
    const angle = (-steer * .64) / (1 + pose.speed * .112);
    steering += (angle - steering) * -Math.expm1(-dt * (steer ? 10 : 15));
    const power = throttle * (throttle < 0 ? 122 : boost ? 222 : 145) * speedLimit;
    const handBrake = brake && (pose.speed > .85 && Math.abs(steer) > .2);
    for (let i = 0; i < mounts.length; i++) {
      wheels.setWheelSteering(i, i < 2 ? steering : 0);
      wheels.setWheelEngineForce(i, opposite || brake ? 0 : power * (i < 2 ? .88 : 1));
      wheels.setWheelBrake(i, parked ? 1.8 : opposite ? 2.25 :
        brake ? (handBrake ? (i < 2 ? 1.03 : 3.15) : 2.60) : throttle ? 0 : .52);
      wheels.setWheelFrictionSlip(i, handBrake && i >= 2 ? 1.08 : 2.55);
      wheels.setWheelSideFrictionStiffness(i, handBrake && i >= 2 ? .57 : i < 2 ? 1.34 : 1.25);
    }
    jumping = Math.max(0, jumping - dt);
    if (hop && !jumping && contacts >= 2 && pose.upY > .55) {
      truck.applyImpulse({x:0,y:170,z:0},true);
      jumping = .68;
    }
    const oldVx = pose.vx;
    const oldVz = pose.vz;
    // Only road and ramps act as wheel surfaces. Props still collide with the chassis.
    wheels.updateVehicle(dt, R.QueryFilterFlags.EXCLUDE_DYNAMIC);
    world.step();
    capture();
    pose.grounded = contacts >= 2;
    const jolt = Math.hypot(pose.vx - oldVx,pose.vz - oldVz);
    pose.impact = Math.max(0, pose.impact - 1.8 * dt, (jolt - .56) * .62);
    pose.skid = contacts ? Math.min(1, Math.max(0,(Math.abs(pose.side) - .37) * .46)) : 0;
    upsideDown = pose.upY < .33 ? upsideDown + dt : 0;
    if (pose.upY > .94 && pose.grounded && pose.speed < 4.8 && map.canStand(pose.x,pose.z,1.02)) {
      checkpoint = {x:pose.x,z:pose.z,yaw:pose.yaw};
    }
    if (upsideDown > 1.8 || pose.y < -.8 || !map.canStand(pose.x, pose.z) && pose.y > 2) {
      place(checkpoint.x, checkpoint.z, checkpoint.yaw);
    }
  }

  reset();
  // Let the static suspension settle before the parked car appears in the opening.
  for (let i = 0; i < 85; i++) step(1/120, {parked:true});
  return {world, wheels, mounts, props, pose, step, place, reset, clearForFoot};
}
