import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const SOURCE_REPO =
  process.env.CHARACTER_LIBRARY_DIR ??
  '/Users/mahipatni/.gemini/antigravity/brain/11fc5118-4308-4e3c-af33-8cf5e79b80bc/scratch/character-library';

async function renderPortraitPng(characterKey, includeShirtPanel = true) {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  const dataUrl = await page.evaluate(
    ({ charKey, withShirtPanel }) => {
      const isFemale = charKey === 'anya';
      const el = document.createElement('canvas');
      el.width = 1024;
      el.height = withShirtPanel ? 2048 : 1024;
      const c = el.getContext('2d');
      c.scale(4, 4);
      c.translate(128, -156);
      const ink = '#241c30';
      const skin = '#ffd1b6';
      c.fillStyle = skin;
      c.fillRect(-128, 156, 256, 256);

      function path2d(d, col = ink, w = 0) {
        const p = new Path2D(d);
        if (w) {
          c.strokeStyle = col;
          c.lineWidth = w;
          c.lineCap = 'round';
          c.stroke(p);
        } else {
          c.fillStyle = col;
          c.fill(p);
        }
        return p;
      }

      function dot(x, y, r, col, ry = r) {
        c.beginPath();
        c.ellipse(x, y, r, ry, 0, 0, Math.PI * 2);
        c.fillStyle = col;
        c.fill();
      }

      if (!isFemale) {
        for (const side of [1, -1]) {
          c.save();
          c.scale(side, 1);
          path2d('M14 224 Q48 204 82 214 Q51 197 14 218Z');
          path2d('M21 247 Q39 224 76 235 L79 242 Q53 227 21 247', '#e9a590');
          c.save();
          c.clip(path2d('M18 249 Q37 229 78 235 Q73 264 42 263 Q24 261 18 249', '#fffaf5'));
          dot(49, 245, 15.8, ink, 18.6);
          dot(49, 245, 14.2, '#b66a20', 17.4);
          dot(49, 251, 12.6, '#ffcd43', 11.3);
          dot(49, 243, 9.3, '#20162c', 12.7);
          path2d('M15 230 L80 222 L80 245 Q51 238 18 252Z', '#20193342');
          dot(42, 240, 3.6, '#fff');
          dot(55, 254, 1.6, '#fff4bf');
          c.restore();
          path2d('M17 250 Q34 229 66 231 L84 228 L77 236 L72 247 L72 237 Q39 231 17 250');
          path2d('M25 258 Q30 261 36 261 M62 259 Q68 256 71 251', '#613939', 1.35);
          path2d('M29 234 Q47 224 66 227', '#a96758', 1.15);
          path2d('M64 267 L67 264 M70 266 L72 263', '#c47768', 1.2);
          c.restore();
        }
        path2d('M0 278 L-6 294 L1 300 L5 295 L0 296Z', '#d98974');
        path2d('M-2 289 L-4 295 L-1 297', '#723f39', 1.45);
        path2d('M-16 331 Q-10 326 0 327 Q11 327 16 331 Q7 330 0 330 Q-9 330 -16 331');
        path2d('M-6 338 Q0 340 6 338', '#c47c6c', 1);
      } else {
        for (const side of [1, -1]) {
          c.save();
          c.scale(side, 1);
          path2d('M16 216 Q49 194 79 214 Q50 201 16 220Z', '#572c37');
          const blush = c.createRadialGradient(66, 274, 1, 66, 274, 27);
          blush.addColorStop(0, '#f9868180');
          blush.addColorStop(1, '#ff909000');
          dot(66, 274, 27, blush, 12);
          c.save();
          c.clip(path2d('M17 250 Q39 211 78 231 Q74 270 43 267 Q23 265 17 250', '#fffafa'));
          dot(49, 244, 19, ink, 23.7);
          dot(49, 244, 17, '#15505c', 22);
          dot(49, 253, 15, '#26b9aa', 12.4);
          dot(49, 257, 11.7, '#75e6ce', 7.2);
          dot(49, 242, 10.3, '#182036', 16);
          path2d('M10 216 L86 213 L82 244 Q44 229 12 253Z', '#20193348');
          dot(41, 236, 4.5, '#fff');
          dot(56, 254, 2.35, '#efffff');
          dot(47, 230, 1.4, '#fff');
          c.restore();
          path2d('M16 251 Q32 214 71 226 L84 221 L79 229 L87 227 L77 235 L72 244 L73 233 Q39 218 16 251');
          path2d('M25 261 Q30 266 39 266 M60 266 Q68 263 73 255', '#713842', 1.2);
          path2d('M29 228 Q47 215 68 221', '#bd6d5c', 1.1);
          path2d('M59 277 L62 273 M65 277 L68 273 M71 277 L74 273', '#cf7468', 1);
          c.restore();
        }
        path2d('M0 284 L-4 294 L1 298 L5 295 L0 296Z', '#d98974');
        path2d('M-2 289 L-4 295 L-1 297', '#723f39', 1.45);
        path2d('M-18 324 Q-3 331 18 324 Q1 336 -18 324');
        path2d('M-6 338 Q0 340 6 338', '#c47c6c', 1);
      }

      if (withShirtPanel) {
        c.resetTransform();
        c.fillStyle = '#ffffff';
        c.fillRect(0, 1024, 1024, 1024);
        c.translate(512, 1024);
        c.scale(16, 16);
        c.translate(0, 154);
        c.scale(1, -1);
        const seam = '#68657d';
        const fold = '#c1c2d7';
        for (const sign of [1, -1]) {
          c.save();
          c.scale(sign, 1);
          path2d('M0 142 L6 150 L9 145 L6 136 L2 140 L4 137Z', fold);
          path2d('M0 142 L6 150 L9 145 L6 139 L2 142Z', '#faf9ff');
          path2d('M0 142 L6 150 L9 145 L6 139 L2 142', seam, 0.19);
          path2d('M14 134 L12.5 128 L14 121 L13.7 129Z', fold);
          path2d('M14 112 L10 109 L5 109 L13 108 L8 108Z', fold);
          path2d('M15 107 L11 105 L6 106 L14 104Z', fold);
          path2d('M14 137 Q13 133 13 125', seam, 0.145);
          c.restore();
        }
        path2d('M5 135 L12 135 L12 128 L8.5 126.5 L5 128Z M5 133.7 L12 133.7', seam, 0.16);
        path2d('M5 128 L8.5 126.5 L12 128 L8.5 125.8Z', fold);
      }

      return el.toDataURL('image/png');
    },
    { charKey: characterKey, withShirtPanel: includeShirtPanel },
  );

  await browser.close();
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

function sculptAnimeGeometry(positions, uvs, isFemale, uvHeightRatio = 1) {
  const stations = [
    [180, 114, 716, 0, 180],
    [206, 111, 716, 0, 206],
    [225, 107, 711, 0, 225],
    [245, 104, 707, 0, 245],
    [265, 104, 706, 5, 264],
    [286, 100.8, 706, 16, 283],
    [298, 97.6, 705, 24, 294],
    [302, 96.2, 705, 23, 297],
    [310, 93.3, 705, 8, 303],
    [316, 91, 706, 1, 308],
    [326, 87, 706, 0, 317],
    [338, 81, 711, 0, 327],
    [343, 76.8, 706, 0, 331],
    [347, 72.6, 708, 0, 334],
    [352, 67.5, 705, 0, 339],
    [358, 62.4, 701, 0, 344],
    [365, 55.3, 703, 0, 350],
    [382, 35.4, 702, 0, 365],
    [390, 24.7, 700, 0, 371],
    [394, 18, 699, 0, 374],
    [400, 9.5, 693, 0, 376.5],
    [403, 0, 681, 0, 377],
  ];
  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const section = (y) => {
    let i = 1;
    while (i < stations.length - 1 && stations[i][0] < y) i++;
    const a = stations[i - 1];
    const b = stations[i];
    const t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])));
    return a.map((v, k) => v + t * (b[k] - v));
  };

  const size = 0.00064;
  const count = 193 * 177;
  for (let i = 0; i < count; i++) {
    const x = positions[i * 3] / size;
    const z = positions[i * 3 + 2] / size;
    const y = 403 - (positions[i * 3 + 1] - 1.51) / size;
    const az = ((uvs[i * 2] * 1569 - 784.5) * Math.PI) / 768;
    const [, w, front, nose, height] = section(y);
    const k = smooth(180, 226, y);
    const face = k * smooth(0, 61, z);
    const cheek = x + (w * Math.sin(az) - x) * face;
    const h = y + k * (height - y) - smooth(305, 374, y) * smooth(137, 52, z) * 9;
    const bulge = Math.exp(-((cheek / (13 + 3 * smooth(278, 302, y))) ** 2));
    const noseFactor = isFemale ? 0.76 : 1.0;
    const profile =
      front -
      561 +
      nose * noseFactor * bulge -
      (0.0044 + 0.002 * smooth(300, 385, y)) * cheek * cheek;
    const d = z + (profile - z) * face * smooth(0, 0.82, Math.cos(az)) * (1 - smooth(388, 403, y));
    const growth = (isFemale ? 0.049 : 0.067) * smooth(160, 222, h) * smooth(0, 50, z);
    const scaledHeight =
      h + (h - 233) * growth - (isFemale ? 10 : 4) * smooth(isFemale ? 317 : 330, 380, h);

    positions[i * 3] = cheek * (1 + growth) * size;
    positions[i * 3 + 1] = 1.51 + (403 - scaledHeight) * size;
    positions[i * 3 + 2] = (d + (d - 110) * growth) * size;

    uvs[i * 2] = (cheek + 128) / 256;
    const rawV = z < 0 ? 0.004 : Math.max(0.004, (h - 156) / 512);
    uvs[i * 2 + 1] = rawV * uvHeightRatio;
  }

  // Male face cut refinement: clean jaw angle & masculine chin silhouette (features untouched)
  if (!isFemale) {
    for (let i = 0; i < count; i++) {
      const x = positions[i * 3];
      const y = positions[i * 3 + 1];
      const z = positions[i * 3 + 2];
      if (y < 1.608 && z > -0.025) {
        const frontW = smooth(-0.025, 0.025, z);
        // Keep clean gonial jaw width around y=1.565, taper cleanly into a crisp chin below y=1.555
        const jawTaper = smooth(1.588, 1.530, y);
        const chinCenter = Math.exp(-((x / 0.028) ** 2));
        const cheekTrim = 1 - 0.042 * jawTaper * frontW * (1 - 0.35 * chinCenter);
        positions[i * 3] = x * cheekTrim;
        positions[i * 3 + 1] = y - 0.003 * smooth(1.560, 1.524, y) * chinCenter * frontW;
      }
    }
  }

  const stride = 193;
  const radius = 12;
  const weights = Array.from({ length: 2 * radius + 1 }, (_, j) =>
    Math.exp(-((j - radius) ** 2) / 40),
  );
  const total = weights.reduce((a, b) => a + b, 0);
  const original = positions.slice(0, count * 3);
  for (let i = radius * stride; i < count - radius * stride; i++) {
    const x = Math.abs(positions[i * 3]) / size;
    const h = 403 - (positions[i * 3 + 1] - 1.51) / size;
    const blend =
      smooth(0, 35, positions[i * 3 + 2] / size) *
      smooth(42, 68, x) *
      smooth(285, 317, h) *
      smooth(361, 337, h);
    if (!blend) continue;
    for (let k = 0; k < 3; k++) {
      const idx = 3 * i + k;
      let sum = 0;
      for (let j = -radius; j <= radius; j++) sum += weights[j + radius] * original[idx + 3 * j * stride];
      positions[idx] += blend * (sum / total - original[idx]);
    }
  }
}

