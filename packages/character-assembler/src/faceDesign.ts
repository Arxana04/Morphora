import * as T from 'three';
import type { FaceDesign } from '@character-studio/shared-types';
import { headBinding } from './head.js';

const { smoothstep } = T.MathUtils;
/** Share of the true turn given to the shading. The authored face is lit flatter than its shape. */
const SHADING = 0.6;
const bell = (d: number) => Math.exp(-d * d);

/** Rest-space landmarks in millimetres from the eye line. */
interface Landmarks { chin: number; jaw: number; cheek: number; mouth: number; nose: number; bridge: number }
const landmarks: Record<string, Landmarks> = {
  body_male_alex_v2: { chin: -102, jaw: -66, cheek: -30, mouth: -63, nose: -40, bridge: -8 },
  body_female_anya_v2: { chin: -86, jaw: -57, cheek: -26, mouth: -59, nose: -37.5, bridge: -8 },
};

type Shape = Pick<FaceDesign, 'jawWidth' | 'chinLength' | 'cheekWidth' | 'noseLength' | 'noseWidth' | 'lipFullness'>;
export const shapeKeys = ['jawWidth', 'chinLength', 'cheekWidth', 'noseLength', 'noseWidth', 'lipFullness'] as const;
export const changesShape = (d: Shape | undefined) => !!d && shapeKeys.some((k) => d[k] !== 0);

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
  return out.set(dx, dy, dz);
}

/** Edits one head in place. Neutral settings write the authored numbers back. */
export class FaceShaper {
  private readonly basePosition: ArrayLike<number>;
  private readonly baseNormal: ArrayLike<number>;
  private readonly fade: Float32Array;
  private readonly vertices: number[];
  /** Head triangles as local vertex numbers, welded across UV seams. */
  private readonly triangles: Uint32Array;
  private readonly weld: Uint32Array;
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
    this.vertices = pack.vertices;
    this.basePosition = position.array.slice();
    this.baseNormal = normal.array.slice();

