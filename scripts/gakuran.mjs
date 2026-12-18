// Open school jacket and shirt, fitted as a single removable piece. Bind-space dimensions in metres.
import fs from 'node:fs';

import {
  readAccessor,
  buildBodyMorphTargets,
  computeSmoothNormals,
  packGlbWithHair,
} from './import-character-library-bodies.mjs';
const dir = 'review/gakuran';
fs.mkdirSync(dir, { recursive: true });
const source = fs.readFileSync('assets/clothing/male/crew_tee.glb');
const end = 20 + source.readUInt32LE(12);
const rig = JSON.parse(source.subarray(20, end).toString());
const origIbms = readAccessor(rig, source.subarray(end + 8), rig.skins[0].inverseBindMatrices);
const boneNodes = rig.nodes.slice(0, 62);

const P = [],
  UV = [],
  C = [],
  I = [],
  S = [];
const { sin, cos, PI, abs, exp } = Math;
const mix = (a, b, t) => a + (b - a) * t;
const lerp = (a, b, t) => a.map((x, i) => mix(x, b[i], t));
const bell = (x) => exp(-x * x);
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const navy = [0.047, 0.046, 0.061],
  white = [0.87, 0.83, 0.85],
  gold = [0.91, 0.61, 0.21];
function v(p, u, h, shade = 1, arm = 0, color = navy) {
  const id = P.push(p) - 1;
  UV.push(u, h);
  C.push(...color.map((x) => Math.min(1, x * shade)), 1);
  S.push(arm);
  return id;
}
function strip(a, b, flip = false) {
  for (let i = 0; i < a.length - 1; i++) {
    const q = [a[i], a[i + 1], b[i], b[i], a[i + 1], b[i + 1]];
    I.push(...(flip ? q.reverse() : q));
  }
}
const copy = (id, p, shade = 1) => {
  const n = v(p, 0, 0, shade, S[id]);
  UV[n * 2] = UV[id * 2];
  UV[n * 2 + 1] = UV[id * 2 + 1];
  return n;
};
const panel = [],
  inset = [];
const lineY = [0.814, 0.822, 0.85, 0.89, 0.93, 0.965, 0.995, 1.035, 1.08, 1.125, 1.17, 1.21, 1.26];
const circumference = 32;
function edge(y) {
  return 0.019 + 0.034 * (1 - smooth(0.79, 1.37, y));
}
function bodyPoint(k, y) {
  const hip = 1 - smooth(0.79, 1.09, y),
    chest = smooth(1.09, 1.26, y);
  const ease = 1 - smooth(0.89, 1.06, y);
  const rx = 0.144 + 0.023 * hip + 0.005 * chest + 0.015 * ease,
    rz = 0.108 + 0.025 * hip + 0.01 * chest + 0.012 * ease;
  const a0 = Math.asin(edge(y) / rx),
    a = mix(a0, 2 * PI - a0, k / circumference),
    s = sin(a),
    f = cos(a);
  const drape =
    0.003 * cos(5 * a) * bell((y - 0.985) / 0.17) +
    0.005 * sin(6 * a) * bell((y - 1.14 - 0.085 * abs(s)) / 0.052);
  return [
    (rx + drape) * s,
    y + 0.014 * s * s * hip,
    (rz + drape) * f * (1 + 0.26 * s * s * ease) - 0.004,
  ];
}
function makeInset(left, right, y) {
  const row = range(9, (k) => {
    const t = k / 8,
      x = mix(left[0], right[0], t);
    const z = mix(left[2], right[2], t) - 0.006 + 0.008 * sin(PI * t);
    return v([x, y, z], t, y, (k === 4 ? 0.56 : 0.97) - 0.15 * abs(2 * t - 1), 0, white);
  });
  if (inset.length) strip(inset.at(-1), row);
  inset.push(row);
}
for (const [r, y] of lineY.entries()) {
  const row = range(33, (k) => v(bodyPoint(k, y), k / 32, y, r === 0 ? 0.62 : k === 16 ? 0.78 : 1));
  if (r) strip(panel.at(-1), row);
  panel.push(row);
  makeInset(P[row[32]], P[row[0]], y);
}
const bottom = panel[0].map((id) => {
  const [x, y, z] = P[id];
  return copy(id, [x * 0.978, y + 0.004, z * 0.977], 0.44);
});
strip(bottom, panel[0]);
// The lighter shirttail continues below the jacket and around the back.
const tail = [0.792, 0.799, 0.844].map((y, i) =>
  range(33, (k) => {
    const a = (2 * PI * k) / 32;
    return v(
      [0.172 * sin(a), y + 0.019 * sin(a) ** 2, 0.127 * cos(a) * (1 + 0.28 * sin(a) ** 2) - 0.004],
      k / 32,
      y,
      i ? 0.86 : 0.6,
      0,
      white,
    );
  }),
);
strip(tail[0], tail[1]);
strip(tail[1], tail[2]);
const split = panel.at(-1),
  front = [],
  back = [];