function applyAnimeFaceNormals(positions, normals, headFaceCount, neckDrop = 0) {
  const smoothStep = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let i = 0; i < headFaceCount; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1] + neckDrop;
    const z = positions[i * 3 + 2];
    if (z < 0.005) continue;
    let ax = x * 0.83;
    let ay = (y - 1.603) * 0.42;
    let az = z - 0.006;
    let len = Math.hypot(ax, ay, az) || 1;
    ax /= len;
    ay /= len;
    az /= len;
    ay -= 0.35 * smoothStep(1.625, 1.643, y);
    ay -= 0.14 * smoothStep(1.539, 1.52, y);
    len = Math.hypot(ax, ay, az) || 1;
    normals[i * 3] = ax / len;
    normals[i * 3 + 1] = ay / len;
    normals[i * 3 + 2] = az / len;
  }
}

function applySoftHandNormals(positions, normals, handEntries) {
  for (const { idx, side, centerX, centerY, centerZ } of handEntries) {
    const px = positions[idx * 3] - centerX;
    const py = positions[idx * 3 + 1] - centerY;
    const pz = positions[idx * 3 + 2] - centerZ;
    // Soft radial/planar hand normal prevents harsh dark crease lines between adjacent fingers
    let sx = px * 0.85 + side * 0.018;
    let sy = (py - 0.04) * 0.22;
    let sz = pz * 1.15;
    const sLen = Math.hypot(sx, sy, sz) || 1;
    sx /= sLen;
    sy /= sLen;
    sz /= sLen;
    const nx = normals[idx * 3] * 0.52 + sx * 0.48;
    const ny = normals[idx * 3 + 1] * 0.52 + sy * 0.48;
    const nz = normals[idx * 3 + 2] * 0.52 + sz * 0.48;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    normals[idx * 3] = nx / nLen;
    normals[idx * 3 + 1] = ny / nLen;
    normals[idx * 3 + 2] = nz / nLen;
  }
}

function srgbToLinearHex(hex) {
  const r = ((hex >> 16) & 255) / 255;
  const g = ((hex >> 8) & 255) / 255;
  const b = (hex & 255) / 255;
  const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return [toLin(r), toLin(g), toLin(b)];
}

function readAccessor(g, bin, accessorIdx) {
  const acc = g.accessors[accessorIdx];
  const bv = g.bufferViews[acc.bufferView];
  const compCount = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[acc.type];
  const byteStart = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const len = acc.count * compCount;
  if (acc.componentType === 5126) return new Float32Array(bin.buffer, bin.byteOffset + byteStart, len).slice();
  if (acc.componentType === 5123) return new Uint16Array(bin.buffer, bin.byteOffset + byteStart, len).slice();
  if (acc.componentType === 5125) return new Uint32Array(bin.buffer, bin.byteOffset + byteStart, len).slice();
  throw new Error(`Unsupported componentType ${acc.componentType}`);
}

function computeSmoothNormals(positions, indices) {
  const normals = new Float32Array(positions.length);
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
      normals[vi * 3] += cx;
      normals[vi * 3 + 1] += cy;
      normals[vi * 3 + 2] += cz;
    }
  }
  for (let v = 0; v < normals.length / 3; v++) {
    const len = Math.hypot(normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]);
    if (len < 1e-6) {
      normals[v * 3] = 0;
      normals[v * 3 + 1] = 1;
      normals[v * 3 + 2] = 0;
    } else {
      normals[v * 3] /= len;
      normals[v * 3 + 1] /= len;
      normals[v * 3 + 2] /= len;
    }
  }
  return normals;
}

function buildBodyMorphTargets(positions, joints) {
  const morphKeys = ['bodyMass', 'muscularity', 'shoulderWidth', 'chestWidth', 'waistWidth', 'hipWidth'];
  const vertCount = positions.length / 3;
  const targets = Object.fromEntries(morphKeys.map((k) => [k, new Float32Array(vertCount * 3)]));

  const smoothstep = (edge0, edge1, x) => {
    const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  };
  const gauss = (x, center, width) => Math.exp(-(((x - center) / width) ** 2));

  for (let i = 0; i < vertCount; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const primaryBone = joints[i * 4];

    const isHeadOrNeck = y > 1.415 || primaryBone === 5 || primaryBone === 6;
    const isFoot = y < 0.085 || primaryBone === 14 || primaryBone === 15 || primaryBone === 37 || primaryBone === 38;
    const isHand = (primaryBone >= 19 && primaryBone <= 34) || (primaryBone >= 42 && primaryBone <= 57);
    if (isHeadOrNeck || isFoot || isHand) continue;

    const rXZ = Math.hypot(x, z) || 1;
    const nx = x / rXZ;
    const nz = z / rXZ;

    const wTorso = smoothstep(0.86, 0.96, y) * (1 - smoothstep(1.40, 1.46, y));
    const wHip = gauss(y, 0.93, 0.11);
    const wWaist = gauss(y, 1.09, 0.10);
    const wChest = gauss(y, 1.27, 0.11);
    const wShoulder = smoothstep(1.26, 1.38, y) * (1 - smoothstep(1.43, 1.48, y));
    const wThigh = gauss(y, 0.72, 0.18) * (Math.abs(x) > 0.01 ? 1 : 0);
    const wUpperArm = gauss(y, 1.22, 0.14) * smoothstep(0.13, 0.19, Math.abs(x));

    const massAmp = 0.024 * wTorso + 0.016 * wThigh + 0.012 * wUpperArm;
    targets.bodyMass[i * 3] = nx * massAmp;
    targets.bodyMass[i * 3 + 2] = nz * massAmp * 0.85;

    const muscChest = wChest * (z > 0 ? 0.018 : 0.010);
    const muscLat = wChest * 0.016;
    targets.muscularity[i * 3] = nx * (muscLat + 0.015 * wUpperArm + 0.014 * wThigh);
    targets.muscularity[i * 3 + 2] = nz * (muscChest + 0.012 * wUpperArm + 0.012 * wThigh);

    const shFactor = wShoulder + smoothstep(0.14, 0.20, Math.abs(x)) * smoothstep(0.80, 1.35, y);
    targets.shoulderWidth[i * 3] = Math.sign(x) * Math.min(1, shFactor) * 0.032 * smoothstep(0.03, 0.12, Math.abs(x));

    targets.chestWidth[i * 3] = nx * wChest * 0.028;
    targets.chestWidth[i * 3 + 2] = nz * wChest * 0.018;

    targets.waistWidth[i * 3] = nx * wWaist * 0.030;
    targets.waistWidth[i * 3 + 2] = nz * wWaist * 0.020;

    const hipW = wHip + 0.45 * gauss(y, 0.80, 0.09);
    targets.hipWidth[i * 3] = nx * hipW * 0.030;
    targets.hipWidth[i * 3 + 2] = nz * hipW * 0.018;
  }

  return { morphKeys, targets };
}

function upgradeSkeletonToHumanoidV1(srcNodes) {
  const renameMap = {
    LUpperLeg: 'LeftUpperLeg',
    LLowerLeg: 'LeftLowerLeg',
    LFoot: 'LeftFoot',
    LToes: 'LeftToes',
    RUpperLeg: 'RightUpperLeg',
    RLowerLeg: 'RightLowerLeg',
    RFoot: 'RightFoot',
    RToes: 'RightToes',
    LShoulder: 'LeftShoulder',
    LUpperArm: 'LeftUpperArm',
    LLowerArm: 'LeftLowerArm',
    LHand: 'LeftHand',
    RShoulder: 'RightShoulder',
    RUpperArm: 'RightUpperArm',
    RLowerArm: 'RightLowerArm',
    RHand: 'RightHand',
  };

  const nodes = [];
  for (let i = 0; i < 58; i++) {
    const src = srcNodes[i];
    const cloned = {
      name: renameMap[src.name] ?? src.name,
      translation: src.translation ? [...src.translation] : [0, 0, 0],
    };
    if (src.scale) cloned.scale = [...src.scale];
    if (src.children) cloned.children = [...src.children];
    nodes.push(cloned);
  }

  const chestNode = nodes[3];
  const upperChestIdx = nodes.length; // 58
  const upperChestChildren = [];
  const remainingChestChildren = [];
  for (const c of chestNode.children || []) {
    if (c === 4 || c === 16 || c === 39) upperChestChildren.push(c);
    else remainingChestChildren.push(c);
  }
  chestNode.children = [...remainingChestChildren, upperChestIdx];
  nodes.push({
    name: 'UpperChest',
    translation: [0, 0.08, 0],
    children: upperChestChildren,
  });

  for (const c of upperChestChildren) {
    nodes[c].translation[1] -= 0.08;
  }

  const headNode = nodes[5];
  headNode.children = [...(headNode.children || []), nodes.length, nodes.length + 1, nodes.length + 2];
  nodes.push(
    { name: 'LeftEye', translation: [0.032, 0.075, 0.075] },
    { name: 'RightEye', translation: [-0.032, 0.075, 0.075] },
    { name: 'Jaw', translation: [0, 0.015, 0.03] },
  );

  return { nodes };
}

