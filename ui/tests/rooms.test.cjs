const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const source = (file) => readFileSync(join(__dirname, '..', file), 'utf8');
const { T, buildNightRoom } = runInNewContext(
  source('vendor/three.js') + '\n' + source('rooms.js') + '\n({ T: THREE, buildNightRoom })',
);

test('the film room holds a still pose in reduced motion and animates normally otherwise', () => {
  const material = new T.MeshBasicMaterial();
  const group = (parent, x, y, z) => {
    const object = new T.Group();
    object.position.set(x, y, z);
    parent.add(object);
    return object;
  };
  const object = (parent, appearance, x, y, z) => group(parent, x, y, z);
  const art = {
    T, group, block: object, panel: object,
    paint: () => material, ink: () => material,
    letterMaterial: () => material, hangingLamp: () => {},
  };
  const kit = {
    jade: [material, material, material],
    round: object, oval: object, flowers: () => {},
  };
  const room = buildNightRoom(art, kit, { theme: 'film', name: 'Film room' });
  let rotation;
  const renderer = {
    shadowMap: {},
    render(scene) {
      rotation = [];
      scene.traverse(part => rotation.push(part.rotation.z));
    },
  };

  room.render(renderer, 1.5, 0, true);
  const before = rotation;
  room.interact();
  room.render(renderer, 1.5, .016, true);
  const after = rotation;
  assert.notDeepEqual(after, before, 'interacting changes the still pose');
  room.render(renderer, 1.5, .06, true);
  assert.deepEqual(rotation, after, 'a later reduced-motion frame has the same pose');
  room.render(renderer, 1.5, .06, false);
  const normal = rotation;
  room.render(renderer, 1.5, .06, false);
  assert.notDeepEqual(rotation, normal, 'ordinary frames still animate the reels');
});
