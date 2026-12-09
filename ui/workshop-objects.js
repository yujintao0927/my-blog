/* Each station is a moored light buoy. The plate seams and rivets are painted on
   the curved float, and the spars, ladders and guard rails are instanced. */
function buildWorkshopInstruments(art,scene) {
  const {T,group,model,canvas,texture}=art;
  const geometryCache=new Map();
  function turned(profile,steps=56) {
    const key=profile.join('|')+'/'+steps;
    if(geometryCache.has(key)) return geometryCache.get(key);
    const vertices=[],uv=[],indices=[];
    const bottom=profile[0][1],height=profile.at(-1)[1]-bottom;
    for(let i=0;i<=steps;i++){
      const angle=i/steps*Math.PI*2;
      for(let j=0;j<profile.length;j++){
        const [radius,y]=profile[j];
        vertices.push(Math.sin(angle)*radius,y,Math.cos(angle)*radius);
        uv.push(i/steps,(y-bottom)/height);
        if(i===steps || j===profile.length-1) continue;
        const a=i*profile.length+j,b=a+profile.length;
        indices.push(a,b,b+1,a,b+1,a+1);
      }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(vertices),3));
    geometry.setAttribute('uv',new T.BufferAttribute(new Float32Array(uv),2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometryCache.set(key,geometry);
    return geometry;
  }
  function paintwork(palette,index) {
    const ctx=canvas(1024,256);
    let seed=131+index;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const enamel=ctx.createLinearGradient(0,0,0,256);
    enamel.addColorStop(0,palette[1]);
    enamel.addColorStop(.32,palette[0]);
    enamel.addColorStop(.6,palette[0]);
    enamel.addColorStop(.72,palette[2]);
    enamel.addColorStop(1,'#283b37');
    ctx.fillStyle=enamel;
    ctx.fillRect(0,0,1024,256);
    for(let i=0;i<2500;i++){
      const x=random()*1024,y=random()*256;
      ctx.fillStyle=i%4?'rgba(39,33,26,.09)':'rgba(247,229,192,.23)';
      ctx.fillRect(x,y,random()*2+.5,random()*2+.5);
    }
    // Salt accumulates around the boot stripe; abrasive wear exposes primer
    // in short horizontal scuffs rather than even speckling over the float.
    for(let i=0;i<340;i++){
      const x=random()*1024,y=131+random()*41;
      ctx.fillStyle=i%3?'#cdb89949':'#492f2480';
      ctx.fillRect(x,y,2+random()*14,.55+random()*1.1);
    }
    for(let x=64;x<1024;x+=128){
      ctx.fillStyle='#261e1838';
      ctx.fillRect(x,3,1.5,173);
      ctx.fillStyle='#ffffff2a';
      ctx.fillRect(x+2,3,1,173);
      for(let y=13;y<164;y+=16){
        ctx.fillStyle='#492e24a6';
        ctx.fillRect(x+6,y,2,2.5);
        ctx.fillStyle='#dec094a8';
        ctx.fillRect(x+6,y,1.5,1);
        if(random()<.54){
          const rust=ctx.createLinearGradient(0,y,0,y+18);
          rust.addColorStop(0,'#643d28a6');rust.addColorStop(1,'#633b2600');
          ctx.fillStyle=rust;
          ctx.fillRect(x+6,y+2,1.4,16);
        }
      }
    }
    ctx.textAlign='center';
    ctx.font='bold 48px Arial, sans-serif';
    ctx.fillStyle='#f0e5c9';
    for(const x of [0,512,1024]) ctx.fillText('0'+(index+1),x,89);
    ctx.fillStyle='#e0d1b4';
    ctx.fillRect(0,36,1024,3);
    return new T.MeshStandardMaterial({map:texture(ctx),roughness:.67,metalness:.08});
  }
  const rodGeometry=new T.CylinderGeometry(1,1,1,10);
  const up=new T.Vector3(0,1,0);
  function bars(parent,material,members) {
    const batch=new T.InstancedMesh(rodGeometry,material,members.length);
    const transform=new T.Group();
    const a=new T.Vector3(),b=new T.Vector3();
    members.forEach(([from,to,r],index)=>{
      a.set(...from); b.set(...to);
      transform.position.copy(a).lerp(b,.5);
      b.sub(a);
      transform.scale.set(r,b.length(),r);
      transform.quaternion.setFromUnitVectors(up,b.normalize());
      transform.updateMatrix();
      batch.setMatrixAt(index,transform.matrix);
    });
    parent.add(batch);
  }
  const coated=(color,roughness=.56)=>new T.MeshStandardMaterial({color,roughness,metalness:.16});
  const iron=coated('#484b42',.61),brass=coated('#9d7951',.36),ivory=coated('#e2d7ba');
  const glass=new T.MeshStandardMaterial({color:'#fbe3a7',emissive:'#e89a49',emissiveIntensity:.56,
    transparent:true,opacity:.56,depthWrite:false,roughness:.17,metalness:.08});
  const lens=[];
  const jewelGeometry=new T.SphereGeometry(1,9,7);
  const jewelMaterial=new T.MeshBasicMaterial({color:'#fff0b7'});
  const haze=canvas(96,96);
  const falloff=haze.createRadialGradient(48,48,0,48,48,47);
  falloff.addColorStop(0,'rgba(255,184,102,.42)');
  falloff.addColorStop(1,'rgba(0,0,0,0)');
  haze.fillStyle=falloff;
  haze.fillRect(0,0,96,96);
  const haloMaterial=new T.SpriteMaterial({map:texture(haze),transparent:true,
    opacity:.60,depthWrite:false,blending:T.AdditiveBlending});
  for(let i=0;i<9;i++){
    const y=2.255+i*.040;
    lens.push([.148,y],[.181,y+.006],[.161,y+.036]);
  }
  const radial=(radius,y,angle)=>[Math.sin(angle)*radius,y,Math.cos(angle)*radius];
  const palettes=[['#ad452e','#bf6745','#69372c'],['#35685b','#73947b','#294c46'],
    ['#a27632','#c49c55','#695735']];
  return workshopBeacons.map((data,index)=>{
    const mount=group(scene,data.x,0,data.z);
    const palette=palettes[index],paint=coated(palette[0]);
    const dark=coated(palette[2]);
    const shell=(profile,mat)=>model(mount,turned(profile),mat,0,0,0);
    const hull=shell([[.52,-.40],[.78,-.17],[.95,-.015],[.99,.10],[.98,.26],
      [.935,.32],[.77,.55],[.64,.66],[.62,.68],[.01,.683]],paintwork(palette,index));
    hull.scale.setScalar(index===2?.93:1);
    shell([[.97,.134],[1.008,.143],[1.013,.168],[.989,.188],[.978,.192]],dark);
    shell([[.64,.65],[.67,.659],[.67,.691],[.65,.705],[.01,.706]],paint);
    shell([[.42,.706],[.447,.715],[.445,.74],[.405,.758],[.01,.759]],iron);
    // Guard rail around the working deck and a four-legged tapered lattice.
    const rails=[],structure=[],cage=[];
    for(let i=0;i<8;i++){
      const angle=i*Math.PI/4, next=(i+1)*Math.PI/4;
      rails.push([radial(.69,.625,angle),radial(.69,.985,angle),.016]);
      rails.push([radial(.69,.985,angle),radial(.69,.985,next),.017]);
    }
    for(let i=0;i<4;i++){
      const a=(i+.5)*Math.PI/2,b=(i+1.5)*Math.PI/2;
      structure.push([radial(.377,.735,a),radial(.205,2.015,a),.043]);
      structure.push([radial(.377,.761,a),radial(.283,1.40,b),.020]);
      structure.push([radial(.283,1.40,a),radial(.205,1.99,b),.019]);
      structure.push([radial(.283,1.40,a),radial(.283,1.40,b),.021]);
      cage.push([radial(.195,2.209,a),radial(.195,2.664,a),.013]);
    }
    for(const x of [-.097,.097]) rails.push([[x,.735,.402],[x,2.045,.214],.014]);
    for(let i=0;i<7;i++){
      const y=.83+i*.172,z=.402-(y-.735)*.143;
      rails.push([[-.098,y,z],[.098,y,z],.012]);
    }
    // Two low lifting eyes welded to the shoulders of the float.
    for(const side of [-1,1]){
      const x=.57*side;
      const elbow=[x,.80,.25];
      cage.push([[x-.075,.687,.25],[x-.040,.787,.25],.020]);
      cage.push([[x-.040,.787,.25],elbow,.020],[elbow,[x+.045,.784,.25],.020]);
      cage.push([[x+.045,.784,.25],[x+.075,.687,.25],.020]);
    }
    bars(mount,ivory,structure);
    bars(mount,dark,rails);
    bars(mount,brass,cage);
    shell([[.21,1.975],[.322,1.989],[.33,2.026],[.321,2.053],[.253,2.069],
      [.247,2.166],[.207,2.191],[.19,2.209]],paint);
    shell([[.181,2.188],[.220,2.200],[.219,2.228],[.177,2.245],[.162,2.257]],brass);
    shell(lens,glass);
    const jewel=model(mount,jewelGeometry,jewelMaterial,0,2.425,0);
    jewel.scale.set(.097,.133,.097);
    shell([[.178,2.602],[.219,2.615],[.224,2.656],[.233,2.668],[.246,2.681],
      [.24,2.7],[.172,2.737],[.061,index===1?2.872:2.773],[.01,index===1?2.88:2.776]],paint);
    const halo=new T.Sprite(haloMaterial);
    halo.position.set(0,2.43,0);
    halo.scale.set(.98,.77,1);
    mount.add(halo);
    return {data,mount,jewel,jewelSize:jewel.scale.clone()};
  });
}

function buildWorkshopPaperBoat(art, scene) {
  const {T,group,model,canvas,texture}=art;
  const boat=group(scene,0,0,0);
  // A hand-inked coastal chart on laid paper. Each folded panel samples a
  // different piece of the same sheet rather than repeating a texture tile.
  const chart=canvas(768,512);
  const paper=chart.createImageData(768,512);
  let state=1031;
  const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
  for(let y=0,offset=0;y<512;y++) {
    const laid=(y%5===0?-2:0)+Math.sin(y*.061)*1.1;
    for(let x=0;x<768;x++,offset+=4){
      const fibre=laid+random()*13-6.5+Math.sin(x*.023+y*.009)*2.2;
      paper.data[offset]=230+fibre; paper.data[offset+1]=219+fibre; paper.data[offset+2]=190+fibre;
      paper.data[offset+3]=255;
    }
  }
  chart.putImageData(paper,0,0);
  // Soundings, rhumb lines and a copperplate compass rose survive on
  // different folds. The pale ink leaves the silhouette readable at a distance.
  chart.lineWidth=.85;
  chart.strokeStyle='#6f958b80';
  chart.beginPath();
  for(let x=28;x<768;x+=58){ chart.moveTo(x,0); chart.lineTo(x,512); }
  for(let y=12;y<512;y+=58){ chart.moveTo(0,y); chart.lineTo(768,y); }
  chart.stroke();
  const roseX=530,roseY=206;
  chart.strokeStyle='#976a476b';
  chart.beginPath();
  for(let i=0;i<32;i++){
    const angle=i*Math.PI/16;
    chart.moveTo(roseX,roseY);
    chart.lineTo(roseX+Math.cos(angle)*960,roseY+Math.sin(angle)*960);
  }
  chart.stroke();
  for(const [x,y,rx,ry,phase] of [[116,150,148,65,.9],[390,493,130,76,2.2],[742,65,70,155,1.3]]){
    for(let band=8;band>=0;band--){
      chart.beginPath();
      for(let i=0;i<=210;i++){
        const a=i*Math.PI*2/210;
        const coast=1+.17*Math.sin(3*a+phase)+.12*Math.cos(5*a-phase)+
          .087*Math.sin(a*9)+.055*Math.sin(17*a+phase)+.024*Math.cos(39*a);
        const px=x+Math.cos(a)*(rx*coast+band*4.6), py=y+Math.sin(a)*(ry*coast+band*4.1);
        if(!i) chart.moveTo(px,py); else chart.lineTo(px,py);
      }
      chart.closePath();
      if(!band){chart.fillStyle='#9da58c99';chart.fill();}
      chart.strokeStyle=band?'#698a814f':'#5e7163';
      chart.lineWidth=band?1:1.6;
      chart.stroke();
    }
  }
  chart.fillStyle='#607969';
  chart.font='italic 10px Georgia';
  for(let i=0;i<130;i++) chart.fillText(String(3+Math.floor(random()*42)),random()*768,random()*512);
  chart.strokeStyle='#7b6650';
  for(const radius of [27,30,34]){
    chart.beginPath();chart.arc(roseX,roseY,radius,0,Math.PI*2);chart.stroke();
  }
  for(let i=0;i<8;i++){
    chart.save();
    chart.translate(roseX,roseY);chart.rotate(Math.PI*i/4);
    const length=i%2?24:43;
    for(let side=-1;side<=1;side+=2){
      chart.beginPath();chart.moveTo(0,-length);chart.lineTo(side*4,0);chart.lineTo(0,5);chart.closePath();
      chart.fillStyle=side===1?'#907255':'#d9c9a9';chart.fill();chart.stroke();
    }
    chart.restore();
  }
  const map=texture(chart);
  const sheet=new T.MeshStandardMaterial({map,roughness:.95,side:2,vertexColors:true});
  const vertices=[],coords=[],colors=[];
  function panel(points,shade,uv) {
    const color=new T.Color(shade);
    for(let i=1;i<points.length-1;i++){
      for(const corner of [0,i,i+1]){
        vertices.push(...points[corner]);
        coords.push(...uv(points[corner]));
        const wet=1-.26*Math.max(0,Math.min(1,(.055-points[corner][1])/.25));
        colors.push(color.r*wet,color.g*wet,color.b*wet);
      }
    }
  }
  const bow=[0,.44,-1.53],stern=[0,.36,1.32];
  const peak=[.012,.82,-.13],peakBow=[0,.075,-.90],peakStern=[0,.075,.82];
  for(const side of [-1,1]){
    const fore=[side*.48,.25,-.62], aft=[side*.49,.235,.57];
    const keelFore=[side*.18,-.21,-.65],keelAft=[side*.19,-.19,.58];
    const insideFore=[side*.27,.052,-.57],insideAft=[side*.27,.047,.50];
    const sailBase=[side*.126,.074,-.08];
    const hullUV=([x,y,z])=>[.47+z*.27,.70+y*.55+side*.047+x*.09];
    const innerUV=([x,y,z])=>[.52+z*.28,.49+x*.49+y*.20];
    const sailUV=([x,y,z])=>[.51+z*.40+side*.15,.27+y*.78+x*.08];
    // The two long outside folds, sunken cockpit and steep central fold
    // are separate panels with sharp normals like a bent sheet.
    panel([bow,keelFore,fore],'#e0cba9',hullUV);
    panel([fore,keelFore,keelAft,aft],side===1?'#deceaf':'#d2bfa1',hullUV);
    panel([aft,keelAft,stern],'#ebd6ac',hullUV);
    const keelTip=[0,-.13,-1.04],keelTail=[0,-.12,.93];
    panel([bow,keelTip,keelFore],'#c2af91',hullUV);
    panel([keelFore,keelTip,keelTail,keelAft],'#b8a68c',hullUV);
    panel([keelAft,keelTail,stern],'#c5b397',hullUV);
    panel([bow,fore,insideFore],'#f7e7c8',innerUV);
    panel([fore,aft,insideAft,insideFore],'#f9e6c5',innerUV);
    panel([aft,stern,insideAft],'#f4dfbc',innerUV);
    panel([bow,insideFore,peakBow],'#d2bea0',innerUV);
    panel([insideFore,insideAft,peakStern,sailBase,peakBow],'#c3ad8d',innerUV);
    panel([insideAft,stern,peakStern],'#d6c5a4',innerUV);
    panel([peakBow,sailBase,peak],'#fff9ec',sailUV);
    panel([sailBase,peakStern,peak],side===1?'#e8dbc1':'#fcf5e6',sailUV);
    // Turned-back paper lip and a narrow overlapping corner at the stern.
    const inset=([x,y,z])=>[x*.967,y+.009,z*.997];
    const edgeUV=([x,y,z])=>[.50+z*.28,.89+x*.022+y*.024];
    panel([bow,inset(fore),fore],'#fff9e5',edgeUV);
    panel([fore,inset(fore),inset(aft),aft],'#fffae6',edgeUV);
    panel([aft,inset(aft),stern],'#fff7da',edgeUV);
    panel([[side*.495,.233,.565],[side*.404,.124,.679],[side*.005,.356,1.315]],'#f7e9ce',hullUV);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(vertices),3));
  geometry.setAttribute('uv',new T.BufferAttribute(new Float32Array(coords),2));
  geometry.setAttribute('color',new T.BufferAttribute(new Float32Array(colors),3));
  geometry.computeVertexNormals();
  const hull=model(boat,geometry,sheet,0,0,0);
  hull.scale.set(1.26,1.03,1.10);
  return boat;
}
