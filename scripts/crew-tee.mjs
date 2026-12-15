// Alex bind space, in metres. The ring order runs from +X towards +Z.
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const ring = (n, fn) => Array.from({ length: n }, (_, i) => fn(i, 2 * Math.PI * i / n));

export function buildCrewTee(white, tailor) {
  const points = [], indices = [], colors = [], neighbors = [], fixed = new Set();
  const sleeve = new Map();
  function vertex(x, y, z, shade = 1, pin = false) {
    const id = points.length;
    points.push([x, y, z]);
    colors.push(...white.map(c => c * shade), 1);
    neighbors.push(new Set());
    if (pin) fixed.add(id);
    return id;
  }
  // Retain quad adjacency for symmetric smoothing, excluding triangulation diagonals.
  function bridge(lo, hi, closed = true) {
    for (let i = 0; i < lo.length - (closed ? 0 : 1); i++) {
      const j = (i + 1) % lo.length;
      const a = lo[i], b = lo[j], c = hi[i], d = hi[j];
      indices.push(a, d, b, a, c, d);
      for (const [u, v] of [[a,b], [b,d], [d,c], [c,a]]) {
        neighbors[u].add(v);
        neighbors[v].add(u);
      }
    }
  }

  // The narrow return sits outside the waistband. Vertical ripples fade at both ends.
  const profile = [
    [0.989, .148, .108], [.985, .151, .111], [1.005, .148, .109],
    [1.030, .145, .106], [1.058, .140, .102], [1.088, .136, .098],
    [1.12, .134, .095], [1.15, .134, .094], [1.182, .136, .095],
    [1.214, .137, .097], [1.250, .138, .099], [1.285, .138, .099],
  ];
  const torso = [], sleeves = [];
  let split;
  for (const [r, [y, rx, rz]] of profile.entries()) {
    const row = ring(64, (_, angle) => {
      // Pull the split towards the side seam to keep the lower armhole round.
      const theta = angle - .14 * Math.sin(2 * angle) * smooth(1.17, 1.285, y);
      const c = Math.cos(theta), s = Math.sin(theta);
      const fold = .0013 * Math.cos(7 * angle + 8 * y) * smooth(1, 1.09, y) * (1 - smooth(1.16, 1.27, y));
      const lift = .008 * (1 - smooth(.985, 1.08, y)) + .022 * smooth(1.17, 1.285, y);
      return vertex((rx + fold) * c, y + lift * c * c, -.002 + (rz + fold) * s,
        r === 0 ? .75 : 1 - .07 * c * c, r < 2);
    });
    if (split) bridge(split, row);
    torso.push(row);
    split = row;
  }

  // Two open panels share the shoulder ridges. The middle eight edges of each
  // panel form the neckline. The remaining side boundaries become the armholes.
  const ridge = new Map();
  function panel(sign, start) {
    const rows = [split.slice(start, start + 17)];
    for (let r = 1; r <= 10; r++) {
      const t = r / 10;
      const row = ring(17, j => {
        const p = sign * (8 - j), q = Math.abs(p);
        if (r === 10 && ridge.has(p)) return ridge.get(p);
        const [x, y, z] = points[rows[0][j]];
        const angle = Math.min(4, q) * Math.PI / 8;
        const span = Math.max(0, q - 4) / 4;
        const tx = Math.sign(p) * (.081 * Math.sin(angle) + .062 * span);
        const ty = 1.429 - .030 * span - (sign > 0 ? .031 : .005) * Math.cos(angle) ** 2;
        const tz = -.006 + (sign > 0 ? .078 : -.067) * Math.cos(angle);
        const fullness = Math.sin(Math.PI * t);
        const id = vertex(mix(x, tx, t) + .012 * p / 8 * fullness,
          mix(y, ty, t), mix(z, tz, t) + sign * .014 * fullness, 1, r === 10 && q <= 4);
        if (r === 10 && q >= 4) ridge.set(p, id);
        return id;
      });
      bridge(rows.at(-1), row, false);
      rows.push(row);
    }
    return rows;
  }
  const front = panel(1, 8), back = panel(-1, 40);
  const neck = [...front[10].slice(4, 13), ...back[10].slice(5, 12)];
  let prev = neck;
  for (const [scale, rise, shade] of [[.94, .003, 1.03], [.935, -.004, .75]]) {
    const loop = neck.map(id => {
      const [x, y, z] = points[id];
      return vertex(x * scale, y + rise, -.006 + (z + .006) * scale, shade, true);
    });
    bridge(prev, loop);
    prev = loop;
  }

  for (const side of [1, -1]) {
    const start = side === 1 ? 0 : 32;
    const [near, far] = side === 1 ? [front, back] : [back, front];
    const hole = [
      ...split.slice(start, start + 9),
      ...near.slice(1).map(row => row[0]),
      ...far.slice(1, 10).reverse().map(row => row[16]),
      ...split.slice(start === 0 ? 56 : 24, start === 0 ? 64 : 32),
    ];
    const rows = [hole];
    sleeves.push(rows);
    let last = hole;
    for (let r = 1; r <= 18; r++) {
      const t = Math.min(1, r / 16);
      const loop = ring(hole.length, (k, angle) => {
        const [x, y, z] = points[hole[k]];
        const c = -Math.cos(angle), s = Math.sin(angle) * side;
        const outer = (1 + c) / 2;
        const turn = r > 16 ? .0035 : 0;
        const cuffX = side * (.197 + (.041 - turn) * c);
        const cuffY = 1.252 + .007 * c + (r === 18 ? .004 : r === 17 ? .001 : 0);
        const cuffZ = (.045 - turn) * s;
        // A rounded cap rolls over the deltoid. The lower arc drops directly
        // from the axilla, leaving clearance between the sleeve and side seam.
        const arc = t * (1 - t);
        const id = vertex(mix(x, cuffX, t) + side * arc * (.085 * outer - .009),
          mix(y, cuffY, t) + .052 * outer * arc,
          mix(z, cuffZ, t) + .047 * s * arc,
          r > 16 ? .76 : 1 - .14 * (1 - outer), r >= 16);
        sleeve.set(id, t);
        return id;
      });
      const offset = indices.length;
      bridge(last, loop);
      // Keep smoothing adjacency while the vest supplies finer ribbing here.
      if (tailor && r <= 3) indices.length = offset;
      rows.push(loop);
      last = loop;
    }
  }

  for (let pass = 0; pass < 8; pass++) {
    const next = points.map((p, i) => {
      if (fixed.has(i)) return p;
      const adj = [...neighbors[i]];
      return p.map((v, axis) => mix(v, adj.reduce((sum, n) => sum + points[n][axis], 0) / adj.length, .44));
    });
    points.splice(0, points.length, ...next);
  }

  const fitTargets = tailor?.({ points, neighbors, indices, colors, torso, sleeves, sleeve, neck, vertex, bridge, white });

  const joints = [], weights = [];
  for (const [i, [x, y]] of points.entries()) {
    const shoulder = x > 0 ? 16 : 39;
    const t = sleeve.get(i) ?? 0;
    const blend = (a, b, w) => {
      joints.push(a, b, 0, 0);
      weights.push(1 - w, w, 0, 0);
    };
    if (y < 1.13) blend(1, 2, smooth(1.025, 1.13, y));
    else if (y < 1.19 && t === 0) blend(2, 3, smooth(1.13, 1.19, y));
    else {
      // Share rotation across the axilla, then lock the entire cuff to the upper arm.
      const arm = mix(smooth(.096, .195, Math.abs(x)) * smooth(1.19, 1.275, y), 1, smooth(.25, .85, t));
      const clavicle = smooth(.075, .16, Math.abs(x)) * smooth(1.26, 1.405, y);
      const upper = smooth(1.23, 1.36, y);
      const torso = (1 - arm) * (1 - clavicle);
      joints.push(3, 58, shoulder, shoulder + 1);
      weights.push(torso * (1 - upper), torso * upper, (1 - arm) * clavicle, arm);
    }
  }
  return {
    fitTargets,
    positions: new Float32Array(points.flat()), indices,
    uvs: new Float32Array(points.length * 2), rgbaColors: new Float32Array(colors),
    joints: new Uint16Array(joints), weights: new Float32Array(weights),
  };
}
