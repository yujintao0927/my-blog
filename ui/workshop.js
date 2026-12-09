function buildFloatingWorkshop(T) {
  const art=createVoyageArt(T);
  const {model}=art;
  const sailing=createWorkshopSailing();
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(47,1,.07,1650);
  const clock={value:0};
  const trails={value:new Float32Array(48)};
  const look=new T.Vector3();
  const wantedEye=new T.Vector3();
  const wantedLook=new T.Vector3();
  const point=new T.Vector3();
  let age=0;
  let initialized=false;

  scene.fog=new T.FogExp2('#a8a4a5',.008);
  scene.add(new T.HemisphereLight('#ffecdc','#799196',1.75));
  const sun=new T.DirectionalLight('#ffd5ad',2.15);
  sun.position.set(-12,7,-35);
  scene.add(sun);
  const fill=new T.DirectionalLight('#a6c6dc',.60);
  fill.position.set(6,5,9);
  scene.add(fill);

  // The bundled Three exposes MeshBasicMaterial, whose shader can be specialized here.
  function surface(vertexShader,fragmentShader,uniforms={},options={}) {
    const material=new T.MeshBasicMaterial({fog:false,...options});
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms);
      shader.vertexShader=vertexShader;
      shader.fragmentShader=fragmentShader;
    };
    material.customProgramCacheKey=()=>fragmentShader;
    return material;
  }
  const bay=buildWorkshopBay({T,scene,model,surface,clock,trails});
  const beacons=buildWorkshopInstruments(art,scene);
  const boat=buildWorkshopPaperBoat(art,scene);

  function enter() {
    sailing.reset();
    age=0;
    initialized=false;
  }

  function project(object,x,y,z) {
    point.set(x,y,z);
    object.localToWorld(point);
    point.project(camera);
    return {x:(point.x+1)*50,y:(1-point.y)*50,z:point.z};
  }

  function render(renderer,aspect,dt,reduced) {
    const step=Math.min(dt,.075);
    if(!reduced) age+=step;
    clock.value=age;
    for(let i=0;i<12;i++) {
      const stamp=sailing.wake[i];
      const offset=i*4;
      trails.value[offset]=stamp?.x ?? 0;
      trails.value[offset+1]=stamp?.z ?? 0;
      trails.value[offset+2]=stamp?.age ?? -1;
      trails.value[offset+3]=stamp?.yaw ?? 0;
    }
    const {pose,viewing}=sailing;
    const headingX=Math.sin(pose.yaw), headingZ=-Math.cos(pose.yaw);
    boat.position.set(pose.x,.02+Math.sin(age*1.65+pose.z*.4)*.028,pose.z);
    boat.rotation.set(Math.sin(age*1.9)*.035, -pose.yaw,Math.sin(age*2.2+pose.x)*.060);
    const near=sailing.nearby();
    for(const {mount,data,jewel,jewelSize} of beacons) {
      const tide=age*.82+data.x;
      mount.position.y=.035*Math.sin(tide);
      mount.rotation.set(.018*Math.cos(tide),data.x*.23,.029*Math.sin(tide));
      const pulse=1+.06*Math.cos(age*1.5+data.z);
      jewel.scale.copy(jewelSize).multiplyScalar(pulse);
    }

    bay.place(boat,beacons);
    const wide=T.MathUtils.smoothstep(aspect,.55,1.25);
    const cameraReach=T.MathUtils.lerp(6.9,5.75,wide);
    const side=T.MathUtils.lerp(-.95,1.45,wide);
    const rightX=Math.cos(pose.yaw), rightZ=Math.sin(pose.yaw);
    wantedEye.set(pose.x-headingX*cameraReach+side*rightX,T.MathUtils.lerp(2.62,2.20,wide),
      pose.z-headingZ*cameraReach+side*rightZ);
    wantedLook.set(pose.x+headingX*2.45+.18*rightX,T.MathUtils.lerp(1.68,1.48,wide),
      pose.z+headingZ*2.45+.18*rightZ);
    const ease=!initialized||reduced ? 1 : -Math.expm1(-6.3*step);
    initialized=true;
    camera.position.lerp(wantedEye,ease);
    look.lerp(wantedLook,ease);
    camera.aspect=aspect;
    camera.lookAt(look);
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);

    if(viewing) return {reading:true};
    if(near){
      const {mount}=beacons.find(item=>item.data===near);
      const center=project(mount,0,1.24,0);
      if(center.z>0 && center.z<1 && center.x>1 && center.x<99 && center.y>1 && center.y<99){
        // The clickable region follows the buoy in screen space at every heading.
        const top=project(mount,0,2.7,0);
        const ry=Math.abs(center.y-top.y);
        return {hint:{x:Math.max(20,Math.min(80,center.x)),y:Math.min(83,center.y+ry+3),title:near.title},
          target:{...center,rx:ry*.58/aspect,ry}};
      }
    }
    return {};
  }
  return {enter,render,ready:bay.ready,step:sailing.step,interact:sailing.open,close:sailing.close,
    get viewing(){return sailing.viewing;},get moving(){return sailing.moving;}};
}
