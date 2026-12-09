const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const create=runInNewContext(readFileSync(join(__dirname,'..','walk.js'),'utf8')+'\ncreateStreetWalk');
const island={spawn:{x:16,z:20,yaw:.7},heightAt:(x,z)=>.2*x+.1*z,
  canStand:(x,z,r)=>x+r<30 && z-r>0};
function go(w,x,z,n,sprint=false) {
  for(let i=0;i<n;i++)w.update(x,z,1/120,undefined,sprint);
  return w.pose;
}
test('the surveyor starts at the island spawn and places their feet on real terrain',()=>{
  const w=create(island);
  assert.equal(w.pose.x,island.spawn.x);
  assert.equal(w.pose.y,island.heightAt(16,20));
  go(w,1,-1,100);
  assert.equal(w.pose.y,island.heightAt(w.pose.x,w.pose.z));
  assert.ok(w.pose.distance>1.5);
  w.reset();
  assert.deepEqual([w.pose.x,w.pose.z,w.pose.yaw,w.pose.distance],[16,20,.7,0]);
});
test('diagonal speed matches forward speed and releasing the stick stops the walk',()=>{
  const forward=create(island),diagonal=create(island);
  const a=go(forward,0,-1,120),b=go(diagonal,1,-1,120);
  assert.ok(Math.abs(a.distance-b.distance)<.001);
  assert.ok(a.speed>2.4 && a.speed<2.6);
  go(diagonal,0,0,100);
  const stop=b.distance;
  go(diagonal,0,0,120);
  assert.equal(b.distance,stop);
  assert.ok(b.gait<.01);
});
test('sprinting covers open ground faster and respects the shore and high ledges',()=>{
  const w=create(island);
  go(w,1,0,120,true);
  assert.ok(w.pose.speed>5 && w.pose.x>20);
  go(w,1,0,360,true);
  assert.ok(w.pose.x<29.76);
  const cliffs={...island,heightAt:x=>x<18?1:8};
  const v=create(cliffs);
  go(v,1,0,180,true);
  assert.ok(v.pose.x<18);
  v.place(21,15,1.4);
  assert.equal(v.pose.y,8);
  assert.equal(v.pose.gait,0);
});
test('partial stick deflection gives fine control and a blocked obstacle can be walked around',()=>{
  const w=create(island);
  go(w,.25,0,120);
  assert.ok(w.pose.speed>.60 && w.pose.speed<.7);
  for(let i=0;i<200;i++)w.update(1,-1,1/120,(x,z)=>x<17.5 || z<18);
  assert.ok(w.pose.x>17.5 && w.pose.z<18);
});
