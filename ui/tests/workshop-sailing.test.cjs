const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const source = readFileSync(join(__dirname,'..','workshop-sailing.js'),'utf8');
const {createWorkshopSailing,workshopBeacons} = runInNewContext(
  source+'\n({createWorkshopSailing,workshopBeacons})',
);

function sailTo(sailing, target) {
  for (let i=0;i<1800;i++) {
    if (Math.hypot(target.x-sailing.pose.x,target.z-sailing.pose.z)<3.1) return;
    const heading=Math.atan2(target.x-sailing.pose.x,sailing.pose.z-target.z);
    const error=Math.atan2(Math.sin(heading-sailing.pose.yaw),Math.cos(heading-sailing.pose.yaw));
    sailing.step(1/60,Math.abs(error)<.45 ? 1 : 0,Math.max(-1,Math.min(1,error*3)));
  }
  assert.fail(`Could not sail to ${target.id}`);
}

test('the first beacon takes travel and an explicit interaction before reading', () => {
  const sailing=createWorkshopSailing();
  assert.equal(sailing.nearby(),null);
  assert.equal(sailing.open(),null);
  sailTo(sailing,workshopBeacons[0]);
  assert.equal(sailing.nearby().id,'identity');
  assert.equal(sailing.viewing,null);
  assert.equal(sailing.open().id,'identity');
  const stop={...sailing.pose};
  for(let i=0;i<90;i++) sailing.step(1/60,1,1);
  assert.deepEqual({...sailing.pose},stop);
  sailing.close();
  assert.equal(sailing.viewing,null);
  assert.equal(sailing.pose.x,stop.x);
  assert.equal(sailing.pose.z,stop.z);
});

test('the visitor can reach the other beacons without first reading the identity beacon', () => {
  for (const beacon of workshopBeacons.slice(1)) {
    const sailing=createWorkshopSailing();
    sailTo(sailing,beacon);
    assert.equal(sailing.open().id,beacon.id);
  }
});

test('the boat can turn from rest and cannot sail out of the bay', () => {
  const sailing=createWorkshopSailing();
  const startZ=sailing.pose.z;
  for(let i=0;i<60;i++) sailing.step(1/60,0,1);
  assert.ok(sailing.pose.yaw>1 && sailing.pose.z===startZ);
  for(let i=0;i<1200;i++) sailing.step(1/60,1,0);
  assert.ok(Math.hypot(sailing.pose.x/22,(sailing.pose.z+7)/26)<1.001);
  assert.ok(sailing.pose.x>11);
});

test('moving and turning leaves a wake that fades after the boat stops', () => {
  const sailing=createWorkshopSailing();
  for(let i=0;i<90;i++) sailing.step(1/60,1,.37);
  assert.ok(sailing.wake.length>6);
  const first=sailing.wake[0], last=sailing.wake.at(-1);
  assert.ok(last.z<first.z && last.yaw>first.yaw+.15);
  for(let i=0;i<300;i++) sailing.step(1/60,0,0);
  assert.equal(sailing.wake.length,0);
});
