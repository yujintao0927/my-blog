const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');
const source = readFileSync(join(__dirname,'..','harbor-play.js'),'utf8');
const driveSource = readFileSync(join(__dirname,'..','drive.js'),'utf8');
const {createPierMotion, canProjectAtPier, harborProjectionCards} = runInNewContext(source +
  '\n'+driveSource+'\n({createPierMotion, canProjectAtPier, harborProjectionCards})');

test('walking and driving across the pier ring each bell once with speed-dependent sway', () => {
  function cross(speed) {
    const notes = [];
    const pier = createPierMotion(tone => notes.push(tone));
    let peak = 0;
    for (let x=-2.5; x>=-9; x-=speed/60) {
      pier.update(1/60,{x,z:-13.2,speed},false);
      peak = Math.max(peak,...pier.bells.map(bell => Math.abs(bell.angle)));
    }
    return {notes,peak};
  }
  const walk = cross(1.35);
  const car = cross(6.65);
  assert.equal(walk.notes.length,3);
  assert.deepEqual(car.notes,walk.notes);
  assert.ok(car.peak>walk.peak);
});

test('a motionless visitor, reduced motion and a visitor on another road have stable pier feedback', () => {
  const notes = [];
  const pier = createPierMotion(tone => notes.push(tone));
  for (let i=0; i<120; i++) pier.update(1/60,{x:-3.8,z:-13,speed:0},false);
  assert.equal(notes.length,0);
  for (let x=-2; x>=-9; x-=.04) pier.update(1/60,{x,z:-24,speed:2.4},false);
  assert.equal(notes.length,0);
  for (let x=-2; x>=-9; x-=.04) pier.update(1/60,{x,z:-13,speed:2.4},true);
  assert.equal(notes.length,3);
  assert.ok(pier.bells.every(bell => bell.angle===0));
});

test('projection is reachable at the lever on foot and from a parked car, away from the screening room door', () => {
  assert.ok(canProjectAtPier({x:-12.7,z:-13.7,speed:1.3},'foot'));
  assert.ok(canProjectAtPier({x:-11,z:-13.7,speed:.12},'car'));
  assert.equal(canProjectAtPier({x:-11,z:-13.7,speed:2},'car'),false);
  assert.equal(canProjectAtPier({x:-12.69,z:-16.4,speed:0},'foot'),false);
});

test('screening respects the featured switch and the published project order', async () => {
  const site = {homeSections:[{id:'featured',enabled:false}]};
  const catalog = {site:async () => site,featured:async () => assert.fail('hidden feature was requested')};
  assert.equal((await harborProjectionCards(catalog)).length,0);
  site.homeSections[0].enabled = true;
  catalog.featured = async () => [{type:'article',id:'a'}, {type:'project',id:'waves',title:'海浪'}, {type:'project',id:'sail',title:'帆'}, {type:'project'}];
  const cards = await harborProjectionCards(catalog);
  assert.equal(cards.map(card => card.title).join('/'),'海浪/帆');
  assert.equal(cards[0].id,'waves');
});

test('the pier and projector mount with the same trimmed Three.js build shipped to visitors', () => {
  const three = readFileSync(join(__dirname,'..','vendor','three.js'),'utf8');
  function element() { return {append(){},setAttribute(){},addEventListener(){},getContext(){ return {}; }}; }
  const sandbox = {console,document:{createElement:element,querySelector:element}};
  sandbox.window = sandbox;
  const {T,mount} = runInNewContext(three+'\n'+driveSource+'\n'+source+'\n({T:THREE,mount:createHarborPlay})',sandbox);
  const scene = new T.Scene();
  const play = mount(T,scene,{chime(){},setFilm(){}});
  play.update(1/60,{x:0,z:0,speed:0},'foot',true);
  assert.ok(scene.children.some(child => child.children.some(part => part.isInstancedMesh)));
});

test('real wheel contact on the bridge compresses the suspension at touring and cruising speed', async () => {
  const {runInThisContext} = require('node:vm');
  const load = (file,expression) => runInThisContext(readFileSync(join(__dirname,'..',file),'utf8')+'\n'+expression);
  const R = load('vendor/rapier.js','RAPIER');
  await R.init();
  const layout = load('map.js','createNightMap()');
  const drive = runInNewContext(driveSource+'\ncreateNightDrive');
  for (const speed of [2.4,6.65,9.35]) {
    const car = drive(R,layout);
    car.place(7,-13,-Math.PI/2);
    for (let i=0;i<120;i++) car.step(1/120,{parked:true});
    const heights = [], suspension = [];
    for (let i=0;i<1500 && car.pose.x> -10;i++) {
      car.step(1/120,{throttle:car.pose.speed<speed ? 1 : 0,boost:speed>7});
      if (car.pose.x< -3 && car.pose.x> -8.5) {
        heights.push(car.pose.y);
        suspension.push(car.wheels.wheelSuspensionLength(0));
        assert.ok(car.pose.upY>.97 && car.pose.y<.56,'vehicle remains low and upright');
      }
    }
    assert.ok(car.pose.x< -9.9,'vehicle cleared the pier');
    assert.ok(Math.max(...heights)-Math.min(...heights)>.007,'body follows the uneven deck');
    assert.ok(Math.max(...suspension)-Math.min(...suspension)>.025,'front suspension works over the joints');
    car.world.free();
  }
});
