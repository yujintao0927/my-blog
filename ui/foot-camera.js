function createFootCamera() {
  let yaw = 0;
  let heldYaw = null;
  let lookYaw = 0;
  let pitch = 0;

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

  function update(pose, dt) {
    const target = streetYaw(pose);
    yaw += (target - yaw) * -Math.expm1(-3.4 * dt);
  }

  function look(yawDelta, pitchDelta) {
    lookYaw = (lookYaw + yawDelta) % (2 * Math.PI);
    pitch = Math.max(-.34, Math.min(.56, pitch + pitchDelta));
    if (heldYaw !== null) heldYaw += yawDelta;
  }

  function frame({x,z}, portrait) {
    const forwardX = -Math.sin(yaw + lookYaw);
    const forwardZ = -Math.cos(yaw + lookYaw);
    const lead = 1.19 + portrait * .30;
    const focusY = .73;
    const reach = 5.55 + portrait * .81 + lead;
    const rise = 3.72 + portrait * .47 - focusY;
    const cos = Math.cos(pitch);
    const sin = Math.sin(pitch);
    const arm = reach * cos - rise * sin - lead;
    const eyeY = focusY + rise * cos + reach * sin;
    const side = Math.min(1, Math.abs(x) / 4.65);
    const centerX = x * (.70 + side * .30);
    return {
      eye: {x: centerX - forwardX * arm, y: eyeY, z: z - forwardZ * arm},
      focus: {x: centerX + forwardX * lead, y: focusY, z: z + forwardZ * lead},
      fov: 53 + portrait * 8
    };
  }

  function input(x,z) {
    if (x === 0 && z === 0) return {x,z};
    if (heldYaw === null) heldYaw = yaw + lookYaw;
    const cos = Math.cos(heldYaw);
    const sin = Math.sin(heldYaw);
    return {x: x * cos + z * sin, z: z * cos - x * sin};
  }

  function release() { heldYaw = null; }
  function reset(pose) {
    yaw = pose ? streetYaw(pose) : 0;
    lookYaw = pitch = 0;
    release();
  }

  return {update,look,frame,input,release,reset,get yaw() { return yaw + lookYaw; }};
}
