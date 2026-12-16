// Pullover fleece in metres. Continuous sleeves and rolled ribbed edges.
import fs from 'node:fs';

import {
  readAccessor,
  buildBodyMorphTargets,
  computeSmoothNormals,
  packGlbWithHair,
} from './import-character-library-bodies.mjs';
// The revised Alex rig uses a lower elbow pivot. Give the refitter its own sleeve rings.
const refitPath = process.argv[2];
const dir = 'review/hoodie';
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
const fleece = [0.024, 0.022, 0.026],
  nickel = [0.54, 0.51, 0.49];
function v(p, u, h, shade = 1, arm = 0, color = fleece) {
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

// Subdivide only the knit bands. Transition fans keep the ribbing welded to each opening.
function rib(a, b, n, flip) {
  const rows = [0.045, 0.955].map((t) => {
    const row = [];
    for (let i = 0; i < a.length - 1; i++)
      for (let j = 0; j < n; j++) {
        const f = j / n;
        const point = lerp(lerp(P[a[i]], P[a[i + 1]], f), lerp(P[b[i]], P[b[i + 1]], f), t);
        row.push(v(point, (i + f) / (a.length - 1), point[1], j % 2 ? 0.87 : 0.6, S[a[i]]));
      }
    row.push(row[0]);
    return row;
  });
  strip(...rows, flip);
  function tri(a, b, c) {
    I.push(a, ...(flip ? [c, b] : [b, c]));
  }
  for (let i = 0; i < a.length - 1; i++) {
    const m = i * n + n / 2;
    tri(a[i], a[i + 1], rows[0][m]);
    tri(rows[1][m], b[i + 1], b[i]);
    for (let k = i * n; k < (i + 1) * n; k++) {
      const j = k < m ? i : i + 1;
      tri(a[j], rows[0][k + 1], rows[0][k]);
      tri(b[j], rows[1][k], rows[1][k + 1]);
    }
  }
}
const panel = [];
const levels = [
  // height, half width, depth, occlusion
  [0.891, 0.171, 0.14, 0.55],
  [0.896, 0.172, 0.14, 0.79],
  [0.938, 0.172, 0.139, 0.78],
  [0.941, 0.172, 0.139, 0.45],
  [0.946, 0.176, 0.141, 0.6],
  [0.958, 0.18, 0.143, 0.92],
  [0.978, 0.18, 0.138, 1],
  [1.006, 0.176, 0.134, 1],
  [1.05, 0.168, 0.127, 1],
  [1.095, 0.163, 0.124, 1],
  [1.14, 0.161, 0.123, 1],
  [1.19, 0.16, 0.123, 1],
  [1.225, 0.16, 0.124, 1],
  [1.26, 0.157, 0.124, 1],
];
for (const [r, [y, rx, rz, ao]] of levels.entries()) {
  const row = range(32, (k) => {
    const a = (k * PI) / 16,
      s = sin(a),
      c = cos(a);
    const gather = bell((y - 0.967) / 0.039),
      side = abs(s);
    const fold =
      r < 4
        ? 0
        : 0.0048 * sin(10 * a + 1.5) * gather +
          0.005 * sin(6 * a + 7 * y) * side * bell((y - 1.08) / 0.15);
    return v(
      [(rx + fold) * s, y + 0.005 * gather * sin(7 * a), (rz + fold) * c * (1 + 0.27 * s * s) - 0.005],
      k / 32,
      y,
      ao * (1 + fold * 21 - 0.18 * side ** 6),
    );
  });
  row.push(row[0]);
  if (r === 2) rib(panel.at(-1), row, 4, false);
  else if (r) strip(panel.at(-1), row);
  panel.push(row);
}
const bottom = panel[0].map((id) => {
  const [x, y, z] = P[id];
  return copy(id, [x * 0.965, y + 0.004, z * 0.96], 0.36);
});
strip(bottom, panel[0]);
const split = panel.at(-1),
  front = [],
  back = [];
const depth = 7;
for (let r = 0; r <= depth; r++) {
  const t = r / depth;
  let middle;
  function patch(k, sign) {
    if (!r) return split[k];
    const f = sign === 1;
    if (k === 32) return middle;
    const side = k < 16 ? 1 : -1;
    const j = f ? Math.min(k, 32 - k) : abs(k - 16);
    const a = (Math.min(j, 3) * PI) / 6;
    const span = Math.max(0, j - 3) / 2;
    const target = [
      side * (0.078 * sin(Math.min(a, PI / 2)) + 0.11 * span),
      1.435 - 0.046 * span - (f ? 0.054 : 0.003) * cos(Math.min(a, PI / 2)) ** 2,
      -0.005 + sign * 0.084 * cos(Math.min(a, PI / 2)),
    ];
    const p = lerp(P[split[k]], target, t);
    p[2] += sign * 0.014 * sin(PI * t);
    p[0] += side * 0.005 * sin(PI * t) * span;
    const id = v(p, k / 32, p[1], 1 - 0.33 * smooth(1.32, 1.42, p[1]));
    if (!k) middle = id;
    return id;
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
    1.32, 1.3, 1.28, 1.25, 1.217, 1.17, 1.115, 1.092, 1.072, 1.052, 1.009, 0.989, 0.971, 0.954, 0.94,
    0.926, 0.914, 0.902, 0.893, 0.886, 0.882, 0.879, 0.874, 0.83, 0.825, 0.829,
  ];
  for (const [r, y] of heights.entries()) {
    const t = Math.min(1, (r + 1) / 5);
    const row = range(20, (k) => {
      const a = ((k - 3) * PI) / 10,
        c = -cos(a),
        s = -sin(a);
      const center = 0.198 + 0.013 * smooth(1.26, 0.88, y);
      const cuff = r >= 23;
      const fold =
        (0.0049 * sin(119 * (y - 0.909) + 2.7 * c + 2.2 * s + 0.6 * side) +
          0.0025 * cos(3 * a + 80 * y)) *
          bell((y - 0.935) / 0.074) +
        0.0045 * sin(75 * y + 2 * s) * bell((y - 1.067) / 0.056);
      const rad = cuff
        ? r === 27
          ? 0.032
          : 0.037
        : 0.057 + 0.006 * smooth(0.96, 1.22, y) + fold - 0.014 * smooth(0.894, 0.881, y);
      const axis = [
        side *
          (center +
            rad * c +
            (0.011 * smooth(0.876, 0.94, y) + 0.022 * bell((y - 0.9) / 0.026)) * Math.max(0, -c)),
        y + 0.004 * c + 0.019 * smooth(1.12, 0.83, y),
        (rad + 0.005) * s + 0.002 - 0.023 * bell((y - 1.08) / 0.078) * Math.max(0, s),
      ];
      if (r < 5) {
        axis[1] = 1.217 + 0.012 * c;
        axis[0] = side * (0.2 + 0.061 * c);
        axis[2] = 0.066 * s + 0.003;
      }
      // Bridge the compressed inner elbow while retaining the outer fold loops.
      const bend = smooth(0.05, 0.88, s);
      if (!refitPath && r >= 5 && r <= 12) {
        const yy = [1.208, 1.192, 1.175, 1.157, 1.002, 0.989, 0.978, 0.969][r - 5];
        axis[1] = mix(axis[1], yy, bend);
        axis[2] = mix(axis[2], 0.054 * s, bend);
      }
      const p = lerp(P[armhole[k]], axis, t);
      p[0] += side * 0.043 * (1 + c) * t * (1 - t);
      p[1] += 0.056 * (1 + c) * t * (1 - t);
      p[2] += 0.016 * s * t * (1 - t);
      return v(
        p,
        k / 20,
        y,
        (cuff ? (r === 27 ? 0.32 : 0.76) : r === 22 ? 0.45 : 0.98 + fold * 22) *
          (1 - 0.29 * t * Math.max(0, -c) ** 2),
        t,
      );
    });
    row.push(row[0]);
    if (r === 25) rib(prev, row, 4, side < 0);
    else strip(prev, row, side < 0);
    prev = row;
  }
}
// Folded hood. Each profile carries front, side and back heights, then outer depth.
const hoodStart = P.length;
const hood = [
  [0.085, 1.363, 1.411, 1.375, 0.096, 0.118, 0.4],
  [0.113, 1.365, 1.407, 1.295, 0.113, 0.136, 0.53],
  [0.128, 1.372, 1.417, 1.278, 0.123, 0.158, 0.87],
  [0.139, 1.38, 1.43, 1.306, 0.126, 0.177, 1],
  [0.14, 1.387, 1.447, 1.352, 0.122, 0.184, 0.94],
  [0.13, 1.393, 1.452, 1.395, 0.12, 0.18, 0.73],
  [0.129, 1.396, 1.46, 1.425, 0.12, 0.177, 0.85],
  [0.128, 1.4, 1.473, 1.465, 0.12, 0.171, 1],
  [0.125, 1.403, 1.481, 1.493, 0.115, 0.158, 1],
  [0.123, 1.404, 1.486, 1.501, 0.111, 0.152, 0.65],
  [0.122, 1.405, 1.489, 1.506, 0.11, 0.148, 0.96],
  [0.119, 1.405, 1.495, 1.513, 0.105, 0.144, 1.15],
  [0.108, 1.399, 1.492, 1.51, 0.098, 0.132, 0.66],
  [0.099, 1.39, 1.476, 1.489, 0.094, 0.121, 0.38],
  [0.086, 1.388, 1.433, 1.436, 0.088, 0.095, 0.26],
];
let last;
for (const [r, [w, frontY, sideY, backY, frontZ, backZ, shade]] of hood.entries()) {
  const row = range(32, (k) => {
    const a = (k * PI) / 16,
      c = cos(a),
      s = sin(a),
      back = Math.max(0, -c),
      front = Math.max(0, c);
    const y = sideY + (frontY - sideY) * front ** 2 * (1 - 0.82 * abs(s)) + (backY - sideY) * back ** 4;
    const z = (c > 0 ? frontZ : backZ) * c - 0.026 * s * s;
    // Keep the folded rim under the jaw during combined head and neck turns.
    const jaw = smooth(1.405, 1.492, y) * smooth(-0.128, -0.028, z);
    return v([(w + 0.009 * jaw) * s, y - 0.038 * jaw, z], k / 32, r / 14, shade * (k === 16 ? 0.64 : 1));
  });
  row.push(row[0]);
  if (last) strip(last, row);
  last = row;
}
const hoodEnd = P.length;
// Match pocket curvature to the actual lower front panel.
const pocket = [
  [4, 0.137],
  [5, 0.14],
  [6, 0.143],
  [7, 0.148],
  [8, 0.128],
  [9, 0.109],
  [10, 0.096],
];
last = null;
for (const [r, [level, width]] of pocket.entries()) {
  const row = range(17, (k) => {
    const u = (k - 8) / 8,
      x = width * u,
      ring = panel[level];
    let j = 1;
    while (j < 8 && P[ring[j]][0] < abs(x)) j++;
    const [a, b] = [j - 1, j].map((i) => P[ring[x < 0 ? 32 - i : i]]);
    const p = lerp(a, b, (x - a[0]) / (b[0] - a[0]));
    const edge = k === 0 || k === 16 || r === 0 || r === 6;
    p[2] += (edge ? 0.003 : 0.009) + 0.006 * (1 - u * u) * sin((PI * r) / 6);
    return v(p, k / 16, r / 6, edge ? 0.39 : 1.06);
  });
  if (last) strip(last, row);
  last = row;
}
// Black cotton cords with polished aglets and reinforced eyelets.
for (const sign of [-1, 1]) {
  last = null;
  const cord = [
    [1.194, 0.001],
    [1.195, 0.0038],
    [1.221, 0.0038],
    [1.222, 0.0036],
    [1.223, 0.0036],
    [1.27, 0.0037],
    [1.32, 0.0037],
    [1.37, 0.0037],
    [1.402, 0.0037],
    [1.41, 0.0037],
  ];
  for (const [r, [y, rad]] of cord.entries()) {
    const row = range(8, (k) => {
      const a = (PI * k) / 4;
      return v(
        [
          sign * (0.036 + 0.009 * smooth(1.41, 1.19, y)) + rad * sin(a),
          y,
          0.14 - 0.029 * smooth(1.27, 1.41, y) + rad * cos(a),
        ],
        k / 8,
        y,
        1 + 0.38 * cos(a),
        0,
        r < 4 ? nickel : [0.055, 0.052, 0.059],
      );
    });
    row.push(row[0]);
    if (last) strip(last, row);
    last = row;
  }
  last = null;
  for (const [rad, z] of [
    [0.008, 0.112],
    [0.007, 0.116],
    [0.004, 0.116],
    [0.003, 0.11],
  ]) {
    const row = range(12, (k) => {
      const a = (k * PI) / 6;
      return v(
        [sign * 0.036 + rad * cos(a), 1.402 + rad * sin(a), z],
        k / 12,
        z,
        1,
        0,
        [0.14, 0.135, 0.145],
      );
    });
    row.push(row[0]);
    if (last) strip(last, row);
    last = row;
  }
}
const joints = [],
  weights = [];
P.forEach(([x, y, z], i) => {
  // Lift the rib and pocket together. Weight the front to the leading leg and the sides to torso rotation.
  if (!S[i] && y < 1.07) {
    const low = smooth(1.06, 0.89, y);
    P[i][1] += 0.042 * low;
    P[i][2] += 0.013 * low * smooth(0.02, 0.1, z);
    P[i][0] *= 1 - 0.035 * smooth(0.9, 0.96, y) * low;
  }
  const t = S[i],
    shoulder = x > 0 ? 16 : 39;
  const blend = (a, b, w) => {
    joints.push(a, b, 0, 0);
    weights.push(1 - w, w, 0, 0);
  };
  if (i >= hoodStart && i < hoodEnd) blend(3, 58, smooth(1.24, 1.36, y));
  else if (t >= 0.99)
    blend(
      shoulder + 1,
      shoulder + 2,
      Math.min(1, Math.max(0, 0.5 + (1.088 - y) / (z > 0 ? (refitPath ? 0.152 : 0.166) : 0.105))),
    );
  else if (y > 1.371 && abs(x) < 0.11) blend(58, 4, 0.5 * smooth(1.371, 1.468, y));
  else if (y < 1.028) {
    const w =
        (refitPath ? 0.53 : 0.92) * smooth(1.028, 0.888, y) * (0.19 + 0.81 * smooth(-0.042, 0.078, z)),
      side = smooth(-0.047, 0.047, x);
    const turn = 0.57 * smooth(0.103, 0.165, abs(x)) * smooth(0.89, 0.958, y);
    joints.push(1, 12, 35, 3);
    weights.push((1 - w) * (1 - turn), w * side, w * (1 - side), (1 - w) * turn);
  } else if (y < 1.13)
    blend(1, 3, mix(0.57 * smooth(0.103, 0.165, abs(x)), 0.6, smooth(1.028, 1.13, y)));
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
      name: 'HoodieFleece',
      doubleSided: true,
      pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.93 },
    },
  ],
  meshName: 'HoodieMesh',
  nodeName: 'Hoodie',
});
if (refitPath) {
  fs.writeFileSync(refitPath, glb);
  process.exit(0);
}
fs.writeFileSync(dir + '/hoodie.glb', glb);
const meta = {
  schemaVersion: 1,
  id: 'alex_hoodie',
  name: 'Black pullover hoodie',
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
fs.writeFileSync(dir + '/hoodie.json', JSON.stringify(meta, null, 2));
console.log(P.length, I.length / 3, glb.length);
