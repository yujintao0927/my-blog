const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const script = join(__dirname, '..', 'walk.js');
function walk() {
  assert.ok(existsSync(script), 'The street movement controller should be available.');
  return runInNewContext(readFileSync(join(__dirname, '..', 'map.js'), 'utf8') +
    '\n' + readFileSync(script, 'utf8') + '\ncreateStreetWalk()');
}

function step(controller, x, z, seconds, hz = 60) {
  for (let i = 0; i < Math.round(seconds * hz); i++) controller.update(x, z, 1 / hz);
  return controller.pose;
}

test('diagonal input does not run faster, and release brings the visitor to a stop', () => {
  const straight = walk();
  const diagonal = walk();
  const z0 = straight.pose.z;
  const distance = z0 - step(straight, 0, -1, .65).z;
  const at = step(diagonal, 1, -1, .65);
  assert.ok(at.x > .45);
  assert.ok(Math.abs(Math.hypot(at.x, at.z - z0) - distance) < .04);
  const halted = step(straight, 0, 0, .9).z;
  assert.ok(Math.abs(step(straight, 0, 0, 1).z - halted) < .002);
  assert.ok(straight.pose.gait < .02);
});

test('sprint makes forward and diagonal movement faster and release restores walking pace', () => {
  const visitor = walk();
  const diagonal = walk();
  for (let i = 0; i < 36; i++) {
    visitor.update(0,-1,1/60,undefined,true);
    diagonal.update(1,-1,1/60,undefined,true);
  }
  assert.ok(visitor.pose.speed > 2.1);
  assert.ok(Math.abs(diagonal.pose.speed - visitor.pose.speed) < .03);
  step(visitor,0,-1,.4);
  assert.ok(visitor.pose.speed > 1.3 && visitor.pose.speed < 1.4);
});

test('the visitor eases into a look up after slowing near the workshop while facing it', () => {
  const visitor = walk();
  step(visitor, 0, -1, 1.65);
  step(visitor, -1, 0, 1.15);
  const y0 = visitor.pose.headPitch;
  assert.ok(y0 < .20, 'Walking past does not snap the head up.');
  const paused = step(visitor, 0, 0, 1.0);
  assert.ok(paused.headPitch > .31 && paused.headPitch < .60);
  assert.ok(Math.abs(paused.headYaw) < .66);
  const leaving = step(visitor, 1, 0, .75);
  assert.ok(leaving.headPitch < .12);
});

test('the board draws a smaller glance, bounded by the walking area', () => {
  const visitor = walk();
  step(visitor, 0, -1, 1.35);
  step(visitor, 1, 0, 1);
  const at = step(visitor, 0, 0, 1);
  assert.ok(at.x > .75 && at.x < 1.85);
  assert.ok(at.headPitch > .10 && at.headPitch < .37);
  step(visitor, 1, 0, 2);
  assert.ok(visitor.pose.x < 1.85, 'The visitor stays on the street side of the board.');
});

test('the visitor notices the upstairs room only after turning towards it', () => {
  const visitor = walk();
  step(visitor, 0, -1, 5.55);
  const passing = step(visitor, 0, 0, .85);
  assert.ok(passing.headPitch < .07);
  step(visitor, -1, 0, .86);
  const looking = step(visitor, 0, 0, 1.1);
  assert.ok(looking.headPitch > .38);
  assert.ok(step(visitor, 0, 0, 3).headPitch < .06);
});

test('reset returns the visitor to the entrance with their head and stride at rest', () => {
  const visitor = walk();
  step(visitor, 0, -1, 3);
  assert.ok(visitor.pose.z < 1.5 && visitor.pose.gait > .8);
  visitor.reset();
  assert.equal(visitor.pose.z, 4.7);
  assert.equal(visitor.pose.headPitch, 0);
  assert.equal(visitor.pose.gait, 0);
});

test('a grounded foot stays planted through the stance as movement advances', () => {
  const visitor = walk();
  const a = visitor.footPose(0, .13);
  const b = visitor.footPose(0, .23);
  assert.equal(a.lift, 0);
  assert.equal(b.lift, 0);
  assert.ok(Math.abs(b.z - a.z - .1) < .00001);
  assert.ok(visitor.footPose(0, .56).lift > .04);
});
