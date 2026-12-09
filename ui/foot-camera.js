function createFootCamera() {
  let yaw = 0;
  let heldYaw = null;
  let travelYaw = null;
  let pendingYaw = null;
  let turnTime = 0;

  function streetYaw({x,z}) {
    // Hold a common bearing down the main street. Open the view into each wing
    // only after the visitor has crossed the mouth of the side street.
    const mainJunction = z > -18.55 && z < -8.15;
    const outerCourt = z > -39.98 && z < -21.85;
    const amount = mainJunction ? Math.max(0, Math.min(1, (Math.abs(x) - 2.15) / 4.35)) :
      outerCourt ? Math.max(0, Math.min(1, (Math.abs(x) - 13.4) / 4.05)) : 0;
    const turn = amount * amount * (3 - 2 * amount);
    return -Math.sign(x) * turn * 1.27;
  }

  function update(pose, dt, move) {
    const heading = move && (move.x || move.z) && pose.speed > .18 ? Math.atan2(-move.x, -move.z) : null;
    if (heading !== pendingYaw) {
      pendingYaw = heading;
      turnTime = 0;
    }
    if (heading !== null && turnTime < .16) {
      turnTime += dt;
      if (turnTime >= .16) travelYaw = heading;
    }

    const delta = (travelYaw ?? streetYaw(pose)) - yaw;
    const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
    yaw += turn * -Math.expm1(-7 * dt);
  }

  function frame({x,z}, portrait) {
    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    const arm = 5.55 + portrait * .81;
    const lead = 1.19 + portrait * .30;
    const side = Math.min(1, Math.abs(x) / 4.65);
    const centerX = x * (.70 + side * .30);
    return {
      eye: {x: centerX - forwardX * arm, y: 3.72 + portrait * .47, z: z - forwardZ * arm},
      focus: {x: centerX + forwardX * lead, y: .73, z: z + forwardZ * lead},
      fov: 53 + portrait * 8
    };
  }

  function input(x,z,viewYaw = yaw) {
    if (x === 0 && z === 0) return {x,z};
    if (heldYaw === null) heldYaw = viewYaw;
    const cos = Math.cos(heldYaw);
    const sin = Math.sin(heldYaw);
    return {x: x * cos + z * sin, z: z * cos - x * sin};
  }

  function release() {
    heldYaw = pendingYaw = null;
    turnTime = 0;
  }
  function reset(pose) {
    yaw = pose ? streetYaw(pose) : 0;
    travelYaw = null;
    release();
  }

  return {update,frame,input,release,reset,get yaw() { return yaw; }};
}
