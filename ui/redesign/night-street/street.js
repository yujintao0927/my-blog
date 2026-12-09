/* The lane is built in metres. Local façades face +Z before being placed in the lane. */
function buildStreet(T, scene) {
  let seed = 2719;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const range = (a, b) => a + (b - a) * random();
  const pick = values => values[Math.floor(random() * values.length)];
  const paint = (color, roughness = 0.86) => new T.MeshStandardMaterial({ color, roughness });
  const ink = color => new T.MeshBasicMaterial({ color });
  const iron = paint('#2d3336', 0.54);
  const dark = paint('#21292a');
  const edge = paint('#657173');
  const wood = paint('#553725');
  const brass = paint('#9e6841', 0.45);
  const slate = paint('#3e4a4d');
  const plaster = paint('#777471');
  const ember = ink('#fcca81');
  const lampWhite = ink('#ffe0a6');
  const cube = new T.BoxGeometry(1, 1, 1);
  const cylinder = new T.CylinderGeometry(1, 1, 1, 10);
  const cylinderAxis = new T.Vector3(0, 1, 0);
  const tile = new T.PlaneGeometry(1, 1);
  const leaf = new T.IcosahedronGeometry(1, 0);
  const canvas = (width, height) => {
    const surface = document.createElement('canvas');
    surface.width = width;
    surface.height = height;
    return surface.getContext('2d');
  };
  function texture(ctx) {
    const map = new T.CanvasTexture(ctx.canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }
  function model(parent, geometry, material, x, y, z) {
    const object = new T.Mesh(geometry, material);
    object.position.set(x, y, z);
    parent.add(object);
    return object;
  }
  function block(parent, material, x, y, z, w, h, d) {
    const object = model(parent, cube, material, x, y, z);
    object.scale.set(w, h, d);
    return object;
  }
  function panel(parent, material, x, y, z, w, h) {
    const object = model(parent, tile, material, x, y, z);
    object.scale.set(w, h, 1);
    return object;
  }
  // Repeated books, masonry and foliage share a draw call within each part of the street.
  function instanceRepeats(root, moving = new Set()) {
    const buckets = new Map();
    root.updateWorldMatrix(true, true);
    const inverse = root.matrixWorld.clone().invert();
    function collect(object) {
      if (moving.has(object)) return;
      if (object.isMesh && !Array.isArray(object.material) && !object.material.transparent) {
        const key = object.geometry.id + '/' + object.material.id;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(object);
      }
      object.children.forEach(collect);
    }
    collect(root);
    for (const batch of buckets.values()) {
      if (batch.length < 4) continue;
      const {geometry, material} = batch[0];
      const instances = new T.InstancedMesh(geometry, material, batch.length);
      batch.forEach((object, i) => {
        instances.setMatrixAt(i, inverse.clone().multiply(object.matrixWorld));
        object.removeFromParent();
      });
      root.add(instances);
    }
  }
  function rod(parent, material, from, to, radius) {
    const a = new T.Vector3(...from);
    const b = new T.Vector3(...to);
    const direction = b.clone().sub(a);
    const centre = a.addScaledVector(direction, 0.5);
    const tube = model(parent, cylinder, material, centre.x, centre.y, centre.z);
    tube.scale.set(radius, direction.length(), radius);
    tube.quaternion.setFromUnitVectors(cylinderAxis, direction.normalize());
    return tube;
  }
  function group(parent, x, y, z, angle = 0) {
    const object = new T.Group();
    object.position.set(x, y, z);
    object.rotation.y = angle;
    parent.add(object);
    return object;
  }
  function speckle(ctx, count, strength) {
    const {width, height} = ctx.canvas;
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = random() < 0.5 ? 'rgba(17,23,24,0.22)' : 'rgba(233,223,190,0.11)';
      ctx.fillRect(range(0, width), range(0, height), range(0.5, strength), range(0.5, strength));
    }
  }
  function wash(ctx, x, y, radius, center) {
    const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, center);
    light.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = light;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  function masonry(isBrick) {
    const ctx = canvas(1024, 768);
    ctx.fillStyle = isBrick ? '#443739' : '#756e62';
    ctx.fillRect(0, 0, 1024, 768);
    if (isBrick) {
      for (let row = 0; row < 26; row++) {
        for (let col = -1; col < 18; col++) {
          const x = col * 62 + row % 2 * 31 + range(-1, 1);
          const y = row * 30 + range(-1, 1);
          ctx.fillStyle = pick(['#975f4d', '#865345', '#86594d', '#a06752', '#784e42', '#996049']);
          ctx.fillRect(x + 1, y + 1, 60, 28);
          ctx.fillStyle = '#c8926b35';
          ctx.fillRect(x + 2, y + 1, 58, 2);
          ctx.fillStyle = '#201a1c6b';
          ctx.fillRect(x + 1, y + 27, 59, 2);
        }
      }
    } else {
      for (let i = 0; i < 62; i++) {
        wash(ctx, range(0, 1024), range(0, 768), range(30, 220),
          pick(['#a09d833b', '#3b453f34', '#a2947b2c', '#38383c22']));
      }
      for (let i = 0; i < 80; i++) {
        ctx.fillStyle = '#373e3821';
        ctx.fillRect(range(0, 1024), range(520, 768), range(1, 9), range(7, 105));
      }
    }
    speckle(ctx, 21000, 3);
    return new T.MeshStandardMaterial({ map: texture(ctx), roughness: 0.94 });
  }

  const brick = masonry(true);
  const stucco = masonry(false);
  const stone = paint('#747472');
  const trim = paint('#444045');
  const archTrim = Array.from({ length: 7 }, () => {
    const color = new T.Color('#a47058').multiplyScalar(range(0.66, 1.12));
    return paint(color);
  });

  function startArch(path, radius, bottom, spring) {
    path.moveTo(-radius, bottom);
    path.lineTo(radius, bottom);
    path.lineTo(radius, spring);
    path.absarc(0, spring, radius, 0, Math.PI);
    path.lineTo(-radius, bottom);
  }
  function wallWithArch(parent, radius, sill, spring, width, height) {
    const shape = new T.Shape();
    shape.moveTo(-width / 2, 0);
    shape.lineTo(width / 2, 0);
    shape.lineTo(width / 2, height);
    shape.lineTo(-width / 2, height);
    shape.closePath();
    const cutout = new T.Path();
    startArch(cutout, radius, sill, spring);
    shape.holes.push(cutout);
    const geometry = new T.ExtrudeGeometry(shape, {depth: 0.13, bevelEnabled: false, curveSegments: 30});
    const position = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    for (let i = 0; i < position.count; i++) {
      uv.setXY(i, position.getX(i) / width + 0.5, position.getY(i) / height);
    }
    model(parent, geometry, [brick, archTrim[3]], 0, 0, -0.13);

    for (let i = 0; i < 21; i++) {
      const a = i * Math.PI / 21 + 0.011;
      const b = (i + 1) * Math.PI / 21 - 0.011;
      const rim = new T.Shape();
      rim.moveTo(radius * Math.cos(a), spring + radius * Math.sin(a));
      rim.absarc(0, spring, radius, a, b);
      rim.lineTo((radius + 0.18) * Math.cos(b), spring + (radius + 0.18) * Math.sin(b));
      rim.absarc(0, spring, radius + 0.18, b, a, true);
      rim.closePath();
      const voussoir = new T.ExtrudeGeometry(rim, {depth: 0.075, bevelEnabled: false, curveSegments: 3});
      model(parent, voussoir, pick(archTrim), 0, 0, 0);
    }
    for (const x of [-radius - 0.072, radius + 0.072]) {
      for (let y = sill + 0.085; y < spring; y += 0.174) {
        block(parent, pick(archTrim), x, y, 0.027, 0.15, 0.166, 0.09);
      }
    }
    const frame = new T.Shape();
    startArch(frame, radius, sill, spring);
    const inside = new T.Path();
    startArch(inside, radius - 0.065, sill + 0.065, spring);
    frame.holes.push(inside);
    model(parent, new T.ExtrudeGeometry(frame, {depth: 0.105, bevelEnabled: false, curveSegments: 28}), iron, 0, 0, -0.09);
    block(parent, stone, 0, sill - 0.065, 0.065, radius * 2 + 0.34, 0.11, 0.35);
    block(parent, trim, 0, sill - 0.127, -0.003, radius * 2 + 0.26, 0.036, 0.17);
  }

  function light(parent, color, intensity, distance, x, y, z) {
    const source = new T.PointLight(color, intensity, distance, 2);
    source.position.set(x, y, z);
    parent.add(source);
    return source;
  }
  const haze = canvas(96, 96);
  wash(haze, 48, 48, 47, 'rgba(255,184,102,.42)');
  const glowMap = texture(haze);
  function glow(parent, x, y, z, width, height, opacity) {
    const material = new T.SpriteMaterial({map: glowMap, transparent: true, opacity, depthWrite: false, blending: T.AdditiveBlending});
    const emission = new T.Sprite(material);
    emission.position.set(x, y, z);
    emission.scale.set(width, height, 1);
    parent.add(emission);
  }
  function hangingLamp(parent, x, y, z, scale = 1) {
    const fixture = group(parent, x, y, z);
    fixture.scale.setScalar(scale);
    block(fixture, iron, 0, 0.31, -0.29, 0.13, 0.23, 0.06);
    rod(fixture, iron, [0, 0.35, -0.27], [0, 0.48, -0.05], 0.022);
    rod(fixture, iron, [0, 0.48, -0.05], [0, 0.35, 0.07], 0.022);
    rod(fixture, iron, [0, 0.35, 0.07], [0, 0.22, 0.07], 0.022);
    model(fixture, new T.CylinderGeometry(0.067, 0.22, 0.11, 24), iron, 0, 0.165, 0.07);
    model(fixture, new T.CylinderGeometry(0.197, 0.194, 0.012, 24), lampWhite, 0, 0.103, 0.07);
    model(fixture, new T.SphereGeometry(0.041, 10, 8), lampWhite, 0, 0.078, 0.07);
    glow(fixture, 0, 0.095, 0.14, 0.93, 0.69, 0.55);
    return fixture;
  }
  function letterMaterial(label, fontSize, background, color, kicker) {
    const ctx = canvas(768, 256);
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, 768, 256);
      speckle(ctx, 3000, 3);
      ctx.strokeStyle = '#97744c';
      ctx.lineWidth = 3;
      ctx.strokeRect(13, 13, 742, 230);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.font = '600 ' + fontSize + 'px "Microsoft YaHei","PingFang SC",sans-serif';
    ctx.fillText(label, 384, kicker ? 110 : 135);
    if (kicker) {
      ctx.font = '27px Georgia, serif';
      ctx.fillText(kicker, 384, 194);
    }
    return new T.MeshBasicMaterial({map: texture(ctx), transparent: !background, depthWrite: !!background});
  }

  function bookcase(parent, x, y, z, width, shelves, height) {
    block(parent, wood, x, y + height / 2, z - 0.12, width, height, 0.08);
    for (const side of [-1, 1]) {
      block(parent, wood, x + side * width / 2, y + height / 2, z, 0.053, height, 0.29);
    }
    const binding = ['#8e694a','#a68a61','#54746a','#655254','#d5b47f','#9d5849','#5f6744'].map(color => paint(color));
    for (let row = 0; row <= shelves; row++) {
      const level = y + row * height / shelves;
      block(parent, wood, x, level, z, width, 0.044, 0.29);
      if (row === shelves) break;
      for (let start = -width / 2 + 0.08; start < width / 2 - 0.08;) {
        const bookWidth = range(.04, .106);
        const bookHeight = range(.13, height / shelves - .07);
        const book = block(parent, pick(binding), x + start, level + bookHeight / 2 + .025, z + range(-.035, .045), bookWidth, bookHeight, range(.11, .22));
        book.rotation.z = range(-0.075, 0.075);
        if (random() < .38) {
          block(parent, brass, book.position.x, level + bookHeight * .62, book.position.z + .113, bookWidth * .63, .01, .004);
        }
        start += bookWidth + range(.017, .042);
      }
    }
  }
  function plant(parent, x, y, z, size, leafColor) {
    const greens = [paint(leafColor), paint('#5d6641'), paint('#3f554b')];
    const pot = paint('#7b5240');
    model(parent, new T.CylinderGeometry(size * 0.36, size * 0.27, size * 0.49, 11), pot, x, y + size * 0.245, z);
    model(parent, new T.CylinderGeometry(size * 0.382, size * 0.376, size * 0.063, 11), pot, x, y + size * 0.47, z);
    model(parent, new T.CylinderGeometry(size * 0.335, size * 0.335, size * 0.012, 11), dark, x, y + size * 0.499, z);
    for (let i = 0; i < 13; i++) {
      const angle = i * 2.399;
      const reach = size * range(0.14, 0.57);
      const xx = x + Math.cos(angle) * reach;
      const zz = z + Math.sin(angle) * reach;
      const yy = y + size * range(.65, 1.37);
      rod(parent, greens[2], [x, y + size * .44, z], [xx, yy, zz], size * .016);
      const blade = model(parent, leaf, pick(greens), xx, yy, zz);
      blade.scale.set(size * range(.14, .27), size * .04, size * range(.08, .16));
      blade.rotation.set(range(-.6, .6), angle, range(-1, 1));
    }
  }

  const shop = group(scene, -2.5, 0, 1.7, Math.PI / 2);
  block(shop, brick, 0, 1.73, -2.55, 5.42, 3.46, 0.13);
  for (const x of [-2.66, 2.66]) block(shop, brick, x, 1.73, -1.31, 0.14, 3.46, 2.6);
  block(shop, dark, 0, 3.55, -1.18, 5.6, 0.22, 2.92);
  block(shop, slate, 0, 3.69, -1.14, 5.69, 0.073, 3.06);
  block(shop, wood, 0, 0.031, -1.25, 5.2, 0.06, 2.45);
  wallWithArch(shop, 1.19, 0.80, 1.72, 5.38, 3.46);
  block(shop, iron, 0, 1.77, -0.006, 0.052, 1.91, 0.14);
  block(shop, iron, 0, 1.73, -0.006, 2.31, 0.065, 0.12);
  block(shop, brass, 0.021, 1.44, 0.069, .016, .052, .022);
  block(shop, slate, 0, 0.17, .013, 5.36, .34, .085);
  const plaque = letterMaterial('工 作 间', 89, '#302c29', '#efd0a0', 'WORKSHOP');
  panel(shop, plaque, 0.006, 3.150, .023, 1.31, .39);
  hangingLamp(shop, 0.43, 3.28, 0.3, .6);
  light(shop, '#f3994b', 12, 6, .4, 3.29, .58);
  light(shop, '#f6a855', 10.5, 6, -.24, 1.94, -.86);
  light(shop, '#ffd49b', 2.5, 4, .67, 1.62, -.25);
  block(shop, stucco, 0, 1.68, -2.43, 5.2, 3.3, 0.12);
  bookcase(shop, -.8, .93, -2.23, 1.66, 4, 1.81);
  bookcase(shop, 1.56, .75, -2.15, .62, 3, 1.62);
  block(shop, wood, .20, 1.056, -.71, 2.14, .11, .66);
  for (const x of [-.54, 1.08]) block(shop, wood, x, .53, -.7, .083, 1.05, .58);
  for (let i = 0; i < 4; i++) block(shop, paint(pick(['#957c55', '#765349', '#a59475'])), -.36 + range(-.055, .055), 1.135 + i * .043, -.61, .31 - .023 * i, .041, .24).rotation.y = range(-.23, .23);
  const monitor = group(shop, .26, 1.14, -.81, -.1);
  block(monitor, iron, 0, .17, 0, .075, .29, .08);
  block(monitor, iron, 0, .33, .018, .64, .415, .06);
  const drafting = canvas(512, 320);
  drafting.fillStyle = '#314949';
  drafting.fillRect(0, 0, 512, 320);
  drafting.lineWidth = 1;
  drafting.strokeStyle = '#46615a';
  for (let i = 0; i <= 512; i += 19) {
    drafting.beginPath();
    drafting.moveTo(i, 0);
    drafting.lineTo(i, 320);
    drafting.moveTo(0, i);
    drafting.lineTo(512, i);
    drafting.stroke();
  }
  drafting.strokeStyle = '#c5c4a2';
  drafting.lineWidth = 2.6;
  for (const path of [
    [[123,126],[252,74],[382,126],[252,183],[123,126],[123,212],[252,267],[382,211],[382,126]],
    [[252,183],[252,267]], [[173,145],[173,231]], [[299,202],[343,182],[343,219],[299,238],[299,202]]
  ]) {
    drafting.beginPath();
    path.forEach(([x, y], i) => i ? drafting.lineTo(x, y) : drafting.moveTo(x, y));
    drafting.stroke();
  }
  panel(monitor, new T.MeshBasicMaterial({map: texture(drafting)}), 0, .33, .051, .599, .369);
  block(shop, wood, .91, 1.98, -2.34, .76, .59, .043);
  for (let i = 0; i < 3; i++) {
    const sketch = panel(shop, new T.MeshStandardMaterial({map: texture(drafting)}), .72 + i * .15, 2.05 - i * .08, -2.312, .31, .225);
    sketch.rotation.z = range(-.22, .19);
  }
  const glass = canvas(640, 640);
  for (let i = 0; i < 193; i++) {
    const x = range(5, 635);
    const y = range(1, 626);
    const radius = range(.55, 2.7);
    glass.strokeStyle = i % 3 === 0 ? '#e1c89c62' : '#89b0bd3b';
    glass.beginPath();
    glass.ellipse(x, y, radius, radius * range(1.1, 1.7), -.1, .24, Math.PI * .89);
    glass.stroke();
    if (i % 8 === 0) {
      const trail = glass.createLinearGradient(x, y-27, x, y);
      trail.addColorStop(0, '#bdc4bb00');
      trail.addColorStop(1, '#cfd8c65b');
      glass.fillStyle = trail;
      glass.fillRect(x - .5, y - 27, 1.1, 27);
    }
  }
  const glassShape = new T.Shape();
  startArch(glassShape, 1.15, .83, 1.72);
  const glassGeometry = new T.ShapeGeometry(glassShape, 32);
  const glassPositions = glassGeometry.attributes.position;
  for (let i = 0; i < glassPositions.count; i++) {
    glassGeometry.attributes.uv.setXY(i, (glassPositions.getX(i) + 1.15) / 2.3, (glassPositions.getY(i) - .83) / 2.04);
  }
  model(shop, glassGeometry, new T.MeshBasicMaterial({map: texture(glass), transparent: true, depthWrite: false}), 0,0,.036);
  const bead = model(shop, new T.SphereGeometry(.008, 8, 7), new T.MeshStandardMaterial({color:'#829b9c', roughness:.18, metalness:.27, emissive:'#a48d6d', emissiveIntensity:.17}), -.23,2.14,.047);
  const deskLamp = group(shop, -.71, 1.11, -.60);
  model(deskLamp, new T.CylinderGeometry(.09, .11, .026, 14), iron, 0, .01, 0);
  rod(deskLamp, iron, [0,.02,0],[-.10,.39,0], .017);
  rod(deskLamp, iron, [-.10,.39,0],[.13,.55,.005], .016);
  model(deskLamp, new T.CylinderGeometry(.044,.12,.09,18), iron, .17,.52,.019).rotation.z = .25;
  model(deskLamp, new T.CylinderGeometry(.11,.108,.01,18), lampWhite, .18,.473,.019).rotation.z = .25;
  glow(deskLamp,.18,.46,.048,.51,.29,.46);
  plant(shop, .82, 1.11, -.55, .33, '#687b50');
  plant(shop, -1.55, .08, .45, .52, '#4b6555');
  plant(shop, 1.99, .08, .28, .34, '#485d49');
  block(shop, iron, -2.37, 1.69, .087, .053, 3.32, .047);
  for (let j = 0; j < 4; j++) block(shop, trim, -2.37, .42 + j * .77, .1, .12, .038, .09);

  const reader = group(scene, -2.69, 0, -3.98, Math.PI / 2);
  const readingDoor = group(reader, -.06, 2.18, .031);
  const front = paint('#4f6663');
  block(reader, stucco, 0, 2.48, -1.23, 5.86, 4.96, 2.47);
  block(reader, stone, 0, .16, .025, 5.85, .32, .13);
  block(reader, slate, 0, 5.06, -1.04, 6.19, .21, 2.96);
  block(reader, dark, 0, 5.19, -1.12, 6.14, .29, 2.86);
  block(readingDoor, dark, 0, .95, .06, 1.62, 1.94, .18);
  block(readingDoor, front, 0, .95, .15, 1.46, 1.79, .096);
  block(readingDoor, ember, .11, 1.13, .202, 1.16, 1.05, .013);
  for (const x of [-.48, -.08, .30, .685]) block(readingDoor, iron, x, 1.13, .227, .045, 1.12, .05);
  block(readingDoor, iron, .10, 1.34, .228, 1.19, .048, .05);
  for (let row = 0; row < 3; row++) {
    const yy = .68 + row * .24;
    block(readingDoor, wood, .34, yy, .221, .60, .023, .02);
    for (let i = 0; i < 7; i++) block(readingDoor, pick([trim, slate, wood, brass]), .072 + i * .071, yy + .09, .217, .042, range(.11,.20), .013).rotation.z = range(-.12,.12);
  }
  block(readingDoor, brass, -.49, .66, .212, .038, .103, .044);
  block(readingDoor, stone, 0, .012, .27, 1.69, .094, .59);
  panel(reader, letterMaterial('阅 览 室', 94, '#324640', '#e9d5ab', 'READING ROOM'), -.24, 4.53, .051, 1.56, .46);
  const stair = group(reader, -0.95, 0, .36);
  const steps = 13;
  const tread = .294;
  const rise = .167;
  for (let i = 0; i < steps; i++) {
    const x = -2.36 + i * tread;
    const height = rise * (i + 1);
    block(stair, stucco, x, height / 2, .31, tread + .003, height, .82);
    block(stair, stone, x - .014, height + .013, .32, tread + .048, .045, .86);
    rod(stair, iron, [x,height,.741], [x,height+.73,.741], i % 4 === 0 ? .025 : .013);
  }
  rod(stair, iron, [-2.42, .85, .741], [1.41, 3.03, .741], .027);
  rod(stair, iron, [-2.42, .63, .741], [1.41, 2.81, .741], .013);
  block(reader, stone, .94, 2.145, .66, 1.55, .14, .86);
  for (let x = .44; x < 1.71; x += .24) rod(reader, iron, [x,2.22,1.10], [x,2.92,1.10], .017);
  rod(reader, iron, [.36,2.93,1.10], [1.71,2.93,1.10], .026);
  hangingLamp(reader, 1.24, 4.05, .37, .85);
  light(reader, '#ffb363', 17, 6, .7, 3.45, .71);
  light(reader, '#eaa359', 5, 4, -.3, 2.15, 1.1);
  plant(reader, 1.43, 2.24, .49, .35, '#47624c');
  plant(reader, 1.96, .055, .64, .6, '#435d47');

  function noticePaper(parent, x, y, width, height, angle, theme, heading) {
    const notes = canvas(256, 320);
    notes.fillStyle = theme;
    notes.fillRect(0, 0, 256, 320);
    notes.fillStyle = '#543f309d';
    notes.font = '600 33px "Microsoft YaHei","PingFang SC",sans-serif';
    notes.fillText(heading, 26, 68, 203);
    notes.fillRect(24, 87, 203, 3);
    for (let y = 116; y < 267; y += 18) notes.fillRect(27, y, range(95, 191), range(1, 4));
    speckle(notes, 3500, 2);
    const sheet = group(parent, x, y, .124);
    sheet.rotation.z = angle;
    panel(sheet, new T.MeshStandardMaterial({ map: texture(notes) }), 0, 0, 0, width, height);
    model(sheet, new T.SphereGeometry(.012, 7, 5), brass, 0, height * .42, .014);
    return sheet;
  }
  const corner = group(scene, 2.15, 0, 2.42, -0.94);
  block(corner, stucco, 0.28, 1.02, -.31, 3.4, 2.04, .58);
  block(corner, slate, .28, 2.055, -.29, 3.43, .13, .68);
  block(corner, wood, -.11, 1.11, .047, 1.75, 1.17, .16);
  block(corner, paint('#775744'), -.11, 1.11, .137, 1.61, 1.03, .03);
  const board = group(corner, -.11, 1.11, .039);
  for (const y of [-.56, .56]) block(board, wood, 0, y, .137, 1.76, .074, .078);
  for (const x of [-.853, .853]) block(board, wood, x, 0, .137, .07, 1.16, .075);
  const looseNote = noticePaper(board, -.48, .188, .43, .45, .12, '#d6bc8e', '雨停');
  noticePaper(board, .039, .205, .32, .42, -.115, '#c0b490', '随手记');
  noticePaper(board, .49, .106, .39, .51, .12, '#d1ad80', '灯下');
  noticePaper(board, -.13, -.246, .48, .34, .04, '#ba9671', '近况');
  panel(corner, letterMaterial('短 记 录', 106, '#302d27', '#efd0a0'), -.1, 1.87, .038, 1.20, .32);
  hangingLamp(corner, -.39, 2.08, .33, .89);
  light(corner, '#efaa64', 14, 6, -.38, 2.12, .77);
  for (const x of [-1.25, 1.21]) plant(corner, x, .03, .26, x < 0 ? .38 : .55, '#4b6352');

  function paving() {
    const ctx = canvas(960, 2048);
    ctx.fillStyle = '#2e3b42';
    ctx.fillRect(0, 0, 960, 2048);
    for (let j = 0; j < 92; j++) {
      for (let i = -1; i < 19; i++) {
        const x = i * 53 + (j % 2) * 26 + range(-2, 2);
        const y = j * 23 + range(-2, 2);
        ctx.fillStyle = pick(['#46565c','#506069','#4b565a','#53616a','#53636b','#465359','#47545b','#3d4b51','#5d6664']);
        ctx.beginPath();
        ctx.moveTo(x + 3, y);
        ctx.lineTo(x + 48, y + range(-2, 2));
        ctx.lineTo(x + 52, y + 5);
        ctx.lineTo(x + 49, y + 20);
        ctx.lineTo(x + 6, y + 22);
        ctx.lineTo(x + 1, y + 17);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#90a5a025';
        ctx.fillRect(x + 5, y + 1, 40, 2);
      }
    }
    speckle(ctx, 37000, 3);
    return new T.MeshStandardMaterial({map: texture(ctx), roughness: .72});
  }
  const road = panel(scene, paving(), 0, -.007, -11, 9, 46);
  road.rotation.x = -Math.PI / 2;
  function spill(x, z, w, l, color, rotation) {
    const ctx = canvas(192, 192);
    wash(ctx, 96, 96, 95, color);
    ctx.globalCompositeOperation = 'destination-out';
    for (let y = 0; y < 192; y += 4) {
      ctx.fillStyle = 'rgba(0,0,0,' + range(.25, .9) + ')';
      ctx.fillRect(0, y, 192, 4);
      for (let i = 0; i < 6; i++) ctx.fillRect(range(0, 192), y, range(9, 35), range(1, 4));
    }
    const material = new T.MeshBasicMaterial({map: texture(ctx), transparent: true, depthWrite: false, blending: T.AdditiveBlending});
    const object = panel(scene, material, x, .01, z, w, l);
    object.rotation.x = -Math.PI / 2;
    object.rotateZ(rotation);
  }
  spill(-1.68, 3.06, 2.83, 5.4, 'rgba(246,145,65,.80)', -.10);
  spill(1.07, 3.49, 2.54, 5.45, 'rgba(233,146,67,.70)', .20);
  spill(-1.11, -4.3, 1.7, 4.1, 'rgba(246,161,90,.60)', .22);
  spill(.44, 5.0, 2.7, 7.9, 'rgba(133,180,199,.56)', .16);
  spill(.06, -9, 1.95, 7.2, 'rgba(132,172,198,.3)', .1);
  for (const side of [-1,1]) {
    for (let j = 0; j < 48; j++) {
      const x = side * (2.19 + (side === 1 ? .21 : 0));
      block(scene, pick([stone, slate, slate]), x, .022, 5.18 - j * .61, .145, .072, .592);
    }
  }
  const drain = model(scene, new T.CylinderGeometry(.24,.24,.025,22), iron, .88, .009, 4.15);
  for (let i = -4; i <= 4; i++) {
    const length = 2 * Math.sqrt(.193 ** 2 - (i * .039) ** 2);
    block(scene, dark, drain.position.x + i * .039, .024, drain.position.z, .018, .009, length);
  }

  const distanceWall = [paint('#4b5a61'), paint('#536063'), paint('#464f52'), paint('#5f6462')];
  const unlitGlass = ink('#344549');
  const weakGlass = ink('#8f7456');
  function windows(parent, height, width, sparse) {
    for (let y = .93; y < height - .53; y += 1.27) {
      for (let x = -width / 2 + .59; x < width / 2 - .22; x += range(.74, .97)) {
        if (random() < sparse) continue;
        const hot = random() < .24;
        const w = range(.32, .50);
        const h = range(.52, .72);
        block(parent, dark, x, y, .032, w + .083, h + .073, .07);
        panel(parent, hot ? weakGlass : unlitGlass, x, y, .072, w, h);
        block(parent, iron, x, y, .077, .022, h, .03);
        block(parent, iron, x, y + .05, .077, w, .024, .03);
        block(parent, edge, x, y - h / 2 - .04, .062, w + .1, .055, .159);
      }
    }
  }
  for (const side of [-1,1]) {
    const startZ = side < 0 ? -8.8 : -1.0;
    for (let i = 0; i < 6; i++) {
      const x = side * range(2.92, 3.39);
      const z = startZ - 3.45 * i;
      const h = range(3.7, 6.61);
      const w = range(3.11, 3.48);
      const house = group(scene, x, 0, z, -side * Math.PI / 2);
      block(house, pick(distanceWall), 0, h / 2, -1.15, w, h, 2.34);
      block(house, slate, 0, h, -1.13, w + .19, .17, 2.46);
      block(house, dark, .33, h + .34, -1.22, .36, .6, .36);
      windows(house, h, w, .24);
    }
  }
  for (let i = 0; i < 18; i++) {
    const h = range(4.2, 11);
    const depth = range(1.7, 3.9);
    const width = range(1.6, 3.3);
    const house = group(scene, -17 + 2.0 * i, 0, range(-34,-28));
    block(house, pick(distanceWall), 0, h / 2, -depth / 2, width, h, depth);
    windows(house, h, width, .47);
  }
  const remoteLamp = group(scene, 1.46, 0, -10.6);
  rod(remoteLamp, iron,[0,0,0],[0,3.24,0],.044);
  rod(remoteLamp, iron,[0,3.24,0],[-.41,3.38,0],.025);
  rod(remoteLamp, iron,[-.41,3.38,0],[-.54,3.27,0],.025);
  model(remoteLamp,new T.CylinderGeometry(.058,.154,.092,16),iron,-.54,3.23,0);
  model(remoteLamp,new T.SphereGeometry(.072,12,8),ember,-.54,3.17,0);
  glow(remoteLamp,-.54,3.17,.04,1.35,1.07,.77);
  light(remoteLamp,'#ffd296',15,7,-.54,3.05,0);

  function tree(x, z, mirrored) {
    const tree = group(scene, x, 0, z);
    const bark = paint('#3a413b');
    const crowns = [paint('#334843'), paint('#48594c'), paint('#59604b'), paint('#273e39')];
    const bend = mirrored ? -1 : 1;
    const knots = [[0,0,0],[.12*bend,1.6,.08],[-.04*bend,3.35,.11],[.64*bend,4.57,-.26],[1.51*bend,5.29,-.65]];
    for (let i = 1; i < knots.length; i++) rod(tree,bark,knots[i-1],knots[i],.21-i*.035);
    const crown = group(tree, 0, 0, 0);
    for (let branch = 0; branch < 13; branch++) {
      const root = knots[branch % 3 + 2];
      const end = [root[0]+range(-.7,1.25)*bend,root[1]+range(.32,.93),root[2]+range(-1.4,.88)];
      rod(tree,bark,root,end,range(.019,.058));
      for (let i = 0; i < 42; i++) {
        const blade = model(crown,leaf,pick(crowns),end[0]+range(-.71,.71),end[1]+range(-.37,.38),end[2]+range(-.64,.64));
        blade.rotation.set(range(-1,1),range(0,Math.PI),range(-1,1));
        blade.scale.set(range(.07,.18),range(.026,.075),range(.08,.19));
      }
    }
    return crown;
  }
  const canopy = tree(-2.86, 5.6, false);
  const farCanopy = tree(3.08, -5.2, true);
  rod(scene, iron, [-2.56,3.59,2.15], [2.89,3.97,-1.15], .009);
  rod(scene, iron, [2.89,3.97,-1.15], [-2.64,4.87,-6.04], .009);

  const rainCount = 124;
  const streaks = Array.from({length: rainCount}, () => [range(-3.6,3.6),range(0,6),range(-16,9),range(2.3,4.0),range(.08,.24)]);
  const vertices = new Float32Array(rainCount * 6);
  const rainGeometry = new T.BufferGeometry();
  rainGeometry.setAttribute('position', new T.BufferAttribute(vertices,3).setUsage(T.DynamicDrawUsage));
  const rain = new T.LineSegments(rainGeometry, new T.LineBasicMaterial({color:'#a7bbc5', transparent:true,opacity:.21,depthWrite:false}));
  rain.frustumCulled = false;
  scene.add(rain);
  const drip = model(shop, new T.SphereGeometry(.009,8,8), ink('#e7be88'), .65, .78, .25);
  drip.scale.y = 1.74;

  scene.add(new T.HemisphereLight('#a0b8d7', '#292521', 1.6));
  const moonlight = new T.DirectionalLight('#aec8e4', 1.00);
  moonlight.position.set(4.3, 9, -6.5);
  scene.add(moonlight);
  const bounce = new T.DirectionalLight('#879aa5', .27);
  bounce.position.set(0, 2, 8);
  scene.add(bounce);
  scene.background = new T.Color('#18252c');
  scene.fog = new T.FogExp2('#243742', .040);
  instanceRepeats(scene, new Set([canopy, farCanopy, looseNote, bead, drip]));
  instanceRepeats(canopy);
  instanceRepeats(farCanopy);

  return {
    animate(time) {
      const breeze = Math.sin(time * 1.13) + .31 * Math.sin(time * 2.81);
      canopy.rotation.z = breeze * .009;
      farCanopy.rotation.z = -breeze * .006;
      looseNote.rotation.x = .028 + breeze * .024;
      streaks.forEach(([x,y,z,speed,size], i) => {
        const height = ((y - time * speed) % 6 + 6) % 6;
        const offset = i * 6;
        vertices.set([x - height * .058, height, z, x - (height + size) * .058, height + size, z + size * .032], offset);
      });
      rainGeometry.attributes.position.needsUpdate = true;
      const slide = Math.min(time, 2.3);
      bead.visible = time < 2.15;
      bead.position.set(-.23 + slide * .016, 2.26 - .12 * slide - .19 * slide ** 2, .048);
      bead.scale.y = 1.2 + slide;
      const fall = ((time + .17) % 3.2);
      drip.visible = fall < .73;
      drip.position.y = .786 - 1.46 * fall * fall;
    }
  };
}