const depth = 7;
for (let r = 0; r <= depth; r++) {
  const t = r / depth;
  function patch(k, sign) {
    if (!r) return split[k];
    const f = sign === 1;
    const side = k < 16 ? 1 : -1;
    const j = f ? Math.min(k, 32 - k) : abs(k - 16);
    const a = f ? ((j + 1) * PI) / 6 : (Math.min(j, 3) * PI) / 6;
    const span = f ? Math.max(0, j - 2) / 3 : Math.max(0, j - 3) / 2;
    const target = [
      side * (0.078 * sin(Math.min(a, PI / 2)) + 0.105 * span),
      1.435 - 0.046 * span - (f ? 0.021 : 0.003) * cos(Math.min(a, PI / 2)) ** 2,
      -0.005 + sign * 0.084 * cos(Math.min(a, PI / 2)),
    ];
    const p = lerp(P[split[k]], target, t);
    p[2] += sign * 0.014 * sin(PI * t);
    p[0] += side * 0.005 * sin(PI * t) * span;
    return v(p, k / 32, p[1], 1);
  }
  const F = [range(6, (k) => patch(k, 1)), range(6, (k) => patch(27 + k, 1))];
  const B = range(11, (k) => {
    // Weld the shoulder ridge, including the high point of each sleeve cap.
    if (r === depth && k <= 2) return F[0][5 - k];
    if (r === depth && k >= 8) return F[1][10 - k];
    return patch(11 + k, -1);
  });
  if (r) {
    F.forEach((row, j) => strip(front.at(-1)[j], row));
    strip(back.at(-1), B);
    makeInset(P[F[1][5]], P[F[0][0]], P[F[0][0]][1]);
  }
  front.push(F);
  back.push(B);
}
// The rear yoke rolls up to meet each front shoulder.
for (const side of [1, -1]) {
  const frontEdge = (r) => (side > 0 ? front[r][0][5] : front[r][1][0]);
  const backEdge = (r) => (side > 0 ? back[r][0] : back[r][10]);
  const armhole = [
    ...range(7, (i) => split[side > 0 ? 5 + i : 27 - i]),
    ...range(7, (i) => backEdge(i + 1)),
    ...range(6, (i) => frontEdge(6 - i)),
  ];
  // Reuse the armhole vertices so the cap inherits the chest normals, UVs and rig weights.
  let prev = [...armhole, armhole[0]];
  const heights = [
    1.32, 1.3, 1.28, 1.25, 1.217, 1.18, 1.145, 1.115, 1.095, 1.078, 1.06, 1.035, 1.01, 0.98, 0.94, 0.895,
    0.85, 0.832, 0.83, 0.832, 0.831, 0.814, 0.812, 0.817,
  ];
  for (const [r, y] of heights.entries()) {
    const t = Math.min(1, (r + 1) / 5);
    const row = range(20, (k) => {
      const a = ((k - 3) * PI) / 10,
        c = -cos(a),
        s = -sin(a);

      const center = 0.19 + 0.022 * smooth(1.32, 0.82, y);
      const cuff = r >= 20;
      const folded =
        0.0035 * sin(46 * y + 2 * a) * bell((y - 1.075) / 0.058) +
        0.002 * cos(a * 3) * bell((y - 1.01) / 0.12);
      const radius = cuff
        ? r >= 22
          ? 0.032
          : 0.034
        : r >= 18
          ? 0.036
          : 0.041 + 0.014 * smooth(0.85, 1.22, y) + folded;
      const inside = 1 - smooth(0.85, 1.18, y);
      const clearance = 0.008 * inside * (1 - c) * 0.5 * bell((y - 0.929) / 0.08);
      const axis = [
        side * (center + radius * c + clearance),
        y + 0.003 * c + 0.038 * smooth(1.135, 0.8, y),
        (radius + 0.004 - 0.013 * bell((y - 1.09) / 0.068) * Math.max(0, s)) * s + 0.003,
      ];
      const start = P[armhole[k]];
      // Interpolate to a ring below the axilla along the inside; the outside rolls over the shoulder.
      if (r < 5) {
        axis[1] = 1.217 + 0.012 * c;
        axis[0] = side * (0.196 + 0.053 * c);
        axis[2] = 0.057 * s + 0.003;
      }
      const p = lerp(start, axis, t);
      p[0] += side * 0.039 * (1 + c) * t * (1 - t);
      p[1] += 0.054 * (1 + c) * t * (1 - t);
      p[2] += 0.015 * s * t * (1 - t);
      if (p[2] > 0) p[2] += 0.008 * bell((p[1] - 1.098) / 0.033) * Math.min(1, p[2] / 0.04);
      return v(
        p,
        k / 20,
        y,
        r === 18 || r === 19
          ? 0.35
          : r === 23
            ? 0.4
            : 0.97 + folded * 24 - 0.23 * t * Math.max(0, -c) ** 2,
        t,
        cuff ? white : navy,
      );
    });
    row.push(row[0]);
    strip(prev, row, side < 0);
    prev = row;
  }
}
// Front bands, with a turned inside edge.
for (const side of [1, -1]) {
  let old;
  for (const row of [...panel, ...front.slice(1).map((p) => [p[0][0], p[1][5]])]) {
    const id = side > 0 ? row[0] : row.at(-1),
      [x, y, z] = P[id];
    const next = [
      [-0.002, -0.011, 0.4],
      [-0.002, 0.003, 0.55],
      [0, 0.005, 1],
      [0.021, 0.001, 1],
      [0.022, 0.001, 0.42],
    ].map(([dx, dz, l]) => v([x + side * dx, y, z + dz], dx, y, l));
    if (old) strip(old, next, side < 0);
    old = next;
  }
}
// Sweep strips around the collar and fasteners.
function loft(rows, build, flip = false) {
  let prev;
  for (let r = 0; r < rows; r++) {
    const row = build(r);
    if (prev) strip(prev, row, flip);
    prev = row;
  }
}
// Stand collar with a turned white band just proud of the outer cloth.
loft(7, (r) =>
  range(33, (k) => {
    const t = k / 32,
      a = mix(0.31, 0.18, r / 6) + (2 * PI - 2 * mix(0.31, 0.18, r / 6)) * t;
    const rad = [0.08, 0.082, 0.082, 0.079, 0.078, 0.073, 0.073][r];
    return v(
      [
        rad * sin(a),
        [1.418, 1.429, 1.459, 1.46, 1.467, 1.466, 1.412][r] - 0.012 * Math.max(0, cos(a)) ** 4,
        -0.006 + rad * cos(a),
      ],
      t,
      r / 6,
      [0.58, 1, 1, 0.7, 1, 0.93, 0.42][r],
      0,
      r === 6 ? navy : r >= 3 ? white : navy,
    );
  }),
);
for (const side of [-1, 1]) {
  const tips = range(3, (r) =>
    range(5, (k) => {
      const t = k / 4;
      return v(
        [
          side * (0.002 + 0.019 * t + 0.002 * r),
          1.383 + 0.029 * t + 0.018 * r,
          0.099 - 0.01 * t - 0.006 * r,
        ],
        t,
        r / 2,
        r === 0 ? 0.75 : 1,
        0,
        white,
      );
    }),
  );
  loft(3, (r) => tips[r], side < 0);
  panelBack(tips);
}
const chest = I.slice();
function face(x, y) {
  let z = 0;
  for (let i = 0; i < chest.length; i += 3) {
    const [a, b, c] = P[chest[i]],
      [d, e, f] = P[chest[i + 1]],
      [g, h, l] = P[chest[i + 2]];
    const det = (e - h) * (a - g) + (g - d) * (b - h);
    if (!det) continue;
    const u = ((e - h) * (x - g) + (g - d) * (y - h)) / det,
      w = ((h - b) * (x - g) + (a - g) * (y - h)) / det;
    if (u >= -1e-5 && w >= -1e-5 && u + w <= 1.00001) z = Math.max(z, u * c + w * f + (1 - u - w) * l);
  }
  return z;
}
// Raised welts and flaps follow the curvature of the jacket fronts.
// Give the raised pocket pieces a closed underside.
function panelBack(rows) {
  const edge = [
    ...rows[0],
    ...rows.slice(1, -1).map((row) => row.at(-1)),
    ...rows.at(-1).slice().reverse(),
    ...rows
      .slice(1, -1)
      .reverse()
      .map((row) => row[0]),
  ];
  const center = edge.reduce((a, id) => a.map((x, j) => x + P[id][j] / edge.length), [0, 0, 0]);
  center[2] -= 0.002;
  const id = v(center, 0.5, 0.5, 0.55);
  edge.forEach((n, i) => I.push(id, edge[(i + 1) % edge.length], n));
}
function welt(x0, x1, y, h, slope, light = navy) {
  const rows = range(4, (r) =>
    range(9, (k) => {
      const t = k / 8,
        x = mix(x0, x1, t),
        b = y + slope * t + [0, 0.002, h - 0.002, h][r];
      return v(
        [x, b, face(x, b) + 0.002 + (r === 1 || r === 2 ? 0.002 : 0)],
        t,
        r / 3,
        !k || k === 8 || r === 0 || r === 3 ? 0.28 : 1.08,
        0,
        light,
      );
    }),
  );
  loft(4, (r) => rows[r]);
  if (h > 0.01) panelBack(rows);
}
welt(0.065, 0.13, 1.276, 0.016, 0.008);
for (const side of [-1, 1]) welt(side * 0.095, side * 0.149, 0.959, 0.036, 0.003);

