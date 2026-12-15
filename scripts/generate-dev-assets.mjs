import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * Generates temporary development rigged humanoid GLB assets (`base_male_dev.glb`,
 * `base_female_dev.glb`) with:
 * - Continuous anatomically contoured meshes (skin + neutral fitted base garments)
 * - Full 26-bone `humanoid_v1` armature, valid inverseBindMatrices, and smooth skin weights
 * - 6 genuine glTF morph targets: bodyMass, muscularity, shoulderWidth, chestWidth, waistWidth, hipWidth
 *
 * NOTE: These are clearly labeled temporary development assets for Phase 1 architecture
 * verification. They are NOT substitutes for final sculpted semi-realistic anime production models.
 */

const BONES = [
  { name: 'Root', parent: -1, pos: [0, 0, 0] }, // 0
  { name: 'Hips', parent: 0, pos: [0, 0.94, 0] }, // 1
  { name: 'Spine', parent: 1, pos: [0, 0.11, 0] }, // 2 (y=1.05)
  { name: 'Chest', parent: 2, pos: [0, 0.14, 0] }, // 3 (y=1.19)
  { name: 'UpperChest', parent: 3, pos: [0, 0.14, 0] }, // 4 (y=1.33)
  { name: 'Neck', parent: 4, pos: [0, 0.13, 0] }, // 5 (y=1.46)
  { name: 'Head', parent: 5, pos: [0, 0.09, 0.01] }, // 6 (y=1.55)
  { name: 'LeftEye', parent: 6, pos: [0.032, 0.085, 0.085] }, // 7
  { name: 'RightEye', parent: 6, pos: [-0.032, 0.085, 0.085] }, // 8
  { name: 'Jaw', parent: 6, pos: [0, 0.015, 0.035] }, // 9
  { name: 'LeftShoulder', parent: 4, pos: [0.06, 0.07, 0] }, // 10
  { name: 'LeftUpperArm', parent: 10, pos: [0.11, 0.0, 0] }, // 11 (x=0.17, y=1.40)
  { name: 'LeftLowerArm', parent: 11, pos: [0.21, -0.15, -0.01] }, // 12 (x=0.38, y=1.25)
  { name: 'LeftHand', parent: 12, pos: [0.19, -0.14, 0.02] }, // 13 (x=0.57, y=1.11)
  { name: 'RightShoulder', parent: 4, pos: [-0.06, 0.07, 0] }, // 14
  { name: 'RightUpperArm', parent: 14, pos: [-0.11, 0.0, 0] }, // 15
  { name: 'RightLowerArm', parent: 15, pos: [-0.21, -0.15, -0.01] }, // 16
  { name: 'RightHand', parent: 16, pos: [-0.19, -0.14, 0.02] }, // 17
  { name: 'LeftUpperLeg', parent: 1, pos: [0.095, -0.04, 0] }, // 18 (x=0.095, y=0.90)
  { name: 'LeftLowerLeg', parent: 18, pos: [0, -0.41, 0.01] }, // 19 (y=0.49)
  { name: 'LeftFoot', parent: 19, pos: [0, -0.41, -0.02] }, // 20 (y=0.08)
  { name: 'LeftToes', parent: 20, pos: [0, -0.06, 0.11] }, // 21 (y=0.02)
  { name: 'RightUpperLeg', parent: 1, pos: [-0.095, -0.04, 0] }, // 22
  { name: 'RightLowerLeg', parent: 22, pos: [0, -0.41, 0.01] }, // 23
  { name: 'RightFoot', parent: 23, pos: [0, -0.41, -0.02] }, // 24
  { name: 'RightToes', parent: 24, pos: [0, -0.06, 0.11] }, // 25
];

function computeWorldBonePositions(bones) {
  const world = [];
  for (let i = 0; i < bones.length; i++) {
    const b = bones[i];
    if (b.parent === -1) {
      world[i] = [...b.pos];
    } else {
      const p = world[b.parent];
      world[i] = [p[0] + b.pos[0], p[1] + b.pos[1], p[2] + b.pos[2]];
    }
  }
  return world;
}

function addCrossSection(rings, y, rx, rz, zOffset = 0, part = 'skin', region = 'torso', shapeFn = null) {
  rings.push({ y, rx, rz, zOffset, part, region, shapeFn });
}

