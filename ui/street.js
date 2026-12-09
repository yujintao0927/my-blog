// An open-air road trip across three islands. Distances and slopes come from the playable map.
function buildStreet(T,scene,map) {
  let seed=82017;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const range=(a,b)=>a+(b-a)*rand();
  const choose=a=>a[Math.floor(rand()*a.length)];
  const up=new T.Vector3(0,1,0), temp=new T.Group(),color=new T.Color();
  const shapes={
    box:new T.BoxGeometry(1,1,1),pipe:new T.CylinderGeometry(1,1,1,12),
    taper:new T.CylinderGeometry(.72,1,1,8),roof:new T.CylinderGeometry(.045,1,1,4),
    stone:new T.IcosahedronGeometry(1,0), ball:new T.SphereGeometry(1,16,10),
    tank:new T.CylinderGeometry(1,1,1,24), pine:new T.CylinderGeometry(.17,1,1,7)
  };
  const pigment=new T.MeshStandardMaterial({color:0xffffff,roughness:.83});
  const batches=new Map();
  function stamp(shape,tint,x,y,z,w,h,d,yaw=0,pitch=0,roll=0) {
    temp.position.set(x,y,z);
    temp.rotation.set(pitch,yaw,roll,'YXZ');
    temp.scale.set(w,h,d);temp.updateMatrix();
    addInstance(shape,tint,temp.matrix);
  }
  function addInstance(shape,tint,matrix) {
    if(!batches.has(shape)) batches.set(shape,[]);
    batches.get(shape).push([matrix.clone(),tint]);
  }
  function rod(a,b,r,tint,shape='pipe'){
    const vx=b[0]-a[0],vy=b[1]-a[1],vz=b[2]-a[2],l=Math.hypot(vx,vy,vz);
    temp.position.set((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);
    temp.quaternion.setFromUnitVectors(up,new T.Vector3(vx/l,vy/l,vz/l));
    temp.scale.set(r,l,r);temp.updateMatrix();addInstance(shape,tint,temp.matrix);
  }
  function flush(){
    for(const [shape,instances] of batches) {
      const mesh=new T.InstancedMesh(shapes[shape],pigment,instances.length);
      instances.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,color.set(c));});
      mesh.receiveShadow=true;mesh.castShadow=true;scene.add(mesh);
    }
    batches.clear();
  }
  const facePositions=[],faceColors=[];
  function tri(a,b,c,tint){
    color.set(tint);facePositions.push(...a,...b,...c);
    for(let n=0;n<3;n++)faceColors.push(color.r,color.g,color.b);
  }
  function quad(a,b,c,d,tint){tri(a,b,c,tint);tri(a,c,d,tint);}
  function faces(){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(new Float32Array(facePositions),3));
    geo.setAttribute('color',new T.BufferAttribute(new Float32Array(faceColors),3));
    geo.computeVertexNormals();const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,side:2,roughness:.93}));
    mesh.receiveShadow=true;scene.add(mesh);
  }
  function label(word,x,y,z,yaw,w,h,ground='#13484d',fill='#fff3ce'){
    const c=document.createElement('canvas');c.width=512;c.height=112;
    const ctx=c.getContext('2d');ctx.fillStyle=ground;ctx.fillRect(0,0,c.width,c.height);
    ctx.strokeStyle=fill;ctx.lineWidth=3;ctx.strokeRect(9,9,494,94);
    ctx.fillStyle=fill;ctx.font='bold 55px "Microsoft YaHei","PingFang SC",sans-serif';ctx.textAlign='center';
    ctx.textBaseline='middle';ctx.fillText(word,256,56,455);
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
    const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex,side:2}));
    mesh.rotation.y=yaw;mesh.position.set(x,y,z);scene.add(mesh);
  }
  const water=buildIslandWater(T,scene);
  const sea=-.70;
  const {vertices,indices,coastEdges}=map.terrain;
  const earthy=['#6e9b80','#78a488','#83ae8c','#80a289','#739f83'];
  for(let k=0;k<indices.length;k+=3){
    const v=[0,1,2].map(j=>Array.from(vertices.subarray(indices[k+j]*3,indices[k+j]*3+3)));
    const [x,y,z]=v[0];
    const meadow=Math.sin(x*.14+z*.046)+.53*Math.sin(z*.20-x*.10);
    const base=x>128?'#b9ab80':z>-36&&x<-54?'#ae745a':y>24?'#8f9d92':
      meadow>1?'#a1b18b':meadow<-.8?'#659685':choose(earthy);
    const shade=color.set(base).multiplyScalar(.90+.07*Math.sin(x*.12+z*.09)+range(0,.065));
    tri(...v,shade);
  }
  for (const [a,b] of coastEdges) {
    // Three exposed sediment beds run continuously around every headland.
    const strata=[[-3.6,-.8,'#385960'],[-.8,.06,'#5c7c80'],[.06,.22,'#98ada6'],[.22,.56,'#6c8684'],[.56,.70,'#aeb6a3'],[.70,.93,'#839589'],[.93,1,'#bcc2a5']];
    for(const [lo,hi,c] of strata) {
      const face=(p,f)=>[p.x,f<0?f:sea+(p.y-sea)*f,p.z];
      quad(face(a,lo),face(b,lo),face(b,hi),face(a,hi),c);
    }
    if(rand()<.70){
      const cx=(a.x+b.x)/2,cz=(a.z+b.z)/2;
      const dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz);
      if(l>.4) stamp('box',choose(['#a5ded0','#c8e5cf','#95d8ca']),cx,-.684,cz,.19,.012,l*.80,Math.atan2(dx,dz));
    }
  }

  // Clip each paved strip against the exact terrain triangles. Narrow lines then remain
  // on the asphalt when a long switchback twists across a steep cell.
  function cutPolygon(poly,distance) {
    const out=[];
    for(let n=0;n<poly.length;n++){
      const p=poly[n],q=poly[(n+1)%poly.length],a=distance(p),b=distance(q);
      if(a>=0)out.push(p);
      if((a>=0)!==(b>=0)){
        const f=a/(a-b);out.push([p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f]);
      }
    }
    return out;
  }
  function drape(corners,height,tint) {
    const {x0,z0,step}=map.terrain;
    const xs=corners.map(p=>p[0]),zs=corners.map(p=>p[1]);
    const i0=Math.floor((Math.min(...xs)-x0)/step),i1=Math.floor((Math.max(...xs)-x0)/step);
    const j0=Math.floor((Math.min(...zs)-z0)/step),j1=Math.floor((Math.max(...zs)-z0)/step);
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const x=x0+i*step,z=z0+j*step;
      let poly=cutPolygon(corners,p=>p[0]-x);
      poly=cutPolygon(poly,p=>x+step-p[0]);poly=cutPolygon(poly,p=>p[1]-z);poly=cutPolygon(poly,p=>z+step-p[1]);
      if(poly.length<3)continue;
      for(const sign of [-1,1]){
        const half=cutPolygon(poly,p=>sign*(p[0]-x+p[1]-z-step));
        const p=half.map(([xx,zz])=>[xx,map.groundAt(xx,zz)+height,zz]);
        for(let k=2;k<p.length;k++)tri(p[0],p[k-1],p[k],tint);
      }
    }
  }
  function roadStrip(points,width,height,tint,lateral=0) {
    const normals=points.slice(1).map((b,i)=>{
      const a=points[i],l=Math.hypot(b[0]-a[0],b[1]-a[1]);
      return [(b[1]-a[1])/l,-(b[0]-a[0])/l];
    });
    function border(i,side){
      const a=normals[Math.max(0,i-1)],b=normals[Math.min(i,normals.length-1)];
      const nx=(a[0]+b[0])*.5,nz=(a[1]+b[1])*.5;
      const scale=(lateral+side*width/2)/Math.max(.35,nx*nx+nz*nz);
      return [points[i][0]+nx*scale,points[i][1]+nz*scale];
    }
    for(let j=1;j<points.length;j++) {
      drape([border(j-1,1),border(j-1,-1),border(j,-1),border(j,1)],height,tint);
    }
  }
  const roadSegments=[];
  for(const road of map.roads){
    for(let i=1;i<road.points.length;i++)roadSegments.push([road.points[i-1],road.points[i],road.width]);
    if(road.kind==='bridge') continue;
    const dirt=road.kind==='dirt';
    roadStrip(road.points,road.width+1.3,.014,dirt?'#ad7958':'#c8b698');
    roadStrip(road.points,road.width,.026,dirt?'#c48d69':'#526471');
    if(dirt) continue;
    for(const side of [-1,1])roadStrip(road.points,.105,.043,'#f4e4b9',side*(road.width/2-.30));
    let since=1;
    for(let i=1;i<road.points.length;i++) {
      const a=road.points[i-1],b=road.points[i],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);
      while(since<l){
        const x=a[0]+dx*since/l,z=a[1]+dz*since/l;
        const span=Math.min(1.65,l-since);
        if(span>.3)roadStrip([[x,z],[x+dx*span/l,z+dz*span/l]],.14,.045,'#efd397');
        since+=5.3;
      }
      since-=l;
    }
  }
  // Flat quay court at the base of the springboard and boat jetty.
  for(let ix=0;ix<6;ix++)for(let iz=0;iz<8;iz++){
    const x=-4.8+ix*1.52,z=-4.8+iz*1.54;
    if(x>=-3.6)continue;
    stamp('box',choose(['#d8c7a4','#decaaa','#ccb99a']),x,map.groundAt(x,z)+.036,z,1.50,.07,1.52);
  }

  const steel='#204452',red='#cf4526',orange='#e98543',cream='#f3d7a9',blue='#377c85';
  const decks=map.decks;
  function deckPoint(d,u,v,h=0){
    return [d.x+Math.cos(d.yaw)*u+Math.sin(d.yaw)*v,d.y+Math.tan(d.pitch)*v+h,d.z-Math.sin(d.yaw)*u+Math.cos(d.yaw)*v];
  }
  function deckStripe(d,u,y,w,c) {
    const at=deckPoint(d,u,0,y);
    stamp('box',c,...at,w,.035,d.d/Math.cos(d.pitch)+.02,d.yaw,-d.pitch);
  }
  for(const d of decks){
    const port=d.id==='launch';
    stamp('box',port?'#835b43':steel,d.x,d.y-d.h/2,d.z,d.w,d.h,d.d/Math.cos(d.pitch),d.yaw,-d.pitch);
    deckStripe(d,0,.012,d.w-.05,port?'#b88d61':'#586b6f');
    if(port){
      for(let v=-d.d/2;v<d.d/2;v+=.37) {
        const p=deckPoint(d,0,v,.045);
        stamp('box',choose(['#c69e71','#ceaa7d','#bc8c63']),...p,d.w,.052,.354,d.yaw);
      }
      for(let v=-5;v<7;v+=3.3)for(const u of [-1,1]){
        const p=deckPoint(d,u*(d.w/2-.12),v);
        stamp('pipe',steel,p[0],-.61,p[2],.13,1.8,.13);
        stamp('pipe',cream,p[0],.27,p[2],.15,.12,.15);
      }
    }else{
      for(const side of [-1,1]){
        deckStripe(d,side*(d.w/2-.22),.042,.115,cream);
        if (!d.guarded) continue;
        const a=deckPoint(d,side*(d.w/2+.13),-d.d/2),b=deckPoint(d,side*(d.w/2+.13),d.d/2);
        rod([a[0],a[1]+.66,a[2]],[b[0],b[1]+.66,b[2]],.071,red);
        rod([a[0],a[1]+.34,a[2]],[b[0],b[1]+.34,b[2]],.035,steel);
        rod(a,[a[0],a[1]+.70,a[2]],.061,steel);
      }
      deckStripe(d,0,.04,.10,'#e6bf72');
    }
  }
  for(const road of map.roads.filter(r=>r.kind==='bridge')) {
    const spans=decks.filter(d=>d.id===road.id);
    const width=road.width;
    const frame=road.id==='redspan'?red:road.id==='skyspan'?'#b56d28':'#356a74';
    const height=road.id==='redspan'?11.4:road.id==='skyspan'?15:17;
    for (const n of [Math.floor(spans.length*.27),Math.floor(spans.length*.74)]) {
      const d=spans[n];
      for(const side of [-1,1]){
        const foot=deckPoint(d,side*(width/2+.60),0,-.75),cap=deckPoint(d,side*(width/2-.55),0,height);
        rod(foot,cap,.39,frame);
        rod([foot[0],sea-1,foot[2]],foot,.57,'#bebba6');
        stamp('box',cream,cap[0],cap[1]-.54,cap[2],.62,.43,.66,d.yaw);
        for(const off of [-4,-2,2,4]){
          const anchor=spans[Math.max(0,Math.min(spans.length-1,n+off))];
          const p=deckPoint(anchor,side*(width/2+.12),0,.15);
          rod([cap[0],cap[1]-.38,cap[2]],p,.041,cream);
        }
      }
      const a=deckPoint(d,-width/2+.52,0,height-.42),b=deckPoint(d,width/2-.52,0,height-.42);
      rod(a,b,.32,frame);
      const p=deckPoint(d,0,0,height-.09);
      stamp('box',cream,...p,1.06,.11,.55,d.yaw);
    }
  }
  for(const d of map.ramps) {
    stamp('box',steel,d.x,d.y-.14,d.z,d.w,.22,d.d/Math.cos(d.pitch),d.yaw,-d.pitch);
    deckStripe(d,0,.025,d.w-.12,'#cf7745');
    for(let v=-d.d/2+.5;v<d.d/2-.4;v+=1.05){
      const p=deckPoint(d,0,v,.08);
      for(const sign of [-1,1]){
        const q=deckPoint(d,sign*1.37,v-.68,.08);
        rod(p,q,.075,cream);
      }
    }
  }
  // Architectural details are drawn in a façade-local frame and then instanced.
  function house(b) {
    const y=map.groundAt(b.x,b.z),s=Math.sin(b.yaw),c=Math.cos(b.yaw);
    const pt=(u,h,v)=>[b.x+c*u+s*v,y+h,b.z-s*u+c*v];
    const solid=(shape,t,u,h,v,w,hh,d,rot=0,pitch=0,roll=0)=>stamp(shape,t,...pt(u,h,v),w,hh,d,b.yaw+rot,pitch,roll);
    const line=(a,z,r,t)=>rod(pt(...a),pt(...z),r,t);
    const front=b.d/2,w=b.w;
    const tall=b.style==='signal'?6.5:b.style==='archive'?4.9:b.style==='garage'?3.6:3.25;
    const shell=({boathouse:'#e4b477',archive:'#e3dbbf',observatory:'#efe0b5',garage:'#428280',canteen:'#e7be88',
      depot:'#bc7051',post:'#e29b58',rescue:'#e5d1a3',glasshouse:'#77aaa1',signal:'#e2d5af'})[b.style];
    solid('box','#b09d7c',0,.16,0,w+.45,.37,b.d+.4);
    solid('box',shell,0,tall/2+.26,0,w,tall,b.d);
    const glass='#294c57',deck=tall+.31;
    for(const u of [-1,1])for(const v of [-1,1]){
      const point=pt(u*w*.43,0,v*b.d*.42),floor=map.groundAt(point[0],point[2]);
      if(y-floor>.16) stamp('box','#8c9184',point[0],(y+floor)/2,point[2],.51,y-floor+.19,.51,b.yaw);
    }
    // Recessed folding portal and weather seals.
    solid('box','#714f3f',0,1.27,front+.045,1.66,2.12,.11);
    solid('box',b.style==='boathouse'?blue:'#354c46',0,1.24,front+.107,1.42,1.94,.07);
    solid('box',glass,0,1.60,front+.151,1.16,.69,.035);
    solid('box',cream,.48,1.06,front+.19,.045,.20,.04);
    for(const side of [-1,1]){
      const u=side*w*.31;
      solid('box','#715d48',u,1.77,front+.045,w*.21,1.17,.115);
      solid('box',glass,u,1.80,front+.116,w*.185,.95,.04);
      solid('box','#aac4af',u-.22,1.86,front+.14,.05,.87,.02);
      solid('box',cream,u,1.16,front+.16,w*.24,.09,.25);
      solid('box',cream,side*(w/2+.03),1.63,0,.10,.94,b.d*.48);
      solid('box',glass,side*(w/2+.10),1.65,0,.07,.77,b.d*.42);
    }
    if(b.style==='boathouse'){
      const r=w*.54;
      for(let k=0;k<14;k++){
        const a=k*Math.PI/14,bb=(k+1)*Math.PI/14;
        const top=(t,v)=>pt(r*Math.cos(t),deck+.95*Math.sin(t),v);
        quad(top(a,-front-.33),top(bb,-front-.33),top(bb,front+.46),top(a,front+.46),
          ['#347886','#41828a','#4a8990','#518e8e'][Math.floor(k/4)]);
        rod(top(a,-front-.37),top(a,front+.51),.045,'#b5b798');
        rod(top(a,front+.50),top(bb,front+.50),.10,'#c5ab77');
        tri(pt(0,deck,front+.10),top(a,front+.10),top(bb,front+.10),'#e4cd99');
      }
      for(let i=0;i<6;i++){
        solid('box',i%2?'#eddec1':'#c56849',(-.5+(i+.5)/6)*w*.84,2.49,front+.62,w*.84/6,.11,1.3,0,.10);
      }
      for(const sign of [-1,1]) {
        line([sign*w*.41,.15,front+1.10],[sign*w*.41,2.49,front+1.10],.065,steel);
        for(let i=0;i<3;i++){
          const v=-front+(i+.5)*b.d/3;
          solid('box','#355c62',sign*(w/2+.08),1.71,v,.12,1.24,b.d*.27);
          solid('box','#75a4a4',sign*(w/2+.16),1.83,v,.06,.53,b.d*.225);
          solid('box',cream,sign*(w/2+.20),1.10,v,.24,.09,b.d*.29);
        }
      }
      solid('box',cream,0,1.72,-front-.07,w*.81,1.4,.14);
      for(let i=0;i<8;i++)solid('box',i%3?'#4f8385':'#42757c',(i-3.5)*w*.09,1.73,-front-.15,w*.082,1.19,.07);
      label(b.name,...pt(0,deck+.32,front+.15),b.yaw,2.44,.49);
    }else if(b.style==='garage'||b.style==='depot'){
      const roof= b.style==='garage'?'#358486':b.style==='depot'?'#874c3f':'#4b8986';
      // Overlapping sawtooth roofs and an extended canvas porch.
      for(let i=0;i<3;i++){
        const z=-front+b.d*(i+.5)/3;
        solid('box',roof,0,deck+.29,z,w+.66,.20,b.d/3+.25,0,-.26);
        solid('box','#e2cb9d',0,deck+.20,z+b.d/6,w+.57,.38,.13);
        solid('box',glass,0,deck+.22,z+b.d/6+.076,w*.82,.18,.04);
      }
      for(let i=0;i<8;i++)solid('box',i%2?'#f3dda5':'#d66e44',(-.5+(i+.5)/8)*w*.9,2.61,front+.61,w*.90/8,.10,1.25,0,.11);
      for(const sign of [-1,1])line([sign*w*.42,.17,front+1.13],[sign*w*.42,2.55,front+1.13],.062,steel);
    }else if(b.style==='observatory'||b.style==='signal'){
      solid('pipe',cream,0,deck+.30,0,w*.42,.65,w*.42);
      if(b.style==='observatory') {
        solid('ball','#7ea8a0',0,deck+.54,0,w*.39,w*.32,w*.39);
        solid('box',glass,0,deck+w*.27,0,.42,.32,w*.54,0,-.13);
      }else{
        solid('tank',red,0,deck+1.63,0,1.68,2.85,1.68);
        solid('tank',cream,0,deck+2.10,0,1.69,.70,1.69);
        solid('tank',glass,0,deck+3.72,0,1.23,1.25,1.23);
        solid('taper',red,0,deck+4.56,0,1.56,.45,1.56);
      }
    }else if(b.style==='glasshouse'){
      for(let i=0;i<6;i++)solid('box',i%2?'#84b6b0':'#95c3b6',-w/2+(i+.5)*w/6,deck+.53,0,w/6-.06,.21,b.d+.30,0,-.18);
      for(const sign of [-1,1])solid('box',cream,sign*w*.44,deck+.17,0,.08,.30,b.d+.5);
    }else{
      for(const sign of [-1,1])solid('box',b.style==='post'?'#b25e41':'#55837c',sign*w*.255,deck+.40,0,w*.56,.20,b.d+.6,0,0,-sign*.19);
      solid('box',cream,0,deck+.65,0,.22,.20,b.d+.66);
      if(b.style==='rescue')solid('box','#bb4833',0,deck+.17,front+.23,.92,.75,.07);
    }
    if(b.style!=='boathouse')label(b.name,...pt(0,2.66,front+.14),b.yaw,2.32,.48);
  }
  islandBuildings.forEach(house);
  buildIslandLandmarks({T,scene,map,stamp,rod,tri,quad,label,range,choose,rand,roadSegments});
  flush();faces();
  scene.background=new T.Color('#8ec8d5');
  scene.fog=new T.FogExp2('#a9c8ca',.004);
  scene.add(new T.HemisphereLight('#d6ecff','#71938f',1.22));
  const sun=new T.DirectionalLight('#ffe0b2',2.35);
  sun.position.set(-54,74,41);sun.target.position.set(12,1,-16);
  sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);
  Object.assign(sun.shadow.camera,{left:-36,right:36,top:35,bottom:-35,near:.2,far:160});
  sun.shadow.normalBias=.035;sun.shadow.bias=-.00035;scene.add(sun,sun.target);
  const fill=new T.DirectionalLight('#b5e2ee',.43);fill.position.set(65,35,-80);scene.add(fill);
  const launch=buildIslandLaunch(T,scene,map.dock);
  return {animate(t,reduced=false){water.update(reduced?0:t);launch.update(t,reduced);}};
}