function stud(center, radius, axis, color, arm = 0) {
  const [x, y, z] = center;
  loft(4, (r) =>
    range(11, (k) => {
      const a = (PI * k) / 5,
        rad = radius * [1, 1, 0.77, 0.08][r],
        u = rad * cos(a),
        dy = rad * sin(a),
        d = radius * [0, 0.23, 0.52, 0.72][r];
      return v(
        [x + u * cos(axis) + d * sin(axis), y + dy, z - u * sin(axis) + d * cos(axis)],
        k / 10,
        r / 3,
        [0.35, 0.7, 1, 1.2][r],
        arm,
        color,
      );
    }),
  );
}
for (const y of [1.36, 1.269, 1.178, 1.087, 0.996]) {
  const x = -edge(y) - 0.018;
  stud([x, y, face(x, y) + 0.001], 0.009, 0, gold);
  stud([0.007, y - 0.005, face(0.007, y - 0.005) + 0.001], 0.005, 0, white);
  welt(-x - 0.006, -x + 0.01, y, 0.005, 0);
}
for (const side of [-1, 1])
  for (const y of [0.895, 0.923]) {
    const a = side * 1.17;
    stud([side * 0.211 + 0.041 * sin(a), y, 0.003 + 0.044 * cos(a)], 0.0068, a, gold, 1);
  }