function buildLoftedTube(rings, radialSegs, boneMapper, morphFn) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const joints = [];
  const weights = [];
  const indices = [];

  const morphKeys = ['bodyMass', 'muscularity', 'shoulderWidth', 'chestWidth', 'waistWidth', 'hipWidth'];
  const morphDeltas = Object.fromEntries(morphKeys.map((k) => [k, []]));

  const ringCount = rings.length;
  for (let r = 0; r < ringCount; r++) {
    const ring = rings[r];
    const vCoord = r / (ringCount - 1);
    for (let s = 0; s <= radialSegs; s++) {
      const uCoord = s / radialSegs;
      const theta = uCoord * Math.PI * 2;
      const cos = Math.cos(theta); // +X left, -X right
      const sin = Math.sin(theta); // +Z front, -Z back

      let x = cos * ring.rx;
      let z = sin * ring.rz + ring.zOffset;
      let y = ring.y;

      if (ring.shapeFn) {
        const res = ring.shapeFn(cos, sin, x, y, z);
        x = res[0];
        y = res[1];
        z = res[2];
      }

      positions.push(x, y, z);
      normals.push(0, 1, 0); // computed smoothly below
      uvs.push(uCoord, vCoord);

      const bw = boneMapper(x, y, z, ring);
      joints.push(bw.j[0], bw.j[1], bw.j[2], bw.j[3]);
      weights.push(bw.w[0], bw.w[1], bw.w[2], bw.w[3]);

      const deltas = morphFn(x, y, z, cos, sin, ring);
      for (const k of morphKeys) {
        const d = deltas[k] ?? [0, 0, 0];
        morphDeltas[k].push(d[0], d[1], d[2]);
      }
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      // Outward CCW winding when theta increases from +X toward +Z
      indices.push(a, d, b);
      indices.push(a, c, d);
    }
  }

  // Smooth vertex normals
  const nx = new Float32Array(positions.length / 3);
  const ny = new Float32Array(positions.length / 3);
  const nz = new Float32Array(positions.length / 3);
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3;
    const i1 = indices[i + 1] * 3;
    const i2 = indices[i + 2] * 3;
    const ax = positions[i1] - positions[i0];
    const ay = positions[i1 + 1] - positions[i0 + 1];
    const az = positions[i1 + 2] - positions[i0 + 2];
    const bx = positions[i2] - positions[i0];
    const by = positions[i2 + 1] - positions[i0 + 1];
    const bz = positions[i2 + 2] - positions[i0 + 2];
    const cx = ay * bz - az * by;
    const cy = az * bx - ax * bz;
    const cz = ax * by - ay * bx;
    for (const vi of [indices[i], indices[i + 1], indices[i + 2]]) {
      nx[vi] += cx;
      ny[vi] += cy;
      nz[vi] += cz;
    }
  }
  for (let v = 0; v < nx.length; v++) {
    const len = Math.hypot(nx[v], ny[v], nz[v]) || 1;
    normals[v * 3] = nx[v] / len;
    normals[v * 3 + 1] = ny[v] / len;
    normals[v * 3 + 2] = nz[v] / len;
  }

  return { positions, normals, uvs, joints, weights, indices, morphDeltas };
}

