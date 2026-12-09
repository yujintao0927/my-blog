function createIslandInstruments(canvas,map) {
  const chart=document.createElement('canvas');
  chart.width=chart.height=660;
  const ctx=chart.getContext('2d');
  const {minX,maxX,minZ,maxZ}=map.bounds;
  const scale=Math.min(630/(maxX-minX),630/(maxZ-minZ));
  const X=x=>(x-(minX+maxX)/2)*scale+330;
  const Z=z=>(z-(minZ+maxZ)/2)*scale+330;
  function path(points) {
    ctx.beginPath();
    points.forEach(([x,z],i)=>i ? ctx.lineTo(X(x),Z(z)) : ctx.moveTo(X(x),Z(z)));
  }
  ctx.fillStyle='#123640';ctx.fillRect(0,0,660,660);
  for (const coast of map.coasts) {
    path(coast);ctx.closePath();ctx.fillStyle='#45645c';ctx.fill();
    ctx.strokeStyle='#80a6a0';ctx.lineWidth=2;ctx.stroke();
  }
  ctx.lineJoin='round';ctx.lineCap='round';
  for (const road of map.roads) {
    path(road.points);ctx.lineWidth=Math.max(2,road.width*scale*.56);
    ctx.strokeStyle='#c2c5a5';ctx.stroke();
  }
  const dial=canvas.getContext('2d');
  let lastStamp=-Infinity;
  return (pose,car,target)=>{
    const now=performance.now();
    if(now-lastStamp<100)return;
    lastStamp=now;
    const w=canvas.width,h=canvas.height;
    const radius=(car?61:42)*scale;
    dial.fillStyle='#123640';dial.fillRect(0,0,w,h);
    dial.drawImage(chart,X(pose.x)-radius,Z(pose.z)-radius,radius*2,radius*2,0,0,w,h);
    function dot(point,color,size) {
      let dx=(X(point.x)-X(pose.x))*w/(2*radius);
      let dz=(Z(point.z)-Z(pose.z))*h/(2*radius);
      const factor=Math.max(1,Math.abs(dx)/(w*.46),Math.abs(dz)/(h*.44));
      dx/=factor;dz/=factor;
      dial.beginPath();dial.arc(w/2+dx,h/2+dz,size,0,Math.PI*2);
      dial.fillStyle=color;dial.fill();dial.lineWidth=2;dial.strokeStyle='#112f34';dial.stroke();
    }
    if(target) dot(target,'#ff9f42',8);
    if(Math.hypot(map.dock.x-pose.x,map.dock.z-pose.z)<radius/scale) dot(map.dock,'#8aede3',5);
    dial.save();dial.translate(w/2,h/2);dial.rotate(car ? Math.PI-pose.yaw : -pose.yaw);
    dial.beginPath();dial.moveTo(0,-10);dial.lineTo(7,7);dial.lineTo(0,4);dial.lineTo(-7,7);
    dial.closePath();dial.fillStyle='#fff4c5';dial.fill();dial.lineWidth=2;dial.strokeStyle='#233c3a';dial.stroke();dial.restore();
  };
}
