const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const load = file => readFileSync(join(__dirname, '..', file), 'utf8');
const {map, rooms, route} = runInNewContext(
  [load('map.js'), load('neighborhood-data.js'), load('harbor-route.js'),
    '({map:createNightMap(),rooms:nightRooms,route:findHarborRoute})'].join('\n')
);
test('guided walks reach every real doorway along walkable ground', () => {
  const start = {x:.03,z:4.70};
  const passable = (x,z) => map.canStand(x,z,.24) &&
    (Math.abs(x-map.parking.x)>.74 || Math.abs(z-map.parking.z)>1.17);
  for (const room of rooms) {
    const path = route(start,room,passable);
    assert.ok(path?.length, room.name);
    let previous = start;
    for (const next of path) {
      const steps = Math.ceil(Math.hypot(previous.x-next.x,previous.z-next.z)/.05);
      for (let i=1;i<=steps;i++) {
        assert.ok(passable(previous.x+(next.x-previous.x)*i/steps,
          previous.z+(next.z-previous.z)*i/steps),room.name);
      }
      previous = next;
    }
    assert.ok(Math.hypot(previous.x-room.x,previous.z-room.z)<.4,room.name);
  }
});
test('unreachable destination does not produce a partial route',()=>{
  assert.equal(route({x:0,z:0},{x:4,z:0},(x,z)=>Math.abs(x)<1 && Math.abs(z)<1),null);
});
