// The route graph, shoreline and ground surface describe the same island in metres.
function createNightMap() {
  const coasts=[
    [[-29,44],[-12,34],[-5,15],[4.5,8],[4.5,-9],[-5,-20],[3,-35],[9,-47],[27,-56],[42,-59],[55,-71],[61,-80],[58,-93],[69,-101],[64,-118],[73,-134],[49,-149],[28,-145],[5,-157],[-14,-149],[-31,-159],[-49,-150],[-68,-155],[-88,-142],[-104,-147],[-118,-131],[-132,-110],[-129,-90],[-147,-75],[-140,-57],[-155,-43],[-148,-27],[-159,-12],[-149,5],[-134,8],[-128,23],[-108,28],[-103,40],[-87,51],[-70,44],[-59,54],[-41,49]],
    [[31,-12],[33,-1],[45,6],[60,2],[73,-12],[79,-25],[94,-20],[106,-30],[110,-50],[103,-64],[113,-88],[101,-105],[85,-111],[68,-96],[73,-81],[60,-67],[54,-46],[36,-42],[41,-27]],
    [[139,-38],[132,-25],[138,-9],[157,-2],[167,-9],[178,-7],[190,-21],[186,-38],[195,-50],[184,-62],[169,-65],[160,-58],[145,-62],[138,-53]]
  ];
  const bounds={minX:-168,maxX:202,minZ:-166,maxZ:60};
  const spawn={x:0,z:2.2,yaw:0},parking={x:-2.5,z:-1.8,yaw:Math.PI};
  const dock={id:'island-dock',name:'潮门埠',x:12.8,z:1.6,yaw:Math.PI/2,
    boat:{x:14,y:-.62,z:4.3,yaw:Math.PI/2}};
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  function inside(x,z,ring) {
    let hit=false;
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const [a,b]=ring[i],[c,d]=ring[j];
      if((b>z)!==(d>z) && x<(c-a)*(z-b)/(d-b)+a) hit=!hit;
    }
    return hit;
  }
  const islandAt=(x,z)=>coasts.findIndex(ring=>inside(x,z,ring));
  function altitude(x,z) {
    // Smooth folds make the same climb driveable from both directions. The port opens at mean high tide.
    const hill=(cx,cz,rx,rz,h)=>h*Math.exp(-(((x-cx)/rx)**2+((z-cz)/rz)**2));
    const raw=hill(-62,-105,52,41,38)+hill(-128,-48,31,38,15)+hill(22,-98,38,48,19)+
      hill(89,-82,38,32,29)+hill(168,-45,37,34,21)+hill(-68,27,35,24,7)+
      hill(48,-29,23,24,6.3)+hill(-28,-47,23,28,6.4);
    return Math.max(0,raw-.75);
  }
  const step=3, x0=-171,z0=-168, nx=127,nz=79;
  const grid=new Float32Array(nx*nz);
  for(let j=0;j<nz;j++) for(let i=0;i<nx;i++) grid[j*nx+i]=altitude(x0+i*step,z0+j*step);
  function groundAt(x,z) {
    const u=clamp((x-x0)/step,0,nx-1.0001), v=clamp((z-z0)/step,0,nz-1.0001);
    const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,k=j*nx+i;
    return a+b<=1 ? grid[k]+a*(grid[k+1]-grid[k])+b*(grid[k+nx]-grid[k]) :
      grid[k+nx+1]+(1-a)*(grid[k+nx]-grid[k+nx+1])+(1-b)*(grid[k+1]-grid[k+nx+1]);
  }
  const verts=[],indices=[],coastEdges=[],memo=new Map(),crossings=new Map();
  const points=Array.from({length:nx*nz},(_,k)=>{
    const x=x0+k%nx*step,z=z0+Math.floor(k/nx)*step;
    return {x,z,y:grid[k],land:islandAt(x,z)>=0,k};
  });
  function vertex(p) {
    if(!memo.has(p)) {memo.set(p,verts.length/3);verts.push(p.x,p.y,p.z);}
    return memo.get(p);
  }
  function shore(a,b) {
    const key=Math.min(a.k,b.k)*nx*nz+Math.max(a.k,b.k);
    if(crossings.has(key)) return crossings.get(key);
    let low=0,high=1;
    for(let n=0;n<11;n++){
      const m=(low+high)/2;
      if((islandAt(a.x+(b.x-a.x)*m,a.z+(b.z-a.z)*m)>=0)===a.land) low=m;else high=m;
    }
    const t=(low+high)/2,p={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t};
    crossings.set(key,p);return p;
  }
  function triangle(a,b,c) {
    if(!a.land&&!b.land&&!c.land) return;
    if(a.land&&b.land&&c.land) {indices.push(vertex(a),vertex(b),vertex(c));return;}
    const polygon=[],cuts=[];
    for(const [p,q] of [[a,b],[b,c],[c,a]]) {
      if(p.land) polygon.push(p);
      if(p.land!==q.land){const v=shore(p,q);cuts.push(v);polygon.push(v);}
    }
    if(cuts.length===2) coastEdges.push(cuts);
    for(let i=2;i<polygon.length;i++) indices.push(vertex(polygon[0]),vertex(polygon[i-1]),vertex(polygon[i]));
  }
  for(let j=0;j<nz-1;j++)for(let i=0;i<nx-1;i++){
    const k=j*nx+i;
    triangle(points[k],points[k+nx],points[k+1]);
    triangle(points[k+1],points[k+nx],points[k+nx+1]);
  }
  const terrain={vertices:new Float32Array(verts),indices:new Uint32Array(indices),coastEdges,step,x0,z0};
  const roads=[];
  function road(id,name,width,kind,points){
    // Round the switchbacks in the road geometry and cartography together.
    const path=[points[0]];
    for(let i=1;i<points.length-1;i++) {
      const p=points[i-1],q=points[i],r=points[i+1];
      const inD=Math.hypot(p[0]-q[0],p[1]-q[1]),outD=Math.hypot(r[0]-q[0],r[1]-q[1]);
      const cut=Math.min(5,inD*.29,outD*.29);
      const a=q.map((v,k)=>v+(p[k]-v)*cut/inD),b=q.map((v,k)=>v+(r[k]-v)*cut/outD);
      for(let n=0;n<=4;n++){const t=n/4;path.push(q.map((v,k)=>(1-t)**2*a[k]+2*(1-t)*t*v+t*t*b[k]));}
    }
    path.push(points.at(-1));roads.push({id,name,width,kind,points:path});
  }
  road('harbor','潮门港道',7.2,'road',[[0,6],[0,-7],[-7,-13],[-18,-18],[-31,-30],[-38,-48],[-28,-65],[-10,-73],[15,-79],[43,-79]]);
  road('west','红土外环',7.6,'road',[[0,6],[-16,12],[-32,24],[-54,29],[-74,25],[-96,18],[-114,7],[-132,-12],[-136,-33],[-128,-47],[-120,-68],[-125,-86],[-117,-108],[-100,-129],[-82,-134],[-64,-124]]);
  road('ridge','天脊回头弯',6.3,'ridge',[[-64,-124],[-56,-113],[-65,-104],[-84,-98],[-85,-89],[-62,-90],[-41,-101],[-38,-109],[-14,-113],[8,-121],[36,-116],[45,-100],[43,-79]]);
  road('cut','白岩穿山线',5.8,'dirt',[[-128,-47],[-102,-44],[-86,-32],[-69,-29],[-53,-39],[-38,-48]]);
  road('descent','背风坡道',5.3,'dirt',[[-85,-89],[-94,-75],[-74,-57],[-60,-52],[-47,-57],[-28,-65]]);
  road('islet','风塔环线',6.4,'road',[[37,-12],[51,-11],[57,-21],[64,-34],[78,-43],[94,-42],[101,-54],[95,-65],[79,-78]]);
  road('beacon','赤冠岬道',5.4,'ridge',[[79,-78],[84,-94],[96,-94],[100,-77],[95,-65]]);
  road('outer','雾礁环线',5.7,'road',[[146,-38],[151,-29],[147,-17],[159,-12],[174,-17],[181,-32],[179,-49],[169,-54],[155,-51],[146,-38]]);
  const decks=[{id:'launch',x:8.5,z:1,y:0,w:4.4,h:.29,d:14,yaw:Math.PI/2,pitch:0}];
  function segment(id,a,b,w,h) {
    const dx=b[0]-a[0],dz=b[2]-a[2],d=Math.hypot(dx,dz);
    return {id,x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,z:(a[2]+b[2])/2,w,h,d:d+.015,
      yaw:Math.atan2(dx,dz),pitch:Math.atan2(b[1]-a[1],d)};
  }
  function bridge(id,name,a,b,rise,width,count){
    const ya=groundAt(...a),yb=groundAt(...b);let last=[a[0],ya,a[1]];
    for(let i=1;i<=count;i++) {
      const t=i/count,next=[a[0]+(b[0]-a[0])*t,ya+(yb-ya)*t+rise*Math.sin(t*Math.PI)**2,a[1]+(b[1]-a[1])*t];
      decks.push({...segment(id,last,next,width,.52),guarded:i>1&&i<count});last=next;
    }
    road(id,name,width,'bridge',[a,b]);
  }
  bridge('redspan','朱弦飞桥',[0,-7],[37,-12],2.35,6.3,12);
  bridge('skyspan','云脊高架',[43,-79],[79,-78],5.3,6.1,14);
  bridge('eastspan','长风跨海桥',[94,-42],[146,-38],5.8,6.6,16);
  const ramps=[];
  for(const [id,x,z,dir,len,lift] of [['launch-ramp',-59,25,-1,8,2.05],['landing-ramp',-75,25,1,9,1.3],
      ['east-ramp',159,-23,1,8.7,2.7],['east-landing',176,-23,-1,9.6,1.7]]) {
    const a=[x-dir*len/2,z],b=[x+dir*len/2,z];
    ramps.push(segment(id,[a[0],groundAt(...a)+.04,a[1]],[b[0],groundAt(...b)+lift,b[1]],3.5,.24));
  }
  const walls=islandBuildings.map(b=>({x:b.x,z:b.z,y:groundAt(b.x,b.z)+1.85,w:b.w,h:4.8,d:b.d,yaw:b.yaw,building:true}));
  const crags=[
    {x:45,z:-31,rx:4.8,rz:4.1,h:14.2},{x:55,z:-31,rx:3.9,rz:4.1,h:12.8},
    {x:-35,z:-85,rx:9.3,rz:7.1,h:16},{x:-111,z:-96,rx:7.9,rz:6.5,h:21},
    {x:-118,z:-22,rx:6.2,rz:7.1,h:10.6},{x:-80,z:39,rx:5.2,rz:4.3,h:9.7},
    {x:168,z:-39,rx:6.8,rz:6.6,h:13},{x:20,z:-137,rx:8.4,rz:6.5,h:15},
    {x:82,z:-66,rx:4.1,rz:3.6,h:9.1}
  ];
  for(const o of crags) walls.push({x:o.x,z:o.z,y:groundAt(o.x,o.z)+o.h*.47,w:o.rx*1.58,d:o.rz*1.55,h:o.h*.94,yaw:0});
  for(const d of decks.filter(deck=>deck.guarded))for(const side of [-1,1]){
    const u=side*(d.w/2+.13);
    walls.push({x:d.x+Math.cos(d.yaw)*u,z:d.z-Math.sin(d.yaw)*u,y:d.y+.41,
      w:.14,h:.82+Math.abs(Math.tan(d.pitch)*d.d),d:d.d+.03,yaw:d.yaw});
  }
  walls.push({x:1.9,z:6.9,y:1.47,w:.82,d:.82,h:2.94,yaw:0});
  function local(rect,x,z) {
    const dx=x-rect.x,dz=z-rect.z,s=Math.sin(rect.yaw),c=Math.cos(rect.yaw);
    return [dx*c-dz*s,dx*s+dz*c];
  }
  function contains(rect,x,z,r=0){const [u,v]=local(rect,x,z);return Math.abs(u)<=rect.w/2+r && Math.abs(v)<=rect.d/2+r;}
  const surfaces=[...decks,...ramps];
  function heightAt(x,z) {
    let h=islandAt(x,z)<0?-2.5:groundAt(x,z);
    for(const deck of surfaces) if(contains(deck,x,z)) h=Math.max(h,deck.y+Math.tan(deck.pitch)*local(deck,x,z)[1]);
    return h;
  }
  function groundSafe(x,z) {return islandAt(x,z)>=0 || decks.some(d=>contains(d,x,z));}
  function canStand(x,z,r=0) {
    return !walls.some(o=>contains(o,x,z,r)) && groundSafe(x-r,z-r) && groundSafe(x+r,z-r) &&
      groundSafe(x-r,z+r) && groundSafe(x+r,z+r);
  }
  function districtAt(x,z) {
    if(x>126) return '雾礁岛';
    if(x>65&&z<-61) return '赤冠高岬';
    if(x>26&&z>-62) return '风塔岛';
    if(z<-78) return '天脊高地';
    if(x<-89) return '白岩峡谷';
    if(x<-35&&z>0) return '红土海岸';
    return '潮门港';
  }
  const gates=[[0,-4.9,0,7.3],[20,-9.7,1.70,6.3],[54,-16,-.54,6.8],[77,-42,1.62,6.6],
    [97,-57,.39,6.4],[79,-78,1.49,6.3],[51,-78.8,1.54,6.5],[13,-79,1.74,6.7],
    [-30,-61,-.58,6.9],[-18,-18,.91,7]];
  const course={name:'三岬海峡拉力',gates:gates.map(([x,z,yaw,width])=>({x,z,yaw,width}))};
  return {bounds,coasts,terrain,roads,spawn,parking,dock,berth:dock,decks,ramps,walls,crags,props:[],
    course,groundAt,heightAt,canStand,districtAt,islandAt};
}
