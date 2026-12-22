import * as T from 'three';
import type { HairDesign } from '@character-studio/shared-types';
import { direction, HairField, type HairSurface } from './field.js';
import { growHair, hairline, type GrownLock, type HairTie } from './grow.js';

export { HairField, direction, type HairSurface } from './field.js';
export { growHair, hairline, type GrownLock, type Growth } from './grow.js';
export { curlPath } from './curl.js';

const V = T.Vector3;
const { clamp, lerp, smoothstep } = T.MathUtils;
const SIDES = 8;
const ring = Array.from({ length: SIDES }, (_, i) => {
  const a = (i / SIDES) * 2 * Math.PI;
  return [Math.cos(a), Math.sin(a)] as const;
});

class Mesher {
  position: number[] = [];
  normal: number[] = [];
  color: number[] = [];
  uv: number[] = [];
  flex: number[] = [];
  index: number[] = [];
  get count() {
    return this.position.length / 3;
  }
  vertex(p: T.Vector3, n: T.Vector3, c: T.Color, u: number, v: number, flex: number) {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.color.push(c.r, c.g, c.b);
    this.uv.push(u, v);
    this.flex.push(flex);
  }
  build() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.color, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    // HairAnimation reads this to give each lock its own spring chain.
    g.setAttribute('_hairflex', new T.Float32BufferAttribute(this.flex, 1));
    g.setIndex(this.index);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** Closed, flattened sweep with a slight crescent so broad locks wrap the head. */
function sweep(out: Mesher, lock: GrownLock, field: HairField, palette: Palette, rows: number, seed: number) {
  const curve = new T.CatmullRomCurve3(lock.path, false, 'centripetal');
  const path = curve.getSpacedPoints(rows - 1);
  const base = out.count;
  const rail = new V(), tangent = new V(), outward = new V(), wish = new V(), up = new V();
  const p = new V(), n = new V(), c = new T.Color();
  const start = lock.accent ? palette.accent : palette.base;
  for (let j = 0; j < rows; j++) {
    const t = j / (rows - 1);
    const at = path[j]!;
    tangent.subVectors(path[Math.min(rows - 1, j + 1)]!, path[Math.max(0, j - 1)]!).normalize();
    outward.subVectors(at, field.center);
    outward.y *= 1 - smoothstep(field.center.y - at.y, 0.03, 0.12);
    outward.normalize();
    wish.crossVectors(tangent, outward);
    // A lock pointing straight out has no preferred roll. Carry the previous one.
    const certain = smoothstep(wish.length(), 0.12, 0.5);
    if (j === 0) {
      rail.copy(wish.lengthSq() > 1e-8 ? wish : up.set(1, 0, 0));
    } else {
      rail.addScaledVector(tangent, -rail.dot(tangent)).normalize();
      wish.normalize();
      if (wish.dot(rail) < 0) wish.negate();
      rail.lerp(wish, 0.55 * certain);
    }
    rail.addScaledVector(tangent, -rail.dot(tangent));
    if (rail.lengthSq() < 1e-10) rail.set(1, 0, 0).addScaledVector(tangent, -tangent.x);
    rail.normalize();
    // rail × tangent keeps one winding for the whole lock and faces away from the head.
    up.crossVectors(rail, tangent).normalize();

    const swell = 0.62 + 0.38 * smoothstep(t, 0, 0.28);
    const taper = lock.blunt ? lerp(1, 0.6, smoothstep(t, 0.92, 1)) : Math.pow(1 - smoothstep(t, lock.full ?? 0.35, 1.02), 0.8);
    const half = Math.max(0.0002, lock.width * swell * taper);
    const depth = Math.max(0.00015, Math.min(half * 0.36, 0.0052));
    const crescent = half * 0.24;
    c.copy(start).lerp(palette.tip, lock.accent ? 0 : palette.reach * smoothstep(t, 1 - 0.85 * palette.reach, 1));
    c.multiplyScalar(lerp(0.8, 1, smoothstep(t, 0, 0.3)) * (0.965 + 0.07 * seed));
    const flex = lock.anchor >= 1 ? 0 : clamp((t - lock.anchor) / (1 - lock.anchor), 0, 1);
    for (let m = 0; m < SIDES; m++) {
      const [x, y] = ring[m]!;
      p.copy(at).addScaledVector(rail, x * half).addScaledVector(up, y * depth - x * x * crescent);
      n.copy(rail).multiplyScalar((x / half) * depth).addScaledVector(up, y + 0.0001).normalize();
      // Cut decides the highlight streaks in the cel shader from uv.x.
      out.vertex(p, n, c, seed + x * 0.09, t, flex);
    }
  }
  for (let j = 0; j < rows - 1; j++) for (let m = 0; m < SIDES; m++) {
    const a = base + j * SIDES + m, b = base + j * SIDES + ((m + 1) % SIDES);
    out.index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
  }
  const end = base + (rows - 1) * SIDES;
  for (let m = 1; m < SIDES - 1; m++) {
    out.index.push(base, base + m, base + m + 1);
    out.index.push(end, end + m + 1, end + m);
  }
}

/** Thin shell under the locks so parting lines show hair, never bare scalp. */
function cap(out: Mesher, field: HairField, palette: Palette) {
  const columns = 40, rows = 9;
  const base = out.count;
  const p = new V(), n = new V();
  const c = palette.base.clone().multiplyScalar(0.72);
  for (let r = 0; r <= rows; r++) for (let a = 0; a <= columns; a++) {
    const az = (a / columns) * 2 * Math.PI;
    const el = lerp(Math.PI / 2, hairline(az), r / rows);
    direction(az, el, n);
    field.scalp(n, r === rows ? -0.002 : 0.0035, p);
    out.vertex(p, n, c, a / columns, r / rows, 0);
  }
  for (let r = 0; r < rows; r++) for (let a = 0; a < columns; a++) {
    const i = base + r * (columns + 1) + a, d = i + columns + 1;
    if (r) out.index.push(i, d, i + 1);
    out.index.push(i + 1, d, d + 1);
  }
}

function band(out: Mesher, tie: HairTie, palette: Palette) {
  const base = out.count, around = 18, tube = 6;
  const u = new V(0, 0, 1).cross(tie.axis);
  if (u.lengthSq() < 0.01) u.set(1, 0, 0);
  u.normalize();
  const w = new V().crossVectors(tie.axis, u);
  const p = new V(), n = new V(), spoke = new V();
  for (let i = 0; i < around; i++) for (let k = 0; k < tube; k++) {
    const a = (i / around) * 2 * Math.PI, b = (k / tube) * 2 * Math.PI;
    spoke.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a));
    n.copy(spoke).multiplyScalar(Math.cos(b)).addScaledVector(tie.axis, Math.sin(b));
    p.copy(tie.center).addScaledVector(spoke, tie.radius).addScaledVector(n, 0.0048);
    out.vertex(p, n, palette.accent, 0.5, 0.5, 0);
  }
  for (let i = 0; i < around; i++) for (let k = 0; k < tube; k++) {
    const a = base + i * tube + k, b = base + i * tube + ((k + 1) % tube);
    const c = base + ((i + 1) % around) * tube + k, d = base + ((i + 1) % around) * tube + ((k + 1) % tube);
    out.index.push(a, c, b, b, c, d);
  }
}

