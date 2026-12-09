// Test the swept wheelbase centre so fast vehicles cannot skip a timing gate.
function crossedIslandGate(last,now,gate,height) {
  const c=Math.cos(gate.yaw),s=Math.sin(gate.yaw);
  const offset=p=>(p.x-gate.x)*s+(p.z-gate.z)*c;
  const a=offset(last),b=offset(now);
  if (a===b || a*b>0) return false;
  const t=a/(a-b);
  const x=last.x+(now.x-last.x)*t-gate.x;
  const z=last.z+(now.z-last.z)*t-gate.z;
  return Math.abs(x*c-z*s)<=gate.width/2 && Math.abs(last.y+(now.y-last.y)*t-height)<4.5;
}

function createIslandRally(T,scene,map,onFinish,onGate) {
  const course=map.course;
  const gates=course.gates;
  const metal=new T.MeshStandardMaterial({color:'#293f48',roughness:.72});
  const enamel=new T.MeshStandardMaterial({color:'#ff693d',roughness:.55});
  const lamp=new T.MeshBasicMaterial({color:'#ffe89e'});
  const marks=[];
  const box=new T.BoxGeometry(1,1,1);
  function bar(parent,mat,x,y,w,h,d) {
    const part=new T.Mesh(box,mat);
    part.position.set(x,y,0);
    part.scale.set(w,h,d);
    parent.add(part);
    return part;
  }
  function sign(parent,label,width) {
    const card=document.createElement('canvas');
    card.width=640;card.height=96;
    const ink=card.getContext('2d');
    ink.fillStyle='#19383e';ink.fillRect(0,0,640,96);
    ink.fillStyle='#ffe499';ink.fillRect(0,0,15,96);
    ink.textAlign='center';ink.textBaseline='middle';
    ink.font='bold 54px "Microsoft YaHei",sans-serif';ink.fillText(label,324,51);
    const tex=new T.CanvasTexture(card);tex.colorSpace=T.SRGBColorSpace;
    const mat=new T.MeshBasicMaterial({map:tex});
    for(const side of [-1,1]){
      const panel=new T.Mesh(new T.PlaneGeometry(width,.78),mat);
      panel.position.set(0,5.17,side*.235);
      if(side<0)panel.rotation.y=Math.PI;
      parent.add(panel);
    }
  }
  for (const [index,g] of gates.entries()) {
    const frame=new T.Group();
    frame.position.set(g.x,map.heightAt(g.x,g.z),g.z);
    frame.rotation.y=g.yaw;
    scene.add(frame);
    const high=index===0 || index===gates.length-1;
    for (const side of [-1,1]) {
      const x=side*(g.width/2+.45);
      bar(frame,metal,x,1.55,.16,3.3,.20);
      bar(frame,enamel,x,2.65,.32,1.2,.30);
      if (high) bar(frame,metal,x,4.0,.15,2,.2);
    }
    if (high) {
      bar(frame,metal,0,4.8,g.width+1.15,.35,.45);
      sign(frame,index===0?'三岬拉力　起点':'三岬拉力　终点',Math.min(g.width,5.2));
      for (let j=0;j<8;j++) bar(frame,j%2 ? metal : lamp,(j-3.5)*.47,4.55,.47,.15,.5);
    }
    marks.push([-1,1].map(side=>bar(frame,lamp,side*(g.width/2+.45),3.4,.32,.4,.30)));
  }
  const storageKey='island-rally-v1-'+gates.map(g=>g.x+','+g.z).join('/');
  let best=0,index=0,elapsed=0,last=null;
  try {best=Number(localStorage.getItem(storageKey)) || 0;} catch {}
  function light() {
    marks.forEach((pair,i)=>pair.forEach(part=>{part.visible=i===index;}));
  }
  function reset(){index=0;elapsed=0;last=null;light();}
  function step(pose,dt) {
    if(last && Math.hypot(pose.x-last.x,pose.z-last.z,pose.y-last.y)>6) reset();
    if (index>0) elapsed+=dt;
    const gate=gates[index];
    if (last && crossedIslandGate(last,pose,gate,map.heightAt(gate.x,gate.z))) {
      index++;
      if (index===gates.length) {
        const record=!best || elapsed<best;
        if (record) {best=elapsed;try {localStorage.setItem(storageKey,String(best));} catch {}}
        onFinish(elapsed,best,record);
        reset();
      } else {
        light();
        onGate?.(index);
      }
    }
    if (!last) last={};
    Object.assign(last,{x:pose.x,y:pose.y,z:pose.z});
  }
  reset();
  return {step,reset,get index(){return index;},get elapsed(){return elapsed;},get best(){return best;}};
}
