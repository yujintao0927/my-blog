function buildNeighborhoodArt(art, kit, districts) {
  const {T, scene, map, canvas, texture, paint, ink, model, panel, block, rod, group, wash, glow, light, letterMaterial, tree}=art;
  const {jade,brass,timber,iron,clay,porcelain,cream,yellow,round,oval,vessel,tiledRoof,flowers,paving,house}=kit;
  const moving = new Set();
  const handlers = new Map();
  const orange=ink('#f1ad56');
  const jadeGlow=ink('#b1d7a8');
  const plaster=paint('#a49a81');
  const fern=paint('#647858');
  const waterBase=paint('#416d65',.35);
  const cloud=new T.MeshBasicMaterial({color:'#ddcb99',transparent:true,opacity:.37,depthWrite:false});

  for(const [i,lane] of map.lanes.slice(5).entries()){
    const w=lane.x2-lane.x1,d=lane.z2-lane.z1;
    const floor=panel(scene,paving(i%2 ?
      ['#6f7463','#696a56','#747968','#787666','#667260'] :
      ['#54655d','#596961','#657065','#677369','#656b5d'],
      Math.max(8,Math.round(d*1.85)),Math.max(9,Math.round(w*1.85))),
      (lane.x1+lane.x2)*.5,.003+i*.0005,(lane.z1+lane.z2)*.5,w,d);
    floor.rotation.x=-Math.PI/2;
  }

  for (const room of nightRooms.slice(4)) {
    house(scene,room,room.id==='moon-room'?3.24:3.29,2.33,plaster);
  }
  // Secondary rooftops set the edge of the street without occupying the driving lane.
  for(const [x,z,yaw,width] of [
    [-13.87,-20.34,Math.PI/2,3.22],[-7.55,-25.58,-Math.PI/2,3.0],[-21.27,-29.24,Math.PI/2,3.11],
    [-23.61,-35.72,Math.PI/2,3.68],[-21.15,-40.57,0,3.80],
    [24.22,-26.43,-Math.PI/2,3.67],[9.41,-20.44,Math.PI/2,3.00],
    [9.22,-31.19,Math.PI/2,2.14],[16.28,-37.10,-Math.PI/2,3.50],[7.19,-43.05,0,3.81],
    [-5.86,-43.02,0,3.45],[6.17,-25.34,-Math.PI/2,3.58]
  ]){
    const lot=group(scene,x,0,z,yaw);
    round(lot,plaster,0,1.31,-.85,width,2.62,1.72,.10);
    ceramicWindows(lot,width);
    tiledRoof(lot,0,2.60,-.87,width,1.84);
  }

  function ceramicWindows(lot,width){
    for (const u of [-width*.27,width*.23]) {
      round(lot,timber,u,1.59,.074,.72,.83,.16,.059);
      round(lot,ink('#6e6649'),u,1.59,.161,.56,.66,.029,.014);
      block(lot,iron,u,1.59,.182,.023,.65,.041);
      round(lot,jade[1],u,1.145,.128,.82,.104,.21,.027);
    }
  }

  function roadSign(x,z,angle,title){
    const sign=group(scene,x,0,z,angle);
    rod(sign,iron,[0,0,0],[0,2.37,0],.040);
    round(sign,timber,0,2.06,.053,1.81,.42,.112,.040);
    panel(sign,letterMaterial(title,83,'#446150','#eed3a0'),0,2.06,.115,1.70,.34);
  }
  roadSign(-12.05,-21.28,0,'桂 雨 茶 巷');
  roadSign(17.15,-21.93,0,'青 釉 窑 街');
  roadSign(-11.94,-31.20,0,'河 湾 渡 口');
  roadSign(11.53,-38.90,-Math.PI/2,'← 北 桥');
  roadSign(-11.56,-38.91,Math.PI/2,'北 桥 →');

  for (const [x,z,bend] of [[-19.97,-24.76,false],[-19.73,-29.80,true],[-23.43,-37.72,true],
    [-9.11,-41.08,true],[-5.97,-42.30,false],[6.54,-42.31,true],[22.51,-28.00,true],
    [16.38,-33.10,true],[-13.24,-35.19,false],[17.21,-18.25,true],[3.91,-27.91,true]]) {
    tree(x,z,bend);
  }
  for(const [x,z] of [[-17.37,-24.82],[-19.86,-26.72],[-18.97,-30.89],[-22.84,-38.86],
    [-16.76,-39.44],[-3.23,-30.36],[3.37,-30.5],[13.8,-31.68],[22.51,-27.77],[22.56,-25.86],
    [4.08,-41.01],[-4.48,-40.91],[14.44,-38.66]]){
    flowers(scene,x,0,z,.59);
  }

  function lantern(parent,x,y,z,scale=1){
    const lamp=group(parent,x,y,z);
    lamp.scale.setScalar(scale);
    round(lamp,timber,0,.13,0,.25,.063,.25,.02);
    round(lamp,orange,0,0,0,.158,.204,.158,.036);
    round(lamp,timber,0,-.136,0,.22,.051,.22,.018);
    for(const a of [-1,1]) for(const b of [-1,1]) block(lamp,iron,a*.091,0,b*.084,.015,.24,.014);
    glow(lamp,0,.007,.094,.67,.62,.48);
    return lamp;
  }

  // Lantern strings over the outer courts. Supporting poles sit outside the line of travel.
  for (const [x,z,span] of [[-15.95,-25.10,7.4],[17.84,-26.07,8.7],[0,-40.02,10.24]]){
    for(const side of [-1,1]){
      rod(scene,timber,[x+side*span/2,0,z],[x+side*span/2,3.03,z],.066);
    }
    for(let i=0;i<7;i++){
      const a=i/6,b=(i+1)/6;
      const h=3.08-.39*Math.sin(a*Math.PI);
      const mx=x+(a-.5)*span;
      if(i<6) rod(scene,iron,[mx,h,z],[x+(b-.5)*span,3.08-.39*Math.sin(b*Math.PI),z],.013);
      if(i>0 && i<6) lantern(scene,mx,h-.177,z,.72);
    }
  }
  for (const [x,z,intensity] of [[-16.9,-25.57,17],[17.9,-27.4,18],[-21.43,-33.18,12],[1.42,-39.84,10]]){
    light(scene,'#e9bb7e',intensity,8,x,2.12,z);
  }

  // The pond is a recessed-looking surface surrounded by stone coping and reed beds.
  const pond=group(scene,-19.815,0,-36.12);
  const pondSurface=panel(pond,waterBase,0,.018,0,5.26,4.26);
  pondSurface.rotation.x=-Math.PI/2;
  for(const side of [-1,1]){
    round(pond,clay,side*2.67,.095,0,.13,.147,4.37,.043);
    round(pond,clay,0,.095,side*2.17,5.30,.147,.125,.043);
  }
  const koi=[];
  for(let i=0;i<5;i++){
    const fish=group(pond,0,.033,0);
    oval(fish,i%2?porcelain:paint('#b17849'),0,0,0,.080,.026,.216);
    oval(fish,paint('#c38449'),0,.006,-.058,.053,.027,.092);
    oval(fish,porcelain,0,0,-.203,.088,.011,.045);
    koi.push(fish); moving.add(fish);
  }
  for(let i=0;i<14;i++){
    const x=(i*13%39)/9-2.13,z=(i*19%35)/10-1.70;
    const leaf=oval(pond,fern,x,.039,z,.130+(i%4)*.021,.015,.096);
    leaf.rotation.y=i*.74;
    if(i%4===0) oval(pond,porcelain,x,.076,z,.054,.038,.046);
  }

  function ring(parent, color) {
    const shape=new T.Shape();
    shape.absarc(0,0,1,0,Math.PI*2);
    const gap=new T.Path();
    gap.absarc(0,0,.957,0,Math.PI*2,true);
    shape.holes.push(gap);
    const mesh=model(parent,new T.ShapeGeometry(shape,36),color,0,.044,0);
    mesh.rotation.x=-Math.PI/2;
    return mesh;
  }
  const ripple=ring(pond,new T.MeshBasicMaterial({color:'#b1c7a1',transparent:true,opacity:.32,depthWrite:false}));
  ripple.position.x=1.68;
  ripple.position.z=1.15;
  ripple.visible=false;
  let fishAt=-99, lanternAt=-99;
  const paperLight=lantern(pond,2.14,.105,-1.27,.62);
  paperLight.visible=false;
  moving.add(paperLight);
  handlers.set('feed-fish',(_,t)=>{fishAt=t;});
  handlers.set('river-lantern',(_,t)=>{lanternAt=t;});

  function plinth(loc,material=timber) {
    const base=group(scene,loc.x+.53,0,loc.z);
    round(base,clay,0,.061,0,.62,.105,.50,.032);
    round(base,material,0,.245,0,.535,.332,.43,.038);
    round(base,porcelain,0,.439,0,.60,.080,.492,.023);
    return base;
  }

  const motion=[];
  const chimes=[];
  const gardenLamps=[];
  const glazes=[jade[1],porcelain,paint('#9c7656',.40),paint('#728775',.42)];
  const extraFrames=[null];
  for(let style=0;style<2;style++){
    const c=canvas(640,320);
    const gradient=c.createLinearGradient(0,0,0,320);
    gradient.addColorStop(0,style?'#375b57':'#6d5361');
    gradient.addColorStop(1,style?'#b5a96d':'#ca9568');
    c.fillStyle=gradient;c.fillRect(0,0,640,320);
    c.fillStyle='#dac99a';c.beginPath();c.arc(style?476:198,91,34,0,Math.PI*2);c.fill();
    c.fillStyle=style?'#465f58':'#645853';
    c.beginPath();c.moveTo(0,201);c.lineTo(143,148);c.lineTo(255,218);c.lineTo(390,167);
    c.lineTo(516,217);c.lineTo(640,183);c.lineTo(640,320);c.lineTo(0,320);c.closePath();c.fill();
    c.fillStyle='#5a4433';
    if(style){c.fillRect(315,199,8,47);c.fillRect(281,238,74,8);}
    else {c.fillRect(380,152,7,73);c.fillRect(408,157,5,68);c.fillRect(362,226,83,10);}
    extraFrames.push(texture(c));
  }
  handlers.set('film',value=>districts.setFilm(extraFrames[value]));

  for(const loc of nightActivities){
    if(loc.visual==='bell') {
      const bell=group(scene,loc.x,0,loc.z);
      round(bell,clay,.28,.13,.13,.24,.27,.25,.045);
      rod(bell,timber,[.28,.25,.13],[.28,2.07,.13],.055);
      rod(bell,timber,[.28,2.05,.13],[-.019,2.01,.13],.041);
      const swing=group(bell,0,1.97,.13);
      rod(swing,brass,[0,0,0],[0,-.23,0],.013);
      vessel(swing,porcelain,0,-.33,0,.153,.13,true).rotation.z=Math.PI;
      oval(swing,brass,0,-.356,0,.041,.036,.030);
      block(swing,yellow,0,-.52,0,.076,.189,.017);
      moving.add(swing);
      let last=-60;
      chimes.push({swing,age:()=>last});
      handlers.set(loc.id,(_,t)=>{last=t;});
    }else if(loc.visual==='kettle'){
      const stove=plinth(loc);
      vessel(stove,iron,0,.479,0,.237,.143,true);
      oval(stove,jade[1],0,.66,0,.18,.146,.185);
      oval(stove,timber,0,.809,0,.053,.033,.053);
      rod(stove,brass,[-.11,.65,0],[-.28,.755,0],.046);
      const steam=group(stove,-.26,.82,0);
      const bubbles=Array.from({length:5},()=>oval(steam,cloud,0,.03,0,.061,.074,.061));
      moving.add(steam);steam.visible=false;
      let time=-99;
      handlers.set(loc.id,(_,t)=>{time=t;});
      motion.push(t=>{
        steam.visible=t-time<4.3;
        if(steam.visible) bubbles.forEach((bubble,i)=>{
          const rise=((t-time)*.46+i*.13)%.82;
          bubble.position.set(Math.sin(rise*5+i)*.074,rise,Math.cos(rise*8+i)*.06);
          bubble.scale.set(.039+rise*.06,.044+rise*.079,.048+rise*.075);
        });
      });
    }else if(loc.visual==='wheel'){
      const shelf=plinth(loc);
      const spin=group(shelf,0,.475,0);
      vessel(spin,iron,0,0,0,.235,.054,true);
      const pot=vessel(spin,glazes[0],0,.044,0,.144,.315);
      oval(spin,porcelain,.04,.173,.129,.039,.023,.021);
      moving.add(spin);
      let time=-99;
      let angle=0;
      handlers.set(loc.id,(value,t)=>{pot.material=glazes[value];angle=spin.rotation.y;time=t;});
      motion.push(t=>{
        const progress=Math.max(0,Math.min(1,(t-time)/2.25));
        spin.rotation.y=angle+Math.PI*1.7*(1-(1-progress)**3);
      });
    }else if(loc.visual==='bird'){
      const table=plinth(loc,jade[0]);
      const bird=group(table,0,.628,0);
      moving.add(bird);
      oval(bird,porcelain,0,0,0,.059,.061,.160);
      oval(bird,porcelain,0,.067,.12,.044,.080,.052);
      oval(bird,yellow,0,.075,.191,.034,.018,.052);
      const wings=[-1,1].map(side=>{
        const pivot=group(bird,0,.020,0);
        const shape=new T.Shape();
        shape.moveTo(0,0);shape.lineTo(side*.32,.040);shape.lineTo(side*.17,-.130);shape.closePath();
        const wing=model(pivot,new T.ExtrudeGeometry(shape,{depth:.016,bevelEnabled:false}),porcelain,0,0,0);
        wing.rotation.x=Math.PI/2;
        return pivot;
      });
      let time=-99;
      handlers.set(loc.id,(_,t)=>{time=t;});
      motion.push(t=>{
        const p=Math.max(0,Math.min(1,(t-time)/4.4));
        const active=p>0 && p<1;
        const angle=p*Math.PI*2;
        bird.position.set(active?Math.sin(angle)*1.11:0,.63+(active?Math.sin(Math.PI*p)*1.45:0),
          active?(1-Math.cos(angle))*.78:0);
        bird.rotation.y=active ? -angle : 0;
        wings.forEach((wing,i)=>{wing.rotation.z=(i?1:-1)*(active?Math.sin(t*18)*.52:.22);});
      });
    }else if(loc.visual==='mail'){
      const crate=group(scene,loc.x+.55,0,loc.z);
      round(crate,jade[0],0,.77,0,.68,1.04,.53,.087);
      round(crate,iron,0,.97,.27,.44,.080,.080,.025);
      round(crate,porcelain,0,.78,.281,.29,.22,.032,.026);
      const letter=round(crate,cream,0,.967,.277,.35,.204,.019,.008);
      letter.visible=false;moving.add(letter);
      let time=-99;
      handlers.set(loc.id,(_,t)=>{time=t;});
      motion.push(t=>{
        const p=Math.max(0,Math.min(1,(t-time)/2.45));
        letter.visible=p<1;
        letter.position.set(Math.sin(p*3)*.12,.98+Math.sin(Math.PI*p)*.33,.27+p*.26);
        letter.rotation.z=p*.39;
      });
    }else if(loc.visual==='lights'){
      const rope=group(scene,loc.x,0,loc.z);
      rod(rope,timber,[0,0,0],[0,2.12,0],.068);
      rod(rope,brass,[0,1.96,.08],[0,.89,.08],.013);
      oval(rope,yellow,0,.86,.078,.067,.079,.054);
      for(let i=0;i<5;i++){
        const a=i/5*Math.PI*2;
        const lamp=lantern(scene,Math.cos(a)*2.52-.03,.39,Math.sin(a)*2.48-28.42,.86);
        gardenLamps.push(lamp);
        moving.add(lamp);
      }
      const lightSource=light(scene,'#ecd396',14,8,.2,1.68,-28.67);
      handlers.set(loc.id,value=>{
        gardenLamps.forEach(lamp=>{lamp.visible=value===0;});
        lightSource.intensity=value===0?14:0;
      });
    }else if(loc.visual==='stone'){
      const slab=plinth(loc,jade[0]);
      round(slab,clay,0,.71,0,.48,.56,.162,.074);
      const motif=oval(slab,ink('#9d885e'),0,.74,.091,.106,.106,.013);
      const flare=glow(slab,0,.79,.18,.54,.47,.62);
      flare.visible=false;moving.add(flare);
      let time=-99;
      handlers.set(loc.id,(_,t)=>{time=t;});
      motion.push(t=>{
        flare.visible=t-time<3.2;
        motif.material.color.set(flare.visible?'#eac784':'#9d885e');
      });
    }
  }
  const moonGate=group(scene,nightRooms.at(-1).wallX,0,nightRooms.at(-1).wallZ+.21);
  const glyphs=[];
  for(let i=0;i<3;i++){
    const material=ink('#586454');
    const marker=oval(moonGate,material,(i-1)*.264,2.58,.10,.064,.065,.033);
    glyphs.push(marker);
  }
  const guideLights=[lantern(scene,-3.28,.41,-38.18,.66),lantern(scene,-.51,.41,-39.15,.66),lantern(scene,2.77,.49,-40.66,.66)];
  guideLights.forEach(beacon=>{beacon.visible=false;moving.add(beacon);});

  const sign=canvas(512,112);
  const sprite=new T.Sprite(new T.SpriteMaterial({map:texture(sign),transparent:true,depthWrite:false,toneMapped:false}));
  sprite.scale.set(1.88,.415,1);
  sprite.visible=false;
  scene.add(sprite);
  moving.add(sprite);
  let markerId=null;
  function reflectPrompt(item){
    sprite.visible=!!item;
    if(!item) return;
    sprite.position.set(item.x,item.wallX!==undefined?1.89:1.80,item.z);
    if(markerId===item.id) return;
    markerId=item.id;
    sign.clearRect(0,0,512,112);
    sign.fillStyle='#202e26ef';sign.strokeStyle='#c8a676';sign.lineWidth=3;
    sign.beginPath();sign.roundRect(8,11,496,89,20);sign.fill();sign.stroke();
    sign.fillStyle='#f5dfb4';sign.font='600 37px "Microsoft YaHei", sans-serif';
    sign.textAlign='center';sign.textBaseline='middle';
    sign.fillText('E  ·  '+item.name,256,58,452);
    sprite.material.map.needsUpdate=true;
  }

  function animate(t,bells){
    for(const {swing,age} of chimes){
      const since=t-age();
      swing.rotation.z=Math.sin(since*15)*Math.max(0,1.8-since)*.23;
    }
    const fed=t-fishAt;
    const gather=fed>=0 && fed<3.5 ? Math.sin(fed/3.5*Math.PI)**.9 : 0;
    koi.forEach((fish,i)=>{
      const angle=t*.66+i*1.26;
      const dx=Math.cos(angle)*(1.62-gather*.90)+gather*1.2;
      const dz=Math.sin(angle)*1.45;
      fish.position.set(dx,.057,dz);
      fish.rotation.y=-angle+.59;
    });
    ripple.visible=fed<2.4;
    if(ripple.visible){
      const size=.12+fed*.67;
      ripple.scale.set(size,size,size);
      ripple.material.opacity=Math.max(.0,.39-fed*.155);
    }
    const float=t-lanternAt;
    paperLight.visible=float<7.5;
    if(paperLight.visible) paperLight.position.set(2.02-float*.48,.10+Math.sin(float*4.7)*.019,-1.26+float*.34);
    for (const pose of motion) pose(t);
    glyphs.forEach((dot,i)=>dot.material.color.set(i<bells?'#d8af68':'#515c4f'));
    guideLights.forEach(beacon=>{beacon.visible=bells===3;});
  }

  function trigger(id,value,time){ handlers.get(id)?.(value,time); }
  return {moving,animate,reflectPrompt,trigger};
}
