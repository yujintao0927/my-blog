function buildNightDistricts(art, ceramic) {
  const {T, scene, map, canvas, texture, paint, ink, panel, block, rod, group,
    wash, speckle, letterMaterial, hangingLamp, glow, light, tree} = art;
  const iron = paint('#283234');
  const stone = paint('#515e5a');
  const lime = paint('#887f6c');
  const wood = paint('#805b3f');
  const copper = paint('#965a47');
  const turquoise = paint('#495f4b');
  const cream = paint('#ccc1a0');
  const olive = paint('#526455');
  const warm = ink('#e4a56e');
  const cold = ink('#8bd2cc');
  const backlot = panel(scene,paint('#333e37'),0,-.028,-18,86,86);
  backlot.rotation.x=-Math.PI/2;

  function courtyard(x,z,width,depth,base,lines) {
    const mesh = panel(scene,ceramic.paving([base,lines,'#6b7060','#716455'],12,16),
      x,.001,z,width,depth);
    mesh.rotation.x = -Math.PI/2;
  }

  courtyard(-10.49,-13.17,9.46,9.46,'#786663','#514f50');
  courtyard(11.27,-13.275,11.05,9.85,'#586c69','#405350');
  courtyard(0,-28.70,8.72,6.8,'#77817d','#565f5e');
  courtyard(-4.28,-13.075,2.99,4.35,'#756965','#545254');
  courtyard(4.28,-13.075,2.99,4.35,'#526765','#405551');

  for (const {axis, edge, start, end, outward} of map.edges) {
    const centre = (start + end) * .5;
    const length = end - start;
    if (axis === 'x' && Math.abs(edge) < 2.3 && centre > -25.3) continue;
    if (axis === 'z' && edge > -8.35) continue;
    const shift = edge + outward * .07;
    const cap = axis === 'x' ? [shift,.10,centre,.19,.19,length] : [centre,.10,shift,length,.19,.19];
    block(scene,stone,...cap);
    if (axis === 'z' && (edge < -31 || Math.abs(centre) > 6.1) ||
        axis === 'x' && Math.abs(edge) > 4) {
      const wall = [...cap];
      wall[1] = .27;
      wall[4] = .52;
      block(scene,lime,...wall);
      cap[1] = .56;
      cap[4] = .10;
      block(scene,stone,...cap);
    }
  }

  function sign(parent,label,x,y,z,w,h,color) {
    block(parent,iron,x,y,z-.028,w+.07,h+.06,.075);
    panel(parent,letterMaterial(label,99,color,'#f2d8ae'),x,y,z+.011,w,h);
  }
  const cross = group(scene,-1.49,0,-10.08,0);
  rod(cross,iron,[0,0,0],[0,2.76,0],.049);
  sign(cross,'← 放 映 巷',-.44,2.40,.05,1.37,.31,'#543d43');
  sign(cross,'工 坊 街 →',.38,2.03,.055,1.43,.32,'#2b4d47');
  sign(cross,'↑ 阅 览 庭',-.28,1.66,.05,1.30,.31,'#383f43');

  // The west lane opens up to an outdoor screening wall and a row of benches.
  const cinema = group(scene,-14.37,0,-13.60,Math.PI/2);
  block(cinema,copper,0,1.45,-.11,6.80,2.9,.24);
  block(cinema,iron,0,2.94,0,6.93,.12,.52);
  block(cinema,iron,0,1.51,.041,4.89,2.32,.21);
  const film = canvas(720,360);
  const sky = film.createLinearGradient(0,0,0,360);
  sky.addColorStop(0,'#303f60');
  sky.addColorStop(1,'#c08271');
  film.fillStyle = sky;
  film.fillRect(0,0,720,360);
  film.fillStyle = '#efbd89';
  film.beginPath();
  film.arc(504,130,50,0,Math.PI*2);
  film.fill();
  const horizons = [
    ['#565369', [220,195,240,138,209,231,172,229,257]],
    ['#3f4653', [265,239,265,220,273,198,249,220,252]],
    ['#313d45', [302,268,321,266,329,281,296,274,309]]
  ];
  for (const [color, levels] of horizons) {
    film.fillStyle=color;
    film.beginPath();
    levels.forEach((y,i)=>i?film.lineTo(i*90,y):film.moveTo(0,y));
    film.lineTo(720,360);
    film.lineTo(0,360);
    film.fill();
  }
  speckle(film,4500,1.9);
  const screen=panel(cinema,new T.MeshBasicMaterial({map:texture(film)}),0,1.54,.155,4.63,2.07);
  const duskFilm=screen.material.map;
  ceramic.tiledRoof(cinema,0,2.96,-.10,6.83,.87);
  sign(cinema,'巷 口 放 映',0,2.79,.18,2.12,.34,'#513a41');
  for (const x of [-14.41,-6.61]) {
    rod(scene,iron,[x,0,-16.95],[x,3.15,-16.95],.033);
    block(scene,copper,x,.14,-16.95,.24,.26,.24);
  }
  for (const [x,z] of [[-12.0,-9.62],[-9.21,-9.62]]) {
    const bench = group(scene,x,0,z,-Math.PI/2);
    for (const side of [-1,1]) {
      block(bench,iron,side*.58,.19,0,.071,.38,.49);
      block(bench,iron,side*.57,.47,-.20,.071,.57,.071);
    }
    block(bench,wood,0,.386,0,1.41,.084,.49);
    block(bench,wood,0,.652,-.214,1.41,.23,.085);
  }
  for (let i=0;i<8;i++) {
    const x=-14.4+i*1.1;
    const y=3.09-.39*Math.sin(Math.PI*i/7);
    const z=-16.95;
    if (i<7) {
      const nextY=3.09-.39*Math.sin(Math.PI*(i+1)/7);
      rod(scene,iron,[x,y,z],[x+1.1,nextY,z],.018);
    }
    block(scene,warm,x,y-.065,z,.067,.103,.067);
    glow(scene,x,y-.065,z,.41,.31,.54);
  }
  light(cinema,'#dd9879',14,7,0,2.23,1.08);
  tree(-14.41,-8.81,false);
  tree(-12.12,-19.44,false);
  tree(-6.91,-19.38,true);

  // The east lane is brighter and more open, with metal doors and a low test ramp.
  const garage=group(scene,11.66,0,-17.64,0);
  block(garage,turquoise,0,1.43,-.11,6.7,2.86,1.15);
  block(garage,iron,0,2.92,.14,7.03,.18,1.91);
  ceramic.tiledRoof(garage,0,2.94,-.20,7.02,1.68);
  for(const x of [-2.14,0,2.14]) {
    block(garage,iron,x,1.08,.48,1.99,2.10,.17);
    block(garage,paint('#64817d'),x,1.04,.59,1.77,1.91,.055);
    for(let y=.20;y<1.98;y+=.15) block(garage,iron,x,y,.625,1.78,.026,.048);
    block(garage,cold,x,2.19,.66,1.15,.055,.056);
    glow(garage,x,2.19,.74,1.46,.49,.6);
  }
  sign(garage,'夜 间 工 坊',0,2.69,.763,2.5,.35,'#2e504e');
  const rampPlate = paint('#7f947e');
  for (const ramp of map.ramps) {
    const model=group(scene,ramp.x,Math.abs(ramp.rise)/2-.035,ramp.z,ramp.yaw);
    const bed=group(model,0,0,0);
    bed.rotation.x=-Math.atan2(ramp.rise,ramp.d);
    const length=Math.hypot(ramp.d,ramp.rise);
    block(bed,rampPlate,0,0,0,ramp.w,.075,length);
    for(const side of [-1,1]) block(bed,cream,side*.72,.038,0,.09,.012,length);
    for(let z=-.55; z<=.55; z+=.22) block(bed,iron,0,.039,z,1.24,.009,.031);
  }
  block(scene,rampPlate,12.445,.125,-10.66,.28,.31,1.64);
  for(let i=0;i<7;i++) block(scene,cream,8.15+i*.42,.008,-9.29,.26,.013,.069).rotation.y=-.62;
  light(garage,'#b3e1d2',17,8,.49,2.13,1.31);
  tree(16.32,-19.38,true);

  // The main lane ends at a permeable courtyard with a long window and planting.
  const terrace=group(scene,0,0,-31.80,0);
  for (const side of [-1,1]) {
    ceramic.round(terrace,lime,side*3.13,1.36,-.14,2.12,2.74,.69,.105);
    ceramic.round(terrace,ceramic.jade[1],side*3.13,1.41,.25,1.42,1.08,.19,.045);
    ceramic.round(terrace,ink('#a48a66'),side*3.13,1.40,.36,1.14,.82,.053,.025);
    for (const x of [-.31,0,.31]) block(terrace,wood,side*3.13+x,1.41,.393,.046,.85,.074);
  }
  ceramic.round(terrace,wood,0,2.77,-.13,8.46,.29,.68,.14);
  ceramic.tiledRoof(terrace,0,2.94,-.10,8.63,1.20);
  sign(terrace,'花 庭 · 北 桥',0,2.80,.32,2.04,.35,'#4e5146');
  for(const side of [-1,1]) {
    block(terrace,stone,side*3.55,.28,1.24,1.2,.55,2.2);
    tree(side*3.65,-30.23,side>0);
    hangingLamp(terrace,side*2.94,2.36,.59,.69);
  }
  const round = new T.CylinderGeometry(1.38,1.38,.021,20);
  const paver = art.model(scene,round,paint('#89908a'),0,.015,-28.96);
  paver.scale.y=.7;
  light(terrace,'#d7be86',16,8,0,2.63,.96);

  block(scene,lime,map.bump.x,map.bump.h/2,map.bump.z,map.bump.w,map.bump.h,map.bump.d);
  for(let i=-3;i<=3;i++) block(scene,cream,i*.40,map.bump.h+.003,map.bump.z,.19,.006,map.bump.d);
  return {setFilm: frame=>{screen.material.map=frame ?? duskFilm;}};
}
