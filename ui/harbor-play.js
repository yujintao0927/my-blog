// The three bell frames sit over transverse planks in the western causeway.
function createPierMotion(chime) {
  const deck = harborPierDeck;
  const bells = deck.joints.map((joint,i) => ({
    x:deck.boardX(joint), tone:[392,493.88,587.33][i], armed:true, angle:0, velocity:0, load:0
  }));
  function update(dt,pose,reduced) {
    const step = Math.min(.05,Math.max(0,dt));
    const onDeck = Math.abs(pose.z-deck.z)<deck.depth/2 && (pose.y ?? 0)<1.05;
    for (const bell of bells) {
      const distance = Math.abs(pose.x-bell.x);
      const strength = Math.min(1,Math.abs(pose.speed)/7);
      if (!onDeck || distance>.85) bell.armed = true;
      if (onDeck && distance<.48 && bell.armed && pose.speed>.32) {
        bell.armed = false;
        bell.velocity = 1.7+4.2*strength;
        chime(bell.tone);
      }
      // A plucked pendulum settles without needing a permanent idle animation.
      bell.velocity += (-40*bell.angle-3.5*bell.velocity)*step;
      bell.angle += bell.velocity*step;
      const load = onDeck ? Math.max(0,1-distance/.9)*(.35+.65*strength) : 0;
      bell.load += (load-bell.load)*-Math.expm1(-12*step);
      if (reduced) bell.angle = bell.velocity = bell.load = 0;
    }
  }
  function reset() {
    for (const bell of bells) Object.assign(bell,{armed:true,angle:0,velocity:0,load:0});
  }
  return {bells,update,reset};
}

function canProjectAtPier(pose,mode) {
  const distance = Math.hypot(pose.x+12.7,pose.z+13.7);
  return mode==='foot' ? distance<1.36 : mode==='car' && distance<2.13 &&
    pose.speed<.36 && (pose.y ?? 0)<1.05 && (pose.upY ?? 1)>.65;
}

async function harborProjectionCards(catalog) {
  const site = await catalog.site();
  if (!site.homeSections.some(section => section.id==='featured' && section.enabled)) return [];
  const cards = await catalog.featured();
  return cards.filter(card => card?.type==='project' && typeof card.id==='string' && card.id);
}