function buildLimbTube(samples, radialSegs, boneMapper, morphFn) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const joints = [];
  const weights = [];
  const indices = [];

  const morphKeys = ['bodyMass', 'muscularity', 'shoulderWidth', 'chestWidth', 'waistWidth', 'hipWidth'];
  const morphDeltas = Object.fromEntries(morphKeys.map((k) => [k, []]));

  for (let r = 0; r < samples.length; r++) {
    const cur = samples[r];
    const prev = samples[Math.max(0, r - 1)];
    const next = samples[Math.min(samples.length - 1, r + 1)];
    let tx = next.center[0] - prev.center[0];
    let ty = next.center[1] - prev.center[1];
    let tz = next.center[2] - prev.center[2];
    const tlen = Math.hypot(tx, ty, tz) || 1;
    tx /= tlen;
    ty /= tlen;
    tz /= tlen;

    // Reference up/forward to build orthonormal frame
    const ref = Math.abs(ty) < 0.9 ? [0, 1, 0] : [0, 0, 1];
    let ux = ref[1] * tz - ref[2] * ty;
    let uy = ref[2] * tx - ref[0] * tz;
    let uz = ref[0] * ty - ref[1] * tx;
    const ulen = Math.hypot(ux, uy, uz) || 1;
    ux /= ulen;
    uy /= ulen;
    uz /= ulen;
    const vx = ty * uz - tz * uy;
    const vy = tz * ux - tx * uz;
    const vz = tx * uy - ty * ux;

    const vCoord = r / (samples.length - 1);
    for (let s = 0; s <= radialSegs; s++) {
      const uCoord = s / radialSegs;
      const theta = uCoord * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const a = cos * cur.ra;
      const b = sin * cur.rb;
      const x = cur.center[0] + ux * a + vx * b;
      const y = cur.center[1] + uy * a + vy * b;
      const z = cur.center[2] + uz * a + vz * b;

      positions.push(x, y, z);
      normals.push(0, 1, 0);
      uvs.push(uCoord, vCoord);

      const bw = boneMapper(x, y, z, cur, r);
      joints.push(bw.j[0], bw.j[1], bw.j[2], bw.j[3]);
      weights.push(bw.w[0], bw.w[1], bw.w[2], bw.w[3]);

      const deltas = morphFn(x, y, z, ux * cos + vx * sin, uy * cos + vy * sin, uz * cos + vz * sin, cur);
      for (const k of morphKeys) {
        const d = deltas[k] ?? [0, 0, 0];
        morphDeltas[k].push(d[0], d[1], d[2]);
      }
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < samples.length - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const nx = new Float32Array(positions.length / 3);
  const ny = new Float32Array(positions.length / 3);
  const nz = new Float32Array(positions.length / 3);
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3;
    const i1 = indices[i + 1] * 3;
    const i2 = indices[i + 2] * 3;
    const ax = positions[i1] - positions[i0];
    const ay = positions[i1 + 1] - positions[i0 + 1];
    const az = positions[i1 + 2] - positions[i0 + 2];
    const bx = positions[i2] - positions[i0];
    const by = positions[i2 + 1] - positions[i0 + 1];
    const bz = positions[i2 + 2] - positions[i0 + 2];
    const cx = ay * bz - az * by;
    const cy = az * bx - ax * bz;
    const cz = ax * by - ay * bx;
    for (const vi of [indices[i], indices[i + 1], indices[i + 2]]) {
      nx[vi] += cx;
      ny[vi] += cy;
      nz[vi] += cz;
    }
  }
  // Ensure normals face outward from each ring center
  let dotSum = 0;
  for (let r = 0; r < samples.length; r++) {
    const center = samples[r].center;
    for (let s = 0; s <= radialSegs; s++) {
      const v = r * stride + s;
      dotSum +=
        (positions[v * 3] - center[0]) * nx[v] +
        (positions[v * 3 + 1] - center[1]) * ny[v] +
        (positions[v * 3 + 2] - center[2]) * nz[v];
    }
  }
  if (dotSum < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const tmp = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = tmp;
    }
    for (let v = 0; v < nx.length; v++) {
      nx[v] = -nx[v];
      ny[v] = -ny[v];
      nz[v] = -nz[v];
    }
  }
  for (let v = 0; v < nx.length; v++) {
    const len = Math.hypot(nx[v], ny[v], nz[v]) || 1;
    normals[v * 3] = nx[v] / len;
    normals[v * 3 + 1] = ny[v] / len;
    normals[v * 3 + 2] = nz[v] / len;
  }

  return { positions, normals, uvs, joints, weights, indices, morphDeltas };
}

function normalizeWeights(j, w) {
  let sum = 0;
  for (let i = 0; i < 4; i++) sum += w[i];
  if (sum <= 0) return { j: [1, 0, 0, 0], w: [1, 0, 0, 0] };
  return { j, w: w.map((v) => v / sum) };
}

