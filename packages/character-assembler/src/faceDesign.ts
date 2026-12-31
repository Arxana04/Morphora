import * as T from 'three';
import type { FaceDesign } from '@character-studio/shared-types';
import { DisplacementFairing } from './fairing.js';
import { headBinding } from './head.js';

const { clamp, smoothstep } = T.MathUtils;
/** Share of the true turn given to the shading. The authored face is lit flatter than its shape. */
const SHADING = 0.6;
const bell = (d: number) => Math.exp(-d * d);

/** Rest-space landmarks in millimetres from the eye line. */
interface Landmarks { chin: number; jaw: number; cheek: number; mouth: number; nose: number; bridge: number; /** Side of the skull, where the ears begin. */ ear: number }
const landmarks: Record<string, Landmarks> = {
  body_male_alex_v2: { chin: -102, jaw: -66, cheek: -30, mouth: -63, nose: -40, bridge: -8, ear: 66 },
  body_female_anya_v2: { chin: -86, jaw: -57, cheek: -26, mouth: -59, nose: -37.5, bridge: -8, ear: 66 },
};

type Shape = Pick<FaceDesign, 'jawWidth' | 'chinLength' | 'cheekWidth' | 'noseLength' | 'noseWidth' | 'lipFullness' | 'earSize' | 'chinWidth' | 'chinFlatness' | 'chinTaper'>;
export const shapeKeys = ['jawWidth', 'chinLength', 'cheekWidth', 'noseLength', 'noseWidth', 'lipFullness', 'earSize', 'neckWidth', 'chinWidth', 'chinFlatness', 'chinTaper'] as const;
export const changesShape = (d: FaceDesign | undefined) => !!d && shapeKeys.some((k) => d[k]);

/**
 * Smooth displacement in millimetres, a function of position only: coincident
 * vertices stay together and the two sides mirror. Slopes stay below one, so
 * the map never folds.
 */
