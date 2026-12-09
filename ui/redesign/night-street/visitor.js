function buildVisitor(T, scene, walk) {
  const root = new T.Group();
  root.name = 'Night visitor';
  scene.add(root);
  const fabric = color => new T.MeshStandardMaterial({color, roughness: .88});
  const jacket = fabric('#737857');
  const seam = fabric('#535742');
  const lining = fabric('#c39340');
  const skin = fabric('#d7a182');
  const cheek = fabric('#bb8067');
  const hair = fabric('#3c2c20');
  const hairEdge = fabric('#513929');
  const eye = fabric('#302622');
  const fabricEye = fabric('#e1c9a4');
  const canvas = fabric('#c8b782');
  const canvasFlap = fabric('#e0c999');
  const strap = fabric('#93836c');
  const leather = fabric('#79513a');
  const trousers = fabric('#52473a');
  const rubber = fabric('#303e36');
  const sole = fabric('#495246');
  const box = new T.BoxGeometry(1, 1, 1);
  const round = new T.SphereGeometry(1, 16, 11);
  const limb = new T.CylinderGeometry(1, .88, 1, 8);
  const upright = new T.Vector3(0, 1, 0);
  const segmentDirection = new T.Vector3();

  function part(parent, geometry, material, x, y, z, sx, sy, sz) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    parent.add(mesh);
    return mesh;
  }

  const oval = (parent, material, x, y, z, w, h, d) => part(parent, round, material, x, y, z, w, h, d);
  const block = (parent, material, x, y, z, w, h, d) => part(parent, box, material, x, y, z, w, h, d);
  function pivot(parent, x, y, z) {
    const joint = new T.Group();
    joint.position.set(x, y, z);
    parent.add(joint);
    return joint;
  }

  const torso = pivot(root, 0, .57, 0);
  part(torso, new T.CylinderGeometry(.131, .174, .357, 8, 1), jacket, 0, .121, 0, 1.06, 1, .72);
  oval(torso, jacket, 0, .238, 0, .163, .107, .114);
  part(torso, new T.CylinderGeometry(.174, .175, .041, 8), seam, 0, -.049, 0, 1.06, 1, .73);
  block(torso, seam, .006, .103, -.100, .015, .255, .014);
  for (const height of [.065, .154, .229]) oval(torso, strap, .014, height, -.107, .010, .011, .008);
  oval(torso, lining, 0, .313, 0, .112, .050, .091);
  oval(torso, lining, .032, .290, -.069, .092, .035, .075).rotation.z=.25;
  const scarf=pivot(torso,.077,.303,-.096);
  oval(scarf,lining,.006,-.078,0,.040,.109,.026).rotation.z=-.10;
  block(scarf,lining,.022,-.172,.006,.052,.026,.027);

  const bag = pivot(torso, .147, .089, -.019);
  bag.rotation.y=-.64;
  oval(bag, canvas, .015, -.028, .032, .105, .103, .064);
  oval(bag, canvasFlap, .014, .010, .073, .099, .058, .027);
  oval(bag, leather, .014, -.015, .094, .013, .019, .010);
  for (const z of [-.103,.091]) {
    block(torso,strap,.005,.156,z,.027,.337,.026).rotation.z=.69;
  }
  block(torso,strap,-.089,.279,0,.036,.023,.20);

  const neck = pivot(torso, 0, .304, .003);
  neck.rotation.order = 'YXZ';
  oval(neck,hair,0,.159,.021,.163,.149,.148);
  oval(neck,skin,0,.107,-.076,.130,.128,.117);
  for(let i=0;i<14;i++){
    const angle=i*Math.PI/7;
    const lock=oval(neck,i%3===0?hairEdge:hair,Math.sin(angle)*.119,.182+.038*Math.cos(angle*2),
      .011+Math.cos(angle)*.117,.058,.081,.061);
    lock.rotation.set(Math.sin(angle)*.37,angle,Math.cos(angle)*.49);
  }
  oval(neck,hairEdge,-.052,.211,-.143,.053,.066,.045).rotation.z=-.49;
  oval(neck,hair,.030,.215,-.146,.063,.050,.040).rotation.z=-.39;
  for (const side of [-1, 1]) {
    oval(neck, skin, side * .115, .098, -.080, .025, .038, .027);
    oval(neck, fabricEye, side*.046, .129, -.182, .019, .023, .011);
    oval(neck, eye, side*.043, .128, -.191, .012, .016, .009);
    oval(neck, cheek, side * .073, .093, -.176, .018, .010, .008);
  }
  oval(neck, skin, 0, .106, -.199, .020, .024, .018);
  oval(neck, cheek, .002, .068, -.190, .022, .006, .006);

  const arms = [-1, 1].map(side => {
    const shoulder = pivot(torso, side * .129, .244, 0);
    part(shoulder, limb, jacket, side * .028, -.092, 0, .052, .184, .051).rotation.z = side * .22;
    const elbow = pivot(shoulder, side * .042, -.167, 0);
    part(elbow, limb, jacket, 0, -.061, 0, .045, .127, .048);
    part(elbow, limb, seam, 0, -.123, 0, .047, .030, .050);
    oval(elbow, skin, 0, -.151, -.004, .034, .037, .031);
    return {shoulder, elbow};
  });

  const legs = [-1, 1].map(side => {
    const x = side * .075;
    const thigh = part(root, limb, trousers, x, .38, 0, .060, .24, .062);
    const shin = part(root, limb, trousers, x, .16, 0, .048, .22, .046);
    const boot = pivot(root, x, .056, 0);
    oval(boot, rubber, 0, .020, -.035, .071, .061, .105);
    part(boot, limb, rubber, 0, .054, .005, .054, .095, .061);
    oval(boot, sole, 0, -.026, -.038, .065, .019, .105);
    return {x, side, thigh, shin, boot};
  });

  // A low, soft contact shadow catches the shoes even under the lane's diffuse light.
  const shadow = document.createElement('canvas');
  shadow.width = shadow.height = 64;
  const ctx = shadow.getContext('2d');
  const falloff = ctx.createRadialGradient(32, 32, 3, 32, 32, 31);
  falloff.addColorStop(0, 'rgba(5,9,12,0.65)');
  falloff.addColorStop(.44, 'rgba(5,9,12,0.40)');
  falloff.addColorStop(1, 'rgba(5,9,12,0)');
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, 64, 64);
  const patch = part(root, new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({
    map: new T.CanvasTexture(shadow), transparent: true, depthWrite: false, polygonOffset: true,
    polygonOffsetFactor: -1
  }), .00, .016, .018, .61, .53, 1);
  patch.rotation.x = -Math.PI / 2;

  function segment(mesh, x, y1, z1, y2, z2) {
    segmentDirection.set(0, y1 - y2, z1 - z2);
    mesh.scale.y = segmentDirection.length() + .039;
    mesh.quaternion.setFromUnitVectors(upright, segmentDirection.normalize());
    mesh.position.set(x, (y1 + y2) / 2, (z1 + z2) / 2);
  }

  function render(breath, motionScale) {
    const {pose} = walk;
    root.position.set(pose.x, .002, pose.z);
    root.rotation.y = pose.yaw;
    const phase = pose.distance / pose.stride * Math.PI * 2;
    const sway = Math.sin(phase);
    const gait = pose.gait;
    const breathe = Math.sin(breath * 2.1) * motionScale;
    const hip = .514 + gait * (-.031 + .016 * Math.cos(phase * 2));
    torso.position.y = .561 + hip - .514 + breathe * .004;
    torso.position.x = sway * gait * .023;
    torso.rotation.set(-gait * .096, sway * gait * .096 + pose.headYaw * .12, -sway * gait * .067);
    bag.rotation.x = gait * (.035 + Math.sin(2 * phase - .8) * .085);
    scarf.rotation.x = .16+gait*(.26+sway*.16)+breathe*.022;
    neck.rotation.set(pose.headPitch + gait * .017 * sway - torso.rotation.x * .6,
      pose.headYaw, -pose.headYaw * .08 + breathe * .007);
    for (const [i, leg] of legs.entries()) {
      const foot = walk.footPose(i);
      const ankleY = .055 + foot.lift * gait;
      const ankleZ = foot.z * gait + .028 * leg.side * (1 - gait);
      // Solve the knee in the leg plane with two rigid segments of equal length.
      const dy = ankleY - hip;
      const span = Math.hypot(dy, ankleZ);
      const bend = Math.sqrt(Math.max(.0001, .241 ** 2 - span ** 2 / 4));
      const kneeY = (hip + ankleY) / 2 - ankleZ / span * bend;
      const kneeZ = ankleZ / 2 + dy / span * bend;
      segment(leg.thigh, leg.x, hip, 0, kneeY, kneeZ);
      segment(leg.shin, leg.x, kneeY, kneeZ, ankleY, ankleZ);
      leg.boot.position.set(leg.x, ankleY, ankleZ);
      leg.boot.rotation.x = foot.lift * gait * (foot.z * 12 - .33);
      const {shoulder, elbow} = arms[i];
      shoulder.rotation.x = ankleZ * 2.35 * gait;
      elbow.rotation.x = .14 + gait * (.15 - ankleZ * .59);
    }
  }

  return {root, render};
}