function generateBodyData(gender) {
  const isFemale = gender === 'female';
  const scaleW = isFemale ? 0.92 : 1.0;
  const hipScale = isFemale ? 1.07 : 0.96;
  const waistScale = isFemale ? 0.84 : 0.96;
  const chestScale = isFemale ? 0.92 : 1.04;
  const shoulderScale = isFemale ? 0.88 : 1.06;

  // 1. Continuous Torso + Neck + Anime-proportioned Head
  const garmentRings = [];
  const headNeckRings = [];

  // Garment torso from pelvis (0.86) to upper chest / collar (1.45)
  addCrossSection(garmentRings, 0.85, 0.04, 0.04, 0, 'garment', 'pelvis');
  addCrossSection(garmentRings, 0.89, 0.148 * hipScale, 0.108 * hipScale, -0.005, 'garment', 'hips');
  addCrossSection(garmentRings, 0.95, 0.156 * hipScale, 0.114 * hipScale, -0.006, 'garment', 'hips', (c, s, x, y, z) => {
    const glute = s < 0 ? Math.abs(s) * 0.018 : 0;
    return [x, y, z - glute];
  });
  addCrossSection(garmentRings, 1.02, 0.138 * waistScale, 0.098, 0.004, 'garment', 'waist');
  addCrossSection(garmentRings, 1.10, 0.132 * waistScale, 0.094, 0.008, 'garment', 'waist');
  addCrossSection(garmentRings, 1.18, 0.146 * chestScale, 0.105, 0.012, 'garment', 'chest');
  addCrossSection(garmentRings, 1.27, 0.165 * chestScale, 0.118, 0.014, 'garment', 'chest', (c, s, x, y, z) => {
    const bust = s > 0.2 ? Math.pow(s, 1.4) * (isFemale ? 0.032 : 0.014) : 0;
    return [x, y, z + bust];
  });
  addCrossSection(garmentRings, 1.35, 0.184 * shoulderScale, 0.112, 0.008, 'garment', 'shoulders', (c, s, x, y, z) => {
    const pec = s > 0.25 ? Math.pow(s, 1.3) * (isFemale ? 0.018 : 0.016) : 0;
    return [x, y, z + pec];
  });
  addCrossSection(garmentRings, 1.42, 0.165 * shoulderScale, 0.092, 0.002, 'garment', 'shoulders');
  addCrossSection(garmentRings, 1.45, 0.072 * scaleW, 0.068, 0.0, 'garment', 'neck_base');

  // Skin Neck + Head (1.44 to 1.75)
  addCrossSection(headNeckRings, 1.44, 0.064 * scaleW, 0.062, 0.0, 'skin', 'neck');
  addCrossSection(headNeckRings, 1.49, 0.052 * scaleW, 0.054, 0.004, 'skin', 'neck');
  addCrossSection(headNeckRings, 1.54, 0.054 * scaleW, 0.058, 0.010, 'skin', 'neck');
  // Chin / Jawline
  addCrossSection(headNeckRings, 1.555, 0.044, 0.058, 0.036, 'skin', 'head', (c, s, x, y, z) => {
    const chin = s > 0.3 ? s * 0.022 : 0;
    return [x, y, z + chin];
  });
  // Mouth / Jaw
  addCrossSection(headNeckRings, 1.585, 0.068, 0.078, 0.026, 'skin', 'head', (c, s, x, y, z) => {
    const lips = s > 0.7 ? (s - 0.7) * 0.035 : 0;
    return [x, y, z + lips];
  });
  // Nose / Cheekbones
  addCrossSection(headNeckRings, 1.62, 0.082, 0.092, 0.018, 'skin', 'head', (c, s, x, y, z) => {
    const nose = s > 0.88 ? Math.pow((s - 0.88) / 0.12, 1.2) * 0.024 : 0;
    return [x, y, z + nose];
  });
  // Eye socket / Brow
  addCrossSection(headNeckRings, 1.655, 0.085, 0.098, 0.014, 'skin', 'head', (c, s, x, y, z) => {
    const eyeIndent = s > 0.65 && Math.abs(c) > 0.15 && Math.abs(c) < 0.6 ? -0.009 : 0;
    const noseBridge = s > 0.9 ? (s - 0.9) * 0.05 : 0;
    return [x, y, z + eyeIndent + noseBridge];
  });
  // Forehead
  addCrossSection(headNeckRings, 1.695, 0.084, 0.096, 0.010, 'skin', 'head');
  addCrossSection(headNeckRings, 1.73, 0.066, 0.080, 0.005, 'skin', 'head');
  addCrossSection(headNeckRings, 1.755, 0.012, 0.014, 0.002, 'skin', 'head');

  const torsoBoneMapper = (x, y) => {
    if (y < 1.0) return normalizeWeights([1, 2, 0, 0], [Math.max(0, 1 - (y - 0.92) / 0.14), Math.max(0, (y - 0.92) / 0.14), 0, 0]);
    if (y < 1.16) {
      const t = (y - 1.0) / 0.16;
      return normalizeWeights([2, 3, 0, 0], [1 - t, t, 0, 0]);
    }
    if (y < 1.32) {
      const t = (y - 1.16) / 0.16;
      return normalizeWeights([3, 4, 0, 0], [1 - t, t, 0, 0]);
    }
    if (y < 1.44) {
      const t = (y - 1.32) / 0.12;
      return normalizeWeights([4, 5, 0, 0], [1 - t, t, 0, 0]);
    }
    if (y < 1.54) {
      const t = (y - 1.44) / 0.10;
      return normalizeWeights([5, 6, 0, 0], [1 - t, t, 0, 0]);
    }
    return normalizeWeights([6, 0, 0, 0], [1, 0, 0, 0]);
  };

  const torsoMorphFn = (x, y, z, cos, sin, ring) => {
    const outX = cos;
    const outZ = sin;
    const r = ring.region;
    const isTorso = r !== 'head' && r !== 'neck';
    const isHead = r === 'head';

    return {
      bodyMass: isTorso
        ? [outX * 0.032, 0, outZ * 0.028]
        : isHead
          ? [outX * 0.005, 0, outZ * 0.003]
          : [outX * 0.006, 0, outZ * 0.006],
      muscularity:
        r === 'chest' || r === 'shoulders'
          ? [outX * 0.022, 0.004, outZ * (sin > 0 ? 0.024 : 0.014)]
          : r === 'hips'
            ? [outX * 0.01, 0, outZ * 0.01]
            : [0, 0, 0],
      shoulderWidth:
        r === 'shoulders'
          ? [Math.sign(x) * Math.abs(cos) * 0.042, 0, 0]
          : r === 'chest'
            ? [Math.sign(x) * Math.abs(cos) * 0.018, 0, 0]
            : [0, 0, 0],
      chestWidth:
        r === 'chest'
          ? [outX * 0.03, 0, outZ * 0.02]
          : r === 'shoulders'
            ? [outX * 0.015, 0, outZ * 0.01]
            : [0, 0, 0],
      waistWidth:
        r === 'waist'
          ? [outX * 0.034, 0, outZ * 0.022]
          : r === 'chest' || r === 'hips'
            ? [outX * 0.01, 0, outZ * 0.006]
            : [0, 0, 0],
      hipWidth:
        r === 'hips' || r === 'pelvis'
          ? [outX * 0.038, 0, outZ * 0.024]
          : [0, 0, 0],
    };
  };

  const torsoGarment = buildLoftedTube(garmentRings, 28, torsoBoneMapper, torsoMorphFn);
  const headSkin = buildLoftedTube(headNeckRings, 28, torsoBoneMapper, torsoMorphFn);

  // 2. Arms (Left and Right) in neutral A-pose
  const buildArm = (side) => {
    const s = side === 'left' ? 1 : -1;
    const armScale = isFemale ? 0.86 : 1.0;
    const shoulderBone = side === 'left' ? 10 : 14;
    const upperBone = side === 'left' ? 11 : 15;
    const lowerBone = side === 'left' ? 12 : 16;
    const handBone = side === 'left' ? 13 : 17;

    const samples = [
      { center: [s * 0.162 * shoulderScale, 1.375, 0.0], ra: 0.046 * armScale, rb: 0.048 * armScale, seg: 'shoulder' },
      { center: [s * 0.19 * shoulderScale, 1.365, 0.0], ra: 0.052 * armScale, rb: 0.050 * armScale, seg: 'deltoid' },
      { center: [s * 0.24, 1.335, -0.004], ra: 0.048 * armScale, rb: 0.048 * armScale, seg: 'upper' },
      { center: [s * 0.31, 1.29, -0.008], ra: 0.044 * armScale, rb: 0.044 * armScale, seg: 'upper' },
      { center: [s * 0.38, 1.245, -0.01], ra: 0.038 * armScale, rb: 0.038 * armScale, seg: 'elbow' },
      { center: [s * 0.45, 1.195, -0.002], ra: 0.041 * armScale, rb: 0.039 * armScale, seg: 'forearm' },
      { center: [s * 0.515, 1.148, 0.008], ra: 0.033 * armScale, rb: 0.030 * armScale, seg: 'forearm' },
      { center: [s * 0.57, 1.105, 0.016], ra: 0.025 * armScale, rb: 0.020 * armScale, seg: 'wrist' },
      { center: [s * 0.615, 1.07, 0.02], ra: 0.032 * armScale, rb: 0.015 * armScale, seg: 'hand' },
      { center: [s * 0.665, 1.032, 0.022], ra: 0.026 * armScale, rb: 0.011 * armScale, seg: 'hand' },
      { center: [s * 0.695, 1.01, 0.022], ra: 0.008 * armScale, rb: 0.006 * armScale, seg: 'hand' },
    ];

    return buildLimbTube(
      samples,
      18,
      (_x, _y, _z, cur) => {
        if (cur.seg === 'shoulder') return normalizeWeights([4, shoulderBone, upperBone, 0], [0.25, 0.45, 0.3, 0]);
        if (cur.seg === 'deltoid') return normalizeWeights([shoulderBone, upperBone, 0, 0], [0.3, 0.7, 0, 0]);
        if (cur.seg === 'upper') return normalizeWeights([upperBone, lowerBone, 0, 0], [0.85, 0.15, 0, 0]);
        if (cur.seg === 'elbow') return normalizeWeights([upperBone, lowerBone, 0, 0], [0.5, 0.5, 0, 0]);
        if (cur.seg === 'forearm') return normalizeWeights([lowerBone, handBone, 0, 0], [0.85, 0.15, 0, 0]);
        if (cur.seg === 'wrist') return normalizeWeights([lowerBone, handBone, 0, 0], [0.4, 0.6, 0, 0]);
        return normalizeWeights([handBone, 0, 0, 0], [1, 0, 0, 0]);
      },
      (_x, _y, _z, nx, ny, nz, cur) => {
        const isArm = cur.seg !== 'hand' && cur.seg !== 'wrist';
        return {
          bodyMass: isArm ? [nx * 0.016, ny * 0.016, nz * 0.016] : [0, 0, 0],
          muscularity:
            cur.seg === 'deltoid' || cur.seg === 'upper'
              ? [nx * 0.018, ny * 0.018, nz * 0.018]
              : cur.seg === 'forearm'
                ? [nx * 0.01, ny * 0.01, nz * 0.01]
                : [0, 0, 0],
          shoulderWidth:
            cur.seg === 'shoulder' || cur.seg === 'deltoid'
              ? [s * 0.036, 0, 0]
              : [s * 0.028, 0, 0],
        };
      },
    );
  };

  // 3. Legs + Feet (Left and Right)
  const buildLeg = (side) => {
    const s = side === 'left' ? 1 : -1;
    const upperLegBone = side === 'left' ? 18 : 22;
    const lowerLegBone = side === 'left' ? 19 : 23;
    const footBone = side === 'left' ? 20 : 24;
    const toeBone = side === 'left' ? 21 : 25;
    const legW = isFemale ? 0.94 : 1.0;

    // Upper shorts (garment) + lower bare legs + feet (skin)
    const upperSamples = [
      { center: [s * 0.088, 0.92, -0.004], ra: 0.084 * hipScale, rb: 0.086 * hipScale, seg: 'hip_thigh' },
      { center: [s * 0.095, 0.80, 0.002], ra: 0.078 * legW, rb: 0.080 * legW, seg: 'thigh' },
      { center: [s * 0.097, 0.68, 0.006], ra: 0.068 * legW, rb: 0.070 * legW, seg: 'thigh_end' },
    ];
    const lowerSamples = [
      { center: [s * 0.097, 0.70, 0.006], ra: 0.065 * legW, rb: 0.067 * legW, seg: 'thigh_lower' },
      { center: [s * 0.098, 0.58, 0.008], ra: 0.056 * legW, rb: 0.058 * legW, seg: 'thigh_lower' },
      { center: [s * 0.098, 0.49, 0.010], ra: 0.051 * legW, rb: 0.053 * legW, seg: 'knee' },
      { center: [s * 0.098, 0.38, -0.004], ra: 0.055 * legW, rb: 0.060 * legW, seg: 'calf' },
      { center: [s * 0.098, 0.25, -0.008], ra: 0.044 * legW, rb: 0.048 * legW, seg: 'shin' },
      { center: [s * 0.098, 0.11, -0.012], ra: 0.036 * legW, rb: 0.040 * legW, seg: 'ankle' },
      { center: [s * 0.098, 0.045, 0.025], ra: 0.042 * legW, rb: 0.046 * legW, seg: 'foot' },
      { center: [s * 0.098, 0.025, 0.095], ra: 0.044 * legW, rb: 0.025 * legW, seg: 'toes' },
      { center: [s * 0.098, 0.012, 0.145], ra: 0.026 * legW, rb: 0.012 * legW, seg: 'toes' },
    ];

    const mapper = (_x, _y, _z, cur) => {
      if (cur.seg === 'hip_thigh') return normalizeWeights([1, upperLegBone, 0, 0], [0.4, 0.6, 0, 0]);
      if (cur.seg === 'thigh' || cur.seg === 'thigh_end' || cur.seg === 'thigh_lower') {
        return normalizeWeights([upperLegBone, lowerLegBone, 0, 0], [0.9, 0.1, 0, 0]);
      }
      if (cur.seg === 'knee') return normalizeWeights([upperLegBone, lowerLegBone, 0, 0], [0.5, 0.5, 0, 0]);
      if (cur.seg === 'calf' || cur.seg === 'shin') return normalizeWeights([lowerLegBone, footBone, 0, 0], [0.9, 0.1, 0, 0]);
      if (cur.seg === 'ankle') return normalizeWeights([lowerLegBone, footBone, 0, 0], [0.45, 0.55, 0, 0]);
      if (cur.seg === 'foot') return normalizeWeights([footBone, toeBone, 0, 0], [0.75, 0.25, 0, 0]);
      return normalizeWeights([toeBone, footBone, 0, 0], [0.85, 0.15, 0, 0]);
    };

    const morpher = (_x, _y, _z, nx, ny, nz, cur) => {
      const isLegBody = cur.seg !== 'foot' && cur.seg !== 'toes' && cur.seg !== 'ankle';
      return {
        bodyMass: isLegBody ? [nx * 0.022, 0, nz * 0.022] : [0, 0, 0],
        muscularity:
          cur.seg === 'thigh' || cur.seg === 'thigh_lower' || cur.seg === 'calf'
            ? [nx * 0.018, 0, nz * 0.02]
            : [0, 0, 0],
        hipWidth:
          cur.seg === 'hip_thigh'
            ? [s * 0.026, 0, 0]
            : cur.seg === 'thigh'
              ? [s * 0.012, 0, 0]
              : [0, 0, 0],
      };
    };

    return {
      shorts: buildLimbTube(upperSamples, 20, mapper, morpher),
      lowerSkin: buildLimbTube(lowerSamples, 20, mapper, morpher),
    };
  };

  const leftArm = buildArm('left');
  const rightArm = buildArm('right');
  const leftLeg = buildLeg('left');
  const rightLeg = buildLeg('right');

  return {
    skinPrimitives: [headSkin, leftArm, rightArm, leftLeg.lowerSkin, rightLeg.lowerSkin],
    garmentPrimitives: [torsoGarment, leftLeg.shorts, rightLeg.shorts],
  };
}