interface Palette {
  base: T.Color;
  tip: T.Color;
  accent: T.Color;
  reach: number;
}

export interface HairBuild {
  geometry: T.BufferGeometry;
  /** Motion preset understood by HairAnimation. */
  profile: 'rigidShort' | 'short' | 'medium' | 'long' | 'ponytail';
  locks: number;
  triangles: number;
}

/** Builds render geometry in the head joint's bind frame. Deterministic for a given design and field. */
export function buildHair(design: HairDesign, field: HairField): HairBuild {
  const { locks, ties } = growHair(design, field);
  const palette: Palette = {
    base: new T.Color(design.baseColor),
    tip: new T.Color(design.tipColor),
    accent: new T.Color(design.accentColor),
    reach: design.tipBlend,
  };
  const out = new Mesher();
  if (design.style !== 'custom' || locks.length) cap(out, field, palette);
  locks.forEach((lock, i) => {
    let length = 0;
    for (let k = 1; k < lock.path.length; k++) length += lock.path[k]!.distanceTo(lock.path[k - 1]!);
    const rows = design.curlRadius > 0 ? 24 : clamp(Math.round(7 + length * 26), 9, 20);
    sweep(out, lock, field, palette, rows, (i * 0.61803399) % 1);
  });
  for (const tie of ties) band(out, tie, palette);
  const longest = Math.max(design.style === 'custom' ? 0 : design.sideLength, design.style === 'custom' ? 0 : design.backLength);
  const profile = ties.length ? 'ponytail' : longest > 28 ? 'long' : longest > 14 ? 'medium' : 'short';
  return { geometry: out.build(), profile, locks: locks.length, triangles: out.index.length / 3 };
}

/** Reads the surfaces around the head from bind-pose skinned meshes. */
export function hairSurface(meshes: readonly T.SkinnedMesh[], head: T.Bone, inverseBind: T.Matrix4): HairSurface {
  const positions: number[] = [], indices: number[] = [], mask: number[] = [];
  const p = new V();
  const inHead = (bone: T.Object3D | null | undefined): boolean => {
    for (let node = bone; node; node = node.parent ?? null) if (node === head) return true;
    return false;
  };
  for (const mesh of meshes) {
    const g = mesh.geometry;
    const pos = g.getAttribute('position'), skin = g.getAttribute('skinIndex'), weight = g.getAttribute('skinWeight');
    if (!pos || !skin || !weight) continue;
    const own = mesh.skeleton.bones.map(inHead);
    const base = positions.length / 3;
    const share = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      const morphs = g.morphAttributes.position;
      if (morphs && g.morphTargetsRelative) for (let m = 0; m < morphs.length; m++) {
        const f = mesh.morphTargetInfluences?.[m];
        if (f) p.add(new V().fromBufferAttribute(morphs[m]!, i).multiplyScalar(f));
      }
      p.applyMatrix4(mesh.bindMatrix).applyMatrix4(inverseBind);
      positions.push(p.x, p.y, p.z);
      for (let k = 0; k < 4; k++) if (own[skin.getComponent(i, k)]) share[i]! += weight.getComponent(i, k);
    }
    const count = g.index ? g.index.count : pos.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const tri = [0, 1, 2].map((k) => (g.index ? g.index.getX(i + k) : i + k));
      indices.push(...tri.map((v) => v + base));
      mask.push(tri.every((v) => share[v]! > 0.5) ? 1 : 0);
    }
  }
  return { positions, indices, head: mask };
}
