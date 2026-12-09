const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const source=['neighborhood-data.js','map.js'].map(name=>readFileSync(join(__dirname,'..',name),'utf8')).join('\n');
const {map,doors}=runInNewContext(source+'\n({map:createNightMap(),doors:nightRooms})');

test('three open-water channels and an elevated ridge share the physics mesh used for walking',()=>{
  assert.equal(map.coasts.length,3);
  assert.ok(map.bounds.maxX-map.bounds.minX>330);
  assert.ok(map.groundAt(-62,-105)-map.heightAt(map.spawn.x,map.spawn.z)>35);
  assert.ok(!map.canStand(18,10,.2));
  assert.ok(map.canStand(map.dock.x,map.dock.z,.25));
  for(let k=0;k<map.terrain.indices.length;k+=249){
    const tri=[0,1,2].map(i=>map.terrain.indices[k+i]*3);
    const midpoint=[0,1,2].map(j=>tri.reduce((sum,i)=>sum+map.terrain.vertices[i+j]/3,0));
    assert.ok(Math.abs(map.groundAt(midpoint[0],midpoint[2])-midpoint[1])<.0001);
  }
});

test('every road centre and doorway is on navigable ground with car-width clearance on the routes',()=>{
  for(const road of map.roads){
    for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i];
      const steps=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1]));
      for(let k=0;k<=steps;k++){
        const x=a[0]+(b[0]-a[0])*k/steps,z=a[1]+(b[1]-a[1])*k/steps;
        assert.ok(map.canStand(x,z,.70),road.id+' '+x.toFixed(1)+','+z.toFixed(1));
      }
    }
  }
  for(const room of doors)assert.ok(map.canStand(room.x,room.z,.28),room.name);
});

test('marine bridges elevate the walk surface above the channel and match their landing grades',()=>{
  for(const r of map.roads.filter(r=>r.kind==='bridge')){
    const decks=map.decks.filter(d=>d.id===r.id);
    assert.ok(decks.length>=10);
    assert.ok(decks.some(d=>map.islandAt(d.x,d.z)<0),r.name);
    for(const d of decks)assert.ok(Math.abs(map.heightAt(d.x,d.z)-d.y)<.07,r.name);
    const [a,b]=r.points;
    assert.ok(Math.abs(map.heightAt(...a)-map.groundAt(...a))<.04);
    assert.ok(Math.abs(map.heightAt(...b)-map.groundAt(...b))<.04);
  }
  assert.equal(map.ramps.length,4);
});
