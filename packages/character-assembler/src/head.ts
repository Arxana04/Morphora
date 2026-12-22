import { bindFace } from './facialBinding.js';
import * as T from 'three';
import type { HeadSelection } from '@character-studio/shared-types';
import packs from './heads.json' with { type: 'json' };

function bytes(value: string) {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0)).buffer;
}
function own(mesh: T.Mesh, owned: T.BufferGeometry[]) {
  const g = mesh.geometry.clone();
  owned.push(g);
  mesh.geometry = g;
  return g;
}
/** Head vertices, eye level and neck ring shared by the head tools. */
export function headBinding(id: string) {
  return Object.hasOwn(packs, id) ? packs[id as keyof typeof packs] : undefined;
}
const gaussian = (a: number, b: number) => Math.exp(-a * a - b * b);
function sculpt(
  p: T.Vector3,
  eye: number,
  s: Record<string, number>,
  amount: number,
) {
  const value = (key: string) => s[key] ?? 0;
  const x = p.x,
    y = p.y - eye,
    z = p.z,
    a = Math.abs(x),
    side = Math.tanh(x / 0.018),
    front = T.MathUtils.smoothstep(z, 0.015, 0.075);
  const region = (u: number, v: number, w: number, h: number) =>
    gaussian((a - u) / w, (y - v) / h);
  const jaw = region(0.055, -0.063, 0.045, 0.035),
    chin = region(0, -0.093, 0.038, 0.032) * front,
    cheek = region(0.05, -0.03, 0.033, 0.026) * front;
  const socket = region(0.034, 0, 0.026, 0.019) * front,
    brow = region(0.036, 0.022, 0.032, 0.014) * front;
  const nose = region(0, -0.035, 0.016, 0.024) * front,
    lips = region(0, -0.061, 0.028, 0.014) * front,
    ears = region(0.087, -0.022, 0.017, 0.036) * (1 - front);
  const temple = region(0.075, 0.024, 0.028, 0.045),
    forehead = region(0, 0.06, 0.08, 0.042) * front;
  const dx =
    side *
    (4 * value('width') +
      4 * temple * value('templeWidth') +
      jaw *
        (5 * value('jawWidth') +
          3 * value('jawCurve') * Math.cos(80 * (y + 0.063))) +
      chin *
        (4 * value('chinWidth') +
          3 * value('chinRoundness') -
          3 * value('chinSharpness')) +
      4 * cheek * value('cheekVolume') +
      socket *
        (3 * value('eyeSpacing') + 150 * (a - 0.034) * value('eyeSize')) +
      nose * a * 180 * value('noseWidth') +
      lips * a * 140 * value('mouthWidth') +
      ears * (a - 0.08) * 170 * value('earSize'));
  const dy =
    40 * y * value('height') +
    4 * forehead * value('foreheadHeight') +
    4 * jaw * value('jawAngle') -
    4 * chin * value('chinHeight') +
    4 * cheek * value('cheekHeight') +
    socket *
      (140 * y * (value('eyeSize') + value('lidHeight')) +
        140 * (a - 0.034) * value('eyeTilt')) +
    3 * brow * value('browHeight') +
    3 * nose * value('noseHeight') +
    lips * 170 * (y + 0.061) * value('lipFullness') +
    ears * (y + 0.022) * 165 * value('earSize');
  const dz =
    43 * z * value('depth') +
    4 * forehead * value('foreheadCurve') -
    4 * region(0, 0.055, 0.08, 0.06) * (1 - front) * value('skullCurve') +
    3 * jaw * value('jawDepth') +
    4 * chin * value('chinProjection') +
    3 * socket * value('eyeDepth') +
    4 * nose * value('noseDepth') +
    2 * cheek * value('cheekVolume');
  return p.addScaledVector(new T.Vector3(dx, dy, dz), 0.001 * amount);
}
export function replaceHead(
  scene: T.Object3D,
  id: string,
  selection: HeadSelection,
  owned: T.BufferGeometry[],
) {
  const pack = packs[id as keyof typeof packs];
  if (!pack || selection.assetVersion !== '1.0.0')
    throw Error('Unsupported head binding');
  let skin: T.SkinnedMesh | undefined;
  scene.traverse((o) => {
    if (
      o instanceof T.SkinnedMesh &&
      o.geometry.attributes.position?.count === pack.count
    )
      skin = o;
  });
  if (!skin || skin.geometry.index?.count !== pack.indexCount)
    throw Error('Head topology mismatch');
  const g = own(skin, owned),
    pos = g.getAttribute('position'),
    index = g.index!;
  const base = new Float32Array(bytes(pack.shapes.original)),
    points = new Float32Array(bytes(pack.shapes[selection.assetId])),
    fade = new Float32Array(bytes(pack.fade)),
    local = new Uint16Array(bytes(pack.indices));
  // Assemble in the original triangle slots. Visibility masks address triangle numbers.
  // Local vertices reference the immutable UV, normal, skin and corrective streams.
  const indices = new Uint32Array(index.array);
  pack.triangles.forEach((face, i) => {
    for (let j = 0; j < 3; j++) {
      const v = pack.vertices[local[3 * i + j]!]!;
      if (index.getX(face * 3 + j) !== v)
        throw Error('Incompatible head binding');
      indices[face * 3 + j] = v;
    }
  });
  g.setIndex(Array.from(indices));
  const samples: { from: T.Vector3; delta: T.Vector3 }[] = [];
  pack.vertices.forEach((v, i) => {
    const from = new T.Vector3().fromBufferAttribute(pos, v);
    if (from.distanceTo(new T.Vector3().fromArray(base, i * 3)) > 1e-6)
      throw Error('Incompatible body revision');
    const to = sculpt(
      new T.Vector3().fromArray(points, i * 3),
      pack.eye,
      selection.sculpt,
      fade[i]!,
    );
    pos.setXYZ(v, to.x, to.y, to.z);
    if (i % 5 === 0 && from.y > pack.eye - 0.045)
      samples.push({ from, delta: to.sub(from) });
  });
  g.userData.headVertices = pack.vertices;
  g.computeBoundingSphere();
  g.computeBoundingBox();
  skin.userData.head = {
    ...selection,
    landmarks: bindFace(skin, pack.vertices, base, fade, pack.eye),
    source: pack.revision,
    boundary: pack.boundary,
  };
  // Smoothly transfer bind-space displacement to roots, bangs and side locks.
  function shift(p: T.Vector3) {
    const delta = new T.Vector3();
    let sum = 0;
    for (const sample of samples) {
      const weight = 1 / (0.0003 + p.distanceToSquared(sample.from)) ** 3;
      delta.addScaledVector(sample.delta, weight);
      sum += weight;
    }
    return delta.multiplyScalar(
      T.MathUtils.smoothstep(p.y, pack.pivot - 0.09, pack.pivot + 0.05) / sum,
    );
  }
  function fit(mesh: T.Mesh, resources: T.BufferGeometry[]) {
    const geo = own(mesh, resources),
      attr = geo.getAttribute('position');
    const jointLocal = !(mesh instanceof T.SkinnedMesh);
    const p = new T.Vector3();
    for (let i = 0; i < attr.count; i++) {
      p.fromBufferAttribute(attr, i);
      if (jointLocal) p.y += pack.pivot;
      p.add(shift(p));
      if (jointLocal) p.y -= pack.pivot;
      attr.setXYZ(i, p.x, p.y, p.z);
    }
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
  }
  scene.traverse((o) => {
    if (o instanceof T.Mesh && o.name.endsWith('_Hair')) fit(o, owned);
  });
  return { fit, shift, pivot: pack.pivot };
}

