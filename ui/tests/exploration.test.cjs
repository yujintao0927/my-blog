const {test,before}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInThisContext,runInNewContext}=require('node:vm');
const source=name=>readFileSync(join(__dirname,'..',name+'.js'),'utf8');
let R,map,createDrive;
before(async()=>{
  R=runInThisContext(source('vendor/rapier')+'\nRAPIER');
  await R.init();
  map=runInThisContext(source('neighborhood-data')+'\n'+source('map')+'\ncreateNightMap()');
  createDrive=runInThisContext(source('drive')+'\ncreateNightDrive');
});
function simulate(d,seconds,controls) {
  for(let i=0;i<Math.round(seconds*120);i++)d.step(1/120,controls);
  return d.pose;
}
test('the buggy accelerates, stops and backs up through its parking position',()=>{
  const d=createDrive(R,map);
  const start={...d.pose};
  assert.ok(start.grounded);
  simulate(d,.8,{throttle:1});
  assert.ok(d.pose.z < start.z-2 && d.pose.speed>6);
  simulate(d,.9,{brake:true});
  assert.ok(d.pose.speed<.3);
  const stop=d.pose.z;
  simulate(d,1.3,{throttle:-1});
  assert.ok(d.pose.z>stop+2);
});
test('a driver can steer in either direction and contact a real building wall',()=>{
  const d=createDrive(R,map);
  for (const side of [-1,1]) {
    d.place(0,0,Math.PI);
    simulate(d,.6,{parked:true});
    simulate(d,.62,{throttle:1,steer:side});
    assert.ok(side*d.pose.x>.20);
  }
  const b=map.walls.find(w=>w.building);
  const sx=Math.sin(b.yaw),cz=Math.cos(b.yaw),distance=b.d/2+4.4;
  d.place(b.x+sx*distance,b.z+cz*distance,b.yaw+Math.PI);
  simulate(d,.7,{parked:true});
  simulate(d,1.3,{throttle:1});
  const front=(d.pose.x-b.x)*sx+(d.pose.z-b.z)*cz;
  assert.ok(front>b.d/2+.55 && front<b.d/2+1.4,JSON.stringify(d.pose));
});
test('braking holds an unattended buggy on a steep ridge until the driver returns',()=>{
  const d=createDrive(R,map);
  d.place(-74,-90,Math.PI/2);
  simulate(d,1.4,{parked:true});
  const start={...d.pose};
  assert.ok(start.y>10 && start.grounded);
  simulate(d,12,{parked:true});
  assert.ok(Math.hypot(d.pose.x-start.x,d.pose.z-start.z)<.01);
  simulate(d,.9,{throttle:1});
  assert.ok(d.pose.speed>3);
});
test('driving onto the timber jump launches all four wheels, then the buggy lands on the runout',()=>{
  const d=createDrive(R,map);
  const ramp=map.ramps.find(r=>r.id==='launch-ramp');
  const sx=Math.sin(ramp.yaw),cz=Math.cos(ramp.yaw);
  d.place(ramp.x-sx*(ramp.d/2+7),ramp.z-cz*(ramp.d/2+7),ramp.yaw);
  simulate(d,.7,{parked:true});
  let airtime=0,gap=0,landed=false;
  for(let i=0;i<450;i++){
    d.step(1/120,{throttle:1,boost:true});
    if(!d.pose.grounded) {
      airtime+=1/120;
      gap=Math.max(gap,d.pose.y-d.pose.groundY);
    } else if(airtime>.2) landed=true;
  }
  assert.ok(airtime>.45 && gap>1.2 && landed,JSON.stringify({airtime,gap,landed}));
  assert.ok(d.pose.upY>.5 && d.pose.speed>9);
});
test('the red suspension bridge connects its two islands under real wheel contact',()=>{
  const d=createDrive(R,map);
  const bridge=map.roads.find(r=>r.id==='redspan');
  const [a,b]=bridge.points,dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
  d.place(a[0],a[1],Math.atan2(dx,dz));
  simulate(d,.8,{parked:true});
  let seaFrames=0,contacts=0;
  for(let i=0;i<850;i++){
    d.step(1/120,{throttle:d.pose.speed<8?1:0});
    if(map.islandAt(d.pose.x,d.pose.z)<0){
      seaFrames++;
      if(d.pose.grounded)contacts++;
    }
    if((d.pose.x-a[0])*dx/len+(d.pose.z-a[1])*dz/len>len+1)break;
  }
  assert.ok(seaFrames>100 && contacts>seaFrames*.85);
  assert.equal(map.islandAt(d.pose.x,d.pose.z),1);
});
test('falling into open water restores the most recent safe stop and leaves the cargo in place',()=>{
  const d=createDrive(R,{...map,props:[{x:0,z:-4,w:.6,h:.4,d:.5}]});
  d.place(52,-17,0);
  simulate(d,2.1,{parked:true});
  const safe={...d.pose};
  const box=d.props[0].body;
  box.setTranslation({x:2,y:.21,z:-4},true);
  d.place(121,9,0);
  simulate(d,1.1,{});
  assert.ok(Math.hypot(d.pose.x-safe.x,d.pose.z-safe.z)<1);
  assert.ok(Math.abs(box.translation().x-2)<.03);
  d.recover();
  assert.ok(Math.abs(box.translation().x-2)<.03);
  d.reset();
  assert.ok(Math.abs(box.translation().x)<.01);
});
test('the shipped renderer and physical tyres paint the road only during an actual skid',()=>{
  const T=runInThisContext(source('vendor/three')+'\nTHREE');
  const build=runInThisContext(source('visitor')+'\n'+source('car')+'\nbuildStreetCar');
  const scene=new T.Scene(),d=createDrive(R,map),car=build(T,scene,d);
  simulate(d,.6,{throttle:1});
  car.render({parked:false});
  const tracks=scene.children.find(n=>n.isMesh && n.material.polygonOffset);
  assert.equal(tracks.geometry.drawRange.count,0);
  for(let i=0;i<60;i++){
    d.step(1/120,{steer:1,brake:true});
    car.render({parked:false,brake:true});
  }
  assert.ok(tracks.geometry.drawRange.count>=12);
  const data=tracks.geometry.attributes.position.array;
  assert.ok(Math.abs(data[1]-map.heightAt(data[0],data[2]))<.1);
});