function packGlbWithHair({
  boneNodes,
  origIbms,
  positions,
  normals,
  uvs,
  rgbaColors,
  joints,
  weights,
  primSpecs,
  morphKeys,
  targets,
  portraitPng,
  materials,
  meshName,
  nodeName,
  hairMeshData = null,
}) {
  const fullIbm = new Float32Array(62 * 16);
  fullIbm.set(origIbms);
  const chestWorldPos = [-origIbms[3 * 16 + 12], -origIbms[3 * 16 + 13], -origIbms[3 * 16 + 14]];
  const headWorldPos = [-origIbms[5 * 16 + 12], -origIbms[5 * 16 + 13], -origIbms[5 * 16 + 14]];
  const extraWorldPositions = [
    [chestWorldPos[0], chestWorldPos[1] + 0.08, chestWorldPos[2]],
    [headWorldPos[0] + 0.032, headWorldPos[1] + 0.075, headWorldPos[2] + 0.075],
    [headWorldPos[0] - 0.032, headWorldPos[1] + 0.075, headWorldPos[2] + 0.075],
    [headWorldPos[0], headWorldPos[1] + 0.015, headWorldPos[2] + 0.03],
  ];
  for (let k = 0; k < 4; k++) {
    const base = (58 + k) * 16;
    fullIbm[base + 0] = 1;
    fullIbm[base + 5] = 1;
    fullIbm[base + 10] = 1;
    fullIbm[base + 15] = 1;
    fullIbm[base + 12] = -extraWorldPositions[k][0];
    fullIbm[base + 13] = -extraWorldPositions[k][1];
    fullIbm[base + 14] = -extraWorldPositions[k][2];
  }

  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  let byteOffset = 0;

  function appendData(typedOrBuf, target = undefined) {
    const raw = Buffer.isBuffer(typedOrBuf)
      ? typedOrBuf
      : Buffer.from(typedOrBuf.buffer, typedOrBuf.byteOffset, typedOrBuf.byteLength);
    const pad = (4 - (raw.length % 4)) % 4;
    chunks.push(raw);
    if (pad > 0) chunks.push(Buffer.alloc(pad));
    const idx = bufferViews.length;
    const bv = { buffer: 0, byteOffset, byteLength: raw.length };
    if (target) bv.target = target;
    bufferViews.push(bv);
    byteOffset += raw.length + pad;
    return idx;
  }

  function addAcc(arr, type, compType, bounds = false) {
    const view = appendData(
      arr,
      type === 'SCALAR' ? 34963 : compType === 5126 && type === 'MAT4' ? undefined : 34962,
    );
    const acc = {
      bufferView: view,
      componentType: compType,
      count: arr.length / ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type]),
      type,
    };
    if (bounds) {
      const n = type === 'VEC3' ? 3 : 1;
      const min = new Array(n).fill(Infinity);
      const max = new Array(n).fill(-Infinity);
      for (let i = 0; i < arr.length; i += n) {
        for (let k = 0; k < n; k++) {
          if (arr[i + k] < min[k]) min[k] = arr[i + k];
          if (arr[i + k] > max[k]) max[k] = arr[i + k];
        }
      }
      acc.min = min;
      acc.max = max;
    }
    const idx = accessors.length;
    accessors.push(acc);
    return idx;
  }

  const posAcc = addAcc(positions, 'VEC3', 5126, true);
  const normAcc = addAcc(normals, 'VEC3', 5126, false);
  const uvAcc = addAcc(uvs, 'VEC2', 5126, false);
  const colAcc = addAcc(rgbaColors, 'VEC4', 5126, false);
  const jntAcc = addAcc(joints, 'VEC4', 5123, false);
  const wgtAcc = addAcc(weights, 'VEC4', 5126, false);

  const sharedAttrs = {
    POSITION: posAcc,
    NORMAL: normAcc,
    TEXCOORD_0: uvAcc,
    COLOR_0: colAcc,
    JOINTS_0: jntAcc,
    WEIGHTS_0: wgtAcc,
  };

  const morphTargets = morphKeys.map((k) => ({
    POSITION: addAcc(targets[k], 'VEC3', 5126, true),
  }));

  const primitives = primSpecs.map((spec) => ({
    attributes: sharedAttrs,
    indices: addAcc(new Uint32Array(spec.indices), 'SCALAR', 5125, false),
    material: spec.materialIdx,
    targets: morphTargets,
  }));

  const ibmAcc = addAcc(fullIbm, 'MAT4', 5126, false);
  const texBufferView = appendData(portraitPng);

  const meshNodeIdx = boneNodes.length;
  boneNodes.push({ name: nodeName, mesh: 0, skin: 0 });

  const meshes = [
    {
      name: meshName,
      primitives,
      weights: morphKeys.map(() => 0),
      extras: { targetNames: morphKeys },
    },
  ];

  if (hairMeshData) {
    const hPosAcc = addAcc(hairMeshData.positions, 'VEC3', 5126, true);
    const hNormAcc = addAcc(hairMeshData.normals, 'VEC3', 5126, false);
    const hUvAcc = addAcc(hairMeshData.uvs, 'VEC2', 5126, false);
    const hColAcc = addAcc(hairMeshData.rgbaColors, 'VEC4', 5126, false);
    const hIdxAcc = addAcc(hairMeshData.indices, 'SCALAR', 5125, false);

    meshes.push({
      name: `${meshName}_Hair`,
      primitives: [
        {
          attributes: {
            POSITION: hPosAcc,
            NORMAL: hNormAcc,
            TEXCOORD_0: hUvAcc,
            COLOR_0: hColAcc,
          },
          indices: hIdxAcc,
          material: hairMeshData.materialIdx,
        },
      ],
    });

    const hairNodeIdx = boneNodes.length;
    boneNodes.push({ name: `${nodeName}_Hair`, mesh: 1 });
    const parentNode = boneNodes[hairMeshData.parentNodeIdx];
    parentNode.children = [...(parentNode.children || []), hairNodeIdx];
  }

  const gltfJson = {
    asset: {
      version: '2.0',
      generator: 'CharacterStudio Importer (Source: Arxana04/character-library, MIT)',
    },
    scene: 0,
    scenes: [{ name: 'Scene', nodes: [0, meshNodeIdx] }],
    nodes: boneNodes,
    skins: [
      {
        name: 'humanoid_v1',
        inverseBindMatrices: ibmAcc,
        skeleton: 0,
        joints: Array.from({ length: 62 }, (_, i) => i),
      },
    ],
    meshes,
    images: [{ bufferView: texBufferView, mimeType: 'image/png' }],
    samplers: [{ minFilter: 9729, magFilter: 9729, wrapS: 33071, wrapT: 33071 }],
    textures: [{ source: 0, sampler: 0 }],
    materials,
    buffers: [{ byteLength: byteOffset }],
    bufferViews,
    accessors,
  };

  const jsonBytes = Buffer.from(JSON.stringify(gltfJson), 'utf8');
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
  const paddedJsonLen = jsonBytes.length + jsonPad;
  const binBuf = Buffer.concat(chunks);
  const totalLen = 12 + 8 + paddedJsonLen + 8 + binBuf.length;

  const out = Buffer.alloc(totalLen);
  let off = 0;
  out.writeUInt32LE(0x46546c67, off); off += 4;
  out.writeUInt32LE(2, off); off += 4;
  out.writeUInt32LE(totalLen, off); off += 4;
  out.writeUInt32LE(paddedJsonLen, off); off += 4;
  out.writeUInt32LE(0x4e4f534a, off); off += 4;
  jsonBytes.copy(out, off); off += jsonBytes.length;
  for (let i = 0; i < jsonPad; i++) out.writeUInt8(0x20, off++);
  out.writeUInt32LE(binBuf.length, off); off += 4;
  out.writeUInt32LE(0x004e4942, off); off += 4;
  binBuf.copy(out, off);

  return out;
}

/**
 * Builds Alex (Male) Body wearing:
 * - Basic White Crew-Neck T-Shirt (short sleeves, no tie, no collar flaps, no belt)
 * - Basic Black Athletic/Casual Shorts
 * - Bare anatomically contoured arms, hands/fingers, lower legs, and feet
 * while preserving 100% of Alex's sculpted anime head, neck, ears, hands, and skeleton.
 */
