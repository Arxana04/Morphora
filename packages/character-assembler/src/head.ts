import * as T from 'three';
import type { CharacterConfig, HeadV1 } from '@character-studio/shared-types';
import { restHairGeometry } from './hair.js';

export const headContract = {
  version: 'head_v1',
  axes: 'bind metres, +Y up, +Z forward, origin at chin height on the central axis',
  regions: ['chin', 'jaw', 'cheeks', 'forehead'],
  method: 'normalized cross sections',
  neutral: 'rest before expressions',
  landmarks: {
    chin: [0, 0, 0.39],
    jaw: [0.29, 0.18, 0.14],
    cheek: [0.32, 0.35, 0.24],
    eye: [0.16, 0.445, 0.41],
    nose: [0, 0.29, 0.47],
    mouth: [0, 0.155, 0.435],
    ear: [0.43, 0.38, 0],
    hairline: [0, 0.71, 0.39],
    crown: [0, 1, 0],
    neck: [0, -0.04, 0],
  },
} as const;
export const castCuts = ['Naruto', 'Sasuke', 'Kakashi', 'Sakura', 'Itachi', 'Hinata', 'Tsunade', 'Annie'];
export const headControls = {
  'Head Proportions': ['headWidth', 'headHeight', 'headDepth'],
  'Jaw and Chin': ['jawWidth', 'jawDefinition', 'jawHeight', 'chinWidth', 'chinLength', 'chinProjection'],
  Cheeks: ['cheekWidth', 'cheekFullness', 'cheekHeight'],
  Forehead: ['foreheadWidth', 'foreheadSlope', 'templeWidth'],
  Eyes: ['eyeSize', 'eyeSpacing', 'eyeHeight', 'eyeTilt'],
  Eyebrows: ['browHeight', 'browArch'],
  Nose: ['noseWidth', 'noseHeight', 'noseProjection'],
  Mouth: ['mouthWidth', 'mouthHeight', 'lipFullness'],
  Ears: ['earSize', 'earHeight', 'earAngle'],
  Neck: ['neckWidth', 'neckDepth'],
};
export const headKeys = Object.values(headControls).flat();
// Half-width and front depth in mm at 5%, 15%, ... 95% of the measured Head-dominant span.
const alex = [30.2, 56.1, 67.4, 73, 73.4, 78.2, 75.9, 74.3, 64.9, 49.7];
const anya = [35.8, 57.3, 65, 67.7, 66.2, 73.4, 71.6, 68.9, 60.7, 45.6];
// Interpolated from the shared procedural portrait rings (before ears, markings and hair).
const rings = [
  [0, 12, 101],
  [12, 41, 103],
  [36, 75, 109],
  [64, 96, 115],
  [91, 108, 120],
  [118, 114, 120],
  [144, 117, 120],
  [177, 121, 123],
  [211, 120, 125],
  [240, 109, 114],
  [267, 75, 79],
  [281, 1, 1],
];
function ring(k: number, jawScale = 1) {
  return alex.map((_, i) => {
    const y = (i + 0.5) * 28.1,
      j = rings.findIndex((r) => r[0]! >= y),
      a = rings[j - 1]!,
      b = rings[j]!;
    // facePlanes applies a lower-face multiplier at each ring before interpolation.
    const measured = (r: number[]) => r[k]! * (1 + (jawScale - 1) * Math.max(0, 1 - r[0]! / 100));
    return T.MathUtils.lerp(measured(a), measured(b), (y - a[0]!) / (b[0]! - a[0]!));
  });
}
const profile = (height: number, width: number[], depth: number[]) => ({
  width: width.map((x) => x / height),
  depth: depth.map((x) => x / height),
});
const shared = profile(281, ring(1), ring(2));
export const headProfiles: Record<string, ReturnType<typeof profile>> = {
  Shikamaru: profile(230.74, [26,48,62,70,73,78,76,74,65,50], [99,102,116,112,104,108,104,101,92,68]),
  Alex: profile(230.74, alex, [99.5, 103.7, 118.8, 112.8, 103.5, 108.2, 104, 100.8, 91.6, 67.8]),
  Anya: profile(207.46, anya, [91.9, 97.3, 105.5, 96.4, 98, 101.4, 97.7, 94.8, 86, 62]),
  ...Object.fromEntries(castCuts.map((n) => [n, shared])),
  Sakura: profile(281 * .88, ring(1).map(x => x * .8), ring(2).map(x => x * .85)),
  Hinata: profile(281, ring(1, 1.23), ring(2)),
  Tsunade: profile(281, ring(1, 1.12), ring(2)),
  Annie: profile(281, ring(1, 0.97), ring(2)),
};
const shapes: Record<string, number[]> = {
  'Soft oval': [0.14, 0.25, 0.31, 0.34, 0.36],
  'Defined oval': [0.13, 0.255, 0.33, 0.35, 0.35],
  Round: [0.21, 0.325, 0.37, 0.39, 0.39],
  Angular: [0.13, 0.3, 0.33, 0.36, 0.35],
  'Sharp jaw': [0.12, 0.29, 0.34, 0.33, 0.35],
  'Square jaw': [0.25, 0.34, 0.36, 0.36, 0.36],
  Narrow: [0.13, 0.24, 0.28, 0.3, 0.3],
  'Heart-shaped': [0.11, 0.23, 0.32, 0.37, 0.39],
  Diamond: [0.14, 0.26, 0.34, 0.4, 0.36],
  Long: [0.14, 0.25, 0.3, 0.32, 0.33],
  'Soft V-shaped': [0.12, 0.235, 0.29, 0.34, 0.37],
  'Defined V-shaped': [0.1, 0.21, 0.3, 0.36, 0.38],
};
for (const [name, lower] of Object.entries(shapes))
  headProfiles[name] = { width: [...lower, 0.36, 0.35, 0.33, 0.29, 0.2], depth: headProfiles.Anya!.depth };
