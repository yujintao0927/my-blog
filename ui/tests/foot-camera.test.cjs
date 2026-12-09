const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

function footCamera() {
  const source = join(__dirname, '..', 'foot-camera.js');
  assert.ok(existsSync(source), 'The independent walking camera should be available.');
  return runInNewContext(readFileSync(source,'utf8')+'\ncreateFootCamera()');
}

test('a reversal in the main street leaves the camera aligned down the street', () => {
  const camera=footCamera();
  for(let i=0;i<120;i++) camera.update({x:.60,z:-5,yaw:i<60?0:Math.PI},1/60);
  assert.ok(Math.abs(camera.yaw)<.01);
  const view=camera.frame({x:.60,z:-5},0);
  assert.ok(view.eye.y>3.35 && view.eye.z>-2.0);
  assert.ok(view.focus.z<-5 && view.focus.y>.45 && view.focus.y<1.3);
});

test('the view turns gradually into the side streets and follows the new axis', () => {
  for (const side of [-1,1]) {
    const camera=footCamera();
    camera.update({x:side*2.40,z:-13},1/60);
    assert.ok(Math.abs(camera.yaw)<.05);
    camera.update({x:side*9,z:-13},1/60);
    assert.ok(Math.abs(camera.yaw)<.18);
    for(let i=0;i<126;i++) camera.update({x:side*10,z:-13},1/60);
    assert.ok(camera.yaw * -side > 1.14);
    const view=camera.frame({x:side*10,z:-13},1);
    assert.ok((view.eye.x-side*10)*side < -3);
    assert.ok((view.focus.x-side*10)*side > .6);
  }
});

test('held input keeps its direction through a camera turn while a new press follows the view', () => {
  const camera=footCamera();
  camera.update({x:0,z:-13},1);
  assert.ok(camera.input(1,0).x>.98);
  for(let i=0;i<120;i++) camera.update({x:10,z:-13},1/60);
  const held=camera.input(1,0);
  assert.ok(held.x>.98 && Math.abs(held.z)<.025);
  camera.release();
  const forward=camera.input(0,-1);
  assert.ok(forward.x>.93 && forward.z<0);
});

test('starting to walk at a new location immediately uses that street’s bearing', () => {
  const camera = footCamera();
  camera.update({x:-8,z:-13}, 1);
  assert.ok(camera.input(0,-1).x < -.93);

  const exit = {x:8,z:-13};
  camera.reset(exit);
  assert.ok(camera.frame(exit,0).eye.x < 3);
  const firstMove = camera.input(0,-1);
  assert.ok(firstMove.x > .93 && firstMove.z < 0);
});

test('manual look turns the camera and held movement in the same direction', () => {
  const camera = footCamera();
  const pose = {x:0,z:-5};
  assert.ok(camera.input(0,-1).z < -.99);
  camera.look(-Math.PI/2,0);

  for (let i = 0; i < 60; i++) camera.update(pose,1/60);
  const view = camera.frame(pose,0);
  assert.ok(view.eye.x < -5 && view.focus.x > 1);
  assert.ok(camera.input(0,-1).x > .99);
});

test('manual look keeps elevation in range and reset restores the street framing', () => {
  const camera = footCamera();
  const pose = {x:0,z:-5};
  const initial = camera.frame(pose,0);

  camera.look(0,10);
  const raised = camera.frame(pose,0);
  assert.ok(raised.eye.y > initial.eye.y && raised.eye.z > pose.z + 1);
  camera.look(0,-20);
  const lowered = camera.frame(pose,0);
  assert.ok(lowered.eye.y < initial.eye.y && lowered.eye.y > lowered.focus.y);

  camera.look(-1,0);
  camera.reset(pose);
  assert.deepEqual(camera.frame(pose,0),initial);
});
