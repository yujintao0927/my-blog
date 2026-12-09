// Share the folded chart, paper fibres and waterline between the berth and the bay.
function createVoyageArt(T) {
  function canvas(width,height) {
    const node=document.createElement('canvas');
    node.width=width;
    node.height=height;
    return node.getContext('2d');
  }
  function texture(context) {
    const map=new T.CanvasTexture(context.canvas);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=4;
    return map;
  }
  function place(parent,object,x,y,z) {
    object.position.set(x,y,z);
    parent.add(object);
    return object;
  }
  const group=(parent,x,y,z)=>place(parent,new T.Group(),x,y,z);
  const model=(parent,geometry,material,x,y,z)=>place(parent,new T.Mesh(geometry,material),x,y,z);
  return {T,canvas,texture,group,model};
}

function buildIslandLaunch(T,scene,dock) {
  const boat=buildWorkshopPaperBoat(createVoyageArt(T),scene);
  boat.name='Moored chart boat';
  const {x,y,z,yaw}=dock.boat;
  function update(time,reduced=false) {
    const phase=reduced?0:time;
    boat.position.set(x,y+.045*Math.sin(phase*1.25),z);
    boat.rotation.set(.016*Math.sin(phase*.91),yaw,.033*Math.sin(phase*1.16));
  }
  update(0,true);
  return {update,boat};
}