export function headFrame(id: string) {
  const cast = id.startsWith('cast_'),
    female = id.includes('female'),
    v2 = id.endsWith('_v2');
  const [base, top] = id === 'cast_female_sakura_body' ? [1.263,1.467] : cast
    ? female
      ? [1.247, 1.47845]
      : [1.325, 1.57092]
    : female
      ? v2
        ? [1.286975, 1.494436]
        : [1.52894, 1.73592]
      : v2
        ? [1.346198, 1.576934]
        : [1.464474, 1.67992];
  return {
    base: base!,
    span: top! - base!,
    profile: cast
      ? (headProfiles[castCuts.find((n) => id.endsWith('_' + n.toLowerCase() + '_body')) ?? ''] ?? shared)
      : headProfiles[female ? 'Anya' : 'Alex']!,
    cast,
  };
}
const clamp = T.MathUtils.clamp;
const smooth = T.MathUtils.smoothstep;
function sample(a: number[], h: number) {
  const t = clamp(h * 10 - 0.5, 0, 9),
    i = Math.floor(t);
  return T.MathUtils.lerp(a[i]!, a[Math.min(i + 1, 9)]!, t - i);
}
export function headField(id: string, head: HeadV1) {
  const frame = headFrame(id),
    target = Object.hasOwn(headProfiles, head.cut) ? headProfiles[head.cut] : undefined;
  const p = (key: string) => head.parameters[key] ?? 0;
  // Smooth the sampled transfer ratios so thin eyelid and ear faces do not
  // straddle a sharp change in slope between adjacent height bands.
  const ratios = (key: 'width' | 'depth') => {
    const raw = frame.profile[key].map((v, i) => clamp((target?.[key][i] ?? v) / v - 1, -0.22, 0.22));
    return raw.map(
      (v, i) =>
        0.42 * v +
        0.24 * ((raw[i - 1] ?? v) + (raw[i + 1] ?? v)) +
        0.05 * ((raw[i - 2] ?? v) + (raw[i + 2] ?? v)),
    );
  };
  const widths = ratios('width'),
    depths = ratios('depth');
  const factor = (key: string) => head.regions[key] ?? 1;
  const bell = (x: number, r: number) => Math.exp((-x * x) / (r * r));
  return (v: T.Vector3) => {
    const x = v.x / frame.span,
      y = (v.y - frame.base) / frame.span,
      z = v.z / frame.span,
      u = Math.abs(x),
      s = Math.sign(x);
    if (y < -0.32 || u > 0.82) return v;
    const face =
      smooth(y, -0.09, 0.11) + (1 - smooth(y, -0.09, 0.11)) * smooth(z, 0.08, 0.3) * smooth(y, -0.09, 0);
    const front = smooth(z, 0.02, 0.36),
      side = smooth(u, 0.07, 0.31);
    const jaw = bell(y - 0.17, 0.145),
      chin = bell(y, 0.115),
      cheek = bell(y - 0.335, 0.125),
      fore = bell(y - 0.67, 0.2);
    const eye = bell(u - 0.16, 0.104) * bell(y - 0.445, 0.078) * front;
    const nose = bell(x, 0.082) * bell(y - 0.29, 0.088) * front;
    const lip = bell(y - 0.155, 0.054) * bell(x, 0.127) * front;
    const brow = bell(y - 0.545, 0.047) * bell(u - 0.16, 0.13) * front;
    const ear = bell(u - (frame.cast ? 0.43 : 0.37), 0.078) * bell(y - 0.38, 0.13) * bell(z, 0.155);
    const preserve = head.preserveFeatures ? 1 - 0.78 * Math.min(1, eye + nose + lip + brow) : 1;
    let dx = x * 0.105 * p('headWidth'),
      dy = (y - 0.35) * 0.11 * p('headHeight'),
      dz = z * 0.105 * p('headDepth');
    if (target && head.strength) {
      const t =
        head.strength *
        T.MathUtils.lerp(
          T.MathUtils.lerp(factor('chin'), factor('jaw'), smooth(y, 0.04, 0.16)),
          T.MathUtils.lerp(factor('cheeks'), factor('forehead'), smooth(y, 0.43, 0.65)),
          smooth(y, 0.19, 0.31),
        );
      const shell =
        (1 - 0.85 * smooth(Math.hypot(x, z), 0.45, 0.62)) * (0.22 + 0.78 * smooth(z, -0.25, 0.14));
      const identity = head.preserveFeatures
        ? 1 -
          smooth(front, 0, 0.8) *
            (1 - smooth(u, 0.08, 0.23)) *
            smooth(y, 0.04, 0.12) *
            (1 - smooth(y, 0.46, 0.6))
        : 1;
      dx += x * sample(widths, y) * t * (0.45 + 0.55 * side) * preserve * shell * identity;
      dz += z * sample(depths, y) * t * front * preserve * shell * identity;
    }
    dx +=
      s *
      (side * jaw * (0.053 * p('jawWidth') + 0.038 * p('jawDefinition') * (1 - 1.6 * smooth(y, 0.17, 0.33))) +
        chin * 0.05 * p('chinWidth') * smooth(u, 0, 0.16) +
        side * cheek * 0.047 * p('cheekWidth') +
        side * fore * 0.04 * p('foreheadWidth') +
        side * bell(y - 0.5, 0.12) * 0.034 * p('templeWidth'));
    dy += 0.045 * (jaw * side * p('jawHeight') - chin * p('chinLength') + cheek * side * p('cheekHeight'));
    dz +=
      front *
      (chin * 0.05 * p('chinProjection') +
        cheek * side * 0.048 * p('cheekFullness') +
        fore * (y - 0.53) * 0.23 * p('foreheadSlope'));
    dx +=
      eye * (s * 0.029 * p('eyeSpacing') + (x - s * 0.16) * 0.28 * p('eyeSize')) +
      nose * x * 0.38 * p('noseWidth') +
      lip * x * 0.29 * p('mouthWidth') +
      ear * ((x - s * 0.38) * 0.25 * p('earSize') + s * 0.023 * p('earAngle'));
    dy +=
      eye * (0.032 * p('eyeHeight') + (y - 0.445) * 0.3 * p('eyeSize') + (u - 0.16) * 0.21 * p('eyeTilt')) +
      brow * (0.024 * p('browHeight') + 0.017 * bell(u - 0.16, 0.05) * p('browArch')) +
      nose * 0.023 * p('noseHeight') +
      lip * 0.019 * p('mouthHeight') +
      ear * (0.035 * p('earHeight') + (y - 0.38) * 0.24 * p('earSize'));
    dz += nose * 0.036 * p('noseProjection') + lip * 0.018 * p('lipFullness') - ear * 0.025 * p('earAngle');
    for (const stroke of head.strokes) {
      const [a, b, c] = stroke.point,
        [i, j, k] = stroke.delta;
      const d = Math.hypot(stroke.mirror ? u - Math.abs(a) : x - a, y - b, z - c) / stroke.radius;
      if (d >= 1) continue;
      const w = (1 - d * d) ** 2 * Math.min(0.018, stroke.radius * 0.15);
      dx += i * w * (stroke.mirror ? s * Math.sign(a) : 1);
      dy += j * w;
      dz += k * w;
    }
    const neck = (1 - face) * smooth(y, -0.32, -0.13) * (1 - smooth(u, 0.14, 0.28));
    const limit = (n: number) => frame.span * 0.12 * Math.tanh(n / 0.12);
    v.x += limit(dx * face + neck * x * 0.12 * p('neckWidth'));
    v.y += limit(dy * face);
    v.z += limit(dz * face + neck * z * 0.12 * p('neckDepth'));
    return v;
  };
}