function createHarborPlay(T,scene,{chime,setFilm,redraw}) {
  const motion = createPierMotion(chime);
  const unitBox = new T.BoxGeometry(1,1,1);
  const pin = new T.CylinderGeometry(1,1,1,12);
  const metal = new T.MeshStandardMaterial({color:0x416465,metalness:.28,roughness:.54});
  const copper = new T.MeshStandardMaterial({color:0xdca769,metalness:.44,roughness:.43});
  const cream = new T.MeshStandardMaterial({color:0xe5d5ae,roughness:.64});
  const joint = new T.Group();
  scene.add(joint);
  function mesh(parent,geometry,mat,x,y,z,w,h,d) {
    const part = new T.Mesh(geometry,mat);
    part.position.set(x,y,z);
    part.scale.set(w,h,d);
    parent.add(part);
    return part;
  }
  // A single instanced draw for narrow weathered boards and their end grain.
  const layout = harborPierDeck;
  const deck = new T.InstancedMesh(unitBox,new T.MeshStandardMaterial({roughness:.86}),layout.count);
  const matrix = joint.matrix.clone();
  const grain = [0xb09274,0xa88b70,0xb3997b,0xb89a7e,0xa88f76];
  for (let i=0; i<deck.count; i++) {
    const height=layout.height+(layout.joints.includes(i) ? layout.jointRise : 0);
    matrix.makeScale(layout.boardWidth,height,layout.depth).setPosition(layout.boardX(i),height/2,layout.z);
    deck.setMatrixAt(i,matrix);
    deck.setColorAt(i,new T.Color(grain[(i*13)%grain.length]));
  }
  joint.add(deck);
  const bellShape = new T.BufferGeometry();
  const rim = [[.025,0],[.16,0],[.168,.03],[.145,.052],[.119,.116],[.105,.23],[.077,.267],[.035,.282]];
  const vertices = [], faces = [];
  rim.forEach(([radius,y],row) => {
    for (let i=0; i<20; i++) {
      const a = i*2*Math.PI/20;
      vertices.push(radius*Math.cos(a),y,radius*Math.sin(a));
      if (!row) continue;
      const top = row*20+i, next = row*20+(i+1)%20;
      faces.push(top-20,top,next,top-20,next,next-20);
    }
  });
  bellShape.setAttribute('position',new T.BufferAttribute(new Float32Array(vertices),3));
  bellShape.setIndex(faces);
  bellShape.computeVertexNormals();
  const bellProps = motion.bells.map(bell => {
    mesh(joint,pin,metal,bell.x,.81,-15.21,.055,1.62,.055);
    mesh(joint,pin,copper,bell.x,1.47,-15.21,.07,.067,.07);
    mesh(joint,unitBox,copper,bell.x,1.62,-14.99,.063,.065,.51);
    const swing = new T.Group();
    swing.position.set(bell.x,1.6,-14.78);
    joint.add(swing);
    mesh(swing,pin,metal,0,-.14,0,.009,.28,.009);
    mesh(swing,bellShape,copper,0,-.53,0,1,1,1);
    mesh(swing,pin,metal,0,-.50,0,.018,.20,.018);
    mesh(swing,unitBox,cream,0,-.70,0,.068,.20,.012);
    const rail = mesh(joint,unitBox,copper,bell.x,layout.height+layout.jointRise+.007,layout.z,.043,.015,layout.depth);
    return {swing,rail};
  });

  const lever = new T.Group();
  // The base belongs to the existing cinema wall, immediately west of its activation point.
  lever.position.set(-13.68,0,-13.7);
  joint.add(lever);
  mesh(lever,unitBox,metal,0,.11,0,.4,.22,.46);
  mesh(lever,unitBox,metal,0,.46,0,.25,.60,.33);
  const handle = new T.Group();
  handle.position.set(.14,.69,0);
  lever.add(handle);
  mesh(handle,pin,copper,0,.19,0,.023,.38,.023);
  mesh(handle,pin,cream,0,.425,0,.046,.14,.046);

  const surface = document.createElement('canvas');
  surface.width = 768;
  surface.height = 344;
  const ink = surface.getContext('2d');
  const texture = new T.CanvasTexture(surface);
  texture.colorSpace = T.SRGBColorSpace;
  function fit(text,limit) {
    let value = '';
    for (const character of text) {
      if (ink.measureText(value+character+'…').width>limit) return value+'…';
      value += character;
    }
    return value;
  }
  // A coastal linocut provides the projection leader when a card has no cover.
  function leader() {
    const sky = ink.createLinearGradient(0,0,0,230);
    sky.addColorStop(0,'#84949e');
    sky.addColorStop(1,'#ecc29a');
    ink.fillStyle=sky;
    ink.fillRect(0,0,768,230);
    ink.fillStyle='#fbe2b0';
    ink.beginPath();
    ink.arc(573,84,35,0,Math.PI*2);
    ink.fill();
    ink.fillStyle='#647e83';
    ink.beginPath();
    ink.moveTo(0,118);
    for (let x=0; x<=768; x+=8) ink.lineTo(x,124+14*Math.sin(x*.017)+9*Math.sin(x*.007));
    ink.lineTo(768,224); ink.lineTo(0,224); ink.fill();
    ink.fillStyle='#424f58';
    ink.fillRect(0,150,768,72);
    ink.fillStyle='#b5b2a1';
    for (let i=0; i<60; i++) ink.fillRect((i*101)%727,153+(i*17)%67,4+(i*13)%35,1);
    ink.fillStyle='#e7d1aa';
    ink.beginPath(); ink.moveTo(251,181); ink.lineTo(300,168); ink.lineTo(284,185); ink.fill();
    ink.beginPath(); ink.moveTo(275,168); ink.lineTo(275,128); ink.lineTo(253,172); ink.fill();
  }
  function paintSlide(title,caption,cover) {
    ink.fillStyle='#efe1bf';
    ink.fillRect(0,0,768,344);
    if (cover) {
      const scale = Math.max(768/cover.naturalWidth,216/cover.naturalHeight);
      const w = 768/scale, h = 216/scale;
      ink.drawImage(cover,(cover.naturalWidth-w)/2,(cover.naturalHeight-h)/2,w,h,0,0,768,216);
    } else leader();
    ink.fillStyle='#443c34';
    ink.font='500 20px "Microsoft YaHei",sans-serif';
    ink.fillText(caption,28,257);
    ink.font='600 41px "Songti SC","SimSun",serif';
    ink.fillText(fit(title,712),28,311);
    texture.needsUpdate = true;
    setFilm(texture);
    redraw?.();
  }

  const note = document.createElement('section');
  note.className='harbor-now-showing';
  note.setAttribute('aria-label','栈桥放映');
  note.hidden=true;
  const line=document.createElement('span');
  line.setAttribute('aria-live','polite');
  const read=document.createElement('button');
  read.type='button';
  read.textContent='阅读项目';
  read.hidden=true;
  note.append(line,read);
  document.querySelector('.screen').append(note);
  let revision=0, slide=0, active, pending=false, opened=false, pull=0;
  function describe(label,action=false) {
    line.textContent=label;
    read.hidden=!action;
  }
  read.addEventListener('click',() => {
    if (active) window.dispatchEvent(new CustomEvent('harbor-read',{detail:{sectionId:'projects',card:active}}));
  });
  function coverFor(card,stamp,title,caption) {
    if (typeof card.cover?.url!=='string' || !/^https?:$/.test(location.protocol)) return;
    let url;
    try { url=new URL(card.cover.url,location.href); } catch { return; }
    if (url.origin!==location.origin || !/^https?:$/.test(url.protocol)) return;
    const image=new Image();
    image.onload=() => {
      if (revision===stamp && image.naturalWidth && image.naturalHeight) paintSlide(title,caption,image);
    };
    image.src=url.href;
  }
  async function loadSlide(stamp) {
    try {
      const cards=await harborProjectionCards(harborGuideCatalog);
      if (revision!==stamp) return;
      if (!cards.length) {
        describe('本场暂无精选项目');
        paintSlide('本场暂无精选项目','栈桥放映');
        return;
      }
      const index = slide % cards.length;
      slide = index+1;
      active=cards[index];
      const title=active.title || '查看项目';
      const caption=(active.sample ? '离线示例' : '精选项目')+'  ·  '+(index+1)+' / '+cards.length;
      describe(title+' · '+caption,true);
      paintSlide(title,caption);
      coverFor(active,stamp,title,caption);
    } catch {
      if (revision===stamp) {
        describe('精选项目加载失败，再扳一次重试');
        paintSlide('再扳一次重试','精选项目加载失败');
      }
    } finally {
      if (revision===stamp) pending=false;
    }
  }
  function project(pose,mode) {
    if (!canProjectAtPier(pose,mode)) return false;
    if (pending) return true;
    chime(330);
    pull=1;
    opened=pending=true;
    active=null;
    note.hidden=false;
    describe('正在装入影片…');
    void loadSlide(++revision);
    return true;
  }
  function update(dt,pose,mode,reduced) {
    motion.update(dt,pose,reduced);
    motion.bells.forEach((bell,i) => {
      bellProps[i].swing.rotation.z=bell.angle;
      bellProps[i].rail.position.y=layout.height+layout.jointRise+.007-.005*bell.load;
    });
    pull=Math.max(0,pull-Math.min(.075,dt)*1.7);
    handle.rotation.x=-.5+(reduced ? 0 : Math.sin(pull*Math.PI)*1.05);
    note.hidden=!opened || !canProjectAtPier(pose,mode);
  }
  function reset() {
    revision++;
    opened=pending=false;
    slide=pull=0;
    active=null;
    note.hidden=true;
    motion.reset();
    setFilm(null);
  }
  return {update,reset,project,canProject:canProjectAtPier};
}
