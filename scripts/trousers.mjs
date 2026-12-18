import fs from 'node:fs';
import {
  readAccessor,
  buildBodyMorphTargets,
  computeSmoothNormals,
  packGlbWithHair,
} from './import-character-library-bodies.mjs';
const dir = 'review/trousers';
fs.mkdirSync(dir, { recursive: true });
const source = fs.readFileSync('assets/clothing/male/crew_tee.glb');
const end = 20 + source.readUInt32LE(12);
const rig = JSON.parse(source.subarray(20, end).toString());
const origIbms = readAccessor(rig, source.subarray(end + 8), rig.skins[0].inverseBindMatrices);
const boneNodes = rig.nodes.slice(0, 62);

// Tailor to Alex in bind space, metres.
const P = [],
  I = [],
  UV = [],
  C = [],
  joints = [],
  weights = [];
const { sin, cos, PI, abs, exp } = Math;
const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x) => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const bump = (x) => exp(-x * x);
function vertex(p, shade = 1, u = 0.5) {
  const [x, y, z] = p,
    id = P.push(p) - 1;
  UV.push(u, 1 - y / 1.1);
  C.push(...(Array.isArray(shade) ? shade : [0.056 * shade, 0.046 * shade, 0.051 * shade]), 1);
  const thigh = x >= 0 ? 12 : 35;
  const leg = 1 - smooth(0.827, 0.978, y),
    knee = clamp((0.58 - y) / 0.1);
  const foot = smooth(0.226, 0.124, y);
  const cross = 0.5 * (1 - smooth(0, 0.067, abs(x))) * smooth(0.72, 0.807, y);
  joints.push(1, thigh, thigh + 1, foot ? thigh + 2 : x >= 0 ? 35 : 12);
  weights.push(
    1 - leg,
    leg * (1 - knee) * (1 - cross),
    leg * knee * (1 - foot),
    leg * ((1 - knee) * cross + knee * foot),
  );
  return id;
}
function strip(a, b, flip = false) {
  for (let k = 0; k < a.length - 1; k++) {
    const q = [a[k], a[k + 1], b[k], b[k], a[k + 1], b[k + 1]];
    I.push(...(flip ? q.reverse() : q));
  }
}
const loop = (row) => [...row, row[0]];
// Each half of the seat shares its front, back and saddle with the other leg.
const rise = [0.851, 0.869, 0.89, 0.914, 0.94, 0.966, 0.987, 0.989, 0.993, 1.022, 1.026, 1.026, 1.018];
const widths = [0.167, 0.168, 0.168, 0.165, 0.159, 0.15, 0.143, 0.146, 0.146, 0.141, 0.14, 0.136, 0.135];
const depths = [0.102, 0.106, 0.11, 0.113, 0.112, 0.106, 0.1, 0.103, 0.104, 0.101, 0.1, 0.096, 0.095];
function seat(r, a) {
  const f = cos(a),
    s = sin(a);
  const tension =
    0.004 * bump((rise[r] - 0.879 - 0.047 * abs(s)) / 0.018) * sin(7 * abs(s)) * Math.max(0, f);
  const trim = smooth(0.94, 0.988, rise[r]);
  return [
    (widths[r] - 0.009 * trim) * s,
    rise[r] + 0.009 * s * s * (1 - smooth(0.85, 0.93, rise[r])),
    (depths[r] + tension - 0.012 * trim) * f -
      0.004 +
      0.004 * trim -
      0.004 * (1 - f) * bump((rise[r] - 0.916) / 0.049),
  ];
}
const hip = rise.map((y, r) =>
  range(28, (k) => {
    const a = (k * PI) / 14;
    const shade = [0.99, 1, 0.98, 1, 1, 1, 0.54, 0.68, 1, 0.96, 0.8, 0.41, 0.27][r];
    return vertex(seat(r, a), shade * (k === 14 ? 0.72 : 1), k / 28);
  }),
);
for (let i = 1; i < hip.length; i++) strip(loop(hip[i - 1]), loop(hip[i]));
const bridge = range(5, (i) => {
  const t = (i + 1) / 6;
  return vertex([0, 0.851 - 0.042 * sin(PI * t), mix(P[hip[0][14]][2], P[hip[0][0]][2], t)], 0.54);
});
const heights = [
  0.835, 0.818, 0.805, 0.79, 0.766, 0.735, 0.7, 0.652, 0.603, 0.58, 0.56, 0.54, 0.52, 0.5, 0.48, 0.46,
  0.425, 0.39, 0.35, 0.318, 0.286, 0.26, 0.241, 0.224, 0.21, 0.195, 0.18, 0.166, 0.153, 0.14, 0.128,
  0.116, 0.104, 0.094, 0.089, 0.09, 0.104,
];
const hems = [];
for (const side of [1, -1]) {
  const saddle = [
    ...bridge.slice(2),
    ...range(15, (i) => hip[0][(side * i + 28) % 28]),
    ...bridge.slice(0, 2),
  ];
  let prev = saddle;
  for (const [r, y] of heights.entries()) {
    const row = range(20, (k) => {
      const a = PI * (k / 10 - 0.5),
        s = sin(a),
        f = cos(a);
      const lower = 1 - smooth(0.14, 0.285, y),
        thigh = smooth(0.49, 0.83, y);
      const bend = 0.008 * sin(8 * y + side * 0.4) * bump((y - 0.48) / 0.18);
      const anklePhase = side * 0.94 + 2.6 * s + 2.05 * f + 1.28 * sin(y * 39 + side * 0.9) * s;
      const ankle =
        bump((y - 0.167) / 0.069) *
        (0.009 * sin(99 * y + anklePhase) + 0.004 * cos(151 * y - 1.8 * s + side));
      const drape = 0.0038 * cos(4 * a + 3 * y + side * 0.35) + 0.002 * sin(7 * a - 6 * y);
      const compression =
        0.0045 * bump((y - 0.52) / 0.064) * sin(62 * y + side * 0.67 + 2 * s) * Math.max(0, -f);
      const tension = 0.008 * sin(27 * y + 4 * s + side) * bump((y - 0.415) / 0.2) * f * f;
      const fold = (drape + ankle + compression + tension) * (1 - 0.68 * Math.max(0, -s));
      const returnIn = r >= 35 ? 0.004 : 0;
      const rx = 0.073 + 0.008 * thigh + 0.002 * lower + fold - returnIn;
      const rz = 0.079 + 0.013 * thigh + 0.004 * lower + fold - returnIn;
      const p = [
        side * (0.083 + 0.003 * thigh + 0.002 * lower + rx * s),
        y + lower * (0.018 * Math.max(f, 0) ** 2 + 0.003 * sin(2 * a + side)),
        rz * f + bend - 0.004 + 0.009 * lower,
      ];
      const start = P[saddle[k]];
      const w = clamp((y - 0.735) / 0.116);
      p[0] = mix(p[0], start[0], w);
      p[2] = mix(p[2], start[2], w);
      p[1] += (start[1] - 0.851) * w;
      const shade =
        (r >= 35 ? 0.34 : r === 34 ? 0.64 : 1) *
        (1 + fold * 16 - 0.18 * Math.max(0, -s) ** 4) *
        (k === 10 || k === 0 ? 0.84 : 1);
      return vertex(p, shade, k / 20);
    });
    strip(loop(row), loop(prev), side < 0);
    prev = row;
    if (r === 34) hems.push(row);
  }
}
// Stitch details to the actual surface.
const shell = I.slice();
function surface(x, y, side) {
  let best = 0;
  for (let i = 0; i < shell.length; i += 3) {
    const [a, b, c] = P[shell[i]],
      [d, e, f] = P[shell[i + 1]],
      [g, h, l] = P[shell[i + 2]];
    const det = (e - h) * (a - g) + (g - d) * (b - h);
    if (!det) continue;
    const u = ((e - h) * (x - g) + (g - d) * (y - h)) / det,
      w = ((h - b) * (x - g) + (a - g) * (y - h)) / det;
    if (u >= -1e-6 && w >= -1e-6 && u + w <= 1.000001)
      best = Math.max(best, side * (u * c + w * f + (1 - u - w) * l));
  }
  if (!best) throw Error('Detail off fabric ' + [x, y]);
  return side * best;
}
// Close the folded edges of each trim strip so they remain solid from below.
function cap(row, flip) {
  for (let i = 1; i < row.length - 1; i++) {
    const tri = [row[0], row[i], row[i + 1]];
    I.push(...(flip ? tri.reverse() : tri));
  }
}
function seam(path, side, width = 0.002) {
  let prev;
  path.forEach(([x, y], i) => {
    const [a, b] = path[Math.max(0, i - 1)],
      [c, d] = path[Math.min(path.length - 1, i + 1)];
    const scale = width / Math.hypot(c - a, d - b);
    const row = [-1, 0, 1].map((j) => {
      const X = x + j * (d - b) * scale,
        Y = y - j * (c - a) * scale;
      return vertex(
        [X, Y, surface(X, Y, side) + side * (j ? 0.0016 : 0.003)],
        j === 0 ? 0.21 : j < 0 ? 0.66 : 1.13,
      );
    });
    if (prev) strip(loop(prev), loop(row), side < 0);
    else cap(row, side > 0);
    if (i === path.length - 1) cap(row, side < 0);
    prev = row;
  });
}
for (const side of [-1, 1]) {
  seam(
    range(10, (i) => [side * (0.081 + (0.069 * i) / 9), 0.986 - (0.116 * i) / 9]),
    1,
    0.003,
  );
  for (const y of [0.936, 0.943])
    seam(
      range(8, (i) => [side * (0.032 + (0.092 * i) / 7), y - 0.005 * (i / 7) ** 2]),
      -1,
      0.0025,
    );
}
seam(
  [
    [0, 0.986],
    [0, 0.96],
    [0, 0.934],
    [0, 0.902],
    [0, 0.877],
    [0, 0.86],
  ],
  1,
  0.002,
);
seam(
  [
    [0.026, 0.986],
    [0.026, 0.959],
    [0.026, 0.93],
    [0.026, 0.901],
    [0.022, 0.889],
    [0.012, 0.882],
    [0.004, 0.88],
  ],
  1,
);
for (const a of [-2.24, -1.32, -0.5, 0.5, 1.32, 2.24, PI]) {
  let prev;
  for (const r of [6, 7, 8, 9, 10]) {
    const row = [-0.054, -0.038, 0.038, 0.054].map((da, i) => {
      const [x, y, z] = seat(r, a + da);
      const h = i === 0 || i === 3 ? 0.0025 : 0.005;
      return vertex(
        [x + h * sin(a), y + (r === 6 ? -0.005 : r === 10 ? 0.002 : 0), z + h * cos(a)],
        h < 0.003 ? 0.34 : 1.07,
      );
    });
    if (prev) strip(loop(prev), loop(row));
    else cap(row, true);
    if (r === 10) cap(row, false);
    prev = row;
  }
}
function button(x, y, side, size) {
  let prev;
  for (const [radius, h, rgb] of [
    [1, 0.001, [0.018, 0.013, 0.012]],
    [1, 0.004, [0.135, 0.092, 0.058]],
    [0.71, 0.005, [0.18, 0.124, 0.08]],
    [0.54, 0.004, [0.058, 0.033, 0.021]],
    [0.08, 0.004, [0.023, 0.018, 0.015]],
  ]) {
    const row = range(10, (k) =>
      vertex(
        [
          x + radius * size * cos((k * PI) / 5),
          y + radius * size * sin((k * PI) / 5),
          surface(x + radius * size * cos((k * PI) / 5), y + radius * size * sin((k * PI) / 5), side) +
            side * h,
        ],
        rgb,
      ),
    );
    if (prev) strip(loop(prev), loop(row), side < 0);
    else cap(row, side > 0);
    prev = row;
  }
  cap(prev, side < 0);
}
button(0.011, 1.006, 1, 0.009);
for (const s of [-1, 1]) button(0.085 * s, 0.92, -1, 0.006);
const positions = new Float32Array(P.flat());
const { morphKeys, targets } = buildBodyMorphTargets(positions, joints);
const corrected = Object.fromEntries(
  ['Left', 'Right'].map((side) => ['bend' + side, new Float32Array(positions.length)]),
);
P.forEach(([x, y, z], i) => {
  // Preserve the inner thigh gap as the thigh mass changes.
  const fade = smooth(0.55, 0.69, y) * (1 - smooth(0.744, 0.84, y));
  for (const key of ['bodyMass', 'muscularity', 'hipWidth']) {
    targets[key][3 * i] *= 1 - fade * (1 - smooth(0.01, 0.05, abs(x)));
    targets[key][3 * i + 2] += fade * 0.007 * clamp(abs(z) / 0.044) * Math.sign(z);
  }
  // Leave space beside the resting palms as the hips widen.
  for (const key of morphKeys)
    targets[key][3 * i] *= 1 - 0.62 * smooth(0.12, 0.154, abs(x)) * bump((y - 0.785) / 0.097);
  const delta = corrected[x > 0 ? 'bendLeft' : 'bendRight'];
  const knee = bump((y - 0.542) / 0.052);
  delta[i * 3] = 0.004 * Math.sign(x) * knee;
  delta[i * 3 + 2] =
    knee * (z > 0 ? 0.012 : 0.006 * sin(92 * y) + 0.027 * clamp(-z / 0.07)) +
    0.003 * bump((y - 0.19) / 0.06) * sin(95 * y);
});
Object.assign(targets, corrected);
morphKeys.push(...Object.keys(corrected));
if (I.length / 3 > 5000) throw Error('Triangle budget ' + I.length / 3);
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
      name: 'CharcoalTwill',
      doubleSided: true,
      pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.94 },
    },
  ],
  meshName: 'TrousersMesh',
  nodeName: 'Trousers',
});
fs.writeFileSync(dir + '/trousers.glb', glb);
fs.writeFileSync(
  dir + '/construction.json',
  JSON.stringify({ hems, waist: hip[10], bridge, hip, saddleHeight: 0.809 }),
);
const meta = {
  schemaVersion: 1,
  id: 'alex_trousers',
  name: 'Relaxed charcoal trousers',
  category: 'lower-clothing',
  version: '1.0.0',
  bodyTypes: ['male_slim', 'male_lean', 'male_athletic', 'male_muscular', 'male_heavy'],
  skeleton: 'humanoid_v1',
  sockets: [],
  materialProfile: 'fabric',
  physicsProfile: 'none',
  requiredMorphs: morphKeys,
  contributor: 'Morphora',
  source: 'Original geometry from supplied design, Alex rig from Arxana04/character-library',
  license: 'MIT',
};
fs.writeFileSync(dir + '/trousers.json', JSON.stringify(meta, null, 2));
console.log(P.length, I.length / 3, glb.length);