test('the entire timed rally can be driven from the parking bay using steering, gas and brakes',()=>{
  const T=runInNewContext(source('vendor/three')+'\nTHREE');
  const makeRally=runInNewContext(source('island-rally')+'\ncreateIslandRally',{
    document:{createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})}
  });
  const d=createDrive(R,map);
  const finishes=[];
  const rally=makeRally(T,new T.Scene(),map,time=>finishes.push(time));
  const course=[[-1.7,-5.5],[0,-7],[4,-7.6],[15,-9],[27,-10.65],[37,-12],[48,-11.4],
    [51,-11],[57,-21],[64,-34],[78,-43],[94,-42],[101,-54],[96.8,-60.5],[95,-65],
    [79,-78],[70,-78.3],[51,-78.8],[43,-79],[15,-79],[-10,-73],[-28,-65],[-38,-48],
    [-31,-30],[-18,-18],[-7,-13]];
  const gates=new Set();
  let distance=0,waypoint=0;
  for(let tick=0;tick<120*65 && waypoint<course.length && !finishes.length;tick++){
    const [x,z]=course[waypoint];
    const p=d.pose;
    const dx=x-p.x,dz=z-p.z;
    if(Math.hypot(dx,dz)<(waypoint===0?1:1.75)){waypoint++;continue;}
    const angle=Math.atan2(dx,dz)-p.yaw;
    const error=Math.atan2(Math.sin(angle),Math.cos(angle));
    const target=Math.abs(error)>.65?3.2:Math.abs(error)>.25?5.6:9;
    const previous={x:p.x,z:p.z};
    d.step(1/120,{throttle:p.speed<target?1:0,brake:p.speed>target+1,
      steer:-Math.max(-1,Math.min(1,error*2.2))});
    const travelled=Math.hypot(previous.x-p.x,previous.z-p.z);
    assert.ok(travelled<1,'no rescue or discontinuity along the route');
    distance+=travelled;
    rally.step(p,1/120);
    gates.add(rally.index);
  }
  assert.equal(finishes.length,1);
  assert.equal(gates.size,map.course.gates.length);
  assert.ok(distance>300 && finishes[0]>25);
  assert.ok(Math.abs(finishes[0]-rally.best)<.001);
});
