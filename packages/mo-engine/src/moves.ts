// Fixed moves for tuning and tests. Each gives the region's world pose at a time in seconds.
import type { SideInput } from './tissue.js';

export interface Pose { position: [number, number, number]; rotation: [number, number, number, number] }
export type Move = (t: number) => Pose;

const ease = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * c * (c * (6 * c - 15) + 10); };
function turn(yaw: number, pitch: number): [number, number, number, number] {
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cx = Math.cos(pitch / 2), sx = Math.sin(pitch / 2);
  return [cy * sx, sy * cx, -sy * sx, cy * cx];
}
const upright = turn(0, 0);
const CHEST = 1.25;

/** Seconds after the start when the body is standing still again. */
export const JUMP = { takeOff: 0.4, landing: 0.9, still: 1.15 };

export const moves = {
  still: () => ({ position: [0, CHEST, 0], rotation: upright }),
  walk: (t) => ({ position: [0.015 * Math.sin(2 * Math.PI * 0.9 * t), CHEST + 0.018 * Math.cos(2 * Math.PI * 1.8 * t), 1.3 * t], rotation: turn(0.06 * Math.sin(2 * Math.PI * 0.9 * t), 0.04) }),
  run: (t) => ({ position: [0.01 * Math.sin(2 * Math.PI * 1.4 * t), CHEST + 0.04 * Math.cos(2 * Math.PI * 2.8 * t), 3 * t], rotation: turn(0.1 * Math.sin(2 * Math.PI * 1.4 * t), 0.12) }),
  /** Crouch, rise, fly for half a second, land and take the landing with the knees. */
  jump: (t) => {
    const { takeOff, landing, still } = JUMP, flight = landing - takeOff, up = 0.5 * 9.81 * flight;
    let y = 0;
    if (t < 0.25) y = -0.12 * ease(t / 0.25);
    else if (t < takeOff) { const s = (t - 0.25) / (takeOff - 0.25), d = takeOff - 0.25; y = -0.12 * (1 - s) * (1 - s) * (1 + 2 * s) + s * s * (s - 1) * d * up; }
    else if (t < landing) { const s = t - takeOff; y = up * s - 0.5 * 9.81 * s * s; }
    else if (t < still) { const d = still - landing, s = (t - landing) / d; y = s * (1 - s) * (1 - s) * d * -up; }
    return { position: [0, CHEST + y, 0], rotation: upright };
  },
  turn: (t) => ({ position: [0, CHEST, 0], rotation: turn(1.6 * ease((t - 0.2) / 0.45), 0) }),
  bow: (t) => ({ position: [0, CHEST - 0.12 * ease(t / 0.9), 0.2 * ease(t / 0.9)], rotation: turn(0, 1.1 * ease(t / 0.9)) }),
  lieDown: (t) => ({ position: [0, CHEST - 1.05 * ease(t / 1.6), -0.6 * ease(t / 1.6)], rotation: turn(0, -1.5 * ease(t / 1.6)) }),
} satisfies Record<string, Move>;
export type MoveId = keyof typeof moves;

/** Half an ellipsoid of skin on a flat wall, for tuning and tests without a character. */
export function sampleSide(sign: number, radius = 0.06, depth = 0.055): SideInput {
  const rings = 14, around = 28, centre: [number, number, number] = [sign * 0.085, 0, 0.09], positions: number[] = [], triangles: number[] = [];
  // The dome sits in a flat patch wide enough to hold the whole faded edge.
  const outer = radius * 1.75;
  positions.push(centre[0], centre[1], centre[2] + depth);
  for (let r = 1; r <= rings; r++) for (let a = 0; a < around; a++) {
    const d = (outer * r) / rings, angle = (2 * Math.PI * a) / around;
    positions.push(centre[0] + d * Math.cos(angle), centre[1] + d * Math.sin(angle), centre[2] + (d < radius ? depth * Math.sqrt(1 - (d / radius) ** 2) : 0));
  }
  for (let a = 0; a < around; a++) triangles.push(0, 1 + a, 1 + ((a + 1) % around));
  for (let r = 0; r < rings - 1; r++) for (let a = 0; a < around; a++) {
    const i = 1 + r * around + a, j = 1 + r * around + ((a + 1) % around);
    triangles.push(i, i + around, j, j, i + around, j + around);
  }
  const volume = (2 / 3) * Math.PI * radius * radius * depth;
  return { shape: { centre, radius: [outer, outer, outer], depth, volume }, skin: { positions, triangles } };
}
