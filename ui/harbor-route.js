// Search the same ground the walker uses, including the current positions of cargo and the van.
function findHarborRoute(start, destination, passable) {
  function clearSegment(a,b) {
    const steps=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.08);
    for (let i=1;i<=steps;i++) {
      if (!passable(a.x+(b.x-a.x)*i/steps,a.z+(b.z-a.z)*i/steps)) return false;
    }
    return true;
  }
  const queue=[{x:start.x,z:start.z,col:0,row:0,from:null}];
  const visited=new Set(['0,0']);
  const offsets=[[1,0],[0,1],[-1,0],[0,-1]];
  for (let i=0;i<queue.length;i++) {
    const point=queue[i];
    if (Math.hypot(point.x-destination.x,point.z-destination.z)<.6 &&
        clearSegment(point,destination)) {
      const path=[destination];
      for (let p=point;p.from;p=p.from) path.push(p);
      path.reverse();
      const turns=[];
      let anchor=start;
      for (let j=0;j<path.length;j++) {
        while (j+1<path.length && clearSegment(anchor,path[j+1])) j++;
        anchor=path[j];
        turns.push(anchor);
      }
      return turns;
    }
    for (const [dx,dz] of offsets) {
      const col=point.col+dx, row=point.row+dz;
      const key=col+','+row;
      if (visited.has(key)) continue;
      const next={col,row,x:start.x+col*.4,z:start.z+row*.4,from:point};
      if (!clearSegment(point,next)) continue;
      visited.add(key);
      queue.push(next);
    }
  }
  return null;
}
