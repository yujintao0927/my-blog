const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const source=file=>readFileSync(join(__dirname,'..',file),'utf8');
const {map,project,rooms}=runInNewContext(
  ['neighborhood-data.js','map.js','island-chart.js'].map(source).join('\n')+
  '\nconst map=createNightMap();({map,rooms:nightRooms,project:islandChartProjection(map.bounds,900,640).point})'
);
test('every coast, road, gate, boarding point and door fits the same world projection',()=>{
  for(const [x,z] of [...map.coasts.flat(),...map.roads.flatMap(road=>road.points),
    ...[...map.course.gates,map.dock,...rooms].map(p=>[p.x,p.z])]) {
    const [px,py]=project(x,z);
    assert.ok(px>0 && px<900 && py>0 && py<640);
  }
  const start=project(0,0);
  assert.ok(project(20,0)[0]>start[0]);
  assert.ok(project(0,-20)[1]<start[1]);
});