async function buildMaleBodyWithBasicTshirtAndShorts(outPath) {
  const glbPath = path.join(SOURCE_REPO, 'Alex/exports/InPlace.glb');
  const buf = fs.readFileSync(glbPath);
  const jsonLen = buf.readUInt32LE(12);
  const g = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const bin = buf.subarray(20 + jsonLen + 8);
  const prim = g.meshes[0].primitives[0];

  const srcPos = readAccessor(g, bin, prim.attributes.POSITION);
  const srcUvs = readAccessor(g, bin, prim.attributes.TEXCOORD_0);
  const srcCol = readAccessor(g, bin, prim.attributes.COLOR_0);
  const srcJnt = readAccessor(g, bin, prim.attributes.JOINTS_0);
  const srcWgt = readAccessor(g, bin, prim.attributes.WEIGHTS_0);
  const srcIdx = readAccessor(g, bin, prim.indices);
  const origIbms = readAccessor(g, bin, g.skins[0].inverseBindMatrices);

  // Transform Alex's preserved Head + Ears UVs & positions
  const headFaceCount = 193 * 177; // 34161
  sculptAnimeGeometry(srcPos, srcUvs, false, 2.0); // 1024x1024 face-only atlas (maps [0..0.5] -> [0..1])

  // Shorter, natural anatomical male neck (-5.6 cm drop) matching semi-realistic reference proportions
  const NECK_DROP = 0.056;
  for (let i = 0; i < srcPos.length / 3; i++) {
    if (i < headFaceCount || i >= 50489) {
      // Head & Ears move down cleanly with Head bone (+ Hair follows Head bone)
      srcPos[i * 3 + 1] -= NECK_DROP;
    } else if (i >= 34161 && i <= 34640) {
      // Smoothly compress Neck rings down into trapezius so neck height matches reference proportions
      const y = srcPos[i * 3 + 1];
      const t = Math.min(1, Math.max(0, (y - 1.405) / 0.175));
      srcPos[i * 3 + 1] -= NECK_DROP * t;
      const baseFlare = Math.pow(Math.max(0, 1 - (y - 1.405) / 0.065), 1.8);
      const neckScaleX = 1.04 + 0.10 * baseFlare;
      const neckScaleZ = 1.02 + 0.06 * baseFlare;
      srcPos[i * 3] *= neckScaleX;
      srcPos[i * 3 + 2] *= neckScaleZ;
    }
  }

  // Mesh builder accumulating preserved + new clean outfit/limb geometry
  const P = [];
  const UV = [];
  const C = [];
  const J = [];
  const W = [];
  const skinTris = [];
  const tshirtTris = [];
  const shortsTris = [];

  const ARM_ELBOW_DX = 0.012;
  const ARM_WRIST_DX = 0.011;
  const HAND_WORLD_SHIFT_X = 0.96 * (ARM_ELBOW_DX + ARM_WRIST_DX);
  const ELBOW_WORLD_SHIFT_X = 0.96 * ARM_ELBOW_DX;
  const handNormalEntries = [];

  const oldToNew = new Int32Array(srcPos.length / 3).fill(-1);

  function copyPreservedVertex(oldIdx) {
    if (oldToNew[oldIdx] !== -1) return oldToNew[oldIdx];
    const newIdx = P.length / 3;
    oldToNew[oldIdx] = newIdx;

    let vx = srcPos[oldIdx * 3];
    let vy = srcPos[oldIdx * 3 + 1];
    let vz = srcPos[oldIdx * 3 + 2];
    const isLeftHand = oldIdx >= 43247 && oldIdx <= 44186;
    const isRightHand = oldIdx >= 49549 && oldIdx <= 50488;
    if (isLeftHand || isRightHand) {
      const side = isLeftHand ? 1 : -1;
      vx += side * HAND_WORLD_SHIFT_X;
      // Gently relax finger Z spread below wrist for cleaner Left Side & 3/4 silhouette
      if (vy < 0.80) {
        const taper = Math.min(1, (0.80 - vy) / 0.10);
        vz = vz * (1 - 0.14 * taper) + 0.003 * taper;
      }
      handNormalEntries.push({
        idx: newIdx,
        side,
        centerX: side * (0.189 + HAND_WORLD_SHIFT_X),
        centerY: 0.74,
        centerZ: 0.004,
      });
    }

    P.push(vx, vy, vz);
    const isNeckOrEar = oldIdx >= headFaceCount;
    if (isNeckOrEar && oldIdx < 34641) {
      // Neck: clear soft jaw-to-neck shadow gradient matching studio reference
      UV.push(0.032, 0.05);
      const chinShade = 1 - 0.16 * Math.pow(Math.min(1, Math.max(0, (vy - 1.43) / 0.07)), 1.2);
      const mul = Math.min(1, (0.91 + 0.09 * srcCol[oldIdx * 3]) * chinShade);
      C.push(mul, mul, mul, 1.0);
    } else if (oldIdx < headFaceCount) {
      // Face
      UV.push(srcUvs[oldIdx * 2], srcUvs[oldIdx * 2 + 1]);
      const mul = Math.min(1, 0.52 + 0.48 * srcCol[oldIdx * 3]);
      C.push(mul, mul, mul, 1.0);
    } else if (isLeftHand || isRightHand) {
      // Hands & fingers: clean soft warm anime shading matching reference
      UV.push(0.032, 0.05);
      const knuckleShade = 0.96 + 0.04 * srcCol[oldIdx * 3];
      C.push(knuckleShade, knuckleShade * 0.995, knuckleShade * 0.99, 1.0);
    } else {
      // Ears
      UV.push(0.032, 0.05);
      C.push(1.0, 1.0, 1.0, 1.0);
    }

    J.push(srcJnt[oldIdx * 4], srcJnt[oldIdx * 4 + 1], srcJnt[oldIdx * 4 + 2], srcJnt[oldIdx * 4 + 3]);
    W.push(srcWgt[oldIdx * 4], srcWgt[oldIdx * 4 + 1], srcWgt[oldIdx * 4 + 2], srcWgt[oldIdx * 4 + 3]);
    return newIdx;
  }

  function isPreservedRange(i) {
    return (
      i <= 34640 || // Head + Neck
      (i >= 43247 && i <= 44186) || // Left Hand + Fingers
      (i >= 49549 && i <= 50488) || // Right Hand + Fingers
      i >= 50489 // Ears
    );
  }

  // Copy preserved triangles (Head, Neck, Hands+Fingers, Ears)
  for (let t = 0; t < srcIdx.length; t += 3) {
    const a = srcIdx[t];
    const b = srcIdx[t + 1];
    const c = srcIdx[t + 2];
    if (isPreservedRange(a) && isPreservedRange(b) && isPreservedRange(c)) {
      skinTris.push(copyPreservedVertex(a), copyPreservedVertex(b), copyPreservedVertex(c));
    }
  }

  const pushVert = (x, y, z, colRgb, jArr, wArr, uv = [0.032, 0.05]) => {
    const idx = P.length / 3;
    P.push(x, y, z);
    UV.push(uv[0], uv[1]);
    C.push(colRgb[0], colRgb[1], colRgb[2], 1.0);
    J.push(jArr[0], jArr[1], jArr[2], jArr[3]);
    W.push(wArr[0], wArr[1], wArr[2], wArr[3]);
    return idx;
  };

  const interp = (x, xs, ys) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
    for (let i = 0; i < xs.length - 1; i++) {
      if (x >= xs[i] && x <= xs[i + 1]) {
        const t = (x - xs[i]) / (xs[i + 1] - xs[i]);
        return ys[i] + t * (ys[i + 1] - ys[i]);
      }
    }
    return ys[0];
  };

  const blendBones = (b0, b1, t) => {
    const cl = Math.min(1, Math.max(0, t));
    if (cl <= 0.001) return { j: [b0, 0, 0, 0], w: [1, 0, 0, 0] };
    if (cl >= 0.999) return { j: [b1, 0, 0, 0], w: [1, 0, 0, 0] };
    return { j: [b0, b1, 0, 0], w: [1 - cl, cl, 0, 0] };
  };

  // Loft helper with outward CCW winding
  function addLoft(rows, segs, colFn, boneFn, targetTris, foldAmp = 0) {
    const ringStarts = [];
    for (let r = 0; r < rows.length; r++) {
      const { cx, y, cz, rx, rz, zShift = 0, xShift = 0, yFn } = rows[r];
      const start = P.length / 3;
      ringStarts.push(start);
      for (let s = 0; s < segs; s++) {
        const theta = (2 * Math.PI * s) / segs;
        const cos = Math.cos(theta);
        const sin = Math.sin(theta);
        const h = y * 100 + 2.2 * Math.cos(theta * 2 + y * 12) + 1.4 * Math.sin(theta * 3);
        const q = 1 + foldAmp * (0.014 * Math.sin(1.18 * h) + 0.01 * Math.cos(6 * theta + y * 12));
        const px = cx + rx * q * cos + xShift;
        const pz = cz + rz * q * sin + zShift;
        const py = yFn ? yFn(px, y, pz, cos, sin) : y;
        const { j, w } = boneFn(px, py, pz, r);
        const col = colFn(px, py, pz, r, q);
        pushVert(px, py, pz, col, j, w);
      }
    }

    for (let r = 0; r < rows.length - 1; r++) {
      const a0 = ringStarts[r];
      const b0 = ringStarts[r + 1];
      for (let s = 0; s < segs; s++) {
        const sNext = (s + 1) % segs;
        const a = a0 + s;
        const b = a0 + sNext;
        const c = b0 + s;
        const d = b0 + sNext;
        // Outward winding (+X -> +Z)
        targetTris.push(a, d, b, a, c, d);
      }
    }
  }

  // Bone indices: Hips=1, Spine=2, Chest=3, Neck=4, LUpperLeg=12, LLowerLeg=13, LFoot=14, LToes=15,
  // LShoulder=16, LUpperArm=17, LLowerArm=18, LHand=19, RUpperLeg=35, RLowerLeg=36, RFoot=37, RToes=38,
  // RShoulder=39, RUpperArm=40, RLowerArm=41, RHand=42

  // 0. Skin Neck-to-Shoulder Trapezius Collar Transition (strictly inside crew-neck opening)
  addLoft(
    [
      { cx: 0, y: 1.394, cz: -0.007, rx: 0.064, rz: 0.048 },
      { cx: 0, y: 1.414, cz: -0.008, rx: 0.055, rz: 0.045 },
      { cx: 0, y: 1.434, cz: -0.009, rx: 0.052, rz: 0.045 },
      { cx: 0, y: 1.452, cz: -0.010, rx: 0.051, rz: 0.046 },
      { cx: 0, y: 1.466, cz: -0.010, rx: 0.050, rz: 0.046 },
    ],
    36,
    (_px, py) => {
      const m = py > 1.445 ? 0.985 : 0.975;
      return [m, m, m];
    },
    (_px, py) => blendBones(3, 4, (py - 1.38) / 0.10),
    skinTris,
  );

  // 1. Unified Manifold White Crew-Neck T-Shirt (clear Gaussian cloth folds & sculpted cotton AO)
  const tshirtWhite = srgbToLinearHex(0xe5e8f0);
  const tshirtInner = srgbToLinearHex(0xbcc2cf);
  const smooth01 = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const gFold = (d, w) => Math.exp(-((d / w) ** 2));
  const shadeShirt = (shade) => {
    const s = Math.max(0.56, Math.min(1.06, shade));
    return [tshirtWhite[0] * s, tshirtWhite[1] * s, tshirtWhite[2] * (s * 0.992 + 0.008)];
  };

  const shirtBoneFn = (_px, py) => {
    if (py < 1.07) return blendBones(1, 2, (py - 1.01) / 0.08);
    if (py < 1.24) return blendBones(2, 3, (py - 1.10) / 0.14);
    return blendBones(3, 4, (py - 1.36) / 0.10);
  };

  const pinnedShirtVerts = new Set();
  const SEGS = 64;
  const trunkYs = [
    0.985, 1.005, 1.030, 1.058, 1.088, 1.120, 1.150, 1.182, 1.214, 1.242, 1.268,
  ];
  const trunkRxs = [
    0.130, 0.131, 0.131, 0.130, 0.128, 0.129, 0.133, 0.138, 0.143, 0.147, 0.149,
  ];
  const trunkRzs = [
    0.092, 0.093, 0.093, 0.092, 0.091, 0.091, 0.094, 0.096, 0.098, 0.099, 0.100,
  ];
  const trunkPos = []; // [r][s] = [x,y,z]
  const trunkVert = []; // [r][s] = vertIdx

  for (let r = 0; r < trunkYs.length; r++) {
    const y = trunkYs[r];
    const rx = trunkRxs[r];
    const rz = trunkRzs[r];
    const rowPos = [];
    const rowVert = [];
    for (let s = 0; s < SEGS; s++) {
      const th = (2 * Math.PI * s) / SEGS;
      const cos = Math.cos(th);
      const sin = Math.sin(th);
      const px0 = rx * cos;
      const pz0 = -0.002 + rz * sin;
      const absX = Math.abs(px0);

      // Smooth anatomical cotton drape (no horizontal chest bar; curved armpit & waist folds only)
      let valley = 0;
      if (sin > 0.05) {
        const diag1 = gFold((y - 1.275) + 1.15 * (absX - 0.130), 0.025) * smooth01(1.12, 1.23, y);
        const diag2 = gFold((y - 1.215) + 0.92 * (absX - 0.126), 0.026) * smooth01(1.06, 1.18, y);
        const waistFoldR = gFold(px0 - 0.038 - 0.14 * (1.16 - y), 0.021) * smooth01(0.99, 1.07, y) * (1 - smooth01(1.15, 1.23, y));
        const waistFoldL = gFold(px0 + 0.052 + 0.12 * (1.16 - y), 0.022) * smooth01(0.99, 1.07, y) * (1 - smooth01(1.15, 1.23, y));
        valley = Math.min(1, diag1 * 0.80 + diag2 * 0.65 + waistFoldR * 0.85 + waistFoldL * 0.78);
      } else if (sin < -0.05) {
        const backDiag = gFold((y - 1.275) + 1.05 * (absX - 0.122), 0.026) * smooth01(1.12, 1.24, y);
        const backWaist = gFold(absX - 0.042 + 0.10 * (1.12 - y), 0.024) * smooth01(0.99, 1.06, y) * (1 - smooth01(1.12, 1.20, y));
        valley = Math.min(1, backDiag * 0.80 + backWaist * 0.70);
      }
      const gentleBillow = Math.sin(3 * th - 10 * y) * 0.0012 * smooth01(0.985, 1.05, y) * (1 - smooth01(1.22, 1.268, y));
      const foldOffset = -0.0028 * valley + gentleBillow;

      const px = px0 + cos * foldOffset;
      const pz = pz0 + sin * foldOffset;

      const sideAO = 0.12 * Math.pow(Math.abs(cos), 1.8) * smooth01(1.12, 1.268, y);
      const hemAO = 0.075 * (1 - smooth01(0.985, 1.028, y));
      const backSpineAO = sin < 0 ? 0.08 * Math.exp(-((px / 0.050) ** 2)) * smooth01(1.06, 1.268, y) : 0;
      const foldDark = 0.19 * valley;
      const col = shadeShirt(1.01 - foldDark - sideAO - hemAO - backSpineAO);

      const { j, w } = shirtBoneFn(px, y, pz);
      const vIdx = pushVert(px, y, pz, col, j, w);
      if (r === 0) pinnedShirtVerts.add(vIdx);
      rowPos.push([px, y, pz]);
      rowVert.push(vIdx);
    }
    trunkPos.push(rowPos);
    trunkVert.push(rowVert);
  }

  for (let r = 0; r < trunkYs.length - 1; r++) {
    for (let s = 0; s < SEGS; s++) {
      const sN = (s + 1) % SEGS;
      const a = trunkVert[r][s];
      const b = trunkVert[r][sN];
      const c = trunkVert[r + 1][s];
      const d = trunkVert[r + 1][sN];
      tshirtTris.push(a, d, b, a, c, d);
    }
  }

  // T-shirt bottom hem cap tucking smoothly into shorts waistband
  const bottomCapStart = P.length / 3;
  addLoft(
    [
      { cx: 0, y: 0.985, cz: -0.002, rx: 0.130, rz: 0.092 },
      { cx: 0, y: 0.975, cz: -0.002, rx: 0.122, rz: 0.086 },
    ],
    SEGS,
    () => shadeShirt(0.84),
    () => blendBones(1, 2, 0),
    tshirtTris,
  );
  for (let v = bottomCapStart; v < P.length / 3; v++) pinnedShirtVerts.add(v);

  // Upper Torso Front (s=8..24 -> j=0..16) & Back (s=40..56 -> j=0..16) from low armpit split up to shoulder ridge
  const splitIdx = trunkYs.length - 1;
  const splitPos = trunkPos[splitIdx];
  const splitVert = trunkVert[splitIdx];
  const TOP_U = 10;
  const QCOLS = 17;
  const QLAST = QCOLS - 1;
  const HALF_Q = QLAST / 2;

  function topShoulderTarget(p, isFront) {
    const absP = Math.abs(p);
    const sgnP = p >= 0 ? 1 : -1;
    if (absP >= 0.5) {
      const q = (absP - 0.5) / 0.5;
      const x = sgnP * lerp(0.072, 0.145, q);
      const y = lerp(1.434, 1.406, Math.pow(q, 1.15));
      const z = -0.002;
      return [x, y, z, true];
    }
    const u = absP / 0.5;
    const x = sgnP * 0.072 * Math.sin((u * Math.PI) / 2);
    const cosNeck = Math.cos((u * Math.PI) / 2);
    const y = isFront ? 1.392 + 0.042 * Math.pow(u, 1.65) : 1.426 + 0.008 * Math.pow(u, 1.4);
    const z = -0.005 + (isFront ? 0.062 : -0.058) * Math.pow(cosNeck, 0.70);
    return [x, y, z, false];
  }

  const frontRows = [Array.from({ length: QCOLS }, (_, j) => splitVert[8 + j])];
  const frontPosRows = [Array.from({ length: QCOLS }, (_, j) => splitPos[8 + j])];
  const backRows = [Array.from({ length: QCOLS }, (_, j) => splitVert[40 + j])];
  const backPosRows = [Array.from({ length: QCOLS }, (_, j) => splitPos[40 + j])];
  const sharedRidgeVert = new Map();

  for (let u = 1; u <= TOP_U; u++) {
    const t = u / TOP_U;
    const fRow = [];
    const fPos = [];
    const bRow = [];
    const bPos = [];

    for (let j = 0; j < QCOLS; j++) {
      // Front j=0..16 maps right (+1) -> left (-1)
      const fp = 1 - j / HALF_Q;
      const [ftx, fty, ftz, fShared] = topShoulderTarget(fp, true);
      const fs = splitPos[8 + j];
      const fArmFill =
        Math.abs(fp) > 0.45 ? 0.015 * Math.sin(Math.PI * t) * Math.min(1, (Math.abs(fp) - 0.45) / 0.55) : 0;
      const fChestVol = Math.sin(Math.PI * t) * (1 - fp * fp) * 0.013;
      const fCrest =
        gFold((t - 0.14) - 0.55 * (1 - Math.abs(fp)), 0.16) * smooth01(0.45, 0.95, Math.abs(fp)) * (1 - smooth01(0.55, 0.9, t));
      const fFold = -0.0026 * fCrest;
      const fx = lerp(fs[0], ftx, Math.pow(t, 0.88)) + (fp >= 0 ? fArmFill : -fArmFill);
      const fy = lerp(fs[1], fty, t);
      const fz = lerp(fs[2], ftz, Math.pow(t, 1.15)) + fChestVol + fFold;
      const fPitAO = 0.14 * smooth01(0.55, 1.0, Math.abs(fp)) * (1 - smooth01(0.15, 0.72, t));
      const fSternumAO = 0.070 * Math.exp(-((fp / 0.22) ** 2)) * smooth01(0.15, 0.75, t);
      const fCollarAO = t > 0.75 && Math.abs(fp) < 0.55 ? 0.08 * ((t - 0.75) / 0.25) : 0;
      const fCol = shadeShirt(1.01 - 0.19 * fCrest - fPitAO - fSternumAO - fCollarAO);

      if (u === TOP_U && fShared) {
        const key = Math.round(fp * 100);
        if (!sharedRidgeVert.has(key)) {
          const { j: bj, w: bw } = shirtBoneFn(fx, fy, fz);
          sharedRidgeVert.set(key, { idx: pushVert(fx, fy, fz, fCol, bj, bw), pos: [fx, fy, fz] });
        }
        const entry = sharedRidgeVert.get(key);
        fRow.push(entry.idx);
        fPos.push(entry.pos);
      } else {
        const { j: bj, w: bw } = shirtBoneFn(fx, fy, fz);
        fRow.push(pushVert(fx, fy, fz, fCol, bj, bw));
        fPos.push([fx, fy, fz]);
      }

      // Back j=0..16 maps left (-1) -> right (+1)
      const bp = (j - HALF_Q) / HALF_Q;
      const [btx, bty, btz, bShared] = topShoulderTarget(bp, false);
      const bs = splitPos[40 + j];
      const bArmFill =
        Math.abs(bp) > 0.45 ? 0.015 * Math.sin(Math.PI * t) * Math.min(1, (Math.abs(bp) - 0.45) / 0.55) : 0;
      const bBackVol = Math.sin(Math.PI * t) * (1 - bp * bp) * -0.010;
      const bCrest =
        gFold((t - 0.12) - 0.52 * (1 - Math.abs(bp)), 0.18) * smooth01(0.40, 0.95, Math.abs(bp)) * (1 - smooth01(0.60, 0.95, t));
      const bFold = 0.0024 * bCrest;
      const bx = lerp(bs[0], btx, Math.pow(t, 0.88)) + (bp >= 0 ? bArmFill : -bArmFill);
      const by = lerp(bs[1], bty, t);
      const bz = lerp(bs[2], btz, Math.pow(t, 1.15)) + bBackVol + bFold;
      const bSpineAO = 0.090 * Math.exp(-((bp / 0.25) ** 2)) * Math.sin(Math.PI * t);
      const bPitAO = 0.13 * smooth01(0.55, 1.0, Math.abs(bp)) * (1 - smooth01(0.15, 0.72, t));
      const bCol = shadeShirt(0.99 - 0.18 * bCrest - bSpineAO - bPitAO);

      if (u === TOP_U && bShared) {
        const key = Math.round(bp * 100);
        if (!sharedRidgeVert.has(key)) {
          const { j: bj, w: bw } = shirtBoneFn(bx, by, bz);
          sharedRidgeVert.set(key, { idx: pushVert(bx, by, bz, bCol, bj, bw), pos: [bx, by, bz] });
        }
        const entry = sharedRidgeVert.get(key);
        bRow.push(entry.idx);
        bPos.push(entry.pos);
      } else {
        const { j: bj, w: bw } = shirtBoneFn(bx, by, bz);
        bRow.push(pushVert(bx, by, bz, bCol, bj, bw));
        bPos.push([bx, by, bz]);
      }
    }
    frontRows.push(fRow);
    frontPosRows.push(fPos);
    backRows.push(bRow);
    backPosRows.push(bPos);
  }

  for (let u = 0; u < TOP_U; u++) {
    for (let j = 0; j < QLAST; j++) {
      const fa = frontRows[u][j];
      const fb = frontRows[u][j + 1];
      const fc = frontRows[u + 1][j];
      const fd = frontRows[u + 1][j + 1];
      tshirtTris.push(fa, fd, fb, fa, fc, fd);

      const ba = backRows[u][j];
      const bb = backRows[u][j + 1];
      const bc = backRows[u + 1][j];
      const bd = backRows[u + 1][j + 1];
      tshirtTris.push(ba, bd, bb, ba, bc, bd);
    }
  }

  // Smooth 16-vertex Crew-neck collar rim & inner hem (welded to Front j=4..12 and Back j=4..12)
  const collarLoopVerts = [];
  const collarLoopPos = [];
  for (let j = 4; j <= 12; j++) {
    collarLoopVerts.push(frontRows[TOP_U][j]);
    collarLoopPos.push(frontPosRows[TOP_U][j]);
    pinnedShirtVerts.add(frontRows[TOP_U][j]);
  }
  for (let j = 5; j <= 11; j++) {
    collarLoopVerts.push(backRows[TOP_U][j]);
    collarLoopPos.push(backPosRows[TOP_U][j]);
    pinnedShirtVerts.add(backRows[TOP_U][j]);
  }
  const cN = collarLoopVerts.length;
  const collarRim = [];
  const collarInner = [];
  for (let k = 0; k < cN; k++) {
    const [cx, cy, cz] = collarLoopPos[k];
    const rx = cx * 0.89;
    const rz = -0.002 + (cz + 0.002) * 0.89;
    const ry = cy + 0.003;
    const { j: bj, w: bw } = shirtBoneFn(rx, ry, rz);
    const rv = pushVert(rx, ry, rz, shadeShirt(0.95), bj, bw);
    collarRim.push(rv);
    pinnedShirtVerts.add(rv);

    const ix = cx * 0.80;
    const iz = -0.004 + (cz + 0.002) * 0.80;
    const iy = cy - 0.014;
    const iv = pushVert(ix, iy, iz, tshirtInner, bj, bw);
    collarInner.push(iv);
    pinnedShirtVerts.add(iv);
  }
  for (let k = 0; k < cN; k++) {
    const kN = (k + 1) % cN;
    tshirtTris.push(
      collarLoopVerts[k], collarRim[kN], collarLoopVerts[kN],
      collarLoopVerts[k], collarRim[k], collarRim[kN],
      collarRim[k], collarInner[kN], collarRim[kN],
      collarRim[k], collarInner[k], collarInner[kN],
    );
  }

  // 2. Welded Deltoid Shoulders & Fitted Short Sleeves (tucked armpit saddle, zero triangle tent wing) + Bare Arms
  for (const [side, upperArmBone, lowerArmBone, handBone] of [
    [1, 17, 18, 19],
    [-1, 40, 41, 42],
  ]) {
    const shoulderBone = side === 1 ? 16 : 39;
    const armholeVerts = [];
    const armholePos = [];
    if (side === 1) {
      for (let s = 0; s <= 8; s++) {
        armholeVerts.push(splitVert[s]);
        armholePos.push(splitPos[s]);
      }
      for (let u = 1; u <= TOP_U; u++) {
        armholeVerts.push(frontRows[u][0]);
        armholePos.push(frontPosRows[u][0]);
      }
      for (let u = TOP_U - 1; u >= 1; u--) {
        armholeVerts.push(backRows[u][QLAST]);
        armholePos.push(backPosRows[u][QLAST]);
      }
      for (let s = 56; s <= 63; s++) {
        armholeVerts.push(splitVert[s]);
        armholePos.push(splitPos[s]);
      }
    } else {
      for (let s = 32; s <= 40; s++) {
        armholeVerts.push(splitVert[s]);
        armholePos.push(splitPos[s]);
      }
      for (let u = 1; u <= TOP_U; u++) {
        armholeVerts.push(backRows[u][0]);
        armholePos.push(backPosRows[u][0]);
      }
      for (let u = TOP_U - 1; u >= 1; u--) {
        armholeVerts.push(frontRows[u][QLAST]);
        armholePos.push(frontPosRows[u][QLAST]);
      }
      for (let s = 24; s <= 31; s++) {
        armholeVerts.push(splitVert[s]);
        armholePos.push(splitPos[s]);
      }
    }

    const L = armholeVerts.length; // 36 welded vertices around armhole
    const M = 16;
    const sleeveRings = [armholeVerts];
    const cuffCenterX = side * (0.192 + ELBOW_WORLD_SHIFT_X * 0.25);
    const cuffY = 1.236;
    const cuffCenterZ = -0.002;
    const cuffRx = 0.043;
    const cuffRz = 0.046;

    const sleeveBoneFn = (u) => {
      if (u < 0.28) return blendBones(3, shoulderBone, u / 0.28);
      if (u < 0.65) return blendBones(shoulderBone, upperArmBone, (u - 0.28) / 0.37);
      return blendBones(upperArmBone, lowerArmBone, 0);
    };

    for (let m = 1; m <= M; m++) {
      const u = m / M;
      const ring = [];
      const foldEnv = Math.sin(Math.PI * Math.min(1, u * 0.94));
      const cuffFlare = u > 0.88 ? 0.0010 * ((u - 0.88) / 0.12) : 0;

      for (let k = 0; k < L; k++) {
        const phi = (side === 1 ? Math.PI : 0) - (2 * Math.PI * k) / L;
        const cosP = Math.cos(phi);
        const sinP = Math.sin(phi);
        const [ax, ay, az] = armholePos[k];
        const tx = cuffCenterX + cuffRx * cosP;
        const ty = cuffY;
        const tz = cuffCenterZ + cuffRz * sinP;

        // Tucked underarm drape (drops steeply & hugs chest cleanly — zero horizontal triangle tent)
        // + monotonically convex top shoulder slope
        const outerW = Math.max(0, cosP * side);
        const innerW = Math.max(0, -cosP * side);
        const topW = 0.5 + 0.5 * cosP * side;
        const wx = Math.pow(u, lerp(0.95, 0.72, topW));
        const wy = lerp(Math.pow(u, 0.76), u * (0.28 + 0.72 * u), topW);
        const wz = Math.pow(u, 0.82);

        const deltoidArch = Math.sin(Math.PI * Math.min(1, u * 1.12));
        const deltoidOut = 0.004 * outerW * deltoidArch;

        // Soft diagonal sleeve drape folds + subtle bicep creases
        const angDiff1 = Math.atan2(Math.sin(phi - (side === 1 ? 2.2 : 0.9) - side * 1.1 * u), Math.cos(phi - (side === 1 ? 2.2 : 0.9) - side * 1.1 * u));
        const angDiff2 = Math.atan2(Math.sin(phi - (side === 1 ? -2.1 : -1.0) + side * 0.9 * u), Math.cos(phi - (side === 1 ? -2.1 : -1.0) + side * 0.9 * u));
        const sleeveValley = Math.min(1, gFold(angDiff1, 0.42) * 0.75 + gFold(angDiff2, 0.44) * 0.70);
        const softWave = 0.0012 * Math.sin(3 * phi + side * 4.2 * u);
        const radialDisp = (-0.0024 * sleeveValley + softWave) * foldEnv + cuffFlare;

        const vx = lerp(ax, tx, wx) + cosP * (deltoidOut + radialDisp);
        const vy = lerp(ay, ty, wy);
        const vz = lerp(az, tz, wz) + sinP * radialDisp;

        // Softly shaded underarm cavity & diagonal drape shading (smoothed cleanly across armhole)
        const underArmAO = 0.22 * innerW * (1 - 0.35 * u);
        const foldShade = 0.17 * sleeveValley * foldEnv;
        const cuffAO = u > 0.88 ? 0.06 * ((u - 0.88) / 0.12) : 0;
        const col = shadeShirt(1.00 - foldShade - underArmAO - cuffAO);

        const { j, w } = sleeveBoneFn(u);
        const vIdx = pushVert(vx, vy, vz, col, j, w);
        if (m === M) pinnedShirtVerts.add(vIdx);
        ring.push(vIdx);
      }
      sleeveRings.push(ring);
    }

    // Inner sleeve cuff return rings tucked cleanly up inside sleeve hem
    for (const [ry, rScale, col] of [
      [cuffY + 0.001, 0.95, shadeShirt(0.90)],
      [cuffY + 0.020, 0.78, tshirtInner],
    ]) {
      const ring = [];
      for (let k = 0; k < L; k++) {
        const phi = (side === 1 ? Math.PI : 0) - (2 * Math.PI * k) / L;
        const cosP = Math.cos(phi);
        const sinP = Math.sin(phi);
        const vx = cuffCenterX + cuffRx * rScale * cosP;
        const vz = cuffCenterZ + cuffRz * rScale * sinP;
        const { j, w } = sleeveBoneFn(1.0);
        const iv = pushVert(vx, ry, vz, col, j, w);
        pinnedShirtVerts.add(iv);
        ring.push(iv);
      }
      sleeveRings.push(ring);
    }

    for (let m = 0; m < sleeveRings.length - 1; m++) {
      for (let k = 0; k < L; k++) {
        const kN = (k + 1) % L;
        const a = sleeveRings[m][k];
        const b = sleeveRings[m][kN];
        const c = sleeveRings[m + 1][k];
        const d = sleeveRings[m + 1][kN];
        tshirtTris.push(a, d, b, a, c, d);
      }
    }

    // Bare anatomical arm tapering gracefully into relaxed A-hang & seamless wrist alignment
    const armYs = [0.790, 0.84, 0.90, 0.97, 1.03, 1.08, 1.14, 1.20, 1.265];
    const armRx = [0.017, 0.020, 0.026, 0.032, 0.034, 0.032, 0.034, 0.032, 0.031];
    const armRz = [0.020, 0.023, 0.029, 0.035, 0.037, 0.035, 0.037, 0.035, 0.034];
    const armRows = armYs.map((y, idx) => {
      // Smoothly match LUpperArm (+0) -> LLowerArm (+ELBOW) -> LHand wrist (+HAND)
      const shiftT = Math.min(1, Math.max(0, (1.32 - y) / 0.53));
      const baseShift =
        y < 1.08
          ? lerp(ELBOW_WORLD_SHIFT_X, HAND_WORLD_SHIFT_X, Math.min(1, (1.08 - y) / 0.27))
          : lerp(0, ELBOW_WORLD_SHIFT_X, smooth01(1.32, 1.08, y));
      const wristAlignX = y < 0.90 ? lerp(0.004, 0.000, Math.min(1, (0.90 - y) / 0.11)) : 0.004;
      const cz = y < 0.90 ? lerp(0.0, 0.004, Math.min(1, (0.90 - y) / 0.11)) : 0;
      return {
        cx: side * (0.19 + baseShift * (shiftT > 0 ? 1 : 0)),
        y,
        cz,
        rx: armRx[idx],
        rz: armRz[idx],
        xShift: side * wristAlignX,
      };
    });
    addLoft(
      armRows,
      24,
      (_px, py) => {
        // Soft sleeve-hem contact shadow right under sleeve cuff (y = 1.21..1.265)
        const cuffAO = py > 1.20 ? 1 - 0.065 * smooth01(1.20, 1.255, py) : 1.0;
        return [cuffAO, cuffAO * 0.996, cuffAO * 0.992];
      },
      (_px, py) => {
        if (py < 0.84) return blendBones(handBone, lowerArmBone, (py - 0.80) / 0.04);
        return blendBones(lowerArmBone, upperArmBone, (py - 1.04) / 0.10);
      },
      skinTris,
    );
  }

  // Laplacian blur across interior T-shirt geometry & shading (eliminates armpit triangle creases & hard lines)
  {
    const adj = new Map();
    const addEdge = (u, v) => {
      if (!adj.has(u)) adj.set(u, new Set());
      adj.get(u).add(v);
    };
    for (let t = 0; t < tshirtTris.length; t += 3) {
      const a = tshirtTris[t];
      const b = tshirtTris[t + 1];
      const c = tshirtTris[t + 2];
      addEdge(a, b); addEdge(b, a);
      addEdge(b, c); addEdge(c, b);
      addEdge(c, a); addEdge(a, c);
    }
    const verts = [...adj.keys()].filter((v) => !pinnedShirtVerts.has(v));
    for (let pass = 0; pass < 5; pass++) {
      const nextP = verts.map((v) => {
        const nbs = [...adj.get(v)];
        let sx = 0, sy = 0, sz = 0;
        for (const nb of nbs) { sx += P[nb * 3]; sy += P[nb * 3 + 1]; sz += P[nb * 3 + 2]; }
        const n = nbs.length || 1;
        return [
          P[v * 3] * 0.65 + (sx / n) * 0.35,
          P[v * 3 + 1] * 0.65 + (sy / n) * 0.35,
          P[v * 3 + 2] * 0.65 + (sz / n) * 0.35,
        ];
      });
      for (let i = 0; i < verts.length; i++) {
        const v = verts[i];
        P[v * 3] = nextP[i][0];
        P[v * 3 + 1] = nextP[i][1];
        P[v * 3 + 2] = nextP[i][2];
      }
    }
    for (let pass = 0; pass < 4; pass++) {
      const nextC = verts.map((v) => {
        const nbs = [...adj.get(v)];
        let sr = 0, sg = 0, sb = 0;
        for (const nb of nbs) { sr += C[nb * 4]; sg += C[nb * 4 + 1]; sb += C[nb * 4 + 2]; }
        const n = nbs.length || 1;
        return [
          C[v * 4] * 0.55 + (sr / n) * 0.45,
          C[v * 4 + 1] * 0.55 + (sg / n) * 0.45,
          C[v * 4 + 2] * 0.55 + (sb / n) * 0.45,
        ];
      });
      for (let i = 0; i < verts.length; i++) {
        const v = verts[i];
        C[v * 4] = nextC[i][0];
        C[v * 4 + 1] = nextC[i][1];
        C[v * 4 + 2] = nextC[i][2];
      }
    }
  }

  // 3. Basic Black Shorts (matte charcoal studio fabric matching reference)
  const shortsBlack = srgbToLinearHex(0x21232b);
  const shortsSeam = srgbToLinearHex(0x16181f);
  addLoft(
    [
      { cx: 0, y: 0.865, cz: -0.002, rx: 0.03, rz: 0.03 },
      { cx: 0, y: 0.895, cz: -0.002, rx: 0.138, rz: 0.098 },
      { cx: 0, y: 0.945, cz: -0.003, rx: 0.150, rz: 0.106 },
      { cx: 0, y: 0.995, cz: -0.002, rx: 0.138, rz: 0.098 },
      { cx: 0, y: 1.018, cz: -0.002, rx: 0.137, rz: 0.097 },
      { cx: 0, y: 1.015, cz: -0.002, rx: 0.126, rz: 0.090 },
    ],
    36,
    (_px, py) => (py > 1.00 ? shortsSeam : shortsBlack),
    () => blendBones(1, 2, 0),
    shortsTris,
  );

  // Left & Right Shorts Legs + Bare Legs + Bare Feet
  const legHipDrop = 87 - 44 * 0.95 - 43 * 0.95; // 4.35 cm = 0.0435 m
  for (const [side, upperLegBone, lowerLegBone, footBone, toesBone] of [
    [1, 12, 13, 14, 15],
    [-1, 35, 36, 37, 38],
  ]) {
    const lx = side * 0.08;
    const yLeg = (cm) => (cm + legHipDrop * Math.min(1, Math.max(0, (96 - cm) / 82))) * 0.01;

    // Shorts leg tube (raw cm 68..96)
    const shortLegCms = [68, 70, 75, 81, 88, 94, 96];
    const shortLegR = [0.072, 0.074, 0.077, 0.080, 0.083, 0.082, 0.080];
    const shortLegRows = shortLegCms.map((cm, idx) => ({
      cx: lx,
      y: yLeg(cm),
      cz: 0,
      rx: shortLegR[idx],
      rz: shortLegR[idx] * 1.14,
    }));
    // Inner hem return of shorts
    shortLegRows.unshift({
      cx: lx,
      y: yLeg(69.5),
      cz: 0,
      rx: 0.068,
      rz: 0.076,
    });

    addLoft(
      shortLegRows,
      28,
      (_px, py) => (py < yLeg(69.5) ? shortsSeam : shortsBlack),
      (_px, py) => blendBones(upperLegBone, 1, (py - 0.86) / 0.14),
      shortsTris,
      0.16,
    );

    // Bare leg matching Alex's sleek anime proportions
    const bareCms = [4.5, 8.5, 11, 15, 20, 27, 34, 41, 47, 52, 57, 64, 72];
    const bareR = [0.035, 0.035, 0.036, 0.038, 0.044, 0.049, 0.051, 0.048, 0.047, 0.050, 0.053, 0.060, 0.064];
    const bareRows = bareCms.map((cm, idx) => ({
      cx: lx,
      y: yLeg(cm),
      cz: cm >= 25 && cm <= 42 ? -0.005 : 0,
      rx: bareR[idx],
      rz: bareR[idx] * (cm > 55 ? 1.12 : 1.07),
    }));

    addLoft(
      bareRows,
      26,
      (_px, py) => {
        const thighAO = py > 0.67 ? 1 - 0.055 * smooth01(0.67, 0.725, py) : 1.0;
        return [thighAO, thighAO * 0.996, thighAO * 0.992];
      },
      (_px, py) => {
        if (py < 0.14) return blendBones(footBone, lowerLegBone, (py - 0.09) / 0.05);
        return blendBones(lowerLegBone, upperLegBone, (py - 0.48) / 0.10);
      },
      skinTris,
    );

    // Sculpted bare foot resting cleanly at Alex's canonical floor height (y = 0.0435 m)
    const fy = legHipDrop * 0.01; // 0.0435 m
    addLoft(
      [
        { cx: lx, y: fy + 0.000, cz: 0.062, rx: 0.022, rz: 0.048 },
        { cx: lx, y: fy + 0.005, cz: 0.065, rx: 0.042, rz: 0.108 },
        { cx: lx, y: fy + 0.018, cz: 0.063, rx: 0.044, rz: 0.110 },
        { cx: lx, y: fy + 0.032, cz: 0.048, rx: 0.041, rz: 0.090 },
        { cx: lx, y: fy + 0.046, cz: 0.022, rx: 0.038, rz: 0.060 },
        { cx: lx, y: fy + 0.065, cz: 0.004, rx: 0.036, rz: 0.042 },
      ],
      22,
      () => [1, 1, 1],
      (_px, _py, pz) => blendBones(footBone, toesBone, (pz - 0.095) / 0.05),
      skinTris,
    );
  }

  const finalPos = new Float32Array(P);
  const finalUv = new Float32Array(UV);
  const finalCol = new Float32Array(C);
  const finalJnt = new Uint16Array(J);
  const finalWgt = new Float32Array(W);

  const allTris = [...skinTris, ...tshirtTris, ...shortsTris];
  const finalNorm = computeSmoothNormals(finalPos, allTris);
  applyAnimeFaceNormals(finalPos, finalNorm, headFaceCount, NECK_DROP);
  applySoftHandNormals(finalPos, finalNorm, handNormalEntries);

  const { morphKeys, targets } = buildBodyMorphTargets(finalPos, finalJnt);
  const portraitPng = await renderPortraitPng('Alex', false); // 1024x1024 crisp anime face
  const { nodes: boneNodes } = upgradeSkeletonToHumanoidV1(g.nodes);

  // Adjust Head bone & IBM to match NECK_DROP
  boneNodes[5].translation[1] -= NECK_DROP;
  origIbms[5 * 16 + 13] += NECK_DROP;

  // Adjust Elbow & Hand bones + IBMs for relaxed A-stance arm clearance matching reference
  boneNodes[18].translation[0] += ARM_ELBOW_DX;
  boneNodes[19].translation[0] += ARM_WRIST_DX;
  origIbms[18 * 16 + 12] -= ELBOW_WORLD_SHIFT_X;
  for (let j = 19; j <= 34; j++) origIbms[j * 16 + 12] -= HAND_WORLD_SHIFT_X;

  boneNodes[41].translation[0] -= ARM_ELBOW_DX;
  boneNodes[42].translation[0] -= ARM_WRIST_DX;
  origIbms[41 * 16 + 12] += ELBOW_WORLD_SHIFT_X;
  for (let j = 42; j <= 57; j++) origIbms[j * 16 + 12] += HAND_WORLD_SHIFT_X;

  // Load Alex's Hair0.glb from character-library and attach directly under Head (node 5)
  const hairPath = path.join(SOURCE_REPO, 'Alex/character/hair/Hair0.glb');
  const hairBuf = fs.readFileSync(hairPath);
  const hairJsonLen = hairBuf.readUInt32LE(12);
  const hg = JSON.parse(hairBuf.subarray(20, 20 + hairJsonLen).toString('utf8'));
  const hbin = hairBuf.subarray(20 + hairJsonLen + 8);
  const hPrim = hg.meshes[0].primitives[0];
  const hPos = readAccessor(hg, hbin, hPrim.attributes.POSITION);
  const hNorm = readAccessor(hg, hbin, hPrim.attributes.NORMAL);
  const hUv = readAccessor(hg, hbin, hPrim.attributes.TEXCOORD_0);
  const hSrcCol = readAccessor(hg, hbin, hPrim.attributes.COLOR_0);
  const hIdx = readAccessor(hg, hbin, hPrim.indices);

  // Convert Hair0 COLOR_0 (stride 3 or 4) to Alex's cel.js deep violet hair palette
  const hVertCount = hPos.length / 3;
  const hColStride = hSrcCol.length / hVertCount;
  const hRgba = new Float32Array(hVertCount * 4);
  for (let i = 0; i < hVertCount; i++) {
    const r = hSrcCol[i * hColStride];
    const hex = r < 0.61 ? 0x301c42 : r < 0.8 ? 0x3e2556 : 0x472b5d;
    const base = srgbToLinearHex(hex);
    const u = hUv[i * 2];
    const v = hUv[i * 2 + 1];
    const mul =
      0.81 +
      0.32 * Math.pow(Math.sin(u * Math.PI), 2) +
      0.1 * Math.cos(u * 15 + v * 2);
    hRgba[i * 4] = Math.min(1, base[0] * mul);
    hRgba[i * 4 + 1] = Math.min(1, base[1] * mul);
    hRgba[i * 4 + 2] = Math.min(1, base[2] * mul);
    hRgba[i * 4 + 3] = 1.0;
  }

  const glbBuffer = packGlbWithHair({
    boneNodes,
    origIbms,
    positions: finalPos,
    normals: finalNorm,
    uvs: finalUv,
    rgbaColors: finalCol,
    joints: finalJnt,
    weights: finalWgt,
    primSpecs: [
      { indices: skinTris, materialIdx: 0 },
      { indices: tshirtTris, materialIdx: 1 },
      { indices: shortsTris, materialIdx: 2 },
    ],
    morphKeys,
    targets,
    portraitPng,
    materials: [
      {
        name: 'mat_body_skin',
        doubleSided: true,
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          baseColorFactor: [1, 1, 1, 1],
          roughnessFactor: 0.80,
          metallicFactor: 0.0,
        },
      },
      {
        name: 'mat_outfit_tshirt',
        doubleSided: true,
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          roughnessFactor: 0.90,
          metallicFactor: 0.0,
        },
      },
      {
        name: 'mat_outfit_shorts',
        doubleSided: true,
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          roughnessFactor: 0.88,
          metallicFactor: 0.0,
        },
      },
      {
        name: 'mat_hair_alex',
        doubleSided: true,
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          roughnessFactor: 0.62,
          metallicFactor: 0.05,
        },
      },
    ],
    meshName: 'AlexBodyMesh',
    nodeName: 'AlexBody',
    hairMeshData: {
      positions: hPos,
      normals: hNorm,
      uvs: hUv,
      rgbaColors: hRgba,
      indices: new Uint32Array(hIdx),
      materialIdx: 3,
      parentNodeIdx: 5, // Head bone
    },
  });

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, glbBuffer);
  console.log(
    `Built Male Body (White T-Shirt + Black Shorts) -> ${outPath} ` +
      `(${(glbBuffer.length / 1024 / 1024).toFixed(2)} MB, ` +
      `${skinTris.length / 3} skin + ${tshirtTris.length / 3} tshirt + ${shortsTris.length / 3} shorts tris, 62 bones, 6 morphs)`,
  );
}