// HairAnimation consumes a rest buffer and maintains a separate simulated surface.
// Own the rest buffer per instance, leaving the loader cache and solver unchanged.
const ownedHair = new WeakMap<T.Object3D, T.BufferGeometry[]>();
export function isolateHair(root: T.Object3D) {
  const owned: T.BufferGeometry[] = [];
  root.traverse((node) => {
    if (
      node instanceof T.Mesh &&
      !node.userData.nativeId &&
      /hair|twin/i.test(node.name + ' ' + node.material?.name)
    ) {
      node.geometry = node.geometry.clone();
      owned.push(node.geometry);
    }
  });
  ownedHair.set(root, owned);
}
export function releaseHead(root: T.Object3D) {
  restoreHead(root);
  for (const g of ownedHair.get(root) ?? []) g.dispose();
  ownedHair.delete(root);
}
type Entry = {
  mesh: T.Mesh;
  geometry: T.BufferGeometry;
  rest: T.BufferGeometry;
  local: T.Matrix4;
  inverse: T.Matrix4;
  ids: number[];
};
// Compare triangle orientation to the exact immutable input. Ignore only pre-existing
// zero-area faces. Back off the entire field together to keep attachments registered.
function safe(entry: Entry) {
  const { geometry, rest } = entry,
    index = rest.index;
  const a = rest.getAttribute('position'),
    b = geometry.getAttribute('position');
  const u = new T.Vector3(),
    v = new T.Vector3(),
    o = new T.Vector3(),
    first = new T.Vector3(),
    last = new T.Vector3();
  const normal = (attr: typeof a, i: number, j: number, k: number, out: T.Vector3) => {
    o.fromBufferAttribute(attr, i);
    return out.crossVectors(u.fromBufferAttribute(attr, j).sub(o), v.fromBufferAttribute(attr, k).sub(o));
  };
  for (let t = 0; t < (index?.count ?? a.count); t += 3) {
    const i = index?.getX(t) ?? t,
      j = index?.getX(t + 1) ?? t + 1,
      k = index?.getX(t + 2) ?? t + 2;
    normal(a, i, j, k, first);
    if (first.lengthSq() < 1e-18) continue;
    normal(b, i, j, k, last);
    if (first.dot(last) < first.lengthSq() * 0.035) return false;
  }
  return true;
}
export const headSafety = new WeakMap<T.Object3D, number>();

