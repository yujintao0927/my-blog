(async () => {
  const T=window.THREE;
  const R=window.RAPIER;
  const canvas=document.querySelector('#street');
  const screen=document.querySelector('.screen');
  const filmNote=document.querySelector('#film-note');
  const roomCard=document.querySelector('#room-card');
  const message=document.querySelector('#street-message');
  const book=document.querySelector('#street-book');
  const workshopProfile=createWorkshopProfile();
  const workshopHint=document.querySelector('#workshop-interact');
  const workshopControls=document.querySelector('#workshop-controls');
  const sailingTouches=new Map();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const $=id=>document.getElementById(id);
  const mutePreference='island-sound-muted';
  let savedMute=false;
  try { savedMute=localStorage.getItem(mutePreference)==='true'; } catch {}
  const music=createIslandMusic($('island-music'),savedMute);
  const soundButtons=[...document.querySelectorAll('[data-sound-toggle]')];
  const pad=$('shore-pad');
  const thumb=pad.firstElementChild;
  const actionButton=$('shore-act');
  const seatButton=$('shore-seat');
  const stick={id:null,x:0,z:0};
  let destination=null,rally=null,instruments=null,bay=null;
  const frameStep=1/120;
  const input=new Set();
  const travelKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight']);
  const movement=new Set([...travelKeys,'Space','ShiftLeft','ShiftRight']);

  let state='ready';
  let mode='foot';
  let renderer, scene, camera, world, map, walk, footCamera, visitor, drive, van, sound, discovery;
  let wantedEye, wantedAim, currentAim, rayFrom, rayDirection;
  let request=0;
  let previous=null;
  let airTime=0;
  let messageTimer=0;
  let accumulator=0;
  let liveTail=0;
  let transfer=null;
  let doorAngle=0;
  let previewOnly=false;
  let cameraYaw=0;
  let footView=false;
  let orbit=0;
  let drag=null;
  let zoom=1;
  let pinch=null;
  const fingers=new Map();
  let activeRoom=null;

  const direction=(key,arrow)=>Number(input.has(key)||input.has(arrow));
  const setState=value => {
    state=value;
    screen.dataset.state=value;
  };

  function vehicleEye(dt, blend) {
    const pose=drive.pose;
    if (!drag) orbit=T.MathUtils.damp(orbit,0,2.45,dt);
    const target=pose.yaw+orbit;
    const turn=Math.atan2(Math.sin(target-cameraYaw),Math.cos(target-cameraYaw));
    cameraYaw+=turn*-Math.expm1(-5.1*dt);
    const forwardX=Math.sin(cameraYaw);
    const forwardZ=Math.cos(cameraYaw);
    const arm=(5.35+Math.min(4.4,pose.speed*.20)+blend*.85)*zoom;
    const rise=(2.54+pose.speed*.087+blend*.42)*zoom;
    const preview=.78+pose.speed*.114;
    wantedAim.set(pose.x+forwardX*preview,Math.max(.46,pose.y+.24),pose.z+forwardZ*preview);
    wantedEye.set(pose.x-forwardX*arm,Math.max(.40,pose.y)+rise,pose.z-forwardZ*arm);
    rayFrom.set(pose.x,Math.max(1.17,pose.y+.76),pose.z);
    rayDirection.copy(wantedEye).sub(rayFrom);
    const distance=rayDirection.length();
    rayDirection.multiplyScalar(1/distance);
    const hit=drive.world.castRay(new R.Ray(rayFrom,rayDirection),distance,true,R.QueryFilterFlags.ONLY_FIXED);
    if (hit && hit.timeOfImpact<distance-.05) {
      // Lift over curb walls first so narrow corners do not force the lens through the van.
      const lift=Math.min(1.90,(distance-hit.timeOfImpact)*.53+.28);
      wantedEye.y+=lift;
      rayDirection.copy(wantedEye).sub(rayFrom);
      const raisedDistance=rayDirection.length();
      rayDirection.multiplyScalar(1/raisedDistance);
      const raisedHit=drive.world.castRay(new R.Ray(rayFrom,rayDirection),raisedDistance,true,R.QueryFilterFlags.ONLY_FIXED);
      if (raisedHit && raisedHit.timeOfImpact<raisedDistance-.05) {
        wantedEye.copy(rayFrom).addScaledVector(rayDirection,Math.max(1.62,raisedHit.timeOfImpact-.14));
      }
    }
    if (!reduced.matches && pose.impact>.1) wantedEye.y+=Math.sin(airTime*34)*Math.min(.11,pose.impact*.045);
    return T.MathUtils.lerp(55,66,blend)+Math.min(5,pose.speed*.45);
  }

  function walkingEye(blend) {
    const view=footCamera.frame(walk.pose,blend);
    wantedEye.set(view.eye.x,view.eye.y,view.eye.z);
    wantedAim.set(view.focus.x,view.focus.y,view.focus.z);
    wantedEye.sub(wantedAim).multiplyScalar(zoom).add(wantedAim);
    rayFrom.set(walk.pose.x,walk.pose.y+1.11,walk.pose.z);
    // Raise the lens over a ridge before shortening the follow distance.
    for (let attempt=0;attempt<3;attempt++) {
      rayDirection.copy(wantedEye).sub(rayFrom);
      const distance=rayDirection.length();
      rayDirection.multiplyScalar(1/distance);
      const hit=drive.world.castRay(new R.Ray(rayFrom,rayDirection),distance,true,R.QueryFilterFlags.ONLY_FIXED);
      if (!hit || hit.timeOfImpact>=distance-.09) break;
      if (attempt===2) wantedEye.copy(rayFrom).addScaledVector(rayDirection,Math.max(1.8,hit.timeOfImpact-.18));
      else wantedEye.y+=Math.min(1.17,.35+(distance-hit.timeOfImpact)*.21);
    }
    return view.fov;
  }

  function render(dt=0, snap=false) {
    if(activeRoom?.workshop){
      const result=activeRoom.view.render(renderer,camera.aspect,dt,reduced.matches);
      const {hint,reading,target}=result;
      activeRoom.target=target;
      workshopHint.hidden=!hint;
      if (hint) {
        workshopHint.style.left=hint.x+'%';
        workshopHint.style.top=hint.y+'%';
        workshopHint.lastElementChild.textContent='翻开 · '+hint.title;
      }
      workshopProfile.place(reading);
      return;
    }
    const blend=T.MathUtils.smoothstep(1/camera.aspect,.88,1.48);
    let fov;
    if (mode==='car') fov=vehicleEye(dt,blend);
    else if (footView) fov=walkingEye(blend);
    else {
      const {x,z}=map.spawn;
      const y=map.heightAt(x,z);
      wantedEye.set(x-blend*1.9,y+7.8+blend*2,z+10.8+blend*3.3);
      wantedAim.set(x+4.0,y+2,z-9.2);
      fov=64+blend*9;
    }
    const direct=snap;
    const followRate=mode==='car' ? 6.7 : (drag?.looking ? 16 : 4.4);
    const ease=direct ? 1 : -Math.expm1(-dt*followRate);
    camera.position.lerp(wantedEye,ease);
    currentAim.lerp(wantedAim,ease);
    camera.lookAt(currentAim);
    camera.fov=T.MathUtils.lerp(camera.fov,fov,ease);
    camera.updateProjectionMatrix();
    world.animate(airTime,reduced.matches);
    const pose=mode==='car' ? drive.pose : walk.pose;
    updateHud(pose);
    instruments(pose,mode==='car',rally.index ? map.course.gates[rally.index] : destination);
    visitor.render(airTime,reduced.matches ? 0 : 1);
    if (transfer && !transfer.approaching) {
      const progress=transfer.entering ? T.MathUtils.smoothstep(transfer.age,.18,.57) :
        1-T.MathUtils.smoothstep(transfer.age,.26,.57);
      visitor.root.position.x=T.MathUtils.lerp(visitor.root.position.x,drive.pose.x,progress*.85);
      visitor.root.position.z=T.MathUtils.lerp(visitor.root.position.z,drive.pose.z,progress*.85);
      visitor.root.position.y+=progress*.26;
      visitor.root.scale.setScalar(1-progress*.18);
    } else {
      visitor.root.scale.setScalar(1);
    }
    visitor.root.visible=mode==='foot';
    const entry=mode==='foot' && !transfer && entryPoint(false) !== null;
    van.render({entry,parked:mode==='foot',doorAngle,doorSide:transfer?.side ?? 1,brake:mode==='car' && input.has('Space'),
      dt:Math.min(.09,dt)});
    renderer.render(scene,camera);
  }

  function resize() {
    const width=screen.clientWidth;
    const height=screen.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1,1.45,Math.sqrt(1650000/(width*height))));
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    render(0,true);
  }

  function freeOfCar(x,z) {
    if (drive.pose.y-drive.pose.groundY>1.20) return true;
    const {x:cx,z:cz,yaw}=drive.pose;
    const [dx,dz]=[x-cx,z-cz];
    return Math.abs(dx*Math.cos(yaw)-dz*Math.sin(yaw))>.80 ||
      Math.abs(dx*Math.sin(yaw)+dz*Math.cos(yaw))>1.22;
  }

  function entryPoint(exiting) {
    const {x,z,y,yaw,speed,upY}=drive.pose;
    if (speed>(exiting ? .65 : .22) || y-drive.pose.groundY>1.15 || upY<.68) return null;
    if (!exiting && Math.hypot(x-walk.pose.x,z-walk.pose.z)>2.35) return null;
    const [s,c]=[Math.sin(yaw),Math.cos(yaw)];
    const doors=[1,-1].map(side=>({side,x:x+c*side*1.05-s*.27,z:z-s*side*1.05-c*.27,yaw:yaw-side*Math.PI/2}));
    if (!exiting) doors.sort((a,b)=>Math.hypot(a.x-walk.pose.x,a.z-walk.pose.z)-Math.hypot(b.x-walk.pose.x,b.z-walk.pose.z));
    for(const door of doors) {
      if (!map.canStand(door.x,door.z,.24)) continue;
      if (exiting) return door;
      const {x:fromX,z:fromZ}=walk.pose;
      const direct=pathToDoor(fromX,fromZ,door.x,door.z);
      if (direct) return door;
      const depth=(fromX-x)*s+(fromZ-z)*c;
      const around={x:x+c*door.side*1.08+s*depth,z:z-s*door.side*1.08+c*depth};
      if (pathToDoor(fromX,fromZ,around.x,around.z) && pathToDoor(around.x,around.z,door.x,door.z)) {
        return {...door,around};
      }
    }
    return exiting && map.canStand(x-s*1.22,z-c*1.22,.24) ? {side:1,x:x-s*1.22,z:z-c*1.22,yaw} : null;
  }

  function pathToDoor(x,z,targetX,targetZ) {
    const count=Math.ceil(Math.hypot(targetX-x,targetZ-z)/.19);
    for(let i=1;i<=count;i++){
      const px=T.MathUtils.lerp(x,targetX,i/count);
      const pz=T.MathUtils.lerp(z,targetZ,i/count);
      if(!map.canStand(px,pz,.22)||!freeOfCar(px,pz)) return false;
    }
    return true;
  }

  function toggleSeat() {
    if (transfer || activeRoom) return;
    const entering=mode==='foot';
    const point=entryPoint(!entering);
    if (!point) return;
    stopDrag();
    if (entering) sound.enable();
    else rally.reset();
    transfer={...point,entering,age:0,approaching:entering};
  }

  function animateSeat(dt) {
    if (!transfer) {
      doorAngle=0;
      return;
    }
    transfer.age+=dt;
    if (transfer.approaching) {
      const target=transfer.around || transfer;
      const dx=target.x-walk.pose.x;
      const dz=target.z-walk.pose.z;
      const distance=Math.hypot(dx,dz);
      if (distance<=.075) {
        if (transfer.around) transfer.around=null;
        else {
          walk.place(transfer.x,transfer.z,transfer.yaw+Math.PI);
          transfer.approaching=false;
          transfer.age=0;
        }
      } else if (transfer.age>2.45) {
        transfer=null;
      } else {
        walk.update(dx/distance,dz/distance,dt,freeOfCar);
      }
      return;
    }
    const fraction=Math.min(1,transfer.age/.57);
    doorAngle=Math.sin(Math.PI*fraction)**.82*1.04;
    if (!transfer.entering && fraction>=.53 && mode==='car') {
      walk.place(transfer.x,transfer.z,transfer.yaw);
      mode='foot';
      footCamera.reset(walk.pose);
      footView=true;
    }
    if (fraction>=1) {
      if (transfer.entering) {
        mode='car';
        cameraYaw=drive.pose.yaw;
        orbit=0;
      }
      transfer=null;
      doorAngle=0;
    }
  }

  function simulation(dt) {
    animateSeat(dt);
    const canDrive=mode==='car' && !transfer;
    const x=T.MathUtils.clamp(direction('KeyD','ArrowRight')-direction('KeyA','ArrowLeft')+stick.x,-1,1);
    const z=T.MathUtils.clamp(direction('KeyS','ArrowDown')-direction('KeyW','ArrowUp')+stick.z,-1,1);
    const boost=input.has('ShiftLeft')||input.has('ShiftRight');
    if (mode==='foot') {
      footCamera.update(walk.pose,dt);
      if (!transfer) {
        const move=footCamera.input(x,z);
        walk.update(move.x,move.z,dt,(px,pz)=>
          freeOfCar(px,pz) && drive.clearForFoot(px,pz,walk.pose.x,walk.pose.z),boost);
      }
      if (walk.pose.distance>.05) footView=true;
    }
    drive.step(dt,{
      parked:!canDrive, throttle:canDrive ? -z : 0, steer:canDrive ? x : 0,
      brake:canDrive && input.has('Space'), boost:canDrive && boost,
    });
    if (canDrive) rally.step(drive.pose,dt);
  }

  function queue() {
    if (activeRoom && reduced.matches && (!activeRoom.workshop ||
        !input.size && !sailingTouches.size && !activeRoom.view.moving)) return;
    if (!request && !previewOnly && !document.hidden &&
        (state==='settled' && (!reduced.matches || mode==='car' || input.size || stick.id!==null || transfer || liveTail>0 || activeRoom?.workshop))) {
      request=requestAnimationFrame(advance);
    }
  }

  function advance(now) {
    request=0;
    const dt=previous===null ? 0 : (now-previous)/1000;
    previous=now;
    if (book.open) return;
    if (activeRoom) {
      if(activeRoom?.workshop) {
        const held=[...sailingTouches.values()];
        const control=(key,arrow)=>Number(input.has(key)||input.has(arrow)||held.includes(arrow));
        activeRoom.view.step(Math.min(dt,.075),control('KeyW','ArrowUp')-control('KeyS','ArrowDown'),
          control('KeyD','ArrowRight')-control('KeyA','ArrowLeft'));
      }
      if(activeRoom) render(dt);
      queue();
      return;
    }
    if (state==='settled') {
      const elapsed=Math.min(dt,.09);
      if (!reduced.matches || mode==='car') airTime+=elapsed;
      accumulator+=elapsed;
      while (accumulator>=frameStep) {
        simulation(frameStep);
        accumulator-=frameStep;
      }
      liveTail=input.size ? 4 : Math.max(0,liveTail-elapsed);
    }
    render(dt);
    sound.render(state==='settled' && mode==='car',drive.pose,
      direction('KeyW','ArrowUp')-direction('KeyS','ArrowDown')-stick.z);
    queue();
  }

  function stopDrag(pointerId=drag?.id) {
    if (!drag || drag.id!==pointerId) return;
    drag=null;
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
  }

  function wake() {
    liveTail=4;
    if (!request) previous=null;
    queue();
  }

  function releaseStick() {
    stick.id=null;
    stick.x=stick.z=0;
    thumb.style.transform='';
    footCamera?.release();
  }

  function setDestination(place) {
    destination=place;
    $('shore-stop').hidden=$('quay-route').hidden=!place;
  }

  function updateHud(pose) {
    const car=mode==='car';
    const item=!car && discovery.nearest(pose.x,pose.z);
    const action=item?.kind==='voyage'?'登船出海':item?'查看'+item.name:'';
    const change=(node,value)=>{if(node.textContent!==value) node.textContent=value;};
    change(actionButton.lastElementChild,action);
    actionButton.hidden=!action || !!transfer;
    seatButton.hidden=!!transfer || (!car && Math.hypot(pose.x-drive.pose.x,pose.z-drive.pose.z)>2.35) || !entryPoint(car);
    change(seatButton.lastElementChild,car?'下车':'驾驶巡岛车');
    change($('quay-bearing'),car?'巡岛驾驶':'徒步探索');
    change($('quay-name'),map.districtAt(pose.x,pose.z));
    $('shore-brake').hidden=$('shore-boost').hidden=!car;
    $('shore-reset').hidden=!car;
    $('speedometer').hidden=!car;
    if(car) change($('speed-value'),String(Math.round(pose.speed*3.6)));
    const gate=rally.index;
    const start=map.course.gates[0];
    const atStart=car && Math.hypot(pose.x-start.x,pose.z-start.z)<14;
    $('rally-line').hidden=!gate && !atStart;
    if (!gate && atStart) change($('rally-line'),'穿过起点门开始拉力'+(rally.best?' · 最佳 '+rally.best.toFixed(1)+' s':''));
    if (gate) {
      const next=map.course.gates[gate];
      change($('rally-line'),map.course.name+'  '+gate+'/'+(map.course.gates.length-1)+'  ·  '+rally.elapsed.toFixed(1)+' s  ·  下一门 '+Math.round(Math.hypot(next.x-pose.x,next.z-pose.z))+' m');
    }
    if(destination){
      const distance=Math.hypot(destination.x-pose.x,destination.z-pose.z);
      if(distance<2.7){announce('已到达'+destination.name);setDestination(null);}
      else {
        const bearings=['北','东北','东','东南','南','西南','西','西北'];
        const octant=Math.round(Math.atan2(destination.x-pose.x,pose.z-destination.z)*4/Math.PI);
        change($('quay-route'),destination.name+'　'+bearings[(octant+8)%8]+'　'+Math.round(distance)+' m');
      }
    }
  }

  function clearKeys() {
    input.clear();
    releaseStick();
    sailingTouches.clear();
    footCamera?.release();
    pinch=null;
    fingers.clear();
    stopDrag();
  }

  function announce(text) {
    clearTimeout(messageTimer);
    message.textContent=text;
    message.hidden=false;
    messageTimer=setTimeout(()=>{message.hidden=true;},2950);
  }

  function updateSoundButtons() {
    for(const button of soundButtons) {
      button.setAttribute('aria-pressed',String(music.enabled));
      button.lastElementChild.textContent=music.enabled?'声音开启':'开启声音';
    }
  }

  function startMusic() {
    if(music.muted) return;
    music.start();
    updateSoundButtons();
  }

  function toggleSound() {
    const muted=music.enabled;
    music.setMuted(muted);
    sound?.setMuted(muted);
    try { localStorage.setItem(mutePreference,String(muted)); } catch {}
    if(!muted) music.start();
    updateSoundButtons();
  }

  function useNearby() {
    if (mode!=='foot' || activeRoom || transfer) return;
    const item=discovery.nearest(walk.pose.x,walk.pose.z);
    if(!item) return;
    const reply=discovery.activate(item.id);
    clearKeys();
    walk.place(walk.pose.x,walk.pose.z,walk.pose.yaw);
    if(reply.kind==='voyage') {
      bay??=buildFloatingWorkshop(T);
      activeRoom={view:bay,workshop:true};
      screen.dataset.room='island-voyage';
      bay.enter();
      bay.ready.then(()=>{if(activeRoom?.view===bay && reduced.matches) render();});
      workshopControls.hidden=false;
      canvas.focus({preventScroll:true});
      music.useScene('sea');
      startMusic();
    } else {
      activeRoom={workshop:false};
      screen.dataset.room=item.id;
      $('room-name').textContent=item.name;
      $('room-clue').textContent='室内尚未开放。';
      roomCard.hidden=false;
      $('room-leave').focus({preventScroll:true});
    }
    render();
    wake();
  }

  function useRoom() {
    if(!activeRoom?.workshop) return;
    const reply=activeRoom.view.interact();
    if(!reply) return;
    clearKeys();
    workshopControls.hidden=true;
    workshopProfile.open(reply);
    sound.chime(432);
    if(reduced.matches) render();
  }

  function closeLogbook() {
    if (!activeRoom?.workshop || !activeRoom.view.viewing) return;
    activeRoom.view.close();
    workshopProfile.hide();
    workshopControls.hidden=false;
    canvas.focus({preventScroll:true});
    if (reduced.matches) render();
  }

  function leaveRoom() {
    if(!activeRoom) return;
    if (activeRoom.workshop) {
      clearKeys();
      workshopProfile.hide();
      workshopHint.hidden=true;
      workshopControls.hidden=true;
      canvas.focus({preventScroll:true});
      music.useScene('island');
    }
    if (roomCard.contains(document.activeElement)) document.activeElement.blur();
    activeRoom=null;
    delete screen.dataset.room;
    roomCard.hidden=true;
    canvas.focus({preventScroll:true});
    previous=null;
    render(0,true);
    queue();
  }

  function drawBook() {
    if (!map) return;
    drawHarborChart(map,mode==='car'?drive.pose:walk?.pose ?? map.spawn);
  }

  function toggleBook(){
    if(book.open) {book.close();return;}
    clearKeys();
    drawBook();
    book.showModal();
    if (sound) sound.render(false,drive.pose,0);
  }

  function recover() {
    if(mode!=='car' || transfer) return;
    drive.recover();
    rally.reset();
    clearKeys();
    cameraYaw=drive.pose.yaw;
    orbit=0;
    render(0,true);
    wake();
    announce('巡岛车已回到安全路面');
  }

  function startPreview() {
    cancelAnimationFrame(request);
    request=0;
    clearKeys();
    activeRoom=null;
    delete screen.dataset.room;
    roomCard.hidden=workshopHint.hidden=workshopControls.hidden=true;
    music.useScene('island');
    workshopProfile.hide();
    previewOnly=true;
    screen.dataset.preview='true';
    canvas.hidden=true;
    filmNote.hidden=false;
    $('quay-bearing').textContent='群岛全景';
    setState('fallback');
  }

  $('harbor-guide-open').addEventListener('click',toggleBook);
  $('book-close').addEventListener('click',()=>book.close());
  for(const button of soundButtons) button.addEventListener('click',toggleSound);
  music.setHidden(document.hidden);
  // Pointer-up runs after touch activation and also covers a drag on the mobile joystick.
  for(const control of [canvas,pad]) control.addEventListener('pointerup',startMusic);
  try {
    map=createNightMap();
    const gl=T && canvas.getContext('webgl2',{antialias:true,alpha:false,depth:true});
    if (!gl || !R) {
      startPreview();
    } else {
      renderer=new T.WebGLRenderer({canvas,context:gl});
      renderer.outputColorSpace=T.SRGBColorSpace;
      renderer.toneMapping=T.ACESFilmicToneMapping;
      renderer.toneMappingExposure=1.15;
      renderer.shadowMap.enabled=true;
      renderer.shadowMap.autoUpdate=false;
      renderer.shadowMap.needsUpdate=true;
      camera=new T.PerspectiveCamera(55,1,.10,1000);
      scene=new T.Scene();
      [wantedEye,wantedAim,currentAim,rayFrom,rayDirection]=Array.from({length:5},()=>new T.Vector3());
      await R.init();
      world=buildStreet(T,scene,map);
      walk=createStreetWalk(map);
      footCamera=createFootCamera(map);
      footCamera.reset(walk.pose);
      discovery=createIslandDiscovery(map);
      visitor=buildVisitor(T,scene,walk);
      drive=createNightDrive(R,map);
      van=buildStreetCar(T,scene,drive);
      sound=makeWheelsAudio(music.muted);
      instruments=createIslandInstruments($('nav-dial'),map);
      rally=createIslandRally(T,scene,map,(seconds,best,record)=>{
        announce('完赛 '+seconds.toFixed(1)+' s　'+(record?'个人最佳':'最佳 '+best.toFixed(1)+' s'));
      },index=>sound.chime(index===1 ? 650 : 490));
      setState('settled');
      resize();
      if (book.open) drawBook();
      queue();
    }
  } catch (error) {
    console.warn('港口场景未能启动，已切换到静景导览。',error);
    startPreview();
  }

  window.addEventListener('resize',()=>{if (!previewOnly) resize();});
  window.addEventListener('keydown',event=>{
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    const key=event.code;
    if (book.open) {
      if(!event.repeat && key==='KeyL') {event.preventDefault();book.close();}
      return;
    }
    if (key==='KeyM' && !event.repeat) {
      event.preventDefault();
      toggleSound();
      return;
    }
    if (activeRoom) {
      if (!event.repeat && key==='Escape') {
        event.preventDefault();
        if (activeRoom.workshop && activeRoom.view.viewing) closeLogbook();
        else leaveRoom();
      }
      if (!event.repeat && key==='KeyE') {event.preventDefault();useRoom();}
      if (activeRoom?.workshop && !activeRoom.view.viewing && travelKeys.has(key)) {
        event.preventDefault();
        if (!event.repeat) input.add(key);
        if (!request) previous=null;
        queue();
      }
      return;
    }
    if (previewOnly && key==='KeyL' && !event.repeat) {event.preventDefault();toggleBook();return;}
    if (previewOnly || state!=='settled') return;
    if (event.target.closest?.('button,a,input,textarea,select') && (key==='Enter'||key==='Space')) return;
    const command=['Enter','KeyE','KeyL','KeyR','KeyH'].includes(key);
    if (!movement.has(key) && !command) return;
    event.preventDefault();
    if (!event.repeat && (travelKeys.has(key) || key==='Enter')) startMusic();
    if (!event.repeat && key==='Enter') toggleSeat();
    if (!event.repeat && key==='KeyE') useNearby();
    if (!event.repeat && key==='KeyL') toggleBook();
    if (!event.repeat && key==='KeyR') recover();
    if (!event.repeat && key==='KeyH' && mode==='car') sound.horn();
    if (movement.has(key) && (!event.repeat || input.has(key))) input.add(key);
    liveTail=4;
    if (!request) previous=null;
    queue();
  });
  actionButton.addEventListener('click',()=>{useNearby();wake();});
  seatButton.addEventListener('click',()=>{startMusic();toggleSeat();wake();});
  $('shore-stop').addEventListener('click',()=>{setDestination(null);wake();});
  $('shore-reset').addEventListener('click',()=>recover());
  window.addEventListener('harbor-walk-to',event=>{
    const start=map && {id:'rally-start',name:map.course.name,...map.course.gates[0]};
    const place=[map?.dock,start,...nightRooms].find(item=>item?.id===event.detail?.roomId);
    if(!place || previewOnly || !walk) return;
    if(book.open) book.close();
    if(activeRoom) leaveRoom();
    setDestination(place);
    canvas.focus({preventScroll:true});
    wake();
  });
  function moveStick(event) {
    const bounds=pad.getBoundingClientRect();
    const dx=(event.clientX-bounds.left-bounds.width/2)/(bounds.width*.34);
    const dz=(event.clientY-bounds.top-bounds.height/2)/(bounds.height*.34);
    const length=Math.max(1,Math.hypot(dx,dz));
    stick.x=dx/length;
    stick.z=dz/length;
    thumb.style.transform='translate('+stick.x*bounds.width*.32+'px,'+stick.z*bounds.width*.32+'px)';
    wake();
  }
  pad.addEventListener('pointerdown',event=>{
    if (stick.id!==null || event.button!==0) return;
    event.preventDefault();
    stick.id=event.pointerId;
    pad.setPointerCapture(stick.id);
    moveStick(event);
  });
  pad.addEventListener('pointermove',event=>{if(stick.id===event.pointerId) moveStick(event);});
  for (const name of ['pointerup','pointercancel','lostpointercapture']) {
    pad.addEventListener(name,event=>{if(stick.id===event.pointerId) releaseStick();});
  }
  for (const [id,key] of [['shore-brake','Space'],['shore-boost','ShiftLeft']]) {
    const control=$(id);
    const hold=()=>{input.add(key);wake();};
    const release=()=>input.delete(key);
    control.addEventListener('pointerdown',event=>{
      if(event.button!==0)return;
      event.preventDefault();
      control.setPointerCapture(event.pointerId);
      hold();
    });
    for(const kind of ['pointerup','pointercancel','lostpointercapture','blur']) control.addEventListener(kind,release);
    control.addEventListener('keydown',event=>{
      if(!['Enter','Space'].includes(event.code))return;
      event.preventDefault();hold();
    });
    control.addEventListener('keyup',event=>{if(['Enter','Space'].includes(event.code))release();});
  }
  $('nav-open').addEventListener('click',toggleBook);
  workshopHint.addEventListener('click',useRoom);
  document.querySelector('#workshop-close').addEventListener('click',closeLogbook);
  document.querySelector('#workshop-leave').addEventListener('click',leaveRoom);
  for (const button of workshopControls.querySelectorAll('[data-sail]')) {
    const buttonActivation=Symbol();
    let pulseTimer;
    function hold(id) {
      if (!activeRoom?.workshop || activeRoom.view.viewing) return false;
      sailingTouches.set(id,button.dataset.sail);
      if (!request) previous=null;
      queue();
      return true;
    }
    button.addEventListener('pointerdown',event=>{
      if (event.button!==0 || !hold(event.pointerId)) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('click',event=>{
      if (event.detail!==0 || !hold(buttonActivation)) return;
      clearTimeout(pulseTimer);
      pulseTimer=setTimeout(()=>sailingTouches.delete(buttonActivation),180);
    });
    for (const name of ['pointerup','pointercancel','lostpointercapture']) {
      button.addEventListener(name,event=>sailingTouches.delete(event.pointerId));
    }
  }
  document.querySelector('#room-leave').addEventListener('click',leaveRoom);
  book.addEventListener('close',()=>{previous=null;queue();});
  window.addEventListener('keyup',event=>{
    if (input.delete(event.code) && travelKeys.has(event.code) &&
        ![...travelKeys].some(key=>input.has(key))) footCamera.release();
  });
  window.addEventListener('blur',()=>{
    clearKeys();
    if (mode==='car' && sound) sound.render(false,drive.pose,0);
  });
  canvas.addEventListener('click',event=>{
    const target=activeRoom?.target;
    if (!target?.rx || !target.ry) return;
    const bounds=canvas.getBoundingClientRect();
    const x=(event.clientX-bounds.left)*100/bounds.width;
    const y=(event.clientY-bounds.top)*100/bounds.height;
    if (Math.hypot((x-target.x)/target.rx,(y-target.y)/target.ry)<1.2) useRoom();
  });
  canvas.addEventListener('pointerdown',event=>{
    if (previewOnly || state!=='settled' || transfer || activeRoom || book.open || event.button!==0) return;
    if(event.pointerType==='touch'){
      fingers.set(event.pointerId,{x:event.clientX,y:event.clientY});
      canvas.setPointerCapture(event.pointerId);
      if(fingers.size===2){
        const [a,b]=fingers.values();
        pinch={distance:Math.max(8,Math.hypot(a.x-b.x,a.y-b.y)),zoom};
        drag=null;
        return;
      }
    }
    if(drag || pinch) return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,orbit,looking:false};
    canvas.setPointerCapture(event.pointerId);
  });
  function setZoom(value) {
    zoom=T.MathUtils.clamp(value,.68,2.45);
    footView=true;
    wake();
  }
  canvas.addEventListener('wheel',event=>{
    if(previewOnly || activeRoom || book.open || state!=='settled')return;
    event.preventDefault();
    const pixels=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?screen.clientHeight:1);
    setZoom(zoom*Math.exp(T.MathUtils.clamp(pixels,-120,120)*.002));
  },{passive:false});
  canvas.addEventListener('pointermove',event=>{
    if(fingers.has(event.pointerId)){
      fingers.set(event.pointerId,{x:event.clientX,y:event.clientY});
      if(pinch && fingers.size>=2){
        const [a,b]=fingers.values();
        setZoom(pinch.zoom*pinch.distance/Math.max(8,Math.hypot(a.x-b.x,a.y-b.y)));
        return;
      }
    }
    if (!drag || drag.id!==event.pointerId) return;
    const dx=event.clientX-drag.x;
    if (mode==='car') {
      orbit=T.MathUtils.clamp(drag.orbit-dx*.006,-.92,.92);
      return;
    }
    const dy=event.clientY-drag.y;
    if (!dx && !dy) return;
    footCamera.look(-dx*.006,dy*.004);
    drag.x=event.clientX;
    drag.y=event.clientY;
    drag.looking=true;
    footView=true;
    liveTail=Math.max(liveTail,1);
    if (!request) previous=null;
    queue();
  });
  for (const eventType of ['pointerup','pointercancel','lostpointercapture']) {
    canvas.addEventListener(eventType,event=>{
      fingers.delete(event.pointerId);
      if(fingers.size<2)pinch=null;
      stopDrag(event.pointerId);
    });
  }
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    sound?.render(false,drive.pose,0);
    startPreview();
  });
  reduced.addEventListener('change',event=>{
    if (activeRoom && !previewOnly) {
      previous=null;
      render();
      queue();
    }
  });
  document.addEventListener('visibilitychange',()=>{
    music.setHidden(document.hidden);
    if (previewOnly) return;
    if (document.hidden) {
      clearKeys();
      cancelAnimationFrame(request);
      request=0;
      previous=null;
      sound.render(false,drive.pose,0);
    } else queue();
  });
})();