// Pressed rear seam.
loft(
  panel.length + 7,
  (r) => {
    const id = r < panel.length ? panel[r][16] : back[r - panel.length + 1][5];
    const [x, y, z] = P[id];
    return [-1, 1].map((t) => v([t * 0.00125, y, z - 0.0012], (t + 1) / 2, y, 0.38));
  },
  true,
);
const joints = [],
  weights = [];
P.forEach(([x, y, z], i) => {
  const t = S[i],
    shoulder = x > 0 ? 16 : 39;
  const blend = (a, b, w) => {
    joints.push(a, b, 0, 0);
    weights.push(1 - w, w, 0, 0);
  };
  if (t >= 0.99)
    blend(
      shoulder + 1,
      shoulder + 2,
      Math.min(1, Math.max(0, 0.5 + (1.085 - y) / (z > 0 ? 0.12 : 0.105))),
    );
  else if (y > 1.371 && abs(x) < 0.11) blend(58, 4, 0.5 * smooth(1.371, 1.468, y));
  else if (y < 0.98) {
    const w = smooth(0.978, 0.827, y),
      side = smooth(-0.047, 0.047, x);
    joints.push(1, 12, 35, 0);
    weights.push(1 - w, w * side, w * (1 - side), 0);
  } else if (y < 1.13) blend(1, 2, smooth(1.02, 1.13, y));
  else if (y < 1.19) blend(2, 3, smooth(1.13, 1.19, y));
  else {
    const arm = mix(smooth(0.109, 0.197, abs(x)) * smooth(1.19, 1.275, y), 1, smooth(0.01, 0.72, t));
    const clav = smooth(0.076, 0.165, abs(x)) * smooth(1.26, 1.405, y);
    const upper = smooth(1.23, 1.36, y),
      tor = (1 - arm) * (1 - clav);
    joints.push(3, 58, shoulder, shoulder + 1);
    weights.push(tor * (1 - upper), tor * upper, (1 - arm) * clav, arm);
  }
});
const positions = new Float32Array(P.flat()),
  { morphKeys, targets } = buildBodyMorphTargets(positions, joints);
