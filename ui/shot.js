(async () => {
  const T=window.THREE;
  const R=window.RAPIER;
  const canvas=document.querySelector('#street');
  const screen=document.querySelector('.screen');
  const filmNote=document.querySelector('#film-note');
  const roomCard=document.querySelector('#room-card');
  const roomAction=document.querySelector('#room-act');
  const message=document.querySelector('#street-message');
  const book=document.querySelector('#street-book');
  const workshopProfile=createWorkshopProfile();
  const workshopHint=document.querySelector('#workshop-interact');
  const workshopControls=document.querySelector('#workshop-controls');
  const sailingTouches=new Map();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const $=id=>document.getElementById(id);
  const pad=$('shore-pad');
  const thumb=pad.firstElementChild;
  const actionButton=$('shore-act');
  const seatButton=$('shore-seat');
  const stick={id:null,x:0,z:0};
  let route=null, harborPlay=null, hudItem=null;
  const duration=7.4;
  const frameStep=1/120;
  const input=new Set();
  const travelKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight']);
  const movement=new Set([...travelKeys,'Space','ShiftLeft','ShiftRight']);

  // Time, position, pan left from the street axis, tilt, vertical field of view.
  const desktop=[
    [0,-1.38,1.58,2.20,1.33,-.015,49],
    [.85,-1.13,1.57,2.53,1.17,.026,49],
    [2.3,-.62,1.66,3.78,.93,.060,50],
    [4.2,-.12,1.81,6.1,.49,.068,51],
    [5.9,.19,1.88,8.82,.140,.057,51],
    [duration,-.90,2.30,9.30,-.200,-.103,58]
  ];
  const portrait=[
    [0,-1.00,1.58,2.33,1.57,-.028,62],
    [.85,-.78,1.61,2.73,1.29,.006,63],
    [2.3,-.32,1.71,4.26,.83,.088,64],
    [4.2,.05,1.92,7.16,.40,.065,68],
    [5.9,.20,2.05,10.57,.092,.004,72],
    [duration,-2.94,2.30,10.1,-.438,-.083,77]
  ];

  let state='ready';
  let mode='foot';
  let renderer, scene, camera, world, map, walk, footCamera, visitor, drive, van, sound, discovery;
  let wantedEye, wantedAim, currentAim, rayFrom, rayDirection;
  let request=0;
  let previous=null;
  let time=0;
  let airTime=0;
  let neighborhoodTime=0;
  let messageTimer=0;
  let accumulator=0;
  let liveTail=0;
  let hop=false;
  let transfer=null;
  let doorAngle=0;
  let previewOnly=false;
  let cameraYaw=0;
  let footView=false;
  let orbit=0;
  let drag=null;
  let activeRoom=null;
  const builtRooms=new Map();
  const direction=(key,arrow)=>Number(input.has(key)||input.has(arrow));
  const setState=value => {
    state=value;
    screen.dataset.state=value;
  };

  function poseAt(frames, seconds) {
    if (seconds>=duration) return frames.at(-1).slice(1);
    const i=frames.findIndex((frame,index)=>index>0 && frame[0]>seconds)-1;
    const before=frames[Math.max(0,i-1)];
    const left=frames[i];
    const right=frames[i+1];
    const after=frames[Math.min(frames.length-1,i+2)];
    const span=right[0]-left[0];
    const t=(seconds-left[0])/span;
    const t2=t*t;
    const t3=t2*t;
    return left.slice(1).map((a,coordinate)=>{
      const k=coordinate+1;
      const b=right[k];
      const fromSlope=(b-before[k])/(right[0]-before[0])*span;
      const toSlope=right===after ? 0 : (after[k]-a)/(after[0]-left[0])*span;
      return (2*t3-3*t2+1)*a+(t3-2*t2+t)*fromSlope+
        (-2*t3+3*t2)*b+(t3-t2)*toSlope;
    });
  }

  function vehicleEye(dt, blend) {
    const pose=drive.pose;
    if (!drag) orbit=T.MathUtils.damp(orbit,0,2.45,dt);
    const target=pose.yaw+orbit;
    const turn=Math.atan2(Math.sin(target-cameraYaw),Math.cos(target-cameraYaw));
    cameraYaw+=turn*-Math.expm1(-5.1*dt);
    const forwardX=Math.sin(cameraYaw);
    const forwardZ=Math.cos(cameraYaw);
    const arm=4.12+pose.speed*.19+blend*.85;
    const rise=2.54+pose.speed*.087+blend*.42;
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
    rayFrom.set(walk.pose.x,1.11,walk.pose.z);
    // When tracking next to a boundary, prefer a raised view over a zoom
    // into the character. Skip the invisible stop behind the intro camera.
    for (let attempt=0;attempt<3;attempt++) {
      rayDirection.copy(wantedEye).sub(rayFrom);
      const distance=rayDirection.length();
      rayDirection.multiplyScalar(1/distance);
      const hit=drive.world.castRay(new R.Ray(rayFrom,rayDirection),distance,true,
        R.QueryFilterFlags.ONLY_FIXED,undefined,undefined,undefined,
        collider=>collider.translation().z<6.48);
      if (!hit || hit.timeOfImpact>=distance-.09) break;
      if (attempt===2) wantedEye.copy(rayFrom).addScaledVector(rayDirection,Math.max(1.8,hit.timeOfImpact-.18));
      else wantedEye.y+=Math.min(1.17,.35+(distance-hit.timeOfImpact)*.21);
    }
    return view.fov;
  }

  function render(dt=0, snap=false) {
    if(activeRoom){
      const result=activeRoom.view.render(renderer,camera.aspect,dt,reduced.matches);
      if (activeRoom.workshop) {
        const {hint,reading,target}=result;
        activeRoom.target=target;
        workshopHint.hidden=!hint;
        if (hint) {
          workshopHint.style.left=hint.x+'%';
          workshopHint.style.top=hint.y+'%';
          workshopHint.lastElementChild.textContent='翻开 · '+hint.title;
        }
        workshopProfile.place(reading);
      }
      return;
    }
    const wide=poseAt(desktop,time);
    const tall=poseAt(portrait,time);
    const blend=T.MathUtils.smoothstep(1/camera.aspect,.88,1.48);
    const [x,y,z,pan,tilt,introFov]=wide.map((value,i)=>T.MathUtils.lerp(value,tall[i],blend));
    let fov=introFov;
    if (time>=duration && mode==='car') {
      fov=vehicleEye(dt,blend);
    } else if (time>=duration && footView) {
      fov=walkingEye(blend);
    } else {
      wantedEye.set(x,y,z);
      const horizon=Math.cos(tilt);
      wantedAim.set(x-Math.sin(pan)*horizon*5,y+Math.sin(tilt)*5,z-Math.cos(pan)*horizon*5);
    }
    const direct=time<duration || snap;
    const followRate=mode==='car' ? 6.7 : (drag?.looking ? 16 : 4.4);
    const ease=direct ? 1 : -Math.expm1(-dt*followRate);
    camera.position.lerp(wantedEye,ease);
    currentAim.lerp(wantedAim,ease);
    camera.lookAt(currentAim);
    camera.fov=T.MathUtils.lerp(camera.fov,fov,ease);
    camera.updateProjectionMatrix();
    world.animate(airTime);
    if(time>=duration) {
      const pose=mode==='car'?drive.pose:walk.pose;
      harborPlay?.update(dt,pose,mode,reduced.matches);
      updateHud(pose);
    }
    world.neighborhood.animate(neighborhoodTime,discovery.summary().bells);
    world.neighborhood.reflectPrompt(time>=duration && mode==='foot' && !transfer ?
      discovery.nearest(walk.pose.x,walk.pose.z) : null);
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
    const entry=time>=duration && mode==='foot' && !transfer && entryPoint(false) !== null;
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
    if (drive.pose.y>1.12) return true;
    const {x:cx,z:cz,yaw}=drive.pose;
    const [dx,dz]=[x-cx,z-cz];
    return Math.abs(dx*Math.cos(yaw)-dz*Math.sin(yaw))>.67 ||
      Math.abs(dx*Math.sin(yaw)+dz*Math.cos(yaw))>1.07;
  }

  function entryPoint(exiting) {
    const {x,z,y,yaw,speed,upY}=drive.pose;
    if (speed>(exiting ? .65 : .22) || y>1.03 || upY<.68) return null;
    if (!exiting && Math.hypot(x-walk.pose.x,z-walk.pose.z)>1.96) return null;
    const [s,c]=[Math.sin(yaw),Math.cos(yaw)];
    const doors=[1,-1].map(side=>({side,x:x+c*side*.91-s*.27,z:z-s*side*.91-c*.27,yaw:yaw-side*Math.PI/2}));
    if (!exiting) doors.sort((a,b)=>Math.hypot(a.x-walk.pose.x,a.z-walk.pose.z)-Math.hypot(b.x-walk.pose.x,b.z-walk.pose.z));
    for(const door of doors) {
      if (!map.canStand(door.x,door.z,.24)) continue;
      if (exiting) return door;
      const {x:fromX,z:fromZ}=walk.pose;
      const direct=pathToDoor(fromX,fromZ,door.x,door.z);
      if (direct) return door;
      const depth=(fromX-x)*s+(fromZ-z)*c;
      const around={x:x+c*door.side*.93+s*depth,z:z-s*door.side*.93+c*depth};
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
    if (transfer) return;
    const entering=mode==='foot';
    const point=entryPoint(!entering);
    if (!point) return;
    stopDrag();
    if (entering) sound.enable();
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
        const guiding=!!route;
        const move=guiding ? guidedStep(dt) : footCamera.input(x,z);
        walk.update(move.x,move.z,dt,(px,pz)=>
          freeOfCar(px,pz) && drive.clearForFoot(px,pz,walk.pose.x,walk.pose.z),boost || guiding);
      }
      if (walk.pose.distance>.05) footView=true;
    }
    drive.step(dt,{
      parked:!canDrive, throttle:canDrive ? -z : 0, steer:canDrive ? x : 0,
      brake:canDrive && input.has('Space'), boost:canDrive && boost,
      hop:canDrive && hop
    });
    hop=false;
  }

  function queue() {
    if (activeRoom && reduced.matches && (!activeRoom.workshop ||
        !input.size && !sailingTouches.size && !activeRoom.view.moving)) return;
    if (!request && !previewOnly && !document.hidden &&
        (state==='playing' || state==='settled' && (!reduced.matches || mode==='car' || input.size || stick.id!==null || route || transfer || liveTail>0 || activeRoom?.workshop))) {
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
    if (state==='playing') {
      time=Math.min(duration,time+dt);
      airTime=time;
      neighborhoodTime+=Math.min(dt,.09);
      if (time===duration) setState('settled');
    } else if (state==='settled') {
      const elapsed=Math.min(dt,.09);
      if (!reduced.matches || mode==='car') airTime+=elapsed;
      if(!reduced.matches || liveTail>0) neighborhoodTime+=elapsed;
      accumulator+=elapsed;
      while (accumulator>=frameStep) {
        simulation(frameStep);
        accumulator-=frameStep;
      }
      liveTail=input.size ? 4 : Math.max(0,liveTail-elapsed);
    }
    render(dt,state==='playing');
    sound.render(state==='settled' && mode==='car',drive.pose,
      direction('KeyW','ArrowUp')-direction('KeyS','ArrowDown'));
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

  function cancelRoute() {
    route=null;
    $('quay-route').hidden=true;
    $('shore-stop').hidden=true;
  }

  function startRoute(room) {
    const cargo=drive.props.map(({body,shape})=>({
      ...body.translation(),radius:Math.hypot(shape.w,shape.d)*.5+.23
    }));
    const points=findHarborRoute(walk.pose,room,(x,z)=>map.canStand(x,z,.26) &&
      freeOfCar(x,z) && cargo.every(p=>p.y>1.2 || Math.hypot(p.x-x,p.z-z)>p.radius));
    if (!points) {cancelRoute();announce('通往'+room.name+'的路被挡住了，请移动几步再试。');return;}
    route={room,points,elapsed:0,remaining:Infinity};
    $('quay-route').textContent='正在前往'+room.name;
    $('quay-route').hidden=$('shore-stop').hidden=false;
    wake();
  }

  function guidedStep(dt) {
    const still={x:0,z:0};
    if (!route.points) {startRoute(route.room);return still;}
    const next=route.points[0];
    const dx=next.x-walk.pose.x, dz=next.z-walk.pose.z;
    const distance=Math.hypot(dx,dz);
    if (distance<.16) {
      route.points.shift();
      if (!route.points.length) {
        announce('已到'+route.room.name+'，可以进屋了。');
        cancelRoute();
      } else route.remaining=Infinity;
      return still;
    }
    if (distance<route.remaining-.035) {route.remaining=distance;route.elapsed=0;}
    else route.elapsed+=dt;
    if (route.elapsed>1.2) {
      cancelRoute();
      announce('前方有障碍，可以手动绕行。');
      return still;
    }
    return {x:dx/distance,z:dz/distance};
  }

  function updateHud(pose) {
    const item=mode==='foot' ? discovery.nearest(pose.x,pose.z) : null;
    const project=(mode==='car' || item?.id==='film') && harborPlay?.canProject(pose,mode);
    const action=project ? '拉下放映杆' :
      item?.id==='workshop-room' ? '推门出海' :
      item?.theme ? '进入'+item.name : item?.name || '';
    if (hudItem!==action) {
      actionButton.lastElementChild.textContent=action;
      hudItem=action;
    }
    actionButton.hidden=!action || !!transfer;
    const seat=mode==='car' || Math.hypot(pose.x-drive.pose.x,pose.z-drive.pose.z)<1.96;
    seatButton.hidden=!seat || !!transfer || !entryPoint(mode==='car');
    const seatLabel=mode==='car'?'下车':'上车';
    const district=pose.z>-8?'拱窗码头':pose.x<-15?'河湾渡口':pose.x<-5?'放映巷':
      pose.x>15?'窑街邮舍':pose.x>5?'船厂工坊':pose.z<-35?'北桥':pose.z<-24?'花庭':'沿海大街';
    const bearing=mode==='car'?'内港 · 驾驶':'内港 · 步行';
    if (seatButton.lastElementChild.textContent!==seatLabel) seatButton.lastElementChild.textContent=seatLabel;
    if ($('quay-bearing').textContent!==bearing) $('quay-bearing').textContent=bearing;
    if ($('quay-name').textContent!==district) $('quay-name').textContent=district;
    $('shore-brake').hidden=mode!=='car';
    $('shore-reset').hidden=mode!=='car' || (pose.upY>.6 && pose.y<1.6);
  }

  function clearKeys() {
    input.clear();
    releaseStick();
    cancelRoute();
    sailingTouches.clear();
    footCamera?.release();
    hop=false;
    stopDrag();
  }

  function announce(text) {
    clearTimeout(messageTimer);
    message.textContent=text;
    message.hidden=false;
    messageTimer=setTimeout(()=>{message.hidden=true;},2950);
  }

  function useNearby() {
    const item=discovery.nearest(walk.pose.x,walk.pose.z);
    if (transfer) return;
    const pose=mode==='car'?drive.pose:walk.pose;
    if ((mode==='car'||item?.id==='film') && harborPlay?.project(pose,mode)) {
      discovery.activate('film');
      liveTail=6;
      return;
    }
    if(!item || mode!=='foot') return;
    const reply=discovery.activate(item.id);
    if(reply.kind==='locked'){
      announce('月窗阁还没开门。已找到 '+reply.bells+' / 3 处风铃。');
      return;
    }
    if(reply.kind==='room'){
      clearKeys();
      walk.place(walk.pose.x,walk.pose.z,walk.pose.yaw);
      if(!builtRooms.has(item.id)) builtRooms.set(item.id,world.makeRoom(item));
      const view=builtRooms.get(item.id);
      const workshop=item.id==='workshop-room';
      activeRoom={view,workshop};
      screen.dataset.room=item.id;
      if (workshop) {
        view.enter();
        view.ready.then(()=>{if(activeRoom?.view===view && reduced.matches) render();});
        workshopControls.hidden=false;
        canvas.focus({preventScroll:true});
        render();
        return;
      }
      document.querySelector('#room-name').textContent=item.name;
      document.querySelector('#room-clue').textContent=item.clue;
      roomAction.textContent='E  '+view.action;
      roomCard.hidden=false;
      roomAction.focus({preventScroll:true});
      render();
      return;
    }
    world.neighborhood.trigger(item.id,reply.value,neighborhoodTime);
    sound.chime(item.tone);
    if(item.visual==='bell') {
      announce(reply.bells===3 ? '北桥的引路灯亮了。月窗阁已开启。' : '风铃已响 · '+reply.bells+' / 3');
    } else if(item.visual==='mail') {
      announce('一枚夜访邮戳收进了手记。');
    }
    liveTail=8;
  }

  function useRoom() {
    if(!activeRoom) return;
    const {view,workshop}=activeRoom;
    const reply=view.interact();
    if (workshop) {
      if (!reply) return;
      clearKeys();
      workshopControls.hidden=true;
      workshopProfile.open(reply);
    } else document.querySelector('#room-clue').textContent=reply;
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
    }
    if (roomCard.contains(document.activeElement)) document.activeElement.blur();
    activeRoom=null;
    delete screen.dataset.room;
    roomCard.hidden=true;
    previous=null;
    render(0,true);
    queue();
  }

  function drawBook() {
    if (!discovery) return;
    const summary=discovery.summary();
    const logged=discovery.log();
    document.querySelector('#book-progress').textContent=
      '房间 '+summary.rooms+' / '+nightRooms.length+'　互动 '+summary.activities+' / '+nightActivities.length+'　风铃 '+summary.bells+' / 3';
    document.querySelector('#book-visits').textContent=logged.rooms.join('、') || '从巷口的拱窗开始。';
    document.querySelector('#book-discoveries').textContent=logged.activities.join('、') || '走近街道物件，按 E 试一试。';
    drawHarborChart(map,logged.rooms,mode==='car'?drive.pose:walk.pose);
  }

  function toggleBook(){
    if(book.open) {book.close();return;}
    clearKeys();
    drawBook();
    book.showModal();
    if (sound) sound.render(false,drive.pose,0);
  }

  function reset(fromIntro) {
    if (fromIntro) mode='foot';
    harborPlay?.reset();
    drive.reset();
    walk.reset();
    footCamera.reset();
    footView=false;
    transfer=null;
    doorAngle=0;
    orbit=0;
    cameraYaw=drive.pose.yaw;
    clearKeys();
    previous=null;
    accumulator=0;
    liveTail=1.5;
    if (!fromIntro) { render(0,true); queue(); }
  }

  function arrive() {
    time=airTime=duration;
    setState('settled');
    render(0,true);
    queue();
  }

  function replay() {
    if (state==='ready' || state==='fallback') return;
    reset(true);
    time=airTime=0;
    setState('playing');
    render(0,true);
    queue();
  }

  function startPreview() {
    cancelAnimationFrame(request);
    request=0;
    clearKeys();
    activeRoom=null;
    delete screen.dataset.room;
    roomCard.hidden=workshopHint.hidden=workshopControls.hidden=true;
    workshopProfile.hide();
    previewOnly=true;
    screen.dataset.preview='true';
    canvas.hidden=true;
    filmNote.hidden=false;
    $('quay-bearing').textContent='内港 · 静景';
    setState('fallback');
  }

  $('harbor-guide-open').addEventListener('click',toggleBook);
  $('book-close').addEventListener('click',()=>book.close());
  try {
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
      camera=new T.PerspectiveCamera(50,1,.075,89);
      scene=new T.Scene();
      [wantedEye,wantedAim,currentAim,rayFrom,rayDirection]=Array.from({length:5},()=>new T.Vector3());
      await R.init();
      map=createNightMap();
      world=buildStreet(T,scene,map);
      walk=createStreetWalk(map);
      footCamera=createFootCamera();
      discovery=createNightDiscovery();
      visitor=buildVisitor(T,scene,walk);
      drive=createNightDrive(R,map);
      van=buildStreetCar(T,scene,drive);
      sound=makeWheelsAudio();
      harborPlay=createHarborPlay(T,scene,{
        chime:t=>sound.chime(t),
        setFilm:texture=>world.setFilm(texture),
        redraw:()=>{if(reduced.matches && !activeRoom && state==='settled') render(0);}
      });
      time=airTime=duration;
      setState('settled');
      resize();
      if (book.open) drawBook();
      world.coastReady?.then(()=>{if(!previewOnly && !activeRoom) render(0,true);});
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
    if (!event.repeat && key==='KeyP') { replay(); return; }
    if (!event.repeat && key==='Escape' && state==='playing') {
      arrive();
      return;
    }
    if (previewOnly && key==='KeyL' && !event.repeat) {event.preventDefault();toggleBook();return;}
    if (previewOnly || state!=='settled') return;
    if (event.target.closest?.('button,a,input,textarea,select') && (key==='Enter'||key==='Space')) return;
    if (travelKeys.has(key) || key==='KeyE' || key==='Enter') cancelRoute();
    const command=['Enter','KeyE','KeyL','KeyJ','KeyR','KeyH','KeyM'].includes(key);
    if (!movement.has(key) && !command) return;
    event.preventDefault();
    if (!event.repeat && key==='Enter') toggleSeat();
    if (!event.repeat && key==='KeyE') useNearby();
    if (!event.repeat && key==='KeyL') toggleBook();
    if (!event.repeat && key==='KeyJ' && mode==='car') hop=true;
    if (!event.repeat && key==='KeyR') reset(false);
    if (!event.repeat && key==='KeyH' && mode==='car') sound.horn();
    if (!event.repeat && key==='KeyM') sound.mute();
    if (movement.has(key) && (!event.repeat || input.has(key))) input.add(key);
    liveTail=4;
    if (!request) previous=null;
    queue();
  });
  actionButton.addEventListener('click',()=>{cancelRoute();useNearby();wake();});
  seatButton.addEventListener('click',()=>{cancelRoute();toggleSeat();wake();});
  $('shore-stop').addEventListener('click',()=>{cancelRoute();wake();});
  $('shore-reset').addEventListener('click',()=>reset(false));
  window.addEventListener('harbor-walk-to',event=>{
    const room=nightRooms.find(item=>item.id===event.detail?.roomId);
    if (!room || previewOnly || !walk || transfer) return;
    if (book.open) book.close();
    if (activeRoom) leaveRoom();
    if (state==='playing') arrive();
    clearKeys();
    if (mode==='car') {
      if (!entryPoint(true)) {announce('请先停车，再沿岸步行。');return;}
      toggleSeat();
      route={room};
      wake();
    } else startRoute(room);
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
    cancelRoute();
    stick.id=event.pointerId;
    pad.setPointerCapture(stick.id);
    moveStick(event);
  });
  pad.addEventListener('pointermove',event=>{if(stick.id===event.pointerId) moveStick(event);});
  for (const name of ['pointerup','pointercancel','lostpointercapture']) {
    pad.addEventListener(name,event=>{if(stick.id===event.pointerId) releaseStick();});
  }
  const brake=$('shore-brake');
  brake.addEventListener('keydown',event=>{
    if (event.code!=='Space' && event.code!=='Enter') return;
    event.preventDefault();
    input.add('Space');
    wake();
  });
  brake.addEventListener('keyup',event=>{
    if (event.code==='Space' || event.code==='Enter') input.delete('Space');
  });
  brake.addEventListener('blur',()=>input.delete('Space'));
  brake.addEventListener('pointerdown',event=>{
    event.preventDefault();
    brake.setPointerCapture(event.pointerId);
    input.add('Space');
    wake();
  });
  for (const name of ['pointerup','pointercancel','lostpointercapture']) {
    brake.addEventListener(name,()=>input.delete('Space'));
  }
  roomAction.addEventListener('click',useRoom);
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
    if (previewOnly || state!=='settled' || transfer || activeRoom || book.open || drag || event.button!==0) return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,orbit,looking:false};
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove',event=>{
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
    canvas.addEventListener(eventType,event=>stopDrag(event.pointerId));
  }
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    sound?.render(false,drive.pose,0);
    startPreview();
  });
  reduced.addEventListener('change',event=>{
    if (event.matches && state==='playing') {
      arrive();
    }
    if (activeRoom && !previewOnly) {
      previous=null;
      render();
      queue();
    }
  });
  document.addEventListener('visibilitychange',()=>{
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
