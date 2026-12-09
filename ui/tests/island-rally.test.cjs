const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const read=file=>readFileSync(join(__dirname,'..',file),'utf8');
const saved=new Map();
const {crossedIslandGate,createIslandRally}=runInNewContext(
  read('island-rally.js')+'\n({crossedIslandGate,createIslandRally})',{
    localStorage:{getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)},
    document:{createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})}
  }
);
const T=runInNewContext(read('vendor/three.js')+'\nTHREE');
test('a high-speed crossing counts only within the gate and on its bridge deck',()=>{
  const gate={x:2,z:0,width:5,yaw:Math.PI/2};
  assert.ok(crossedIslandGate({x:0,y:11,z:1},{x:4,y:11,z:1},gate,10));
  assert.ok(!crossedIslandGate({x:0,y:0,z:0},{x:4,y:0,z:0},gate,10));
  assert.ok(!crossedIslandGate({x:0,y:11,z:3},{x:4,y:11,z:3},gate,10));
});
test('checkpoints are ordered, rescue cancels the run and a completed time survives reload',()=>{
  const gates=[0,4,8].map(z=>({x:0,z,yaw:0,width:4}));
  const map={course:{gates},heightAt:()=>0};
  const finishes=[];
  const run=createIslandRally(T,new T.Scene(),map,(...result)=>finishes.push(result));
  const move=(x,z)=>run.step({x,y:.4,z},.1);
  move(0,-1);move(0,1);
  assert.equal(run.index,1);
  move(0,35);
  assert.equal(run.index,0);
  move(0,-1);move(0,1);move(5,3);move(5,6);move(5,9);
  assert.equal(run.index,1);
  move(1,6);move(0,3);move(0,6);move(0,9);
  assert.equal(run.index,0);
  assert.equal(finishes.length,1);
  assert.equal(finishes[0][2],true);
  assert.equal(createIslandRally(T,new T.Scene(),map,()=>{}).best,finishes[0][0]);
});
