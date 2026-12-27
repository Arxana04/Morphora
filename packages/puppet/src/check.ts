import { clampValues, moveLayer, noSway, roomFor } from './rig.js';
import type { Puppet, PuppetLayer, Values } from './format.js';

/** Poses that break weak puppets. Every puppet has to hold all of them. */
export const safetyPoses: Record<string, Values> = {
  rest: {},
  left: { 'head.yaw': -30 }, right: { 'head.yaw': 30 }, up: { 'head.pitch': 20 }, down: { 'head.pitch': -20 },
  'up left': { 'head.yaw': -30, 'head.pitch': 20 }, 'up right': { 'head.yaw': 30, 'head.pitch': 20 }, 'down left': { 'head.yaw': -30, 'head.pitch': -20 }, 'down right': { 'head.yaw': 30, 'head.pitch': -20 },
  'tilted shut': { 'head.roll': 20, 'eye.left': 1, 'eye.right': 1 },
  'far look, open mouth': { 'head.yaw': 30, 'gaze.x': 1, 'gaze.y': 1, 'mouth.open': 1 },
  'body against head': { 'head.yaw': 30, 'head.roll': -20, 'body.yaw': -15, 'body.lean': 10, 'body.breath': 1 },
  everything: { 'head.yaw': -30, 'head.pitch': -20, 'head.roll': 20, 'body.yaw': -15, 'body.lean': -10, 'body.breath': 1, 'gaze.x': -1, 'gaze.y': -1, 'mouth.open': 0.6, 'mouth.smile': 0.7, 'brow.up': 1, 'eye.left': 0.5 },
};
/** For puppets with arms that move. */
export const armPoses: Record<string, Values> = {
  'arms up': { 'arm.left': 75, 'arm.right': 75 }, 'arms bent': { 'elbow.left': 100, 'elbow.right': 100 }, waving: { 'arm.right': 60, 'elbow.right': 80 },
};

export interface PuppetFinding { pose: string; problem: string }
const length = (a: Float32Array, i: number, j: number) => Math.hypot(a[3 * i]! - a[3 * j]!, a[3 * i + 1]! - a[3 * j + 1]!, a[3 * i + 2]! - a[3 * j + 2]!);

const area = (p: Float32Array, t: Uint32Array, i: number) => { const a = 3 * t[i]!, b = 3 * t[i + 1]!, c = 3 * t[i + 2]!; return (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[c]! - p[a]!) * (p[b + 1]! - p[a + 1]!); };

/** Runs every safety pose and reports what breaks: bad numbers, torn triangles, eyes outside the face, loose hair. */
export function checkPuppet(puppet: Puppet): PuppetFinding[] {
  const found: PuppetFinding[] = [], rooms = puppet.layers.map(roomFor), still = noSway();
  const face = puppet.layers.findIndex((l) => l.part.role === 'face'), hair = puppet.layers.map((l, i) => [l, i] as const).filter(([l]) => l.part.role === 'hair');
  const headPoint = (layer: PuppetLayer, i: number) => layer.weights[3 * i + 2]! > 250;
  for (const [pose, values] of Object.entries({ ...safetyPoses, ...(puppet.header.arms?.some(Boolean) && armPoses) })) {
    const v = clampValues(values, puppet.header.limits);
    puppet.layers.forEach((layer, k) => {
      const { points } = moveLayer(puppet, layer, v, still, rooms[k]!);
      if (!points.every(Number.isFinite)) return void found.push({ pose, problem: `"${layer.part.id}" has a point that is not a number` });
      let torn = 0;
      for (let i = 0; i < layer.triangles.length; i += 3) for (let e = 0; e < 3; e++) {
        const a = layer.triangles[i + e]!, b = layer.triangles[i + ((e + 1) % 3)]!, before = length(layer.points, a, b);
        // Lids and lips may stretch a lot. Nothing may be pulled across the picture.
        if (length(points, a, b) > before * 4 + 0.02) { torn++; break; }
      }
      if (puppet.header.drawing === 'painted') {
        // Flat art that folds over shows its back. Lids and lips may close to nothing, but not turn round.
        let folded = 0;
        for (let i = 0; i < layer.triangles.length; i += 3) { const before = area(layer.points, layer.triangles, i), now = area(points, layer.triangles, i); if (Math.abs(before) > 1e-9 && now * Math.sign(before) < -0.05 * Math.abs(before)) folded++; }
        if (folded > 0.002 * (layer.triangles.length / 3)) found.push({ pose, problem: `"${layer.part.id}" folds over in ${folded} places` });
      }
      if (torn) found.push({ pose, problem: `"${layer.part.id}" is torn in ${torn} places` });
    });
    if (face >= 0) {
      const at = rooms[face]!.points, layer = puppet.layers[face]!;
      let left = Infinity, right = -Infinity, low = Infinity, high = -Infinity;
      for (let i = 0; i < at.length / 3; i++) if (headPoint(layer, i)) { left = Math.min(left, at[3 * i]!); right = Math.max(right, at[3 * i]!); low = Math.min(low, at[3 * i + 1]!); high = Math.max(high, at[3 * i + 1]!); }
      puppet.layers.forEach((l, k) => {
        if (l.part.role !== 'eyes') return;
        const p = rooms[k]!.points; let x = 0, y = 0; const n = p.length / 3;
        for (let i = 0; i < n; i++) { x += p[3 * i]! / n; y += p[3 * i + 1]! / n; }
        if (x < left || x > right || y < low || y > high) found.push({ pose, problem: `"${l.part.id}" is outside the face` });
      });
      for (const [l, k] of hair) {
        // Hair stays as far from the head as it was at rest.
        const p = rooms[k]!.points; let near = 0, all = 0;
        for (let i = 0; i < p.length / 3; i += 9) if (headPoint(l, i) && !(l.sway?.[i])) { all++; if (p[3 * i]! > left - 0.12 && p[3 * i]! < right + 0.12 && p[3 * i + 1]! > low - 0.15 && p[3 * i + 1]! < high + 0.15) near++; }
        if (all && near / all < 0.97) found.push({ pose, problem: `"${l.part.id}" has left the head` });
      }
    }
  }
  return found;
}

/** The largest move of any point between two of `steps` positions on a sweep through all head turns, in metres. */
export function largestJump(puppet: Puppet, steps = 200): number {
  const { yaw, pitch } = puppet.header.limits, still = noSway(), a = puppet.layers.map(roomFor), b = puppet.layers.map(roomFor);
  let far = 0;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps, v = clampValues({ 'head.yaw': yaw * (2 * t - 1), 'head.pitch': pitch * Math.sin(2 * Math.PI * t) }), now = s % 2 ? a : b, last = s % 2 ? b : a;
    puppet.layers.forEach((layer, k) => {
      moveLayer(puppet, layer, v, still, now[k]!);
      if (s) for (let i = 0; i < now[k]!.points.length; i += 3) far = Math.max(far, Math.hypot(now[k]!.points[i]! - last[k]!.points[i]!, now[k]!.points[i + 1]! - last[k]!.points[i + 1]!));
    });
  }
  return far;
}
