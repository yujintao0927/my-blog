function createStreetWalk(map=createNightMap()) {
  const pace=2.55,sprint=5.6,stride=1.16;
  const pose={};
  let vx=0,vz=0;
  function place(x,z,yaw) {
    Object.assign(pose,{x,y:map.heightAt(x,z),z,yaw,speed:0,distance:0,gait:0,headYaw:0,headPitch:0,stride});
    vx=vz=0;
  }
  function reset() {place(map.spawn.x,map.spawn.z,map.spawn.yaw);}
  function update(xInput,zInput,dt,free=()=>true,sprinting=false) {
    const input=Math.hypot(xInput,zInput);
    const scale=(sprinting?sprint:pace)/Math.max(1,input);
    const ease=-Math.expm1(-dt*(input?11:18));
    vx+=(xInput*scale-vx)*ease;
    vz+=(zInput*scale-vz)*ease;
    if (!input && Math.hypot(vx,vz)<.012) vx=vz=0;
    const nextX=pose.x+vx*dt,nextZ=pose.z+vz*dt;
    const permitted=(x,z)=>map.canStand(x,z,.25) && free(x,z) &&
      Math.abs(map.heightAt(x,z)-pose.y)<Math.max(.32,Math.hypot(vx,vz)*dt*1.4);
    const x=permitted(nextX,pose.z)?nextX:pose.x;
    const z=permitted(x,nextZ)?nextZ:pose.z;
    const prevY=pose.y, travel=Math.hypot(x-pose.x,z-pose.z);
    pose.x=x;pose.z=z;pose.y=map.heightAt(x,z);
    pose.speed=travel/dt;
    pose.distance+=travel;
    pose.gait+=(Math.min(1,pose.speed/1.5)-pose.gait)*-Math.expm1(-12*dt);
    let turning=0;
    if(input>.02) {
      const angle=Math.atan2(-xInput,-zInput)-pose.yaw;
      turning=Math.atan2(Math.sin(angle),Math.cos(angle));
      pose.yaw+=Math.max(-9*dt,Math.min(9*dt,turning*-Math.expm1(-14*dt)));
    }
    pose.headYaw+=(Math.max(-.42,Math.min(.42,turning))*.67-pose.headYaw)*-Math.expm1(-8*dt);
    const incline=travel>.001 ? Math.atan2(pose.y-prevY,travel) : 0;
    pose.headPitch+=(Math.max(-.22,Math.min(.24,incline*.55))-pose.headPitch)*-Math.expm1(-5*dt);
  }
  reset();
  return {pose,update,reset,place,heightAt:map.heightAt};
}