export function faceOffset(x: number, y: number, z: number, d: Shape, l: Landmarks, out: T.Vector3): T.Vector3 {
  const a = Math.abs(x), side = Math.sign(x);
  // The back of the skull never moves. Ears ride along with the cheek beside them.
  const front = smoothstep(z, -45, 15);
  const face = smoothstep(z, 35, 80);

  // Leave the painted mouth and nose alone: widening starts beyond the lips.
  const flank = a * smoothstep(a, 6, 42);
  const jawRow = smoothstep(-y, -4, -l.jaw + 4);
  const cheekRow = bell((y - l.cheek) / 32);
  const jaw = d.jawWidth * (d.jawWidth > 0 ? 0.135 : 0.16) * jawRow;
  const cheek = d.cheekWidth * (d.cheekWidth > 0 ? 0.085 : 0.075) * cheekRow;
  let dx = side * flank * (jaw + cheek) * front;
  let dy = 0, dz = 0;
  // A wide jaw also drops its corner, a narrow one lifts it into a taper.
  dy -= 3.4 * d.jawWidth * front * bell((a - 48) / 20) * bell((y - l.jaw) / 17);
  dz += 2.2 * d.cheekWidth * face * bell((a - 42) / 20) * bell((y - l.cheek) / 16);

  // Everything below the lips slides down, fading out along the jaw line.
  // A longer chin takes its corners along and turns square.
  // The tip itself moves as one piece: hundreds of vertices meet there.
  const chin = smoothstep(-y, -l.mouth + 1, -l.chin - 4) * bell(Math.max(0, a - (d.chinLength > 0 ? 13 : 7)) / (d.chinLength > 0 ? 26 : 40)) * smoothstep(z, 8, 60);
  dy -= (d.chinLength > 0 ? 11 : 7) * (l.chin / -102) * d.chinLength * chin;
  dz += 2 * d.chinLength * chin;
  // A narrow jaw keeps corners on its chin, so it ends flat instead of in a point.
  dy += 2 * Math.min(0, d.jawWidth) * bell((a - 17) / 9) * smoothstep(-y, -l.chin - 26, -l.chin - 6) * smoothstep(z, 30, 65);

  // Drawing the chin in along an even ramp straightens the jaw line above it.
  const end = d.chinWidth ?? 0;
  if (end) {
    const ramp = clamp((l.jaw + 12 - y) / (l.jaw + 12 - l.chin), 0, 1) * smoothstep(z, 26, 62);
    dx += x * (end > 0 ? 0.22 : 0.28) * end * ramp;
    dy += 2.4 * Math.min(0, end) * bell((a - 15) / 9) * smoothstep(-y, -l.chin - 24, -l.chin - 5) * smoothstep(z, 30, 65);
  }

  // Adjust the shoulders of the chin, leaving the central tip, lips and
  // neck fixed. Scale the transition by the head's eye-to-chin length.
  if (d.chinFlatness) {
    const unit = -l.chin;
    const u = a / unit;
    const shoulders = smoothstep(u, .018, .132) * (1 - smoothstep(u, .16, .43));
    const lower = smoothstep(-y / unit, .76, .965) * smoothstep(z / unit, .34, .64);
    dy -= unit * .026 * d.chinFlatness * shoulders * lower;
  }

  // Bend the sides between the jaw and the tip without widening the base.
  if (d.chinTaper) {
    const unit = -l.chin;
    const flank = smoothstep(a/unit, .17, .32) * (1-smoothstep(a/unit, .34, .52));
    const lower = smoothstep(-y/unit, .59, .785) * smoothstep(z/unit, .24, .53);
    dx += side * unit * .043 * d.chinTaper * flank * lower;
  }

  const tipRow = y > l.nose
    ? smoothstep(-y, -l.bridge, -l.nose)
    : 1 - smoothstep(-y, -l.nose + 4, -l.mouth - 3);
  const nose = bell(a / 13) * tipRow * smoothstep(z, 70, 92);
  dy -= (d.noseLength > 0 ? 4 : 5) * d.noseLength * nose;
  dz += 4 * d.noseLength * nose;
  const wings = bell(a / 13) * bell((y - l.nose + 3) / 10) * smoothstep(z, 70, 92);
  dx += x * (d.noseWidth > 0 ? 0.62 : 0.4) * d.noseWidth * wings;

  const lips = bell(a / 15) * bell((y - l.mouth) / 8) * smoothstep(z, 70, 90);
  dz += 2.4 * d.lipFullness * lips;
  dy += 0.28 * (y - l.mouth) * d.lipFullness * lips;

  // Large ears stand out: they grow away from the skull more than tall, and turn to the front.
  const size = d.earSize ?? 0;
  // The field ends before the temple, whose needles run front to back.
  const temple = size > 0 ? smoothstep(z, -8, 14) : smoothstep(z, 4, 18);
  const ear = size * smoothstep(a, l.ear - 2, l.ear + 8) * (1 - smoothstep(y, 16, 32)) * (1 - temple);
  const reach = Math.max(0, a - l.ear);
  dx += side * (size > 0 ? 0.85 : 0.55) * ear * reach;
  dy += 0.22 * ear * (y + 15);
  dz += size > 0 ? 0.4 * ear * reach : 0.3 * ear * (z + 5);
  return out.set(dx, dy, dz);
}

/**
 * Widens the neck column in millimetres. It crosses the ring between head and body,
 * which share it, and is back to zero 126 mm below the eyes, where every collar begins
 * except the academy shirt's. That one stands 6 to 12 mm clear.
 */
export function neckOffset(x: number, y: number, z: number, amount: number, out: T.Vector3): T.Vector3 {
  const w = amount * smoothstep(-y, 44, 80) * (1 - smoothstep(-y, 108, 126)) * (1 - smoothstep(Math.hypot(x, z + 8), 46, 72))
    // The underside of the jaw belongs to the face.
    * (1 - smoothstep(z, 12, 42));
  return out.set(0.18 * w * x, 0, 0.1 * w * (z + 8));
}

/** Part of the skin as one surface: vertices split by UV seams share one displacement. */
class Region {
  /** Displacement in millimetres of each listed vertex. */
  private readonly offset: Float64Array;
  private readonly weld: Uint32Array;
  /**
   * The authored mesh has needle triangles whose corners almost share a line, so
   * even a smooth field can turn one over. Fairing spreads that bend out.
   */
  private readonly fairing: DisplacementFairing;