    const p = new T.Vector3(), q = new T.Vector3();
    const ring = pack.boundary.map((v) => new T.Vector3().fromBufferAttribute(position, v));
    const segment = new T.Line3();
    this.fade = new Float32Array(this.vertices.length);
    this.weld = new Uint32Array(this.vertices.length);
    const seen = new Map<string, number>();
    const local = new Map<number, number>();
    this.vertices.forEach((v, i) => {
      p.fromBufferAttribute(position, v);
      // Hold the neck ring still, then release at a steady rate: the needles here run
      // front to back, and an even slope keeps them straight. Anya's ring sits right behind her chin.
      let near = Infinity;
      ring.forEach((from, k) => {
        segment.set(from, ring[(k + 1) % ring.length]!);
        near = Math.min(near, segment.closestPointToPoint(p, true, q).distanceTo(p));
      });
      this.fade[i] = Math.min(1, near / (bodyId === 'body_female_anya_v2' ? 0.032 : 0.021));
      const key = `${p.x},${p.y},${p.z}`;
      this.weld[i] = seen.get(key) ?? i;
      if (!seen.has(key)) seen.set(key, i);
      local.set(v, i);
    });
    const triangles: number[] = [];
    for (let t = 0; t < g.index.count; t += 3) {
      const tri = [0, 1, 2].map((k) => local.get(g.index!.getX(t + k)));
      if (tri.every((i) => i !== undefined)) triangles.push(...(tri as number[]));
    }
    this.triangles = Uint32Array.from(triangles);
  }

  /**
   * The authored head has needle triangles whose corners almost share a line, so
   * even a smooth bend can turn one over. Those few stiffen instead.
   */
  private settle(offset: Float64Array) {
    const base = this.basePosition;
    const at = (corner: number, moved: boolean, out: T.Vector3) => {
      const v = this.vertices[corner]! * 3, w = this.weld[corner]! * 3;
      return moved
        ? out.set(Math.fround(base[v]! + offset[w]!), Math.fround(base[v + 1]! + offset[w + 1]!), Math.fround(base[v + 2]! + offset[w + 2]!))
        : out.fromArray(base, v);
    };
    const [a, b, c, rest, now] = Array.from({ length: 5 }, () => new T.Vector3()) as [T.Vector3, T.Vector3, T.Vector3, T.Vector3, T.Vector3];
    const area = (t: number, moved: boolean, out: T.Vector3) => {
      at(this.triangles[t]!, moved, a);
      at(this.triangles[t + 1]!, moved, b).sub(a);
      at(this.triangles[t + 2]!, moved, c).sub(a);
      return out.crossVectors(b, c);
    };
    // Corners of a turned needle join one piece, which moves by its average.
    // Pieces only grow, so this ends. The neck ring never joins.
    const piece = Array.from(this.weld);
    const find = (i: number): number => (piece[i] === i ? i : (piece[i] = find(piece[i]!)));
    const members = new Map<number, number[]>();
    const loose = offset.slice();
    for (let round = 0; round < 40; round++) {
      const grown = new Set<number>();
      for (let t = 0; t < this.triangles.length; t += 3) {
        const size = area(t, false, rest).length();
        // Below a few square microns single precision decides the winding.
        if (size < 1e-10 || area(t, true, now).dot(rest) > 0.05 * size * now.length()) continue;
        const free = [0, 1, 2].map((k) => find(this.triangles[t + k]!)).filter((i) => this.fade[i]);
        const root = free[0]!;
        for (const other of free.slice(1)) {
          if (find(other) === root) continue;
          piece[other] = root;
          members.set(root, [...(members.get(root) ?? [root]), ...(members.get(other) ?? [other])]);
          members.delete(other);
          grown.add(root);
        }
      }
      if (!grown.size) return;
      for (const root of grown) {
        const list = members.get(root);
        if (!list) continue;
        for (let k = 0; k < 3; k++) {
          const mean = list.reduce((sum, i) => sum + loose[i * 3 + k]!, 0) / list.length;
          for (const i of list) offset[i * 3 + k] = mean;
        }
      }
    }
  }

  /**
   * Turns the authored normals by the slope of the movement itself. Measuring the
   * coarse triangles instead would speckle the hard edge of the anime shadow.
   */
  private turnNormals(design: FaceDesign, normal: T.BufferAttribute | T.InterleavedBufferAttribute) {
    const n = new T.Vector3(), before = new T.Vector3(), after = new T.Vector3(), bend = new T.Matrix3();
    const step = 0.5;
    this.vertices.forEach((v, i) => {
      const fade = this.fade[i]!;
      if (!fade) return;
      const at = [this.basePosition[v * 3]! * 1000, (this.basePosition[v * 3 + 1]! - this.eye) * 1000, this.basePosition[v * 3 + 2]! * 1000];
      const e = bend.identity().elements;
      let moved = false;
      for (let axis = 0; axis < 3; axis++) {
        const [lo, hi] = [at.slice(), at.slice()] as [number[], number[]];
        lo[axis]! -= step; hi[axis]! += step;
        faceOffset(lo[0]!, lo[1]!, lo[2]!, design, this.landmarks, before);
        faceOffset(hi[0]!, hi[1]!, hi[2]!, design, this.landmarks, after).sub(before);
        if (after.lengthSq() < 1e-18) continue;
        moved = true;
        after.multiplyScalar((SHADING * fade) / (2 * step));
        e[axis * 3]! += after.x; e[axis * 3 + 1]! += after.y; e[axis * 3 + 2]! += after.z;
      }
      if (!moved) return;
      n.fromArray(this.baseNormal, v * 3).applyMatrix3(bend.invert().transpose()).normalize();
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
      const p = new T.Vector3(), d = new T.Vector3();
      const offset = new Float64Array(this.vertices.length * 3);
      this.vertices.forEach((v, i) => {
        const fade = this.fade[i]!;
        if (!fade) return;
        p.fromArray(this.basePosition, v * 3);
        faceOffset(p.x * 1000, (p.y - this.eye) * 1000, p.z * 1000, design!, this.landmarks, d);
        d.multiplyScalar(fade / 1000).toArray(offset, i * 3);
      });
      this.settle(offset);
      this.vertices.forEach((v, i) => {
        if (!this.fade[i]) return;
        const at = this.weld[i]! * 3;
        for (let k = 0; k < 3; k++) position.setComponent(v, k, this.basePosition[v * 3 + k]! + offset[at + k]!);
      });
      this.turnNormals(design!, normal);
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