function mergePrimitives(list) {
  const morphKeys = ['bodyMass', 'muscularity', 'shoulderWidth', 'chestWidth', 'waistWidth', 'hipWidth'];
  const positions = [];
  const normals = [];
  const uvs = [];
  const joints = [];
  const weights = [];
  const indices = [];
  const morphDeltas = Object.fromEntries(morphKeys.map((k) => [k, []]));

  let vertOffset = 0;
  for (const p of list) {
    positions.push(...p.positions);
    normals.push(...p.normals);
    uvs.push(...p.uvs);
    joints.push(...p.joints);
    weights.push(...p.weights);
    for (const idx of p.indices) indices.push(idx + vertOffset);
    for (const k of morphKeys) morphDeltas[k].push(...p.morphDeltas[k]);
    vertOffset += p.positions.length / 3;
  }

  return { positions, normals, uvs, joints, weights, indices, morphDeltas, morphKeys };
}

function writeGlb(outPath, gender) {
  const { skinPrimitives, garmentPrimitives } = generateBodyData(gender);
  const skinMerged = mergePrimitives(skinPrimitives);
  const garmentMerged = mergePrimitives(garmentPrimitives);
  const worldPositions = computeWorldBonePositions(BONES);

  // Build binary buffer chunks (4-byte aligned)
  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  let byteOffset = 0;

  function appendData(typedArray, target = undefined) {
    const raw = new Uint8Array(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const pad = (4 - (raw.byteLength % 4)) % 4;
    chunks.push(raw);
    if (pad > 0) chunks.push(new Uint8Array(pad));
    const viewIndex = bufferViews.length;
    const view = {
      buffer: 0,
      byteOffset,
      byteLength: raw.byteLength,
    };
    if (target) view.target = target;
    bufferViews.push(view);
    byteOffset += raw.byteLength + pad;
    return viewIndex;
  }

  function addVec3Accessor(arr, minMax = true) {
    const f32 = new Float32Array(arr);
    const viewIdx = appendData(f32, 34962);
    const acc = {
      bufferView: viewIdx,
      componentType: 5126, // FLOAT
      count: f32.length / 3,
      type: 'VEC3',
    };
    if (minMax) {
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < f32.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          if (f32[i + k] < min[k]) min[k] = f32[i + k];
          if (f32[i + k] > max[k]) max[k] = f32[i + k];
        }
      }
      acc.min = min;
      acc.max = max;
    }
    const idx = accessors.length;
    accessors.push(acc);
    return idx;
  }

  function addVec2Accessor(arr) {
    const f32 = new Float32Array(arr);
    const viewIdx = appendData(f32, 34962);
    const idx = accessors.length;
    accessors.push({
      bufferView: viewIdx,
      componentType: 5126,
      count: f32.length / 2,
      type: 'VEC2',
    });
    return idx;
  }

  function addJointsAccessor(arr) {
    const u16 = new Uint16Array(arr);
    const viewIdx = appendData(u16, 34962);
    const idx = accessors.length;
    accessors.push({
      bufferView: viewIdx,
      componentType: 5123, // UNSIGNED_SHORT
      count: u16.length / 4,
      type: 'VEC4',
    });
    return idx;
  }

  function addWeightsAccessor(arr) {
    const f32 = new Float32Array(arr);
    const viewIdx = appendData(f32, 34962);
    const idx = accessors.length;
    accessors.push({
      bufferView: viewIdx,
      componentType: 5126,
      count: f32.length / 4,
      type: 'VEC4',
    });
    return idx;
  }

  function addIndexAccessor(arr) {
    const u32 = new Uint32Array(arr);
    const viewIdx = appendData(u32, 34963);
    const idx = accessors.length;
    accessors.push({
      bufferView: viewIdx,
      componentType: 5125, // UNSIGNED_INT
      count: u32.length,
      type: 'SCALAR',
    });
    return idx;
  }

  function buildPrimitive(merged, materialIdx) {
    const targets = merged.morphKeys.map((k) => ({
      POSITION: addVec3Accessor(merged.morphDeltas[k], true),
    }));
    return {
      attributes: {
        POSITION: addVec3Accessor(merged.positions, true),
        NORMAL: addVec3Accessor(merged.normals, false),
        TEXCOORD_0: addVec2Accessor(merged.uvs),
        JOINTS_0: addJointsAccessor(merged.joints),
        WEIGHTS_0: addWeightsAccessor(merged.weights),
      },
      indices: addIndexAccessor(merged.indices),
      material: materialIdx,
      targets,
    };
  }

  const skinPrim = buildPrimitive(skinMerged, 0);
  const garmentPrim = buildPrimitive(garmentMerged, 1);

  // Inverse Bind Matrices (translation-only rest bones => -worldPos)
  const ibm = new Float32Array(BONES.length * 16);
  for (let i = 0; i < BONES.length; i++) {
    const base = i * 16;
    ibm[base + 0] = 1;
    ibm[base + 5] = 1;
    ibm[base + 10] = 1;
    ibm[base + 15] = 1;
    ibm[base + 12] = -worldPositions[i][0];
    ibm[base + 13] = -worldPositions[i][1];
    ibm[base + 14] = -worldPositions[i][2];
  }
  const ibmView = appendData(ibm);
  const ibmAccessor = accessors.length;
  accessors.push({
    bufferView: ibmView,
    componentType: 5126,
    count: BONES.length,
    type: 'MAT4',
  });

  // Nodes: 0..25 are bones, 26 is SkinnedMesh node, 27 is Armature/Character root
  const nodes = BONES.map((b, idx) => {
    const children = [];
    for (let c = 0; c < BONES.length; c++) {
      if (BONES[c].parent === idx) children.push(c);
    }
    const node = {
      name: b.name,
      translation: b.pos,
    };
    if (children.length > 0) node.children = children;
    return node;
  });

  const meshNodeIdx = nodes.length;
  nodes.push({
    name: `BaseBody_${gender}`,
    mesh: 0,
    skin: 0,
  });

  const rootWrapperIdx = nodes.length;
  nodes.push({
    name: `CharacterDev_${gender}`,
    children: [0, meshNodeIdx],
  });

  const gltfJson = {
    asset: {
      version: '2.0',
      generator: 'CharacterStudio DevAssetGenerator 1.0 (Temporary Development Mesh)',
    },
    scene: 0,
    scenes: [{ name: 'Scene', nodes: [rootWrapperIdx] }],
    nodes,
    skins: [
      {
        name: 'humanoid_v1',
        inverseBindMatrices: ibmAccessor,
        skeleton: 0,
        joints: BONES.map((_, idx) => idx),
      },
    ],
    meshes: [
      {
        name: `BaseBodyMesh_${gender}`,
        primitives: [skinPrim, garmentPrim],
        weights: skinMerged.morphKeys.map(() => 0),
        extras: {
          targetNames: skinMerged.morphKeys,
        },
      },
    ],
    materials: [
      {
        name: 'mat_body_skin',
        pbrMetallicRoughness: {
          baseColorFactor: [0.847, 0.737, 0.671, 1.0],
          metallicFactor: 0.0,
          roughnessFactor: 0.62,
        },
      },
      {
        name: 'mat_garment_base',
        pbrMetallicRoughness: {
          baseColorFactor: [0.16, 0.175, 0.22, 1.0],
          metallicFactor: 0.05,
          roughnessFactor: 0.78,
        },
      },
    ],
    buffers: [{ byteLength: byteOffset }],
    bufferViews,
    accessors,
  };

  const jsonString = JSON.stringify(gltfJson);
  const jsonBytes = Buffer.from(jsonString, 'utf8');
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
  const paddedJsonLen = jsonBytes.length + jsonPad;

  const binBuf = Buffer.concat(chunks.map((c) => Buffer.from(c)));
  const totalLength = 12 + 8 + paddedJsonLen + 8 + binBuf.length;

  const glb = Buffer.alloc(totalLength);
  let offset = 0;

  // GLB Header
  glb.writeUInt32LE(0x46546c67, offset); offset += 4; // magic "glTF"
  glb.writeUInt32LE(2, offset); offset += 4; // version 2
  glb.writeUInt32LE(totalLength, offset); offset += 4;

  // JSON Chunk
  glb.writeUInt32LE(paddedJsonLen, offset); offset += 4;
  glb.writeUInt32LE(0x4e4f534a, offset); offset += 4; // "JSON"
  jsonBytes.copy(glb, offset); offset += jsonBytes.length;
  for (let i = 0; i < jsonPad; i++) {
    glb.writeUInt8(0x20, offset++);
  }

  // BIN Chunk
  glb.writeUInt32LE(binBuf.length, offset); offset += 4;
  glb.writeUInt32LE(0x004e4942, offset); offset += 4; // "BIN\0"
  binBuf.copy(glb, offset);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, glb);
  console.log(`Generated ${outPath} (${(glb.length / 1024).toFixed(1)} KB, ${skinMerged.indices.length / 3 + garmentMerged.indices.length / 3} tris)`);
}

writeGlb(path.join(ROOT_DIR, 'assets/bodies/male/base_male_dev.glb'), 'male');
writeGlb(path.join(ROOT_DIR, 'assets/bodies/female/base_female_dev.glb'), 'female');
