const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

function district() {
  const root = join(__dirname, '..');
  const files = ['neighborhood-data.js', 'map.js', 'discovery.js'];
  assert.ok(files.every(name=>existsSync(join(root,name))), 'The expanded street and interaction catalog should load offline.');
  return runInNewContext(files.map(name=>readFileSync(join(root,name),'utf8')).join('\n') +
    '\n({map:createNightMap(), visit:createNightDiscovery(), rooms:nightRooms, activities:nightActivities})');
}

test('all street activities and doorways are reachable on foot from the entrance', () => {
  const {map,rooms,activities} = district();
  const step = .25;
  const queue = [[0,19]];
  const seen = new Set(['0,19']);
  for(let i=0;i<queue.length;i++){
    const [x,z]=queue[i];
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const a=x+dx,b=z+dz,key=a+','+b;
      if(!seen.has(key) && map.canStand(a*step,b*step,.23)){
        seen.add(key);
        queue.push([a,b]);
      }
    }
  }
  for(const zone of [...rooms,...activities]){
    assert.ok(seen.has(Math.round(zone.x/step)+','+Math.round(zone.z/step)),zone.id);
  }
  for(const [x,z] of [[-12,-37.75],[12,-37.75],[0,-39.5],[-19,-28],[19,-28]]){
    assert.ok(seen.has(Math.round(x/step)+','+Math.round(z/step)),[x,z]);
  }
  assert.ok(!map.canStand(-19,-36,.23),'The deep part of the pond is not a walking surface.');
  assert.ok(seen.size>11000,'The neighborhood should cover more than the old pair of side branches.');
});

test('distinct bell locations open the moon room, repeats do not add progress', () => {
  const {visit} = district();
  assert.equal(visit.activate('moon-room').kind,'locked');
  visit.activate('bell-tea');
  visit.activate('bell-tea');
  visit.activate('bell-ferry');
  assert.equal(visit.activate('moon-room').kind,'locked');
  visit.activate('bell-kiln');
  assert.equal(visit.activate('moon-room').kind,'room');
  assert.equal(visit.summary().bells,3);
});

test('visits and activities are unique, and repeatable props preserve their independent state', () => {
  const {visit} = district();
  visit.activate('tea-room');
  visit.activate('tea-room');
  assert.equal(visit.summary().rooms,1);
  assert.equal(visit.activate('film').value,1);
  assert.equal(visit.activate('film').value,2);
  assert.equal(visit.activate('film').value,0);
  assert.equal(visit.activate('garden-lights').value,1);
  assert.equal(visit.activate('garden-lights').value,0);
  assert.equal(visit.activate('steam').value,1);
  assert.equal(visit.activate('feed-fish').value,1);
  assert.equal(visit.summary().activities,4);
});

test('pedestrian interactions are local, prioritize the nearest marker and have stable keys', () => {
  const {visit,rooms,activities}=district();
  assert.equal(visit.nearest(0,4.7),null);
  const ids=new Set();
  for(const item of [...rooms,...activities]){
    assert.ok(!ids.has(item.id));
    ids.add(item.id);
    assert.equal(visit.nearest(item.x,item.z).id,item.id);
  }
  assert.equal(visit.activate('no-such-location'),null);
});
