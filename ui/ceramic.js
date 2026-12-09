function ceramicStreetKit(T, art) {
  const {group,model,block,paint,panel,ink,texture,canvas}=art;
  const jade = [paint('#365b4d',.39),paint('#3b6557',.43),paint('#426c5f',.40)];
  const brass = paint('#926743',.51);
  const timber = paint('#674e36',.78);
  const iron = paint('#2e3935',.68);
  const clay = paint('#987556',.85);
  const porcelain = paint('#bdad86',.42);
  const leaves = [paint('#5a6941'),paint('#4b644a'),paint('#77804d')];
  const cream = paint('#ded2a9',.58);
  const yellow = paint('#c6954d',.65);
  const bead = new T.SphereGeometry(1,9,7);
  const rib = new T.CylinderGeometry(.97,1,1,9);
  const glazedVessel = vaseGeometry([[.02,0],[.60,0],[.80,.11],[1,.39],[.94,.64],[.67,.83],[.57,.89],[.61,.97],[.48,1],[.37,.91]]);
  const lowBowl = vaseGeometry([[.01,0],[.64,0],[.83,.12],[1,.68],[.99,.91],[.86,1],[.79,.84],[.63,.33],[.07,.31]]);
  const roofTile = new T.CylinderGeometry(.094,.088,1,9);
  const profiles = new Map();

  function vaseGeometry(points) {
    const positions=[], indices=[];
    const slices=16;
    points.forEach(([r,y])=>{
      for(let i=0;i<slices;i++){
        const angle=i/slices*Math.PI*2;
        positions.push(Math.cos(angle)*r,y,Math.sin(angle)*r);
      }
    });
    for(let j=0;j<points.length-1;j++){
      for(let i=0;i<slices;i++){
        const a=j*slices+i,b=j*slices+(i+1)%slices;
        indices.push(a,a+slices,b,b,a+slices,b+slices);
      }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(positions),3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  function round(parent, material, x,y,z,w,h,d,r=.05) {
    const key=[w,h,d,r].join('/');
    if(!profiles.has(key)){
      const a=w/2-r,b=h/2-r;
      const s=new T.Shape();
      s.moveTo(-a,-b);s.lineTo(a,-b);s.lineTo(a,b);s.lineTo(-a,b);s.closePath();
      const geometry=new T.ExtrudeGeometry(s,{
        depth:Math.max(.006,d-r*2),bevelEnabled:true,bevelSize:r,bevelThickness:r,
        bevelSegments:3,curveSegments:3
      });
      geometry.translate(0,0,-Math.max(.006,d-r*2)/2);
      profiles.set(key,geometry);
    }
    return model(parent,profiles.get(key),material,x,y,z);
  }

  function oval(parent, material,x,y,z,w,h,d) {
    const object=model(parent,bead,material,x,y,z);
    object.scale.set(w,h,d);
    return object;
  }
  function vessel(parent,material,x,y,z,r,h,bowl=false){
    const form=model(parent,bowl?lowBowl:glazedVessel,material,x,y,z);
    form.scale.set(r,h,r);
    return form;
  }

  function tiledRoof(parent,x,y,z,w,d){
    const roof=group(parent,x,y,z);
    const half=d/2+.19;
    const height=.35+Math.min(.34,d*.12);
    const length=Math.hypot(half,height);
    const angle=Math.atan2(height,half);
    for(const side of [-1,1]){
      const pitch=group(roof,0,height*.5,side*half*.5);
      pitch.rotation.x=side*angle;
      block(pitch,jade[0],0,0,0,w+.28,.12,length+.14);
      for(let i=0;i<=Math.floor(w/.181);i++){
        const x=-w/2+i*.181;
        const channel=model(pitch,roofTile,jade[i%jade.length],x,.083,0);
        channel.rotation.x=Math.PI/2;
        channel.scale.y=length+.09;
        const cap=oval(pitch,jade[(i+1)%jade.length],x,.084,side*(length/2+.035),.079,.084,.035);
        cap.rotation.y=Math.PI;
      }
      round(pitch,timber,0,-.075,side*(length/2+.048),w+.39,.115,.11,.034);
    }
    const ridge=model(roof,rib,jade[2],0,height+.109,0);
    ridge.rotation.z=Math.PI/2;
    ridge.scale.set(.095,w+.47,.098);
    for(const side of [-1,1]){
      oval(roof,jade[2],side*(w/2+.23),height+.108,0,.19,.102,.109).rotation.z=side*.24;
    }
    return roof;
  }

  function flowers(parent,x,y,z,size=.5) {
    const pot=group(parent,x,y,z);
    pot.scale.setScalar(size);
    vessel(pot,jade[1],0,0,0,.37,.53);
    oval(pot,iron,0,.505,0,.20,.023,.20);
    for(let i=0;i<8;i++){
      const a=i*2.39;
      const s=.17+(i%3)*.10;
      const ux=Math.sin(a)*s,uz=Math.cos(a)*s;
      const tall=.69+(i%4)*.10;
      art.rod(pot,leaves[0],[0,.51,0],[ux,tall,uz],.012);
      oval(pot,leaves[i%3],ux*.71,(tall+.50)/2,uz*.78,.12,.034,.052).rotation.y=a;
      if(i%3===1) continue;
      for(let petal=0;petal<5;petal++){
        const theta=petal*Math.PI*2/5;
        oval(pot,cream,ux+Math.sin(theta)*.066,tall,uz+Math.cos(theta)*.066,.050,.033,.050);
      }
      oval(pot,yellow,ux,tall+.019,uz,.035,.029,.037);
    }
    return pot;
  }

  function paving(colors,rows=16,cols=19){
    const ctx=canvas(768,1024);
    ctx.fillStyle='#686c68';
    ctx.fillRect(0,0,768,1024);
    const cw=768/cols,ch=1024/rows;
    const pick=(a,b)=>Math.abs(Math.sin(a*13.7+b*49.2)*417.18)%1;
    for(let row=0;row<rows;row++){
      for(let col=-1;col<cols;col++){
        const tint=colors[Math.floor(pick(row+5,col+2)*colors.length)];
        const x=col*cw+(row%2)*cw*.49;
        const y=row*ch;
        const margin=Math.min(cw,ch)*.036;
        const left=x+margin+pick(row,col)*cw*.045;
        const right=x+cw-margin+pick(row,col+1)*cw*.045;
        const top=y+margin,middle=top+ch*.48,bottom=y+ch-margin;
        const chip=Math.min(cw,ch)*.09;
        ctx.beginPath();
        ctx.moveTo(left+chip,top);ctx.lineTo(right-chip*1.2,top);
        ctx.lineTo(right,top+chip*.8);ctx.lineTo(right-chip*.5,middle);
        ctx.lineTo(right,bottom-chip);ctx.lineTo(right-chip,bottom);
        ctx.lineTo(left+chip*1.6,bottom);ctx.lineTo(left,bottom-chip*.7);
        ctx.lineTo(left+chip*.26,middle);ctx.lineTo(left,top+chip);ctx.closePath();
        const base=new T.Color(tint);
        const relief=ctx.createLinearGradient(left,top,right,bottom);
        relief.addColorStop(0,'#'+base.clone().multiplyScalar(1.10).getHexString());
        relief.addColorStop(.23,tint);
        relief.addColorStop(1,'#'+base.clone().multiplyScalar(.84).getHexString());
        ctx.fillStyle=relief;ctx.fill();
        ctx.lineWidth=.8;ctx.strokeStyle='rgba(60,61,57,.50)';ctx.stroke();
        ctx.beginPath();ctx.moveTo(left,top+chip);ctx.lineTo(left+chip,top);
        ctx.lineTo(right-chip*1.2,top);
        ctx.strokeStyle='rgba(231,222,199,.42)';ctx.stroke();
      }
    }
    art.speckle(ctx,19000,1.6);
    const stone=texture(ctx);
    return new T.MeshStandardMaterial({map:stone,bumpMap:stone,bumpScale:.025,roughness:.47});
  }

  function house(parent,room,w,d,plaster){
    const facade=group(parent,room.wallX,0,room.wallZ,room.yaw);
    round(facade,plaster,0,1.40,-d*.50,w,2.8,d,.12);
    round(facade,clay,0,.27,-.015,w+.09,.56,.12,.043);
    tiledRoof(facade,0,2.78,-d*.53,w,d);
    round(facade,timber,0,1.03,.046,1.04,2.01,.217,.070);
    round(facade,jade[0],0,1.01,.153,.82,1.81,.072,.027);
    round(facade,paint('#724f3a'),0,.52,.197,.65,.68,.031,.012);
    round(facade,ink('#ae8358'),0,1.499,.200,.66,.64,.024,.012);
    for(const x of [-.18,0,.18]) block(facade,timber,x,1.498,.230,.022,.63,.031);
    block(facade,timber,0,1.51,.245,.69,.034,.041);
    oval(facade,brass,.293,.99,.203,.037,.040,.024);
    for(const side of [-1,1]){
      const x=side*w*.31;
      round(facade,timber,x,1.48,.070,.70,.84,.137,.030);
      round(facade,ink('#79634a'),x,1.48,.146,.56,.70,.030,.014);
      block(facade,timber,x,1.48,.181,.026,.71,.026);
      block(facade,timber,x,1.51,.184,.56,.027,.036);
      round(facade,clay,x,1.05,.140,.81,.090,.25,.028);
    }
    panel(facade,art.letterMaterial(room.name,78,'#42594a','#f4d8a6'),0,2.305,.09,1.25,.36);
    art.hangingLamp(facade,-1.04,2.21,.37,.68);
    flowers(facade,w*.41,0,.31,.58);
    return facade;
  }

  return {jade,brass,timber,iron,clay,porcelain,cream,yellow,round,oval,vessel,tiledRoof,flowers,paving,house};
}
