import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import * as T from 'three';
import { headFrame, evaluateHead, headSafety } from '@character-studio/character-assembler';
import { emptyHead, type CharacterConfig } from '@character-studio/shared-types';

// Orthographic bind-space depth pass, independent of the live camera, textures and expressions.
const size = 176,
  angles = [
    [0, 0],
    [-45, 0],
    [-90, 0],
    [90, 0],
    [135, 0],
    [180, 0],
    [0, 27],
    [0, -27],
  ];
const width = size * angles.length;
const samples = ['Original', '25', '50', '75', '100', 'Sliders', 'Grab', 'Reset'];
function uint(n: number) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(type: string, data: Buffer) {
  const content = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([uint(data.length), content, uint(crc32(content))]);
}
function png(rows: Buffer) {
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', Buffer.concat([uint(width), uint(size * samples.length), Buffer.from([8, 0, 0, 0, 0])])),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
function draw(points: Float32Array, idx: ArrayLike<number>, image: Buffer, row: number, col: number) {
  const [yaw, pitch] = angles[col]!;
  const q = new T.Quaternion().setFromEuler(new T.Euler((pitch! * Math.PI) / 180, (yaw! * Math.PI) / 180, 0));
  const v = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    normal = new T.Vector3();
  const depth = new Float32Array(size * size).fill(-Infinity);
  const rotated = new Float32Array(points.length);
  for (let i = 0; i < points.length; i += 3) {
    v.fromArray(points, i)
      .applyQuaternion(q)
      .multiplyScalar(size * 0.78);
    v.x += size / 2;
    v.y = size / 2 - v.y;
    v.toArray(rotated, i);
  }
  for (let i = 0; i < idx.length; i += 3) {
    a.fromArray(rotated, idx[i]! * 3);
    b.fromArray(rotated, idx[i + 1]! * 3);
    c.fromArray(rotated, idx[i + 2]! * 3);
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))),
      x1 = Math.min(size - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))),
      y1 = Math.min(size - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    b.sub(a);
    c.sub(a);
    normal.crossVectors(b, c);
    const d = normal.z;
    if (Math.abs(d) < 1e-6) continue;
    normal.normalize().multiplyScalar(Math.sign(d));
    const color = Math.round(71 + 167 * Math.max(0, -0.28 * normal.x - 0.48 * normal.y + 0.82 * normal.z));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const u = ((x - a.x) * c.y - (y - a.y) * c.x) / d,
          w = ((y - a.y) * b.x - (x - a.x) * b.y) / d;
        if (u < 0 || w < 0 || u + w > 1) continue;
        const z = a.z + u * b.z + w * c.z;
        if (z <= depth[y * size + x]!) continue;
        depth[y * size + x] = z;
        image[(row * size + y) * (width + 1) + 1 + col * size + x] = color;
      }
  }
}
const anchors: Record<string, number[]> = {
  crown: [0, 1, 0],
  skullBack: [0, 0.6, -0.41],
  forehead: [0, 0.64, 0.43],
  hairline: [0, 0.72, 0.39],
  chin: [0, 0, 0.39],
  chinFront: [0, 0.055, 0.42],
  lowerJaw: [0, 0.1, 0.41],
  noseBridge: [0, 0.38, 0.42],
  noseTip: [0, 0.29, 0.49],
  noseBase: [0, 0.235, 0.44],
  mouth: [0, 0.15, 0.42],
  upperLip: [0, 0.165, 0.42],
  lowerLip: [0, 0.135, 0.42],
  neckFront: [0, -0.05, 0.13],
  neckBack: [0, -0.05, -0.14],
  neckBoundary: [0, 0, 0.15],
  headPivot: [0, 0.05, 0],
};
for (const [key, [x, y, z]] of Object.entries({
  skull: [0.4, 0.64, 0],
  temple: [0.33, 0.55, 0.2],
  jawHinge: [0.34, 0.28, 0],
  jawCorner: [0.29, 0.18, 0.15],
  cheekbone: [0.31, 0.37, 0.23],
  cheek: [0.24, 0.31, 0.32],
  lowerCheek: [0.23, 0.235, 0.32],
  eye: [0.16, 0.44, 0.4],
  innerEye: [0.075, 0.44, 0.41],
  outerEye: [0.24, 0.44, 0.34],
  upperLid: [0.16, 0.49, 0.395],
  lowerLid: [0.16, 0.39, 0.395],
  eyeSocket: [0.16, 0.44, 0.32],
  noseBoundary: [0.045, 0.275, 0.435],
  mouthCorner: [0.083, 0.15, 0.398],
  earRoot: [0.38, 0.36, 0],
  earTop: [0.42, 0.46, 0],
  earBottom: [0.4, 0.27, 0],
  neck: [0.13, -0.05, 0],
})) {
  anchors['left_' + key] = [x!, y!, z!];
  anchors['right_' + key] = [-x!, y!, z!];
}
export function evidence(dir: string, name: string, root: T.Object3D, face: T.Mesh, config: CharacterConfig) {
  const { base, span } = headFrame(config.body.assetId);
  const image = Buffer.alloc((width + 1) * size * samples.length, 25);
  for (let j = 0; j < size * samples.length; j++) image[j * (width + 1)] = 0;
  const states = [],
    guide: Record<string, unknown> = {};
  const index = face.geometry.index!.array;
  const hash = createHash('sha256').update('head_v1').update(index);
  for (const [i, stage] of samples.entries()) {
    const h = emptyHead();
    h.cut = 'Alex';
    h.strength = i <= 4 ? i * 0.25 : 0.75;
    if (i === 5 || i === 6) h.parameters = { jawWidth: 0.4, chinLength: 0.3 };
    if (i === 6) h.strokes = [{ point: [0.24, 0.16, 0.3], radius: 0.18, delta: [0.7, 0, 0], mirror: true }];
    evaluateHead(root, { ...config, head: i === 7 ? undefined : h });
    const pos = face.geometry.getAttribute('position');
    const points = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) {
      points[k * 3] = pos.getX(k) / span;
      points[k * 3 + 1] = (pos.getY(k) - base) / span - 0.5;
      points[k * 3 + 2] = pos.getZ(k) / span;
    }
    if (i === 0) {
      const v = new T.Vector3();
      for (const [id, target] of Object.entries(anchors)) {
        const t = new T.Vector3().fromArray(target);
        t.y -= 0.5;
        let best = Infinity,
          vertex = -1;
        for (let k = 0; k < pos.count; k++) {
          const d = v.fromArray(points, 3 * k).distanceToSquared(t);
          if (d < best) {
            best = d;
            vertex = k;
          }
        }
        v.fromArray(points, vertex * 3);
        v.y += 0.5;
        guide[id] = {
          vertex,
          normalized: v.toArray(),
          distanceMm: Math.sqrt(best) * span * 1000,
          confidence: best > 0.003 ? 'low' : 'estimated',
        };
      }
    }
    hash.update(points);
    states.push({ stage, applied: headSafety.get(root) ?? 1 });
    for (let col = 0; col < angles.length; col++) draw(points, index, image, i, col);
  }
  const key = hash.digest('hex');
  const report = {
    version: 'head_v1',
    asset: config.body.assetId,
    revision: config.body.assetVersion,
    key,
    angles,
    states,
    guide,
  };
  for (const [ext, data] of [
    ['json', Buffer.from(JSON.stringify(report, null, 2))],
    ['png', png(image)],
  ] as const) {
    const path = dir + '/' + name + '.' + ext;
    if (!fs.existsSync(path) || !fs.readFileSync(path).equals(data)) fs.writeFileSync(path, data);
  }
}
