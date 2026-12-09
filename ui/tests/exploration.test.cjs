const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const { runInThisContext } = require('node:vm');

const root = join(__dirname, '..');
function read(file) {
  const path = join(root, file);
  assert.ok(existsSync(path), file + ' should be available in the standalone prototype');
  return readFileSync(path, 'utf8');
}
function map() {
  return runInThisContext(read('map.js') + '\ncreateNightMap()');
}

test('the main street reaches its end and the junction leads into both side streets', () => {
  const layout = map();
  for (const [x, z] of [[0, 4.7], [0, -13], [-12, -13], [13, -13], [0, -29]]) {
    assert.ok(layout.canStand(x, z, .20), `accessible at ${x}, ${z}`);
  }
  assert.ok(!layout.canStand(3.3, -7, .20));
  assert.ok(!layout.canStand(-3.3, -7, .20));
  assert.ok(!layout.canStand(14, -5, .20));
  assert.ok(!layout.canStand(0, -46, .20));
  assert.ok(!layout.canStand(1.6, 2.6, .20));
});

let R;
let createDrive;
let layout;
function go(drive, seconds, input = {}) {
  for (let i = 0; i < Math.round(seconds * 120); i++) drive.step(1 / 120, input);
}
before(async () => {
  const library = join(root, 'vendor', 'rapier.js');
  if (!existsSync(library) || !existsSync(join(root, 'drive.js'))) return;
  R = runInThisContext(read('vendor/rapier.js') + '\nRAPIER');
  await R.init();
  createDrive = runInThisContext(read('drive.js') + '\ncreateNightDrive');
  layout = map();
});

function drive() {
  assert.ok(createDrive, 'The physical vehicle controller should be available.');
  return createDrive(R, layout);
}

test('the car accelerates up the lane, brakes, and backs up', () => {
  const car = drive();
  go(car, .65);
  const start = car.pose.z;
  go(car, 1.0, {throttle: 1});
  assert.ok(car.pose.z < start - 1.3, JSON.stringify(car.pose));
  const fast = car.pose.speed;
  assert.ok(fast > 2);
  go(car, .5, {brake: true});
  assert.ok(car.pose.speed < fast * .35);
  const stop = car.pose.z;
  go(car, .95, {throttle: -1});
  assert.ok(car.pose.z > stop + .8);
});

test('front steering tracks the direction of travel and the chassis stops at a wall', () => {
  const car = drive();
  car.place(0, -13.3, Math.PI);
  go(car, .7);
  go(car, .77, {throttle: 1, steer: -1});
  assert.ok(car.pose.x < -.30, JSON.stringify(car.pose));
  car.place(0, -37.2, Math.PI);
  go(car, 2.0, {throttle: 1, boost: true});
  assert.ok(car.pose.z > -41.06 && car.pose.speed < .10, JSON.stringify(car.pose));
});

test('braking after a boost keeps the chassis low and stops the car', () => {
  const car = drive();
  go(car, 1.4, {throttle: 1, boost: true});
  assert.ok(car.pose.speed > 8.0);
  let roofHeight = 0;
  for (let i = 0; i < 108; i++) {
    car.step(1/120, {brake: true});
    roofHeight = Math.max(roofHeight, car.pose.y);
  }
  assert.ok(roofHeight < .48 && car.pose.speed < .36,
    JSON.stringify({roofHeight, speed:car.pose.speed}));
});

test('the bumper transfers momentum to a loose crate and reset restores its place', () => {
  const car = drive();
  const first = car.props[0].spawn;
  car.place(first.x + 3.7, first.z, -Math.PI / 2);
  go(car, 1.7, {throttle: 1});
  const after = car.props[0].body.translation();
  assert.ok(after.x < first.x - .30, JSON.stringify(after));
  car.reset();
  const restored = car.props[0].body.translation();
  assert.ok(Math.abs(restored.x - first.x) < .001 && Math.abs(restored.z - first.z) < .001);
});

function followRoute(car,route) {
  for (const [x,z] of route) {
    const distance=()=>Math.hypot(x-car.pose.x,z-car.pose.z);
    for(let i=0;i<1_700 && distance()>=.95;i++){
      const p=car.pose;
      const difference=Math.atan2(x-p.x,z-p.z)-p.yaw;
      const turn=Math.atan2(Math.sin(difference),Math.cos(difference));
      car.step(1/120,{
        throttle:p.speed<(Math.abs(turn)>.27?1.95:3.70)?1:0,
        steer:-Math.max(-1,Math.min(1,turn*3.4))
      });
    }
    assert.ok(distance()<.95,`Reached ${x},${z} from the adjacent street`);
  }
}

test('a car can make each turn at the crossroads from the starting street', () => {
  for (const side of [-1,1]) followRoute(drive(),[[0,-7.9],[0,-11.4],[side*2.2,-13],[side*5.8,-13],[side*12,-13]]);
});

test('the car can drive through the kiln bypass, over the bridge and back via the west lane', () => {
  followRoute(drive(),[[0,-7.9],[0,-11.4],[2.2,-13],[13,-13],[15.1,-13.8],[16.8,-16.3],
    [16.05,-23.8],[14.1,-26.3],[12.55,-29.7],[12.55,-38],[10.3,-39.5],[0,-39.5],
    [-9,-39.5],[-10.63,-37.5],[-10.63,-22.5],[-10.7,-14.3],[-8.2,-13],[0,-13]]);
});