const sessions = new WeakMap<T.Object3D, Entry[]>();
export function restoreHead(root: T.Object3D) {
  const entries = sessions.get(root);
  if (!entries) return;
  for (const e of entries) {
    if (e.mesh.geometry === e.geometry) {
      e.mesh.geometry = e.rest;
      e.geometry.dispose();
    } else if (restHairGeometry(e.mesh.geometry) === e.geometry) {
      for (const g of [e.mesh.geometry, e.geometry])
        for (const key of ['position', 'normal']) {
          const attr = g.getAttribute(key);
          attr.array.set(e.rest.getAttribute(key).array);
          attr.needsUpdate = true;
        }
      e.rest.dispose();
    }
  }
  headSafety.delete(root);
  for (const e of entries) delete e.mesh.userData.head_v1;
  sessions.delete(root);
}
export function evaluateHead(root: T.Object3D, config: CharacterConfig) {
  const head = config.head;
  if (
    !head ||
    (!head.strokes.length &&
      !Object.values(head.parameters).some(Boolean) &&
      ((!head.strength && !sessions.has(root)) ||
        head.cut === 'Original' ||
        headProfiles[head.cut] === headFrame(config.body.assetId).profile))
  ) {
    restoreHead(root);
    return;
  }
  const frame = headFrame(config.body.assetId);
  let entries = sessions.get(root);
  if (!entries) {
    entries = [];
    sessions.set(root, entries);
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert();
    root.traverse((node) => {
      if (!(node instanceof T.Mesh) || node.name.includes('Outline')) return;
      const material = Array.isArray(node.material) ? node.material[0] : node.material;
      const hair = /hair/i.test(node.name + ' ' + material?.name);
      if (!hair && !/mat_body_skin|_face$|_mask$|_protector$|eye|brow/i.test(material?.name ?? '')) return;
      const animated = restHairGeometry(node.geometry);
      const rest = animated ? animated.clone() : node.geometry;
      const local =
        node instanceof T.SkinnedMesh ? node.bindMatrix.clone() : inv.clone().multiply(node.matrixWorld);
      const inverse = local.clone().invert();
      const pos = rest.getAttribute('position'),
        ids: number[] = [],
        v = new T.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(local);
        if (v.y >= frame.base - frame.span * 0.32 && Math.abs(v.x) < frame.span * 0.82) ids.push(i);
      }
      if (!ids.length) return;
      const geometry = animated ?? rest.clone();
      if (!animated) node.geometry = geometry;
      entries!.push({ mesh: node, rest, geometry, local, inverse, ids });
    });
  }
  const field = headField(config.body.assetId, head),
    v = new T.Vector3();
  const hairField = headField(config.body.assetId, {
    ...head,
    strength: head.strength * 0.45,
    strokes: [],
    preserveFeatures: false,
  });
  for (const { mesh, rest, geometry, local, inverse, ids } of entries) {
    const deform = /hair|twin/i.test(mesh.name) ? hairField : field;
    const p = geometry.getAttribute('position'),
      src = rest.getAttribute('position');

    for (const i of ids) {
      v.fromBufferAttribute(src, i).applyMatrix4(local);
      deform(v).applyMatrix4(inverse);
      if (!Number.isFinite(v.x + v.y + v.z)) throw Error('Invalid facial coordinates');
      p.setXYZ(i, v.x, v.y, v.z);
    }
  }
  let fraction = 1;
  for (let attempt = 0; attempt < 7 && !entries.every(safe); attempt++) {
    fraction *= 0.5;
    for (const { geometry, rest, ids } of entries) {
      const attr = geometry.getAttribute('position'),
        source = rest.getAttribute('position');
      for (const i of ids)
        attr.setXYZ(
          i,
          (attr.getX(i) + source.getX(i)) * 0.5,
          (attr.getY(i) + source.getY(i)) * 0.5,
          (attr.getZ(i) + source.getZ(i)) * 0.5,
        );
    }
  }
  if (!entries.every(safe)) {
    restoreHead(root);
    throw Error('Head edit rejected. Reduce the jaw or sculpt strength.');
  }
  headSafety.set(root, fraction);
  for (const { mesh, geometry, rest, ids } of entries) {
    const p = geometry.getAttribute('position'),
      src = rest.getAttribute('position');
    const changed = ids.some(
      (i) => p.getX(i) !== src.getX(i) || p.getY(i) !== src.getY(i) || p.getZ(i) !== src.getZ(i),
    );
    if (
      mesh instanceof T.SkinnedMesh &&
      (frame.cast
        ? mesh.name.endsWith('_face')
        : !Array.isArray(mesh.material) && mesh.material.name === 'mat_body_skin')
    ) {
      const landmarks = Object.fromEntries(
        Object.entries(headContract.landmarks).map(([key, point]) => {
          const neutral = new T.Vector3(...point).multiplyScalar(frame.span);
          neutral.y += frame.base;
          return [key, neutral.lerp(field(neutral.clone()), fraction).toArray()];
        }),
      );
      mesh.userData.head_v1 = { landmarks, span: frame.span, vertexCount: p.count, fraction };
    }
    p.needsUpdate = true;
    const normal = geometry.getAttribute('normal');
    if (changed) geometry.computeVertexNormals();
    else if (normal) {
      normal.array.set(rest.getAttribute('normal').array);
      normal.needsUpdate = true;
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    if (restHairGeometry(mesh.geometry) === geometry)
      for (const key of ['position', 'normal']) {
        const a = mesh.geometry.getAttribute(key);
        a.array.set(geometry.getAttribute(key).array);
        a.needsUpdate = true;
      }
  }
}
