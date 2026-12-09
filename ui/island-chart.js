// All three projections (paint, touch and route selection) use island metres.
function islandChartProjection(bounds,width,height) {
  const margin=Math.min(width,height)*.095;
  const scale=Math.min((width-2*margin)/(bounds.maxX-bounds.minX),
    (height-2*margin)/(bounds.maxZ-bounds.minZ));
  const cx=(bounds.minX+bounds.maxX)/2, cz=(bounds.minZ+bounds.maxZ)/2;
  return {scale,point:(x,z)=>[width/2+(x-cx)*scale,height/2+(z-cz)*scale]};
}

function drawIslandTerrain(ctx,map,projection) {
  const {width,height}=ctx.canvas;
  const {point,scale}=projection;
  ctx.fillStyle='#183d4b';ctx.fillRect(0,0,width,height);
  ctx.strokeStyle='#6ca3a445';ctx.lineWidth=1;
  const bounds=map.bounds;
  for(let x=Math.ceil(bounds.minX/50)*50;x<bounds.maxX;x+=50) {
    const [cx]=point(x,0);
    ctx.beginPath();ctx.moveTo(cx,0);ctx.lineTo(cx,height);ctx.stroke();
  }
  for(let z=Math.ceil(bounds.minZ/50)*50;z<bounds.maxZ;z+=50) {
    const [,cy]=point(0,z);
    ctx.beginPath();ctx.moveTo(0,cy);ctx.lineTo(width,cy);ctx.stroke();
  }
  function line(points,closed=false) {
    ctx.beginPath();
    points.forEach(([x,z],i)=>i?ctx.lineTo(...point(x,z)):ctx.moveTo(...point(x,z)));
    if (closed) ctx.closePath();
  }
  ctx.lineJoin='round';ctx.lineCap='round';
  for(const coast of map.coasts) {
    line(coast,true);
    for(const [thickness,color] of [[26,'#335f6a'],[14,'#5b9294'],[5,'#bad3be']]) {
      ctx.strokeStyle=color;ctx.lineWidth=thickness;ctx.stroke();
    }
    ctx.fillStyle='#b7bf9e';ctx.fill();
    ctx.save();
    ctx.clip();
    // Marching squares traces real elevation, including the two sides of a pass.
    const step=Math.max((bounds.maxX-bounds.minX)/85,(bounds.maxZ-bounds.minZ)/65);
    const x0=Math.min(...coast.map(([x])=>x)),z0=Math.min(...coast.map(([,z])=>z));
    const nx=Math.ceil((Math.max(...coast.map(([x])=>x))-x0)/step);
    const nz=Math.ceil((Math.max(...coast.map(([,z])=>z))-z0)/step);
    const heights=Array.from({length:nz+1},(_,iz)=>Array.from({length:nx+1},
      (_,ix)=>map.heightAt(x0+ix*step,z0+iz*step)));
    for (let iz=0;iz<nz;iz++) for(let ix=0;ix<nx;ix++) {
      const corners=[[ix,iz],[ix+1,iz],[ix+1,iz+1],[ix,iz+1]];
      const hs=corners.map(([x,z])=>heights[z][x]);
      for (let h=Math.max(4,4*Math.ceil(Math.min(...hs)/4));h<Math.max(...hs);h+=4) {
        const hits=[];
        for(let c=0;c<4;c++) {
          const next=(c+1)%4;
          if ((hs[c]>=h)===(hs[next]>=h)) continue;
          const t=(h-hs[c])/(hs[next]-hs[c]);
          const [ax,az]=corners[c],[bx,bz]=corners[next];
          hits.push(point(x0+(ax+(bx-ax)*t)*step,z0+(az+(bz-az)*t)*step));
        }
        ctx.strokeStyle=h%16===0?'#62785ac9':'#74815a7a';
        ctx.lineWidth=h%16===0?1.8:.9;
        ctx.beginPath();
        for(let i=1;i<hits.length;i+=2) {ctx.moveTo(...hits[i-1]);ctx.lineTo(...hits[i]);}
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  for(const road of map.roads) {
    if (!road.points?.length) continue;
    line(road.points);
    const w=Math.max(2,road.width*scale);
    ctx.strokeStyle=road.kind==='bridge'?'#284451':'#7a8470';
    ctx.lineWidth=w+2;ctx.stroke();
    ctx.lineWidth=w;
    ctx.strokeStyle=({bridge:'#ffcf77',ridge:'#eab36b',dirt:'#c8b588'})[road.kind] || '#e9e6c9';
    ctx.stroke();
    if (road.kind==='bridge') {
      ctx.strokeStyle='#725943';ctx.lineWidth=1.5;ctx.setLineDash([5,5]);ctx.stroke();ctx.setLineDash([]);
    }
  }
  const pier=map.decks.find(deck=>deck.id==='launch');
  if (pier) {
    const dx=Math.sin(pier.yaw)*pier.d/2,dz=Math.cos(pier.yaw)*pier.d/2;
    line([[pier.x-dx,pier.z-dz],[pier.x+dx,pier.z+dz]]);
    ctx.lineWidth=Math.max(2,pier.w*scale);ctx.strokeStyle='#d0ae7d';ctx.stroke();
  }
  for(const ramp of map.ramps) {
    const [x,y]=point(ramp.x,ramp.z);
    ctx.beginPath();ctx.moveTo(x-6,y+3);ctx.lineTo(x+5,y-5);ctx.lineTo(x+5,y+3);ctx.closePath();
    ctx.fillStyle='#8f412f';ctx.fill();
  }
  const metreScale=Math.max(10,10*Math.floor(width/(5*scale*10)));
  ctx.fillStyle='#dce8dd';ctx.font='500 15px system-ui';ctx.textAlign='left';
  ctx.fillText(metreScale+' m',22,height-29);
  ctx.fillRect(22,height-23,metreScale*scale,2);
  ctx.fillRect(22,height-26,2,5);ctx.fillRect(22+metreScale*scale-2,height-26,2,5);
  ctx.textAlign='center';ctx.fillText('N',width-32,29);
  ctx.beginPath();ctx.moveTo(width-32,36);ctx.lineTo(width-26,57);ctx.lineTo(width-32,52);ctx.lineTo(width-38,57);ctx.closePath();ctx.fill();
}

function createIslandChart(host,canvas,onRoute) {
  const base=document.createElement('canvas');
  canvas.width=base.width=900;
  canvas.height=base.height=640;
  const selection=document.createElement('select');
  selection.setAttribute('aria-label','选择岛上目的地');
  const depart=document.createElement('button');
  depart.type='button';depart.className='chart-depart';depart.textContent='设为目的地';
  const navigation=document.createElement('div');
  navigation.className='chart-nav';
  navigation.append(selection,depart);
  const rallyLabel=document.createElement('label');
  rallyLabel.className='chart-course';
  const rallySwitch=document.createElement('input');
  rallySwitch.type='checkbox';
  rallyLabel.append(rallySwitch,'显示拉力赛门');
  const legend=document.createElement('div');
  legend.className='chart-legend';
  for (const [name,label] of [['bridge','跨海桥'],['ridge','山脊路'],['ramp','跳台'],['position','当前位置']]) {
    const key=document.createElement('span');
    key.className='chart-key-'+name;key.textContent=label;legend.append(key);
  }
  legend.append(rallyLabel);
  host.append(canvas,legend,navigation);
  let island=null,points=[],projection=null,visitor=null;

  function paint() {
    const ctx=canvas.getContext('2d');
    ctx.drawImage(base,0,0);
    if (rallySwitch.checked) {
      ctx.font='bold 15px system-ui';ctx.textAlign='center';
      island.course.gates.forEach((gate,i)=>{
        const [x,y]=projection.point(gate.x,gate.z);
        ctx.fillStyle='#943a2e';ctx.strokeStyle='#fff3d7';ctx.lineWidth=1.5;
        ctx.beginPath();ctx.arc(x,y,10,0,2*Math.PI);ctx.fill();ctx.stroke();
        ctx.fillStyle='#fff4de';ctx.fillText(String(i+1),x,y+5);
      });
    }
    for(const site of points) {
      const [x,y]=projection.point(site.x,site.z);
      const dock=site.id===island.dock.id;
      ctx.fillStyle=dock?'#254e5b':'#6a7762';
      ctx.strokeStyle='#f8e9c2';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.arc(x,y,dock?7:4.5,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    const chosen=points.find(p=>p.id===selection.value);
    const [mx,my]=projection.point(chosen.x,chosen.z);
    ctx.fillStyle='#263d42';ctx.strokeStyle='#ffcf77';ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(mx,my,12,0,Math.PI*2);ctx.stroke();
    ctx.font='500 21px "Microsoft YaHei",sans-serif';ctx.textAlign='left';
    const w=ctx.measureText(chosen.name).width+22;
    const tx=Math.max(5,Math.min(canvas.width-w-5,mx-w/2));
    const ty=my<50?my+15:my-49;
    ctx.fillRect(tx,ty,w,32);
    ctx.fillStyle='#ffedc9';ctx.fillText(chosen.name,tx+11,ty+23);
    const [x,y]=projection.point(visitor.x,visitor.z);
    ctx.fillStyle='#b63d2c';ctx.strokeStyle='#fffbe6';ctx.lineWidth=2.5;
    ctx.beginPath();ctx.arc(x,y,6.5,0,2*Math.PI);ctx.fill();ctx.stroke();
  }
  selection.addEventListener('change',paint);
  rallySwitch.addEventListener('change',paint);
  depart.addEventListener('click',()=>onRoute(selection.value));
  canvas.addEventListener('click',event=>{
    if (!island) return;
    const box=canvas.getBoundingClientRect();
    const x=(event.clientX-box.left)/box.width,y=(event.clientY-box.top)/box.height;
    let nearest=null, distance=24;
    for(const site of points) {
      const [sx,sy]=projection.point(site.x,site.z);
      const d=Math.hypot((x-sx/canvas.width)*box.width,(y-sy/canvas.height)*box.height);
      if(d<distance){distance=d;nearest=site;}
    }
    if (nearest) {selection.value=nearest.id;paint();}
  });
  return function draw(map,position) {
    if (map!==island) {
      island=map;
      projection=islandChartProjection(map.bounds,canvas.width,canvas.height);
      drawIslandTerrain(base.getContext('2d'),map,projection);
      points=[map.dock,{...map.course.gates[0],id:'rally-start',name:'拉力发车线'},...nightRooms];
      selection.replaceChildren();
      for(const site of points) {
        const option=document.createElement('option');
        option.value=site.id;option.textContent=site.name;
        selection.append(option);
      }
    }
    visitor=position;
    paint();
  };
}