// Apply the same rest-space delta to the default portrait and its editable
// Original cut. Keep expression targets relative and leave other cuts alone.
export function refineAlexPortrait(scene: T.Object3D, owned: T.BufferGeometry[], alreadyOwned: boolean) {
  const pack = packs.body_male_alex_v2;
  const base = new Float32Array(bytes(pack.shapes.original));
  const fade = new Float32Array(bytes(pack.fade));
  scene.traverse(mesh => {
    if (!(mesh instanceof T.SkinnedMesh) ||
        mesh.geometry.attributes.position?.count !== pack.count ||
        mesh.geometry.index?.count !== pack.indexCount) return;
    const geometry = alreadyOwned ? mesh.geometry : own(mesh, owned);
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const n = new T.Vector3();
    pack.vertices.forEach((v, i) => {
      // Millimetres relative to the eye line. Fade before the ears and neck.
      const x = base[i * 3]! * 1000;
      const y = (base[i * 3 + 1]! - pack.eye) * 1000;
      const z = base[i * 3 + 2]! * 1000;
      const mask = fade[i]! * T.MathUtils.smoothstep(z, 8, 48);
      if (!mask || y > 0) return;
      const a = Math.abs(x);
      const side = Math.tanh(x / 13);
      const zone = (u: number, h: number, w: number, r: number) =>
        mask * gaussian((a - u) / w, (y - h) / r);
      const jaw = zone(51, -63, 29, 16);
      const chin = zone(18, -90, 18, 13);
      const cheek = zone(54, -39, 25, 14);
      const bone = zone(52, -22, 22, 10);
      const bridge = zone(0, -22, 8, 12) * T.MathUtils.smoothstep(-y, 0, 12);
      const tip = zone(0, -39, 5, 4);
      const dx = side * (3.1 * jaw + 1.1 * chin - 1.6 * cheek + .75 * bone);
      const dy = -.85 * jaw + .45 * bone + .32 * tip;
      const dz = 1.65 * bridge + .95 * tip + .85 * bone - 1.45 * cheek;
      position.setXYZ(v, position.getX(v) + dx / 1000, position.getY(v) + dy / 1000,
        position.getZ(v) + dz / 1000);
      // Preserve the authored anime normal field, gently turning the new planes.
      n.fromBufferAttribute(normal, v);
      n.x += side * (.04 * jaw + .035 * bone) + .045 * Math.tanh(x / 4) * bridge;
      n.y += .025 * bone - .035 * jaw - .02 * tip;
      n.normalize();
      normal.setXYZ(v, n.x, n.y, n.z);
    });
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  });
}