/**
 * Builds Anya (Female) Body from Arxana04/character-library.
 */
async function buildFemaleBody(outPath) {
  const glbPath = path.join(SOURCE_REPO, 'anya/exports/InPlace.glb');
  const buf = fs.readFileSync(glbPath);
  const jsonLen = buf.readUInt32LE(12);
  const g = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const bin = buf.subarray(20 + jsonLen + 8);

  const prim = g.meshes[0].primitives[0];
  const positions = readAccessor(g, bin, prim.attributes.POSITION);
  const uvs = readAccessor(g, bin, prim.attributes.TEXCOORD_0);
  const colors = readAccessor(g, bin, prim.attributes.COLOR_0);
  const joints = readAccessor(g, bin, prim.attributes.JOINTS_0);
  const weights = readAccessor(g, bin, prim.attributes.WEIGHTS_0);
  const indices = readAccessor(g, bin, prim.indices);
  const origIbms = readAccessor(g, bin, g.skins[0].inverseBindMatrices);

  const vertCount = positions.length / 3;
  const rgbaColors = new Float32Array(vertCount * 4);
  const isSkinVertex = new Uint8Array(vertCount);
  const headFaceCount = 193 * 177;

  for (let i = 0; i < vertCount; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const r = colors[i * 3];
    const gr = colors[i * 3 + 1];
    const b = colors[i * 3 + 2];
    const skinIdx0 = joints[i * 4];

    const isFaceUv = uvs[i * 2 + 1] < 0.99;
    if (i >= headFaceCount) {
      uvs[i * 2] = 0.032;
      uvs[i * 2 + 1] = 0.05;
    }

    let rgb = [1, 1, 1];
    if (isFaceUv) {
      const mul = Math.min(1, 0.30 + 0.70 * r);
      rgb = [mul, mul, mul];
      isSkinVertex[i] = 1;
    } else if (r > b * 1.23 && gr > 0.14 && b > 0.135 && b < 0.43) {
      rgb = [1, 1, 1];
      isSkinVertex[i] = 1;
    } else {
      uvs[i * 2] = 0.95;
      uvs[i * 2 + 1] = 0.98;
      rgb = [r, gr, b];
      if (r > 0.68 && b > 0.74) {
        rgb = srgbToLinearHex(0xf9f8ff);
        if (skinIdx0 <= 3 && y >= 1.029) {
          uvs[i * 2] = z >= -0.001 ? 0.5 + x / 0.64 : 0.5 + x / 0.45;
          uvs[i * 2 + 1] = z >= -0.001 ? 0.5 + (1.54 - y) / 1.28 : 0.97;
        }
      }
    }

    rgbaColors[i * 4] = rgb[0];
    rgbaColors[i * 4 + 1] = rgb[1];
    rgbaColors[i * 4 + 2] = rgb[2];
    rgbaColors[i * 4 + 3] = 1.0;
  }

  sculptAnimeGeometry(positions, uvs, true, 0.5);
  const normals = computeSmoothNormals(positions, indices);
  applyAnimeFaceNormals(positions, normals, headFaceCount);

  const skinIndices = [];
  const outfitIndices = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    if (isSkinVertex[a] && isSkinVertex[b] && isSkinVertex[c]) skinIndices.push(a, b, c);
    else outfitIndices.push(a, b, c);
  }

  const { morphKeys, targets } = buildBodyMorphTargets(positions, joints);
  const portraitPng = await renderPortraitPng('anya', true);
  const { nodes: boneNodes } = upgradeSkeletonToHumanoidV1(g.nodes);

  const glbBuffer = packGlbWithHair({
    boneNodes,
    origIbms,
    positions,
    normals,
    uvs,
    rgbaColors,
    joints,
    weights,
    primSpecs: [
      { indices: skinIndices, materialIdx: 0 },
      { indices: outfitIndices, materialIdx: 1 },
    ],
    morphKeys,
    targets,
    portraitPng,
    materials: [
      {
        name: 'mat_body_skin',
        doubleSided: true,
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          baseColorFactor: [1, 1, 1, 1],
          roughnessFactor: 0.82,
          metallicFactor: 0.0,
        },
      },
      {
        name: 'mat_outfit_base',
        doubleSided: true,
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          baseColorFactor: [1, 1, 1, 1],
          roughnessFactor: 0.88,
          metallicFactor: 0.0,
        },
      },
    ],
    meshName: 'AnyaBodyMesh',
    nodeName: 'AnyaBody',
  });

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, glbBuffer);
  console.log(
    `Converted anya -> ${outPath} (${(glbBuffer.length / 1024 / 1024).toFixed(2)} MB, ` +
      `${skinIndices.length / 3} skin tris + ${outfitIndices.length / 3} outfit tris, 62 bones, 6 morphs)`,
  );
}

await buildMaleBodyWithBasicTshirtAndShorts(path.join(ROOT_DIR, 'assets/bodies/male/alex_body.glb'));
await buildFemaleBody(path.join(ROOT_DIR, 'assets/bodies/female/anya_body.glb'));
