function buildNightRoom(art,kit,room) {
  const {T,block,paint,ink,group,panel,model,letterMaterial,rod,hangingLamp}=art;
  const {jade,timber,iron,clay,porcelain,yellow,cream,round,oval,vessel,flowers}=kit;
  const space=new T.Scene();
  space.background=new T.Color('#142821');
  const colors={
    work:['#a29b80','#c38e55'],
    book:['#8e9a82','#c9a168'],
    film:['#ad9381','#bd855d'],
    tea:['#afa184','#dcaa73'],
    clay:['#a9a38b','#c8b07e'],
    post:['#9c9c7f','#d0a76f'],
    river:['#899c89','#c1a974'],
    garden:['#939f7d','#efcd90'],
    moon:['#788776','#a6bdac']
  };
  const [plaster,amber]=colors[room.theme] ?? colors.work;
  const walls=paint(plaster);
  const roomLight=new T.PointLight(amber,24,9,2);
  roomLight.position.set(-2.2,2.45,.48);
  space.add(roomLight);
  space.add(new T.HemisphereLight('#d4dcca','#63563f',1.32));
  const diffuse=new T.DirectionalLight('#a2bba3',.82);
  diffuse.position.set(2,5,2);
  diffuse.castShadow=true;
  diffuse.shadow.mapSize.set(512,512);
  Object.assign(diffuse.shadow.camera,{left:-4,right:4,top:4,bottom:-4,near:.1,far:12});
  diffuse.shadow.normalBias=.021;
  space.add(diffuse);

  const floor=group(space,0,0,0);
  round(floor,timber,0,-.13,0,5.66,.28,4.74,.094);
  for (let ix=0;ix<12;ix++){
    const stripe=paint(ix%3===1?'#a1845a':'#947c58');
    block(floor,stripe,-2.54+ix*.46,.022,0,.449,.043,4.57);
  }
  const rug=round(floor,jade[1],.39,.054,.56,2.43,.05,1.27,.022);
  rug.rotation.y=-.07;
  round(space,walls,0,1.41,-2.26,5.61,2.85,.23,.094);
  round(space,walls,-2.73,1.05,-.25,.23,2.14,4.24,.099);
  round(space,timber,0,.15,-2.095,5.46,.21,.147,.040);
  round(space,timber,-2.57,.145,-.25,.14,.20,4.01,.038);
  round(space,timber,0,2.84,-2.17,5.75,.16,.33,.063);
  round(space,timber,-2.72,2.08,-.29,.32,.16,4.25,.055);
  panel(space,letterMaterial(room.name,83,'#465647','#f0d6a5'),-1.11,2.36,-2.098,1.76,.38);
  round(space,timber,.99,1.71,-2.085,2.37,1.55,.19,.088);
  round(space,ink(room.theme==='moon'?'#475e56':'#716044'),.99,1.71,-1.861,2.16,1.33,.18,.066);
  if(room.theme==='moon'){
    oval(space,ink('#e2d3a6'),1.27,1.92,-1.740,.296,.309,.018);
    oval(space,ink('#475e56'),1.39,2.016,-1.720,.249,.267,.018);
  }else{
    for(const [x,y,w,h] of [[.37,1.68,.38,.55],[1.54,1.72,.41,.65],[1.19,1.38,.20,.33]]){
      round(space,ink('#a28455'),x,y,-1.736,w,h,.074,.034);
    }
  }
  for(const x of [.23,.72,1.26,1.77]) block(space,iron,x,1.71,-1.700,.044,1.35,.119);
  block(space,iron,.99,1.64,-1.699,2.21,.048,.112);
  round(space,clay,.99,.952,-1.884,2.54,.117,.34,.046);
  hangingLamp(space,-1.3,1.91,-1.83,.77);

  const shelf=group(space,-1.80,0,-1.80);
  round(shelf,timber,0,.93,0,1.33,1.86,.44,.051);
  round(shelf,paint('#584936'),0,.97,.232,1.19,1.61,.046,.018);
  for(const y of [.36,.78,1.20,1.65]){
    round(shelf,clay,0,y,.283,1.29,.072,.42,.022);
    for(let i=0;i<5;i++){
      if(room.theme==='clay' || room.theme==='tea'){
        vessel(shelf,i%2?porcelain:jade[2],-.45+i*.224,y+.05,.32,.071+.013*(i%3),.16+.025*(i%4));
      }else{
        const spine=paint(['#a58156','#6e775b','#8d6955','#b09064','#79765a'][i]);
        round(shelf,spine,-.47+i*.204,y+.18,.327,.143,.267,.145,.017);
      }
    }
  }
  flowers(space,2.07,.041,-1.58,1.1);
  flowers(space,-2.01,.034,1.19,.81);

  const table=group(space,-.30,0,.16);
  round(table,timber,0,.76,0,1.82,.128,1.20,.062);
  for(const x of [-.73,.73]) for(const z of [-.47,.47]) round(table,timber,x,.39,z,.112,.76,.112,.028);
  const stool=group(space,.49,0,1.17,-.2);
  round(stool,jade[1],0,.319,0,.52,.11,.42,.043);
  for(const x of [-.18,.18]) for(const z of [-.136,.136]) round(stool,timber,x,.137,z,.055,.28,.06,.013);
  const prop=group(table,0,.83,0);
  const enabled={value:false};
  let elapsed=0;
  let action='点亮桌灯';
  let update=()=>{};
  let toggle=()=>{};
  const journal={
    book:['翻开一页','又翻了一页'],post:['翻看明信片','读过这一面'],film:['转动胶片轮','胶片轮转起来了'],
    tea:['掀开茶壶盖','再把茶盖好'],clay:['转动花瓶','釉面朝向窗边'],
    river:['拨一拨纸船','纸船在窗下晃动'],garden:['点亮花灯','灯光落在花叶上'],
    moon:['点亮窗下月灯','一只小月亮亮了']
  };
  if(room.theme==='book' || room.theme==='post'){
    const cover=round(prop,jade[0],0,.018,0,.65,.062,.47,.025);
    const paper=group(prop,-.010,.066,-.005);
    const sheet=round(paper,cream,.149,.02,0,.29,.036,.403,.012);
    round(paper,porcelain,-.175,.017,0,.29,.036,.40,.01);
    for(let i=0;i<6;i++) block(sheet,clay,0,.022,-.137+i*.052,.215,.007,.009);
    update=t=>{
      paper.rotation.z=enabled.value?(1-Math.exp(-9*t))*-.49:Math.exp(-9*t)*-.49;
      cover.rotation.y=.093*(enabled.value?1:0);
    };
  } else if(room.theme==='film'){
    round(prop,jade[0],0,.136,0,.58,.264,.41,.047);
    const reels=[-.16,.16].map((x,i)=>{
      const reel=group(prop,x,.31,.132);
      oval(reel,iron,0,0,0,.134,.134,.05);
      for(let j=0;j<5;j++) oval(reel,yellow,Math.sin(j*1.256)*.081,Math.cos(j*1.256)*.081,.046,.029,.029,.019);
      return {reel,sign:i?1:-1};
    });
    update=t=>{for(const {reel,sign} of reels) reel.rotation.z=sign*(enabled.value?t*5.6:0);};
  } else if(room.theme==='tea'){
    oval(prop,jade[2],0,.174,.06,.185,.153,.194);
    rod(prop,timber,[-.128,.175,.065],[-.306,.261,.055],.036);
    const lid=oval(prop,porcelain,0,.306,.062,.128,.033,.133);
    oval(prop,porcelain,0,.354,.059,.036,.036,.038);
    vessel(prop,porcelain,.35,.019,.22,.079,.118,true);
    const steamMaterial=new T.MeshBasicMaterial({color:'#e0cfaa',transparent:true,opacity:.31});
    const steam=oval(prop,steamMaterial,0,.48,.08,.061,.14,.068);
    update=t=>{
      lid.position.y=enabled.value?.351:.306;
      steam.visible=enabled.value;
      steam.position.y=.43+(t*.18)% .47;
    };
  } else if(room.theme==='clay'){
    const turntable=group(prop,0,.088,0);
    vessel(turntable,iron,0,-.070,0,.278,.11,true);
    vessel(turntable,jade[1],0,.01,0,.199,.384);
    oval(turntable,porcelain,.05,.25,.157,.079,.046,.022);
    update=t=>{turntable.rotation.y=enabled.value?t*2.9:0;};
  } else if(room.theme==='river'){
    vessel(prop,jade[2],0,0,0,.271,.155,true);
    const boat=group(prop,0,.142,0);
    round(boat,porcelain,0,.029,0,.34,.07,.12,.028);
    const crease=round(boat,cream,0,.099,0,.21,.079,.071,.018);
    crease.rotation.z=.25;
    update=t=>{boat.rotation.y=enabled.value?Math.sin(t*4)*.69:0;boat.rotation.x=enabled.value?Math.cos(t*4)*.13:0;};
  } else {
    action=journal[room.theme]?.[0] ?? action;
    const lamp=group(prop,0,0,0);
    round(lamp,timber,0,.046,0,.45,.079,.34,.035);
    rod(lamp,timber,[0,.075,0],[0,.411,0],.038);
    const lampshade=model(lamp,new T.CylinderGeometry(.053,.215,.146,18),jade[1],0,.44,0);
    const warm=ink('#f6d491'), dim=paint('#d9b883');
    const bulb=oval(lamp,dim,0,.335,0,.064,.048,.064);
    const lampPoint=new T.PointLight(amber,0,5.5,2);
    lampPoint.position.set(0,.318,.08);
    lamp.add(lampPoint);
    if(room.theme==='garden') flowers(prop,.50,.01,-.04,.54);
    if(room.theme==='moon') vessel(prop,porcelain,.43,.01,.03,.094,.21);
    toggle=()=>{bulb.material=enabled.value?warm:dim;lampPoint.intensity=enabled.value?7.2:0;};
  }
  action=journal[room.theme]?.[0] ?? action;
  space.traverse(part=>{
    if(!part.isMesh || part.material.transparent) return;
    part.castShadow=true;
    part.receiveShadow=true;
  });

  const camera=new T.PerspectiveCamera(44,1,.08,36);
  let shadowDirty=true;
  function render(renderer,aspect,dt,reducedMotion){
    if(!reducedMotion) elapsed+=Math.min(dt,.08);
    // Show the result of the interaction without running its animation.
    update(reducedMotion ? .35 : elapsed);
    camera.aspect=aspect;
    const distance=1+Math.max(0,.82-aspect)*1.25;
    camera.position.set(4.61*distance,4.0*distance,6.72*distance);
    camera.lookAt(-.04,.98,-.16);
    camera.updateProjectionMatrix();
    if(shadowDirty){
      renderer.shadowMap.needsUpdate=true;
      shadowDirty=false;
    }
    renderer.render(space,camera);
  }
  function interact(){
    enabled.value=!enabled.value;
    shadowDirty=true;
    elapsed=0;toggle();
    if (room.sectionId) window.dispatchEvent(new CustomEvent('harbor-read',{detail:{sectionId:room.sectionId}}));
    return enabled.value?(journal[room.theme]?.[1] ?? '桌灯亮了'):action;
  }
  return {render,interact,action:room.readAction ?? action};
}
