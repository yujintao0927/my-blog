function createFootCamera(map) {
  let yaw=map?.spawn.yaw??0,held=null,orbit=0,pitch=0;
  function update(pose,dt) {
    if(pose.speed<.65) return;
    const turn=pose.yaw-yaw;
    yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*-Math.expm1(-dt*1.65);
  }
  function look(delta,tilt) {
    orbit=(orbit+delta)%(2*Math.PI);
    pitch=Math.max(-.27,Math.min(.58,pitch+tilt));
    if(held!==null) held+=delta;
  }
  function frame(pose,portrait) {
    const bearing=yaw+orbit;
    const sx=Math.sin(bearing),cz=Math.cos(bearing);
    const reach=5.15+portrait*.95,lead=1.0+Math.min(1,pose.speed/5)*.5;
    const eyeZ=reach*Math.cos(pitch)-2.50*Math.sin(pitch);
    const rise=2.50*Math.cos(pitch)+reach*Math.sin(pitch);
    const ground=pose.y??0;
    return {
      eye:{x:pose.x+sx*eyeZ,y:ground+1.20+rise,z:pose.z+cz*eyeZ},
      focus:{x:pose.x-sx*lead,y:ground+1.05,z:pose.z-cz*lead},
      fov:54+portrait*9
    };
  }
  function input(x,z) {
    if(x===0 && z===0) return {x,z};
    if(held===null) held=yaw+orbit;
    const c=Math.cos(held),s=Math.sin(held);
    return {x:x*c+z*s,z:z*c-x*s};
  }
  function release(){held=null;}
  function reset(pose) {yaw=pose?.yaw??map?.spawn.yaw??0;orbit=pitch=0;release();}
  return {update,look,frame,input,release,reset,get yaw(){return yaw+orbit;}};
}
