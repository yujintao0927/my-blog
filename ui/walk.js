/* Ground coordinates are shared with the street model. */
function createStreetWalk(map = createNightMap()) {
  const startX = .03;
  const startZ = 4.70;
  const stride = .73;
  const pace = 1.35;
  const sprintPace = 2.35;
  const stops = [
    {x: -2.46, z: 1.70, y: 3.15, near: 2.33, pitch: .55},
    {x: 2.09, z: 2.48, y: 1.64, near: 1.59, pitch: .30},
    {x: -2.60, z: -3.92, y: 4.53, near: 2.40, pitch: .55}
  ];
  const pose = {};
  let vx, vz, attention, dwell, held;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const damp = (from, to, rate, dt) => from + (to - from) * -Math.expm1(-rate * dt);
  const angle = delta => Math.atan2(Math.sin(delta), Math.cos(delta));

  function reset() {
    Object.assign(pose, {
      x: startX, z: startZ, yaw: .08, speed: 0, distance: 0, gait: 0,
      headYaw: 0, headPitch: 0, stride
    });
    vx = vz = dwell = held = 0;
    attention = null;
  }

  function place(x, z, yaw) {
    reset();
    Object.assign(pose, {x, z, yaw});
  }

  function notice(dt, walking) {
    let target = null;
    let turn = 0;
    let pitch = 0;
    if (!walking && pose.speed < .24) {
      for (const stop of stops) {
        const dx = stop.x - pose.x;
        const dz = stop.z - pose.z;
        const distance = Math.hypot(dx, dz);
        const facing = angle(Math.atan2(-dx, -dz) - pose.yaw);
        if (distance > stop.near || Math.abs(facing) > .99) continue;
        target = stop;
        turn = clamp(facing, -.60, .60);
        pitch = clamp(Math.atan2(stop.y - 1.15, distance) * .72, 0, stop.pitch);
        break;
      }
    }
    if (attention !== target) {
      dwell = held = 0;
      attention = target;
    }
    if (target) dwell += dt;
    if (dwell < .34 || held > 2.35) {
      turn = 0;
      pitch = 0;
    } else {
      held += dt;
    }
    const rate = pitch ? 4.8 : 6.5;
    pose.headYaw = damp(pose.headYaw, turn, rate, dt);
    pose.headPitch = damp(pose.headPitch, pitch, rate, dt);
  }

  function update(xInput, zInput, dt, freeOfCar = () => true, sprinting = false) {
    const input = Math.hypot(xInput, zInput);
    const scale = (sprinting ? sprintPace : pace) / Math.max(1, input);
    const response = input ? 9.5 : 13;
    vx = damp(vx, xInput * scale, response, dt);
    vz = damp(vz, zInput * scale, response, dt);
    if (!input && Math.hypot(vx, vz) < .012) vx = vz = 0;

    const nextX = pose.x + vx * dt;
    const nextZ = pose.z + vz * dt;
    const x = map.canStand(nextX, pose.z, .22) && freeOfCar(nextX, pose.z) ? nextX : pose.x;
    const z = map.canStand(x, nextZ, .22) && freeOfCar(x, nextZ) ? nextZ : pose.z;
    const travel = Math.hypot(x - pose.x, z - pose.z);
    pose.x = x;
    pose.z = z;
    pose.speed = travel / dt;
    pose.distance += travel;
    pose.gait = damp(pose.gait, clamp(pose.speed / .98, 0, 1), 12.5, dt);
    if (input) {
      const heading = Math.atan2(-xInput, -zInput);
      pose.yaw += clamp(angle(heading - pose.yaw) * 11, -9, 9) * dt;
    }

    notice(dt, input > 0);
  }

  function footPose(leg, distance = pose.distance) {
    const phase = ((distance / stride + leg * .5) % 1 + 1) % 1;
    const stance = .61;
    const extent = stance * stride * .5;
    if (phase < stance) return { z: phase * stride - extent, lift: 0 };
    const swing = (phase - stance) / (1 - stance);
    const curve = swing ** 2 * (3 - 2 * swing);
    return {z: extent * (1 - 2 * curve), lift: .117 * Math.sin(Math.PI * swing) ** 1.65};
  }

  reset();
  return {pose, update, reset, place, footPose};
}
