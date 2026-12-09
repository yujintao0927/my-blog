function createNightMap() {
  // Rectangles overlap at the junctions and at the mouth of the terminal court.
  const lanes = [
    {x1: -2.22, x2: 2.22, z1: -26.65, z2: 6.55},
    {x1: -15.2, x2: 16.8, z1: -15.25, z2: -10.90},
    {x1: -15.2, x2: -5.75, z1: -17.90, z2: -8.45},
    {x1: 5.75, x2: 16.8, z1: -18.20, z2: -8.35},
    {x1: -4.35, x2: 4.35, z1: -32.10, z2: -25.30},
    {x1: -12.90, x2: -8.10, z1: -40.70, z2: -15.40},
    {x1: 10.05, x2: 14.95, z1: -40.70, z2: -15.80},
    {x1: 14.28, x2: 19.25, z1: -23.52, z2: -11.64},
    {x1: -20.60, x2: -8.65, z1: -31.45, z2: -22.12},
    {x1: -23.10, x2: -8.83, z1: -40.06, z2: -31.06},
    {x1: 12.50, x2: 23.00, z1: -32.23, z2: -22.00},
    {x1: -13.00, x2: 15.05, z1: -41.80, z2: -37.30},
    {x1: -2.25, x2: 2.25, z1: -38.90, z2: -30.70}
  ];
  const obstacles = [
    {x1: -2.22, x2: -1.54, z1: -5.62, z2: -.55},
    {x1: 1.51, x2: 2.24, z1: 1.16, z2: 3.63},
    {x1: -2.22, x2: -1.88, z1: 2.63, z2: 4.09},
    {x1: -15.20, x2: -13.50, z1: -16.96, z2: -10.32},
    {x1: -12.51, x2: -11.47, z1: -10.28, z2: -9.08},
    {x1: -9.75, x2: -8.66, z1: -10.28, z2: -9.08},
    {x1: 8.45, x2: 14.92, z1: -18.20, z2: -16.69},
    {x1: -4.35, x2: -3.03, z1: -32.1, z2: -28.1},
    {x1: 3.05, x2: 4.35, z1: -32.1, z2: -28.1},
    {x1: -4.35, x2: -2.10, z1: -32.1, z2: -31.56},
    {x1: 2.10, x2: 4.35, z1: -32.1, z2: -31.56},
    {x1: -22.45, x2: -17.18, z1: -38.24, z2: -34.00},
    {x1: -19.42, x2: -16.19, z1: -22.84, z2: -22.12},
    {x1: -22.65, x2: -19.30, z1: -31.30, z2: -28.83},
    {x1: 17.17, x2: 20.81, z1: -23.02, z2: -22.00},
    {x1: 18.83, x2: 22.02, z1: -32.23, z2: -31.50},
    {x1: -15.65, x2: -15.06, z1: -27.09, z2: -26.61},
    {x1: 17.70, x2: 18.27, z1: -28.24, z2: -27.75},
    {x1: 13.65, x2: 14.22, z1: -35.35, z2: -34.84},
    {x1: 21.89, x2: 22.49, z1: -29.67, z2: -29.17}
  ];
  const parking = {x: .83, z: -.05, yaw: Math.PI};
  const bump = {x: 0, z: -18.1, w: 2.90, d: .25, h: .066, color: '#756e53'};
  const ramps = [
    {x: 11.57, z: -10.66, w: 1.64, d: 1.48, rise: .31, yaw: Math.PI / 2},
    {x: 13.32, z: -10.66, w: 1.64, d: 1.48, rise: -.31, yaw: Math.PI / 2}
  ];
  const props = [
    {x: 9.10, z: -13.52, w: .53, h: .53, d: .53, color: '#b77942'},
    {x: 8.59, z: -14.19, w: .43, h: .43, d: .43, color: '#8f6340'},
    {x: 9.10, z: -13.52, y: .758, w: .40, h: .40, d: .40, color: '#c59458'},
    {x: 14.65, z: -15.29, w: .45, h: .60, d: .45, color: '#60877e', barrel: true},
    {x: 14.20, z: -15.57, w: .46, h: .59, d: .46, color: '#587d72', barrel: true},
    {x: -11.24, z: -11.42, w: .44, h: .38, d: .44, color: '#a16848'},
    {x: -11.76, z: -11.09, w: .48, h: .48, d: .48, color: '#784d43'},
    {x: .89, z: -23.20, w: .52, h: .54, d: .52, color: '#846349'},
    {x: 1.50, z: -23.46, w: .49, h: .49, d: .49, color: '#a18151'}
  ];
  const includes = (r, x, z) => x >= r.x1 && x <= r.x2 && z >= r.z1 && z <= r.z2;
  const floorAt = (x, z) => lanes.some(lane => includes(lane, x, z));

  function canStand(x, z, radius = 0) {
    if (obstacles.some(o => x > o.x1 - radius && x < o.x2 + radius &&
        z > o.z1 - radius && z < o.z2 + radius)) return false;
    return floorAt(x - radius, z - radius) && floorAt(x + radius, z - radius) &&
      floorAt(x - radius, z + radius) && floorAt(x + radius, z + radius);
  }

  // Expose matching edge segments for rigid colliders and stone kerbs.
  const xs = [...new Set(lanes.flatMap(r => [r.x1, r.x2]))].sort((a,b) => a-b);
  const zs = [...new Set(lanes.flatMap(r => [r.z1, r.z2]))].sort((a,b) => a-b);
  const edges = [];
  function trace(axis, cuts, ranks) {
    for (const edge of ranks) {
      for (let i = 1; i < cuts.length; i++) {
        const start = cuts[i - 1];
        const end = cuts[i];
        const middle = (start + end) / 2;
        const a = axis === 'x' ? floorAt(edge - .01, middle) : floorAt(middle, edge - .01);
        const b = axis === 'x' ? floorAt(edge + .01, middle) : floorAt(middle, edge + .01);
        if (a === b) continue;
        edges.push({axis, edge, start, end, outward: a ? 1 : -1});
      }
    }
  }
  trace('x', zs, xs);
  trace('z', xs, zs);

  return {lanes, obstacles, edges, parking, bump, ramps, props, canStand};
}