  /** Vertices whose share is 0 hold still. */
  constructor(private readonly base: ArrayLike<number>, index: T.BufferAttribute, readonly vertices: number[], readonly share: ArrayLike<number>) {
    const n = vertices.length;
    this.offset = new Float64Array(n * 3);
    this.weld = new Uint32Array(n);
    const rest = vertices.flatMap((v) => [0, 1, 2].map((k) => base[v * 3 + k]! * 1000));
    const seen = new Map<string, number>(), local = new Map<number, number>(), cells = new Map<string, number>();
    const at = (i: number) => [rest[i * 3]!, rest[i * 3 + 1]!, rest[i * 3 + 2]!] as const;
    const cell = (x: number, y: number, z: number) => [x, y, z].map((c) => Math.round(c * 20) || 0).join();
    vertices.forEach((v, i) => {
      const key = at(i).join();
      this.weld[i] = seen.get(key) ?? i;
      seen.set(key, this.weld[i]!);
      local.set(v, i);
      cells.set(cell(...at(i)), this.weld[i]!);
    });
    const triangles: number[] = [];
    for (let t = 0; t < index.count; t += 3) {
      const tri = [0, 1, 2].map((k) => local.get(index.getX(t + k)));
      if (tri.every((i) => i !== undefined)) triangles.push(...tri.map((i) => this.weld[i!]!));
    }
    const free = vertices.map((_, i) => (this.weld[i] === i ? share[i]! : 0));
    const mirror = vertices.map((_, i) => { const [x, y, z] = at(i); return cells.get(cell(-x, y, z)) ?? -1; });
    const twins = mirror.map((m, i) => (m >= 0 && mirror[m] === i && free[i] && free[m] ? m : -1));
    this.fairing = new DisplacementFairing(rest, triangles, free, twins);
  }

  /** Adds a displacement field, given in millimetres. Earlier movement is smoothed along with it. */
  move(position: T.BufferAttribute | T.InterleavedBufferAttribute, field: (v: number, out: T.Vector3) => T.Vector3) {
    const { base, vertices, share, weld, offset } = this, d = new T.Vector3();
    vertices.forEach((v, i) => {
      if (share[i]) field(v, d).multiplyScalar(share[i]!);
      else d.set(0, 0, 0);
      for (let k = 0; k < 3; k++) offset[i * 3 + k] = d.getComponent(k) + (position.getComponent(v, k) - base[v * 3 + k]!) * 1000;
    });
    this.fairing.fair(offset, 1);
    vertices.forEach((v, i) => {
      if (!share[i]) return;
      for (let k = 0; k < 3; k++) position.setComponent(v, k, base[v * 3 + k]! + offset[weld[i]! * 3 + k]! / 1000);
    });
  }
}

type Field = (x: number, y: number, z: number, out: T.Vector3) => T.Vector3;

/** Edits one head in place. Neutral settings write the authored numbers back. */
export class FaceShaper {
  private readonly basePosition: ArrayLike<number>;
  private readonly baseNormal: ArrayLike<number>;
  private readonly head: Region;
  /** Neck column of head and body, with the still vertices around it. */
  private readonly neck: Region;
  private readonly landmarks: Landmarks;
  private readonly eye: number;
  private readonly geometry: T.BufferGeometry;
  private shaped = false;

  static supports(bodyId: string) {
    return Object.hasOwn(landmarks, bodyId);
  }

  /** The caller must own `g`: its position and normal arrays are rewritten. */
  constructor(g: T.BufferGeometry, bodyId: string) {
    this.geometry = g;
    const pack = headBinding(bodyId);
    const position = g.getAttribute('position'), normal = g.getAttribute('normal');
    if (!pack || !FaceShaper.supports(bodyId) || position.count !== pack.count || !g.index)
      throw new Error('This body has no shapeable head.');
    this.landmarks = landmarks[bodyId]!;
    this.eye = pack.eye;
    this.basePosition = position.array.slice();
    this.baseNormal = normal.array.slice();

    const p = new T.Vector3(), q = new T.Vector3();
    const ring = pack.boundary.map((v) => new T.Vector3().fromBufferAttribute(position, v));
    const segment = new T.Line3();
    const fade = pack.vertices.map((v) => {
      p.fromBufferAttribute(position, v);
      // Hold the neck ring still, then release at a steady rate: the needles here run
      // front to back, and an even slope keeps them straight. Anya's ring sits right behind her chin.
      let near = Infinity;
      ring.forEach((from, k) => {
        segment.set(from, ring[(k + 1) % ring.length]!);
        near = Math.min(near, segment.closestPointToPoint(p, true, q).distanceTo(p));
      });
      return Math.min(1, near / (bodyId === 'body_female_anya_v2' ? 0.032 : 0.021));
    });
    this.head = new Region(this.basePosition, g.index, pack.vertices, fade);

    const inNeck = (v: number) => (this.at(v, (x, y, z, out) => neckOffset(x, y, z, 1, out), p).lengthSq() ? 1 : 0);
    const column = new Set<number>();
    for (let t = 0; t < g.index.count; t += 3) {
      const tri = [0, 1, 2].map((k) => g.index!.getX(t + k));
      if (tri.some(inNeck)) for (const v of tri) column.add(v);
    }
    const neck = [...column].sort((a, b) => a - b);
    this.neck = new Region(this.basePosition, g.index, neck, neck.map(inNeck));
  }

