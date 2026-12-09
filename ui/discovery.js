function createNightDiscovery() {
  const rooms=new Map(nightRooms.map(item=>[item.id,item]));
  const activities=new Map(nightActivities.map(item=>[item.id,item]));
  const visits=new Set();
  const values=new Map();
  const bells=new Set();

  function nearest(x,z) {
    let nearestItem=null;
    let distance=1.37;
    for(const item of [...nightRooms,...nightActivities]){
      const length=Math.hypot(x-item.x,z-item.z);
      if(length>=distance) continue;
      nearestItem=item;
      distance=length;
    }
    return nearestItem;
  }

  function activate(id) {
    const room=rooms.get(id);
    if(room){
      if(room.locked && bells.size<3) return {kind:'locked',room,bells:bells.size};
      const first=!visits.has(id);
      visits.add(id);
      return {kind:'room',room,first};
    }
    const activity=activities.get(id);
    if(!activity) return null;
    const old=values.get(id) ?? 0;
    const value=activity.count ? (old+1)%activity.count : old+1;
    values.set(id,value);
    if(activity.visual==='bell') bells.add(id);
    return {kind:'activity',activity,value,bells:bells.size};
  }

  function summary() {
    return {bells:bells.size,rooms:visits.size,activities:values.size};
  }

  function log() {
    return {
      rooms:[...visits].map(id=>rooms.get(id).name),
      activities:[...values.keys()].map(id=>activities.get(id).name)
    };
  }
  return {nearest,activate,summary,log};
}
