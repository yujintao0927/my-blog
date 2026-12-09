function buildFloatingWorkshop(art, kit) {
  const {T,block,paint,ink,group,model,rod}=art;
  const {round,oval,vessel,flowers,tiledRoof,timber,jade,porcelain,cream}=kit;
  const scene=new T.Scene();
  scene.fog=new T.FogExp2('#aacac1',.037);
  const camera=new T.PerspectiveCamera(38,1,.1,105);
  const clock={value:0};
  const dawn='#ffe2b3';
  const wood=paint('#57392e',.72);
  const dark=paint('#322d2a');
  const brass=paint('#c28e51',.46);
  const stone=paint('#586864');
  const pale=paint('#91a8a0');
  const glow=ink('#ffdba1');

  // Keep the procedural surfaces compatible with the street's slim Three bundle.
  function surface({vertexShader,fragmentShader,uniforms,...options}) {
    const material=new T.MeshBasicMaterial(options);
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms);
      shader.vertexShader=vertexShader;
      shader.fragmentShader=fragmentShader;
    };
    material.customProgramCacheKey=()=>fragmentShader;
    return material;
  }
  const sky=surface({depthWrite:false,
    vertexShader:`varying vec3 direction;
      void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 direction;
      void main(){
        vec3 d=normalize(direction);
        float height=smoothstep(-.10,.60,d.y);
        vec3 color=mix(vec3(.47,.67,.64),vec3(.055,.19,.24),height);
        float light=distance(d,normalize(vec3(-.40,.135,-1.)));
        color+=vec3(.55,.33,.13)*exp(-light*4.5);
        color+=vec3(1.2,.83,.48)*(1.-smoothstep(.028,.031,light));
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const skyMesh=model(scene,new T.SphereGeometry(75,32,20).scale(-1,1,1),sky,0,0,0);
  skyMesh.renderOrder=-2;

  const water=surface({uniforms:{clock},
    vertexShader:`varying vec2 lake;
      void main(){vec4 world=modelMatrix*vec4(position,1.);lake=world.xz;
        gl_Position=projectionMatrix*viewMatrix*world;}`,
    fragmentShader:`uniform float clock;varying vec2 lake;
      void main(){
        vec2 p=lake;float d=length(p);
        float offset=sin(p.x*.84+p.y*.32+clock*.39)*1.4+sin(p.x*1.44-p.y*.47-clock*.25)*.52;
        float wave=sin(p.y*4.4+offset+clock*.85)*.5+.5;
        float fine=sin(p.y*10.5+offset*2.1+sin(p.x*2.2+p.y)*.9-clock*.55)*.5+.5;
        float patches=.42+.58*sin(p.x*1.36+p.y*.39+offset)*sin(p.x*1.36+p.y*.39+offset);
        vec3 color=mix(vec3(.065,.21,.232),vec3(.36,.57,.55),smoothstep(5.,58.,d));
        color+=vec3(.076,.111,.106)*(wave*.24+pow(fine,13.)*.30)*patches*(1.-smoothstep(14.,48.,d));
        float reflection=exp(-abs(p.x+6.+sin(p.y*.41+clock*.37)*.7)*.34)*smoothstep(3.,20.,-p.y);
        color+=vec3(.23,.15,.082)*reflection*pow(wave,.8);
        float shade=1.-smoothstep(.2,1.,length(p/vec2(5.2,2.8)));
        color*=1.-shade*.44;
        float radius=length(p/vec2(1.45,1.));
        float rings=pow(.5+.5*sin(radius*6.6+offset*.28-clock*1.55),11.);
        color+=vec3(.037,.072,.067)*rings*patches*smoothstep(2.4,3.1,radius)*(1.-smoothstep(4.,6.5,radius));
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  model(scene,new T.PlaneGeometry(140,140),water,0,-1.06,0).rotation.x=-Math.PI/2;

  scene.add(new T.HemisphereLight('#d2e9da','#41525b',2.02));
  const sunlight=new T.DirectionalLight(dawn,2.22);
  sunlight.position.set(-6,8,-3);
  scene.add(sunlight);

  // A layered stone terrace with a strip of air separating it from the lake.
  const room=group(scene,0,0,0);
  round(room,stone,0,.14,0,7.40,.28,4.80,.18);
  round(room,pale,0,.33,0,7.61,.12,4.99,.074);
  round(room,wood,0,.42,0,7.32,.12,4.71,.052);
  const underside=new T.IcosahedronGeometry(1,0);
  for (const [x,z,w,h] of [[-2.6,.8,1.1,.41],[-1.4,-.8,1.5,.55],[.1,.45,1.9,.62],[1.8,-.5,1.5,.48],[2.7,.44,1.15,.40]]) {
    const slab=model(room,underside,stone,x,.05,z);
    slab.scale.set(w,h,1.21);
    slab.rotation.y=x*1.6;
  }
  const plankColors=['#ad8360','#ba9068','#9e7457','#b58b64'].map(color=>paint(color));
  for(let i=0;i<15;i++) block(room,plankColors[i%4],i*.475-3.325,.489,0,.468,.025,4.58);
  round(room,jade[1],.12,.52,.83,3.57,.026,1.46,.04);
  for (const z of [.14,1.50]) block(room,brass,.12,.536,z,3.43,.004,.026);

  // The back of the room opens directly onto the hills through its arch.
  const portal=group(room,.0,.50,-1.95);
  function arch(outer, inner, height, depth, material, z) {
    const shape=new T.Shape();
    shape.moveTo(outer,0);
    shape.absarc(0,0,outer,0,Math.PI,false);
    shape.lineTo(-inner,0);
    shape.absarc(0,0,inner,Math.PI,0,true);
    shape.closePath();
    const geometry=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSegments:2,steps:1,
      bevelSize:.035,bevelThickness:.024,curveSegments:26});
    model(portal,geometry,material,0,height,z);
    for(const side of [-1,1]) {
      block(portal,material,side*(outer+inner)/2,height/2,z+depth/2,outer-inner,height,depth+.035);
    }
  }
  arch(1.81,1.49,1.66,.29,wood,-.14);
  arch(1.54,1.46,1.66,.06,brass,.17);
  for (const side of [-1,1]) {
    const x=side*1.65;
    round(portal,stone,x,.085,0,.52,.17,.59,.03);
    block(portal,brass,x,1.60,.05,.36,.049,.35);
    const railing=group(room,side*2.72,.49,-2.09);
    for(const offset of [-.86,-.41,.05,.51,.86]) block(railing,wood,offset,.30,0,.05,.6,.08);
    round(railing,timber,0,.61,0,1.80,.08,.13,.018);
    round(railing,wood,0,.085,0,1.80,.08,.13,.018);
  }
  const shelf=group(room,-2.69,.49,-1.28,.12);
  round(shelf,wood,0,1.07,0,1.30,2.14,.47,.065);
  block(shelf,dark,0,1.10,.245,1.15,1.95,.028);
  const bookColors=['#596f64','#b38e60','#8b5240','#869e89','#674942'].map(color=>paint(color));
  for (const height of [.21,.67,1.12,1.57,2.03]) {
    round(shelf,timber,0,height,.28,1.27,.064,.52,.02);
    if (height>2) continue;
    for(let j=0;j<6;j++) {
      const y=.24+(j*7%4)*.034;
      block(shelf,bookColors[(j+Math.round(height*10))%5],j*.158-.41,height+y/2+.034,.39,.127,y,.22);
      block(shelf,brass,j*.158-.41,height+.09,.507,.088,.012,.008);
    }
  }
  const wing=group(room,-2.66,.50,-1.12);
  for(const z of [-.76,.67]) round(wing,wood,-.81,1.34,z,.14,2.68,.14,.022);
  round(wing,wood,0,2.56,-.70,1.77,.16,.18,.023);
  round(wing,wood,0,2.56,.64,1.77,.16,.18,.023);
  round(wing,timber,0,2.68,-.05,1.88,.15,1.67,.047);
  tiledRoof(wing,0,2.74,-.05,1.78,1.66);
  rod(wing,brass,[.56,2.65,.73],[.56,2.38,.73],.014);
  oval(wing,glow,.56,2.24,.73,.105,.139,.107);
  for(const y of [2.13,2.34]) oval(wing,wood,.56,y,.73,.116,.023,.115);

  const table=group(room,.42,.49,.02,-.05);
  round(table,wood,0,.92,0,2.87,.14,1.23,.10);
  round(table,timber,0,.99,0,2.97,.052,1.32,.028);
  for(const x of [-1.16,1.16]) for(const z of [-.45,.45]) round(table,wood,x,.47,z,.13,.94,.13,.023);
  block(table,wood,0,.28,-.43,2.36,.09,.095);
  const papers=group(table,-.25,1.035,.20,.10);
  const folio=round(papers,jade[0],0,0,0,.90,.055,.61,.025);
  for (const side of [-1,1]) {
    const page=round(papers,cream,side*.211,.037,0,.402,.025,.55,.018);
    page.rotation.z=side*.05;
    for (let i=0;i<5;i++) block(page,wood,-.018,.015,-.175+i*.063,.23+(i%3)*.047,.003,.008);
  }
  folio.rotation.y=-.025;
  for(let i=0;i<3;i++) {
    const book=group(table,-.94,1.05+i*.058,-.17,i*.12-.15);
    round(book,bookColors[i],0,0,0,.47,.062,.34,.012);
    block(book,cream,0,0,.17,.41,.033,.01);
  }
  vessel(table,porcelain,.22,1.014,-.32,.112,.122,true);
  const seat=group(room,1.21,.49,1.11,-.17);
  round(seat,wood,0,.47,0,.69,.11,.63,.045);
  round(seat,jade[1],0,.54,0,.61,.082,.53,.028);
  for (const x of [-.245,.245]) for(const z of [-.22,.22]) block(seat,wood,x,.24,z,.076,.48,.077);
  const lamp=group(table,.94,1.02,-.27);
  oval(lamp,brass,0,.025,0,.22,.04,.17);
  rod(lamp,brass,[0,.052,0],[0,.537,0],.027);
  model(lamp,new T.CylinderGeometry(.101,.285,.195,24),jade[0],0,.554,0);
  const bulb=oval(lamp,glow,0,.465,0,.184,.028,.184);
  const lampLight=new T.PointLight('#ffb677',17,4.0,2);
  lampLight.position.set(0,.447,.08);
  lamp.add(lampLight);
  const dim=paint('#b0a28b');

  for (const [x,z,size] of [[-3.00,1.57,1.1],[2.98,-.99,1.12],[3.01,1.74,.64]]) {
    vessel(room,x<0?jade[2]:porcelain,x,.493,z,.22*size,.37*size);
    flowers(room,x,.77,z,size);
  }
  const trunk=paint('#635247');
  const leaf=paint('#618179');
  const tree=group(room,2.76,.47,-1.68);
  rod(tree,trunk,[0,0,0],[.11,1.48,0],.069);
  for (const [x,y,z,s] of [[.18,1.62,0,.65],[-.25,1.40,.05,.52],[.51,1.38,.19,.45],[.22,1.81,-.31,.43]]) {
    rod(tree,trunk,[.08,.87,0],[x,y,z],.032);
    model(tree,new T.IcosahedronGeometry(s,1),leaf,x,y,z).scale.y=.59;
  }

  const hills=new T.IcosahedronGeometry(1,2);
  const distant=['#668b85','#779b92','#8eb0a3'].map(color=>paint(color));
  for(const [x,z,w,h,d,i] of [[-14,-15,6,2.5,4,0],[-11,-26,8,3,4,1],[8,-19,5,2.6,3,0],
    [23,-30,13,4.4,6,1],[-32,-34,14,5,7,1],[-3,-38,10,4.1,6,2],[10,-51,16,5.7,9,2]]) {
    model(scene,hills,distant[i],x,-.89+h*.23,z).scale.set(w,h,d);
  }

  const mist=surface({uniforms:{clock},transparent:true,depthWrite:false,
    vertexShader:`varying vec2 uvPoint;
      void main(){uvPoint=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float clock;varying vec2 uvPoint;
      void main(){
        vec2 p=uvPoint*2.-1.;p.y+=sin(p.x*5.+clock*.19)*.13+sin(p.x*16.-clock*.28)*.055;
        float fog=1.-smoothstep(.0,1.,dot(p,p));
        gl_FragColor=vec4(.63,.79,.74,pow(fog,1.9)*.36);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const fogGeometry=new T.PlaneGeometry(1,1);
  for(const [x,y,z,w,h] of [[-6,-.45,3.7,13,1.8],[6,-.49,.9,12,1.3],[0,-.58,-4.,14,1.15],
    [-10,.32,-11,26,2.4],[12,.20,-18,25,2.3],[-3,1.1,-28,37,3.7],[2,2.1,-41,55,4.7]]) {
    const cloud=model(scene,fogGeometry,mist,x,y,z);
    cloud.scale.set(w,h,1);
    cloud.rotation.y=.18;
  }

  const lights=group(scene,0,0,0);
  const lightGeometry=new T.SphereGeometry(.022,7,5);
  const specks=new T.InstancedMesh(lightGeometry,glow,58);
  const transform=new T.Group();
  for(let i=0;i<specks.count;i++) {
    const seed=(i*17%59)/59;
    transform.position.set(Math.sin(i*4.7)*(4.8+seed*9),-.17+((i*29)%61)/61*4.6,4.4-seed*17.5);
    transform.scale.setScalar(.56+((i*23)%17)/17*1.22);
    transform.updateMatrix();
    specks.setMatrixAt(i,transform.matrix);
  }
  lights.add(specks);

  let elapsed=0;
  let entrance=0;
  let lampOn=true;
  function render(renderer,aspect,dt,reducedMotion) {
    const step=Math.min(dt,.08);
    if (!reducedMotion) { elapsed+=step; entrance+=step; }
    const t=reducedMotion ? 0 : elapsed;
    const approach=reducedMotion ? 0 : Math.exp(-4.4*entrance);
    const portrait=aspect<.83;
    const distance=Math.max(1,1.17/Math.max(.52,aspect));
    room.position.y=Math.sin(t*.80)*.064;
    lights.position.y=Math.sin(t*.54)*.13;
    clock.value=t;
    camera.aspect=aspect;
    camera.position.set(5.8*distance+1.1*approach,4.0*distance-.55*approach,(11.9-.85*approach)*distance);
    camera.lookAt(0,.88,-.2);
    camera.setViewOffset(aspect*1000,1000,portrait ? 0 : aspect*180,portrait ? 245 : 25,aspect*1000,1000);
    renderer.render(scene,camera);
  }
  function interact() {
    lampOn=!lampOn;
    lampLight.intensity=lampOn?17:0;
    bulb.material=lampOn?glow:dim;
  }
  return {render,interact,enter(){entrance=0;},get action(){return lampOn?'熄灭桌灯':'点亮桌灯';}};
}
