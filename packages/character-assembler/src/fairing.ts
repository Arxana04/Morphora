// Adapted from Humanoit's src/head/fairing.js (https://github.com/azakhary/humanoit).
// MIT License, Copyright (c) 2026 Avetis Zakharyan and Humanoit contributors.
// See THIRD_PARTY_NOTICES.md. Humanoit fairs a surface along its normals. Here the
// same hinge energy and solver fair a displacement, so authored creases stay sharp.
import * as T from 'three';

/** Interior edges i-j with their opposite corners k and l: two triangles that form a hinge. */
export function hinges(triangles: ArrayLike<number>): Uint32Array {
  const open = new Map<string, number>();
  const found: number[] = [];
  for (let t = 0; t < triangles.length; t += 3) for (let c = 0; c < 3; c++) {
    const i = triangles[t + c]!, j = triangles[t + ((c + 1) % 3)]!, k = triangles[t + ((c + 2) % 3)]!;
    if (i === j || j === k || k === i) continue;
    const other = open.get(`${j},${i}`);
    if (other === undefined) open.set(`${i},${j}`, k);
    else found.push(i, j, k, other);
  }
  return Uint32Array.from(found);
}

/** The hinge energy of one resting mesh. */
export class DisplacementFairing {
  private readonly ids: number[] = [];
  private readonly weights: number[] = [];
  private readonly area: Float64Array;
  private readonly free: ArrayLike<number>;

  /**
   * Positions in millimetres. Vertices whose `free` is 0 never move. `mirror` names the
   * vertex across the face, or -1. Quads are split differently on the two sides, so such
   * pairs are solved as one unknown to keep the face symmetric.
   */
  constructor(p: ArrayLike<number>, triangles: ArrayLike<number>, free: ArrayLike<number>, private readonly mirror: ArrayLike<number>) {
    this.free = free;
    this.area = new Float64Array(p.length / 3);
    const origin = new T.Vector3(), e = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3();
    for (let t = 0; t < triangles.length; t += 3) {
      const [i, j, k] = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!];
      origin.fromArray(p, 3 * i);
      const third = a.fromArray(p, 3 * j).sub(origin).cross(b.fromArray(p, 3 * k).sub(origin)).length() / 6;
      for (const v of [i, j, k]) this.area[v]! += third;
    }
    const edges = hinges(triangles);
    for (let t = 0; t < edges.length; t += 4) {
      const i = edges[t]!, j = edges[t + 1]!, k = edges[t + 2]!, l = edges[t + 3]!;
      if (!free[i] && !free[j] && !free[k] && !free[l]) continue;
      origin.fromArray(p, 3 * i);
      e.fromArray(p, 3 * j).sub(origin);
      a.fromArray(p, 3 * k).sub(origin);
      b.fromArray(p, 3 * l).sub(origin);
      const length2 = e.lengthSq();
      if (length2 < 1e-12) continue;
      const u = a.dot(e) / length2, v = b.dot(e) / length2;
      const ha = a.addScaledVector(e, -u).length(), hb = b.addScaledVector(e, -v).length();
      if (Math.min(ha, hb) < 1e-6) continue;
      const weight = Math.sqrt((2 * Math.sqrt(length2)) / (ha + hb));
      this.ids.push(i, j, k, l);
      this.weights.push(weight * ((u - 1) / ha + (v - 1) / hb), -weight * (u / ha + v / hb), weight / ha, weight / hb);
    }
  }

  /**
   * Minimizes the change in displacement plus the bend it adds, with a diagonally
   * preconditioned conjugate gradient solve. `reach` is the smoothing length in millimetres.
   */
  fair(offset: Float64Array, reach: number) {
    const { ids, weights: w, area, free, mirror } = this, n = area.length, scale = reach ** 4;
    const mass = new Float64Array(n), diagonal = new Float64Array(n);
    for (let i = 0; i < n; i++) mass[i] = diagonal[i] = Math.max(1e-9, area[i]! / (6 * scale));
    for (let t = 0; t < ids.length; t++) diagonal[ids[t]!]! += w[t]! ** 2;
    const share = (v: Float64Array, flip: number) => {
      for (let i = 0; i < n; i++) {
        const m = mirror[i]!;
        if (m > i) v[m] = flip * (v[i] = (v[i]! + flip * v[m]!) / 2);
      }
    };
    share(diagonal, 1);
    const at = (v: Float64Array, t: number) => w[t]! * v[ids[t]!]! + w[t + 1]! * v[ids[t + 1]!]! + w[t + 2]! * v[ids[t + 2]!]! + w[t + 3]! * v[ids[t + 3]!]!;
    const add = (v: Float64Array, t: number, f: number) => { for (let c = 0; c < 4; c++) v[ids[t + c]!]! += f * w[t + c]!; };
    for (let axis = 0; axis < 3; axis++) {
      const start = new Float64Array(n), x = new Float64Array(n), r = new Float64Array(n), d = new Float64Array(n), q = new Float64Array(n);
      for (let i = 0; i < n; i++) start[i] = offset[i * 3 + axis]!;
      for (let t = 0; t < ids.length; t += 4) add(r, t, -at(start, t));
      // Across the face, x runs the other way.
      const flip = axis ? 1 : -1;
      share(r, flip);
      let energy = 0;
      for (let i = 0; i < n; i++) {
        if (!free[i]) r[i] = 0;
        energy += r[i]! * (d[i] = r[i]! / diagonal[i]!);
      }
      const tolerance = Math.max(1e-18, energy * 1e-10);
      for (let step = 0; step < 180 && energy > tolerance; step++) {
        for (let i = 0; i < n; i++) q[i] = d[i]! * mass[i]!;
        for (let t = 0; t < ids.length; t += 4) add(q, t, at(d, t));
        share(q, flip);
        let dot = 0;
        for (let i = 0; i < n; i++) if (free[i]) dot += d[i]! * q[i]!;
        if (!(dot > 0)) break;
        const alpha = energy / dot;
        let next = 0;
        for (let i = 0; i < n; i++) {
          if (!free[i]) continue;
          x[i]! += alpha * d[i]!;
          r[i]! -= alpha * q[i]!;
          next += r[i]! ** 2 / diagonal[i]!;
        }
        const beta = next / energy;
        for (let i = 0; i < n; i++) if (free[i]) d[i] = r[i]! / diagonal[i]! + beta * d[i]!;
        energy = next;
      }
      for (let i = 0; i < n; i++) offset[i * 3 + axis]! += x[i]!;
    }
  }
}