P.forEach(([x, y, z], i) => {
  const j = 3 * i;
  const fade = 1 - smooth(1.32, 1.415, y);
  for (const key of morphKeys) {
    for (const axis of [0, 2]) targets[key][j + axis] *= fade;
  }
});
weights.forEach((w, i) => {
  if (!w) joints[i] = 0;
});
const glb = packGlbWithHair({
  boneNodes,
  origIbms,
  positions,
  normals: computeSmoothNormals(positions, I),
  uvs: new Float32Array(UV),
  rgbaColors: new Float32Array(C),
  joints: new Uint16Array(joints),
  weights: new Float32Array(weights),
  primSpecs: [{ indices: I, materialIdx: 0 }],
  morphKeys,
  targets,

  materials: [
    {
      name: 'GakuranTwill',
      doubleSided: true,
      pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.93 },
    },
  ],
  meshName: 'GakuranMesh',
  nodeName: 'Gakuran',
});
fs.writeFileSync(dir + '/gakuran.glb', glb);
const meta = {
  schemaVersion: 1,
  id: 'alex_gakuran',
  name: 'Gakuran with white shirt',
  category: 'upper-clothing',
  version: '1.0.0',
  bodyTypes: ['male_lean'],
  skeleton: 'humanoid_v1',
  sockets: [],
  materialProfile: 'fabric',
  physicsProfile: 'none',
  requiredMorphs: morphKeys,
  contributor: 'Morphora',
  source: 'Original geometry from supplied design, Alex rig from Arxana04/character-library',
  license: 'MIT',
};
fs.writeFileSync(dir + '/gakuran.json', JSON.stringify(meta, null, 2));
console.log(P.length, I.length / 3, glb.length);
