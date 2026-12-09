const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const camera=runInNewContext(readFileSync(join(__dirname,'..','foot-camera.js'),'utf8')+'\ncreateFootCamera');
const pose={x:62,y:32,z:-81,yaw:0,speed:0};
test('on the ridge the walking camera follows terrain elevation and frames the traveller',()=>{
  const c=camera();
  const hill=c.frame(pose,0),port=c.frame({...pose,y:0},0);
  assert.ok(Math.abs(hill.eye.y-port.eye.y-32)<1e-10);
  assert.ok(Math.abs(hill.focus.y-port.focus.y-32)<1e-10);
  assert.ok(hill.eye.z>pose.z && hill.focus.z<pose.z);
  assert.ok(c.frame(pose,1).fov>hill.fov);
});
test('a held move follows a steady bearing through a bend until release',()=>{
  const c=camera();
  const first=c.input(0,-1);
  const turn={...pose,yaw:Math.PI/2,speed:3};
  c.update(turn,1/60);
  assert.ok(c.yaw>0 && c.yaw<.1);
  for(let i=0;i<240;i++)c.update(turn,1/60);
  assert.deepEqual(c.input(0,-1),first);
  c.release();
  assert.ok(c.input(0,-1).x < -.99);
});
test('orbit can redirect a held move and parked camera remains steady',()=>{
  const c=camera();
  c.input(0,-1);
  c.look(-Math.PI/2,.1);
  assert.ok(c.input(0,-1).x>.99);
  for(let i=0;i<240;i++)c.update({...pose,yaw:2.7},1/60);
  assert.equal(c.yaw,-Math.PI/2);
  c.reset({...pose,yaw:1.8});
  assert.equal(c.yaw,1.8);
});
test('camera limits remain above the subject while looking up or down',()=>{
  const c=camera();
  c.look(0,200);
  const high=c.frame(pose,0);
  c.look(0,-400);
  const low=c.frame(pose,0);
  assert.ok(high.eye.y>low.eye.y && low.eye.y>low.focus.y);
});
