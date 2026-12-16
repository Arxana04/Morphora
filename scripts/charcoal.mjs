// Open cotton flannel with a white jersey inset. Bind-space dimensions in metres.
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import {
  readAccessor,
  buildBodyMorphTargets,
  computeSmoothNormals,
  packGlbWithHair,
} from './import-character-library-bodies.mjs';
const dir = 'review/charcoal';
fs.mkdirSync(dir, { recursive: true });
const source = fs.readFileSync('assets/clothing/male/crew_tee.glb');
const end = 20 + source.readUInt32LE(12);
const rig = JSON.parse(source.subarray(20, end).toString());
const origIbms = readAccessor(rig, source.subarray(end + 8), rig.skins[0].inverseBindMatrices);
const boneNodes = rig.nodes.slice(0, 62);

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
const data = await page.evaluate(() => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 1024, 1024);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      ctx.fillStyle = ['#211f29', '#33303a', '#4b4752'][(x % 2) + (y % 2)];
      ctx.fillRect(x * 60, y * 60, 60, 60);
    }
  ctx.strokeStyle = 'rgba(200,190,200,.038)';
  ctx.beginPath();
  for (let x = -960; x < 960; x += 4) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 960, 960);
  }
  ctx.stroke();
  return canvas.toDataURL();
});
await browser.close();
const portraitPng = Buffer.from(data.split(',')[1], 'base64');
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
function v(p, u, h, shade = 1, arm = 0) {
  const id = P.push(p) - 1;
  UV.push(...(u === null ? [0.98, 0.98] : [((8 + u) * 60) / 1024, ((1 + h) * 60) / 1024]));
  shade = Math.min(1, shade);
  C.push(shade, shade, shade, 1);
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
  const n = v(p, null, 0, shade, S[id]);
  UV[n * 2] = UV[id * 2];
  UV[n * 2 + 1] = UV[id * 2 + 1];
  return n;
};
const scale = 0.05;
// Match the warp across the front, pocket, shoulder and back in bind space.
function plaidU(x) {
  return 0.5 + x / scale;
}
// Two front edges frame the jersey inset. Split the UV islands at the plackets.
const panel = [],
  inset = [];