  /** A field at the authored place of a vertex. */
  private at(v: number, field: Field, out: T.Vector3) {
    return field(this.basePosition[v * 3]! * 1000, (this.basePosition[v * 3 + 1]! - this.eye) * 1000, this.basePosition[v * 3 + 2]! * 1000, out);
  }

  /**
   * Turns the authored normals by the slope of the movement itself. Measuring the
   * coarse triangles instead would speckle the hard edge of the anime shadow.
   */
  private turnNormals({ vertices, share }: Region, field: Field) {
    const normal = this.geometry.getAttribute('normal');
    const n = new T.Vector3(), before = new T.Vector3(), after = new T.Vector3(), bend = new T.Matrix3();
    const step = 0.5;
    vertices.forEach((v, i) => {
      const fade = share[i]!;
      if (!fade) return;
      const at = [this.basePosition[v * 3]! * 1000, (this.basePosition[v * 3 + 1]! - this.eye) * 1000, this.basePosition[v * 3 + 2]! * 1000];
      const e = bend.identity().elements;
      let moved = false;
      for (let axis = 0; axis < 3; axis++) {
        const [lo, hi] = [at.slice(), at.slice()] as [number[], number[]];
        lo[axis]! -= step; hi[axis]! += step;
        field(lo[0]!, lo[1]!, lo[2]!, before);
        field(hi[0]!, hi[1]!, hi[2]!, after).sub(before);
        if (after.lengthSq() < 1e-18) continue;
        moved = true;
        after.multiplyScalar((SHADING * fade) / (2 * step));
        e[axis * 3]! += after.x; e[axis * 3 + 1]! += after.y; e[axis * 3 + 2]! += after.z;
      }
      if (!moved) return;
      n.fromBufferAttribute(normal, v).applyMatrix3(bend.invert().transpose()).normalize();
      normal.setXYZ(v, n.x, n.y, n.z);
    });
  }

  /** Returns true if the surface moved. */
  apply(design: FaceDesign | undefined): boolean {
    const active = changesShape(design);
    if (!active && !this.shaped) return false;
    const g = this.geometry;
    const position = g.getAttribute('position'), normal = g.getAttribute('normal');
    (position.array as Float32Array).set(this.basePosition);
    (normal.array as Float32Array).set(this.baseNormal);
    if (active) {
      const shape: Field = (x, y, z, out) => faceOffset(x, y, z, design!, this.landmarks, out);
      const widen: Field = (x, y, z, out) => neckOffset(x, y, z, design!.neckWidth!, out);
      for (const [region, field] of [[this.head, shape], ...(design!.neckWidth ? [[this.neck, widen] as const] : [])] as const) {
        region.move(position, (v, out) => this.at(v, field, out));
        this.turnNormals(region, field);
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
    g.computeBoundingBox();
    g.computeBoundingSphere();
    this.shaped = active;
    return true;
  }

  /**
   * How far a wider cheek or jaw pushes a hair point beside it. Narrow faces
   * leave hair alone, and long strands return to their own path below the chin.
   */
  pushHair(point: T.Vector3, design: FaceDesign, out: T.Vector3) {
    const y = (point.y - this.eye) * 1000, side = Math.sign(point.x);
    const wide = { jawWidth: Math.max(0, design.jawWidth), cheekWidth: Math.max(0, design.cheekWidth), chinLength: 0, noseLength: 0, noseWidth: 0, lipFullness: 0 };
    faceOffset(side * Math.min(Math.abs(point.x) * 1000, 72), Math.max(y, this.landmarks.jaw), point.z * 1000, wide, this.landmarks, out);
    out.y = 0;
    return out.multiplyScalar((1 - smoothstep(-y, -this.landmarks.chin, -this.landmarks.chin + 70)) / 1000);
  }
}
