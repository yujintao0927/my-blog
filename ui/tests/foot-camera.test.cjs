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

test('turning in place leaves the camera aligned down the street', () => {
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

test('a brief sidestep leaves the view steady, but a sustained turn quickly brings the camera behind', () => {
  const camera = footCamera();
  const pose = {x:0,z:-5,speed:1.35};
  const dt = 1 / 120;
  const right = camera.input(1,0);
  for (let i = 0; i < 12; i++) camera.update(pose,dt,right);
  assert.ok(Math.abs(camera.yaw) < .04);

  for (let i = 0; i < 60; i++) camera.update(pose,dt,right);
  const view = camera.frame(pose,0);
  assert.ok(view.eye.x < -5 && view.focus.x > 1);
  assert.ok(camera.input(1,0).x > .98);

  camera.release();
  for (let i = 0; i < 60; i++) camera.update({...pose,speed:0},dt);
  assert.ok(camera.frame(pose,0).eye.x < -5);
});

test('a fresh key press uses the visible heading while the camera is still turning', () => {
  const camera = footCamera();
  const move = camera.input(0,-1,-Math.PI/2);
  assert.ok(move.x > .99 && Math.abs(move.z) < .01);
});