const lineY = [
  0.936, 0.943, 0.963, 0.979, 0.989, 1.005, 1.022, 1.041, 1.059, 1.077, 1.096, 1.12, 1.15, 1.19, 1.23,
  1.26,
];
const circumference = 32;
function edge(y) {
  return 0.021 + 0.031 * (1 - smooth(0.936, 1.404, y)) + 0.004 * bell((y - 1.14) / 0.13);
}
function profile(y) {
  const hip = 1 - smooth(0.935, 1.112, y),
    chest = smooth(1.1, 1.26, y);
  return [0.151 + 0.016 * hip - 0.01 * chest, 0.105 + 0.018 * hip + 0.006 * chest];
}
function bodyPoint(k, y) {
  const [rx, rz] = profile(y);
  const a0 = Math.asin(edge(y) / rx),
    a = mix(a0, 2 * PI - a0, k / circumference);
  const side = sin(a),
    front = cos(a),
    x = side * rx;
  const rise = 0.042 * Math.pow(abs(side), 3) * (1 - smooth(0.936, 1.102, y));
  const fold = 0.002 * sin(9 * a + y * 3) + 0.003 * bell((y - 1.096 - 0.22 * x) / 0.028) * sin(5 * a);
  return [x + fold * side, y + rise, front * (rz + fold) + 0.004 * front - 0.003];
}
function makeInset(left, right, y, last = false) {
  const row = range(9, (k) => {
    const t = k / 8,
      x = mix(left[0], right[0], t);
    const h = Math.min(1.41, Math.max(0.978, y));
    const sag = 0.004 * sin(PI * t);
    const fold =
      (0.008 * sin(106 * (h - 0.98) + 1.6 * sin(PI * t) + 23 * x) + 0.003 * cos(165 * h + 47 * x)) *
      bell((h - 1.063) / 0.075);
    return v(
      [x, h, lerp(left, right, t)[2] - 0.006 + sag - 0.003 * smooth(1.38, 1.41, y) + fold * sin(PI * t)],
      null,
      0,
      (0.62 + 0.2 * sin(PI * t) + fold * 17) * (last ? 0.7 : 1),
    );
  });
  if (inset.length) strip(inset.at(-1), row);
  inset.push(row);
}
for (const [r, y] of lineY.entries()) {
  const row = range(33, (k) => {
    const p = bodyPoint(k, y);
    return v(p, plaidU(p[0]), (1.48 - p[1]) / scale, r === 0 ? 0.58 : 1);
  });
  if (r) strip(panel.at(-1), row);
  panel.push(row);
  if (r >= 3) makeInset(P[row[32]], P[row[0]], y, r === 3);
}
const bottom = panel[0].map((id) => {
  const [x, y, z] = P[id];
  return copy(id, [x * 0.982, y + 0.003, z * 0.98], 0.5);
});
strip(bottom, panel[0]);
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
      side * (0.079 * sin(Math.min(a, PI / 2)) + 0.09 * span),
      1.435 - 0.046 * span - (f ? 0.021 : 0.003) * cos(Math.min(a, PI / 2)) ** 2,
      -0.005 + sign * 0.084 * cos(Math.min(a, PI / 2)),
    ];
    const p = lerp(P[split[k]], target, t);
    p[2] += sign * 0.014 * sin(PI * t);
    p[0] += side * 0.005 * sin(PI * t) * span;
    return v(p, plaidU(p[0]), (1.48 - p[1]) / scale, 1);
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
// Shadow along the turned edge of the rear yoke.
loft(2, (r) =>
  back[3].map((id) => {
    const [x, y, z] = P[id];
    return copy(id, [x, y + 0.003 * r, z - 0.002], r ? 0.4 : 0.18);
  }),
);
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
    1.324, 1.304, 1.281, 1.251, 1.216, 1.181, 1.155, 1.135, 1.117, 1.102, 1.083, 1.067, 1.05, 1.034,
    1.016, 0.998, 0.978, 0.962, 0.946, 0.932, 0.917, 0.902, 0.888, 0.877, 0.866, 0.856, 0.848, 0.844,
    0.84, 0.834, 0.808, 0.802, 0.8, 0.803,
  ];
  for (const [r, y] of heights.entries()) {
    const t = Math.min(1, (r + 1) / 5);
    const row = range(20, (k) => {
      const a = ((k - 3) * PI) / 10,
        c = -cos(a),
        s = -sin(a);

      const center = 0.19 + 0.022 * smooth(1.32, 0.82, y);
      const cuff = r >= 27;
      const base = cuff
        ? r >= 32
          ? 0.034
          : 0.038
        : 0.054 - 0.011 * smooth(1.17, 0.84, y) + 0.001 * bell((y - 1.086) / 0.063);
      const folded =
        bell((y - 0.999) / 0.135) *
        (0.006 * sin(96 * y + 1.5 * sin(2 * a) + 0.6 * sin(a)) + 0.003 * cos(143 * y + 3 * a));
      const bulge = 0.005 * bell((y - 0.878) / 0.018);
      const radius = base + (cuff ? 0 : (folded + bulge) * (0.68 + 0.32 * c));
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
      p[1] += 0.048 * (1 + c) * t * (1 - t);
      p[2] += 0.015 * s * t * (1 - t);
      if (p[2] > 0) p[2] += 0.008 * bell((p[1] - 1.098) / 0.033) * Math.min(1, p[2] / 0.04);
      // Wrap three checks from outside to inside. Fold the coordinate at a check
      // center so the mirrored halves meet without a stripe down the sleeve.
      const arc = Math.acos(c) / PI;
      const wrap = 5 - 3 * arc + 0.25 * sin(PI * arc);
      const u = mix(p[0] / scale, side * wrap, smooth(0, 1, t));
      return v(
        p,
        0.5 + u,
        (1.48 - p[1]) / scale + 0.09 * s * smooth(1.26, 1.08, y),
        r === 27 || r === 31
          ? 0.5
          : r > 31
            ? 0.25
            : 0.98 + folded * 18 - 0.26 * t * Math.max(0, -c) ** 2,
        t,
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
    ].map(([dx, dz, l]) => v([x + side * dx, y, z + dz], plaidU(x + side * dx), (1.48 - y) / scale, l));
    if (old) strip(old, next, side < 0);
    old = next;
  }
}
// White ribbed neck and folded flannel collar.
function loft(rows, build, flip = false) {
  let prev;
  for (let r = 0; r < rows; r++) {
    const row = build(r);
    if (prev) strip(prev, row, flip);
    prev = row;
  }
}
loft(4, (r) =>
  range(25, (k) => {
    const a = (2 * PI * k) / 24,
      rad = [0.078, 0.078, 0.075, 0.073][r],
      f = Math.max(0, cos(a));
    return v(
      [rad * sin(a), [1.413, 1.431, 1.433, 1.424][r] - 0.016 * f * f, -0.004 + rad * cos(a)],
      null,
      0,
      [0.45, 0.85, 0.94, 0.43][r],
    );
  }),
);
loft(
  6,
  (r) =>
    range(25, (k) => {
      const t = k / 24,
        a = 0.66 + (2 * PI - 1.32) * t;
      const rad = [0.077, 0.077, 0.078, 0.081, 0.091, 0.09][r];
      const fall = bell(Math.min(k, 24 - k) / 1.25);
      return v(
        [
          rad * sin(a),
          [1.421, 1.464, 1.47, 1.467, 1.425, 1.423][r] - 0.009 * fall,
          -0.006 + rad * cos(a),
        ],
        (t - 0.5) * 9,
        0.08 + r * 0.14,
        r === 0 || r === 5 ? 0.45 : 1,
      );
    }),
  true,
);
for (const side of [-1, 1]) {
  loft(
    6,
    (r) =>
      range(9, (k) => {
        const u = k / 8,
          t = r / 5;
        const p = lerp(
          lerp([0.034, 1.426, 0.083], [0.097, 1.382, 0.094], u),
          lerp([0.052, 1.461, 0.072], [0.088, 1.445, 0.014], u),
          t,
        );
        p[0] *= side;
        p[2] += 0.008 * sin(t * PI);
        return v(p, u * 1.45, 0.1 + t * 0.86, k === 0 || k === 8 || !r ? 0.55 : 1);
      }),
    side < 0,
  );
}
// Patch pocket stands proud of the left front. Project its seams onto the chest.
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
loft(8, (r) =>
  range(7, (k) => {
    const x = 0.068 + (0.067 * k) / 6,
      y =
        [1.209, 1.212, 1.239, 1.267, 1.288, 1.29, 1.302, 1.305][r] +
        (r < 2 ? (0.009 * abs(k - 3)) / 3 : 0);
    return v(
      [x, y, face(x, y) + 0.004 + (r >= 5 ? 0.002 : 0)],
      plaidU(x),
      (1.48 - y) / scale,
      k === 0 || k === 6 || [0, 4, 7].includes(r) ? 0.4 : 0.96,
    );
  }),
);
for (const y of [1.404, 1.349, 1.278, 1.205, 1.132, 1.059, 0.983]) {
  const x = -edge(y) - 0.011,
    z = face(x, y);
  if (z < 0.05) continue;
  loft(3, (r) =>
    range(9, (k) => {
      const a = (k * PI) / 4,
        rad = [0.006, 0.006, 0.001][r];
      return v(
        [x + rad * cos(a), y + rad * sin(a), z + 0.001 + r * 0.0016],
        null,
        0,
        [0.009, 0.025, 0.006][r],
      );
    }),
  );
}
// Curve the tails below the trouser waist without lengthening the sleeves.
P.forEach((p, i) => {
  if (S[i]) return;
  const t = smooth(1.16, 0.935, p[1]);
  p[1] += (0.003 + 0.05 * smooth(-0.045, 0.079, p[2])) * t;
  if (p[1] > 1.36) p[1] -= 0.011 * smooth(1.36, 1.469, p[1]);
  p[2] += 0.021 * t * Math.sign(p[2]) * Math.min(1, abs(p[2]) / 0.085);
});
// Dark stud silhouette at the outside of each cuff.
for (const side of [-1, 1]) {
  loft(
    3,
    (r) =>
      range(9, (k) => {
        const a = (k * PI) / 4,
          rad = [0.006, 0.006, 0.001][r];
        return v(
          [side * (0.248 + r * 0.0016), 0.861 + rad * cos(a), -0.008 + rad * sin(a)],
          null,
          0,
          [0.009, 0.025, 0.006][r],
          1,
        );
      }),
    side < 0,
  );
}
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
  else if (y < 1.13) blend(1, 2, smooth(1.02, 1.13, y));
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
  portraitPng,
  materials: [
    {
      name: 'CharcoalFlannel',
      doubleSided: true,
      pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.93 },
    },
  ],
  meshName: 'CharcoalMesh',
  nodeName: 'Charcoal',
});
fs.writeFileSync(dir + '/charcoal.glb', glb);
const meta = {
  schemaVersion: 1,
  id: 'alex_charcoal',
  name: 'Charcoal plaid overshirt',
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
fs.writeFileSync(dir + '/charcoal.json', JSON.stringify(meta, null, 2));
console.log(P.length, I.length / 3, glb.length);
