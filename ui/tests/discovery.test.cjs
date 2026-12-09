const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const source=file=>readFileSync(join(__dirname,'..',file),'utf8');
const district=runInNewContext(['neighborhood-data.js','map.js','discovery.js'].map(source).join('\n')+
  '\nconst map=createNightMap(); ({rooms:nightRooms,map,discover:createIslandDiscovery(map)})');

test('all ten original doorway IDs remain accessible and separate from the harbor berth',()=>{
  const {rooms,map,discover}=district;
  const ids=['workshop-room','reading-room','screen-room','garage-room','tea-room','pottery-room',
    'post-room','ferry-room','garden-room','moon-room'];
  assert.deepEqual(Array.from(rooms,room=>room.id).sort(),ids.sort());
  for (const room of rooms) {
    assert.ok(map.canStand(room.x,room.z,.22),room.name);
    const point=discover.nearest(room.x,room.z);
    assert.equal(point.kind,'door',room.name);
    assert.equal(discover.activate(point.id).room.id,room.id);
  }
});

test('boarding is local to the exterior launch, available without a visit or collectible',()=>{
  const {map,discover}=district;
  const dock=map.dock;
  assert.ok(map.canStand(dock.x,dock.z,.22));
  assert.ok(Math.hypot(dock.x-dock.boat.x,dock.z-dock.boat.z)<3.5);
  assert.ok(map.islandAt(dock.boat.x,dock.boat.z)<0,'The berth is in the water');
  assert.equal(discover.nearest(dock.x,dock.z).kind,'voyage');
  assert.equal(discover.activate(dock.id).dock.id,dock.id);
  assert.equal(discover.activate('workshop-room').kind,'door');
  assert.equal(discover.activate('bell-kiln'),null);
  assert.equal(discover.nearest(1000,1000),null);
});
