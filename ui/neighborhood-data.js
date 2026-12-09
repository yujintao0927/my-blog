// Local +Z is the entrance façade. Door positions and footprints are shared by the scene and physics.
const islandBuildings=[
  ['workshop-room','潮门船屋','boathouse',-7.5,3.4,6.8,4.8,Math.PI/2],
  ['reading-room','岩层档案馆','archive',-32,-17.6,7.6,5.5,Math.PI*.30],
  ['screen-room','星盘观测所','observatory',-71,-109,8.1,6.3,.15],
  ['garage-room','发车工棚','garage',-15,-7.2,6.6,5.2,Math.PI*.60],
  ['tea-room','风谷补给站','canteen',-101,-33,6.4,5.4,-.50],
  ['pottery-room','红土试验站','depot',-77,18,7.3,6.0,-.23],
  ['post-room','风旗邮所','post',70,-28,5.7,4.7,Math.PI*.70],
  ['ferry-room','东岬救生站','rescue',155,-39.8,8,5.7,-.75],
  ['garden-room','山脊温室','glasshouse',27,-104,8.4,5,-.15],
  ['moon-room','高岬信号站','signal',88,-85,5.9,5.4,-.35]
].map(([id,name,style,x,z,w,d,yaw])=>({id,name,style,x,z,w,d,yaw}));
const nightRooms=islandBuildings.map(b=>{
  const reach=b.d/2+1.05;
  return {id:b.id,name:b.name,x:b.x+Math.sin(b.yaw)*reach,z:b.z+Math.cos(b.yaw)*reach,
    yaw:b.yaw,theme:b.style,clue:'房门预留，内部尚未开放。'};
});
