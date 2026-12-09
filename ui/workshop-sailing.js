const workshopMirrors = [
  {id:'identity', title:'身影', x:1.1,z:-3.2, frame:'#bc8855', enamel:'#30655d'},
  {id:'experiences', title:'来路', x:-16.8,z:-8.8, frame:'#8fa5b0', enamel:'#334e66'},
  {id:'contacts', title:'回声', x:15.5,z:-19.4, frame:'#d6a292', enamel:'#6d4657'},
];

function createWorkshopSailing() {
  const pose = {};
  let viewing = null;
  let turn = 0;
  const wake = [];
  let wakeTime = 0;

  function reset() {
    Object.assign(pose,{x:0,z:6.0,yaw:0,speed:0});
    viewing=null;
    turn=0;
    wake.length=0;
    wakeTime=0;
  }

  function step(dt,throttle,steer) {
    for (const line of wake) line.age+=dt;
    while(wake[0]?.age>2.6) wake.shift();
    if (viewing || dt<=0) return;

    const targetSpeed=throttle*(throttle>=0 ? 4.45 : 2.15);
    pose.speed+=(targetSpeed-pose.speed)*-Math.expm1(-(throttle ? 2.55 : 2.95)*dt);
    if (!throttle && Math.abs(pose.speed)<.03) pose.speed=0;
    const targetTurn=steer*(1.54+Math.min(1,Math.abs(pose.speed)/3)*.77);
    turn+=(targetTurn-turn)*-Math.expm1(-8.2*dt);
    if (!steer && Math.abs(turn)<.02) turn=0;
    pose.yaw+=turn*dt;

    const x=pose.x+Math.sin(pose.yaw)*pose.speed*dt;
    const z=pose.z-Math.cos(pose.yaw)*pose.speed*dt;
    if (Math.hypot(x/22,(z+7)/26)<=1 &&
        !workshopMirrors.some(mirror=>Math.hypot(x-mirror.x,z-mirror.z)<1.55)) {
      pose.x=x;
      pose.z=z;
    } else {
      pose.speed=0;
    }

    wakeTime-=dt;
    if (Math.abs(pose.speed)>.45 && wakeTime<=0) {
      const yaw=pose.yaw+(pose.speed<0 ? Math.PI : 0);
      const x=pose.x-Math.sin(yaw)*.76;
      const z=pose.z+Math.cos(yaw)*.76;
      wake.push({x,z,yaw,age:0});
      if (wake.length>12) wake.shift();
      wakeTime=.095;
    }
  }

  function nearby() {
    let target=null;
    let distance=3.6;
    for(const mirror of workshopMirrors) {
      const gap=Math.hypot(pose.x-mirror.x,pose.z-mirror.z);
      if (gap>=distance) continue;
      target=mirror;
      distance=gap;
    }
    return target;
  }

  function open() {
    if (viewing) return null;
    const target=nearby();
    if (!target) return null;
    pose.speed=0;
    turn=0;
    viewing=target;
    return viewing;
  }

  function close() { viewing=null; }
  reset();
  return {pose,wake,step,reset,nearby,open,close,get viewing(){return viewing;},
    get moving(){return Math.abs(pose.speed)>0 || turn!==0;}};
}
