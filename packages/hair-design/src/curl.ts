// SPDX-License-Identifier: Apache-2.0
// Curl mathematics adapted from GroomLab (Copyright 2026 Nick Rutlinh) by way of
// Humanoit's src/hair-studio/lock-curl.js (Copyright 2026 Avetis Zakharyan).
// Modified for Morphora: TypeScript, metres, one path at a time, lengths always
// preserved. See THIRD_PARTY_NOTICES.md in this package.
import { MathUtils, Vector3 } from 'three';

export interface Curl {
  /** Metres. */
  radius: number;
  /** Metres of lock per full turn. */
  pitch: number;
  /** Fraction of the lock that stays straight. */
  start: number;
  /** -1..1, unique per lock. */
  noise: number;
  /** Mirrors the winding on the other side of the head. */
  side: 1 | -1;
}

/** Winds a path around its own axis while keeping every segment's length. */
export function curlPath(points: Vector3[], { radius, pitch, start, noise, side }: Curl): Vector3[] {
  const last = points.length - 1;
  if (radius <= 0 || last < 3) return points;
  const arc = [0];
  for (let i = 1; i <= last; i++) arc.push(arc[i - 1]! + points[i]!.distanceTo(points[i - 1]!));
  const total = arc[last]!;
  const onset = Math.max(0.012, total * start);
  if (total - onset < 0.006) return points;
  // Keep at least four stations per turn so a sparse path cannot alias.
  const turn = Math.max(pitch * (1 + 0.13 * noise), (4 * total) / last);
  const plane = new Vector3(1, 0, 0);
  const out = [points[0]!.clone()];
  const delta = new Vector3();
  for (let i = 1; i <= last; i++) {
    const p = points[i]!;
    const s = arc[i]!;
    if (s <= onset) {
      out.push(p.clone());
      continue;
    }
    const axis = points[Math.min(last, i + 2)]!.clone().sub(points[Math.max(0, i - 2)]!);
    if (axis.lengthSq() < 1e-12) axis.set(0, -1, 0);
    axis.normalize();
    plane.addScaledVector(axis, -plane.dot(axis));
    if (plane.lengthSq() < 1e-6) plane.set(0, 0, 1).cross(axis);
    if (plane.lengthSq() < 1e-6) plane.set(0, 1, 0).cross(axis);
    plane.normalize();
    const reach = MathUtils.smoothstep(s - onset, 0, Math.min(turn * 0.38, (total - onset) * 0.7));
    const r = radius * (1 + 0.18 * noise) * reach;
    const angle = 2.2 + noise * 2.3 + (2 * Math.PI * (s - total)) / turn;
    const normal = new Vector3().crossVectors(axis, plane);
    const offset = plane.clone().multiplyScalar(side * r * Math.cos(angle))
      .addScaledVector(normal, r * 0.72 * Math.sin(angle));
    // Project each increment back to its length: tight curls shorten the
    // hanging length instead of stretching the lock.
    const step = p.clone().sub(points[i - 1]!).add(offset).sub(delta);
    if (step.lengthSq() < 1e-14) step.copy(p).sub(points[i - 1]!);
    out.push(out[i - 1]!.clone().add(step.setLength(s - arc[i - 1]!)));
    delta.copy(offset);
  }
  return out;
}
