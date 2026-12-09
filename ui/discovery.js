function createIslandDiscovery(map) {
  const destinations=new Map(nightRooms.map(room=>[room.id,{...room,kind:'door'}]));
  const dock={...map.dock,kind:'voyage'};
  destinations.set(dock.id,dock);
  function nearest(x,z) {
    let result=null, shortest=Infinity;
    for(const point of destinations.values()) {
      const distance=Math.hypot(x-point.x,z-point.z);
      if(distance<(point.kind==='voyage'?2.25:1.8) && distance<shortest) {
        result=point;
        shortest=distance;
      }
    }
    return result;
  }
  function activate(id) {
    const point=destinations.get(id);
    if (!point) return null;
    return point.kind==='voyage'?{kind:'voyage',dock:point}:{kind:'door',room:point};
  }
  return {nearest,activate};
}
