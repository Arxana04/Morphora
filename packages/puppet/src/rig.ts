import { parameterIds, parameters, type Puppet, type PuppetLayer, type Values } from './format.js';

const RAD = Math.PI / 180;
/** The neck takes a third of every head turn, as a person's does. */
export const NECK_SHARE = 1 / 3;
const EYE_YAW = 16 * RAD, EYE_PITCH = 11 * RAD;
export const HAIR_GROUPS = 3;

export const clampValues = (values: Values, limits?: { yaw: number; pitch: number }): Required<Values> => {
  const out = {} as Required<Values>;
  for (const id of parameterIds) {
    let { min, max } = parameters[id] as { min: number; max: number };
    if (limits && id === 'head.yaw') { min = Math.max(min, -limits.yaw); max = Math.min(max, limits.yaw); }
    if (limits && id === 'head.pitch') { min = Math.max(min, -limits.pitch); max = Math.min(max, limits.pitch); }
    const v = values[id];
    out[id] = v === undefined || !Number.isFinite(v) ? 0 : Math.min(max, Math.max(min, v));
  }
  return out;
};

/** Row-major 3×4: turn, then move. */
type Frame = Float64Array;
const identity = (): Frame => Float64Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0);
/** Yaw about y, then pitch about x, then roll about the view, around a pivot. Positive yaw looks to the viewer's right, positive pitch up. */
export function turnAbout(yaw: number, pitch: number, roll: number, [x, y, z]: readonly [number, number, number]): Frame {
  const cy = Math.cos(yaw * RAD), sy = Math.sin(yaw * RAD), cx = Math.cos(-pitch * RAD), sx = Math.sin(-pitch * RAD), cz = Math.cos(-roll * RAD), sz = Math.sin(-roll * RAD);
  const a = [cz * cy, -sz * cx + cz * sy * sx, sz * sx + cz * sy * cx, sz * cy, cz * cx + sz * sy * sx, -cz * sx + sz * sy * cx, -sy, cy * sx, cy * cx] as const;
  return Float64Array.of(a[0], a[1], a[2], x - a[0] * x - a[1] * y - a[2] * z, a[3], a[4], a[5], y - a[3] * x - a[4] * y - a[5] * z, a[6], a[7], a[8], z - a[6] * x - a[7] * y - a[8] * z);
}
function times(a: Frame, b: Frame): Frame {
  const m = new Float64Array(12);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) m[4 * r + c] = a[4 * r]! * b[c]! + a[4 * r + 1]! * b[4 + c]! + a[4 * r + 2]! * b[8 + c]! + (c === 3 ? a[4 * r + 3]! : 0);
  return m;
}

/** Where the body, neck and head are for these values. */
export function jointFrames({ header }: Puppet, v: Required<Values>): [Frame, Frame, Frame] {
  const [body, neck, head] = header.joints;
  const b = turnAbout(v['body.yaw'], 0, v['body.lean'], body);
  const n = times(b, turnAbout(v['head.yaw'] * NECK_SHARE, v['head.pitch'] * NECK_SHARE, v['head.roll'] * NECK_SHARE, neck));
  return [b, n, times(n, turnAbout(v['head.yaw'] * (1 - NECK_SHARE), v['head.pitch'] * (1 - NECK_SHARE), v['head.roll'] * (1 - NECK_SHARE), head))];
}

/** Hair tips lag behind the head by these amounts, in metres: x and y for the left, middle and right. */
export type Sway = Float64Array;
export const noSway = (): Sway => new Float64Array(2 * HAIR_GROUPS);

export interface Moved { points: Float32Array; normals: Float32Array }
export const roomFor = (layer: PuppetLayer): Moved => ({ points: new Float32Array(layer.points.length), normals: new Float32Array(layer.points.length) });

/**
 * Moves one layer. Shapes come first, in the resting pose, then the eye, then the joints. A smile on a turned head is
 * therefore turned with it. Nothing is allocated for each frame except a few small matrices.
 */
export function moveLayer(puppet: Puppet, layer: PuppetLayer, v: Required<Values>, sway: Sway, out: Moved, frames = jointFrames(puppet, v)): Moved {
  const { points, weights, part } = layer, to = out.points, normals = out.normals, count = points.length / 3;
  to.set(points);
  for (const { id, points: index, offsets } of layer.shapes) {
    const amount = v[id];
    if (!amount) continue;
    for (let i = 0; i < index.length; i++) { const o = 3 * index[i]!; to[o]! += amount * offsets[3 * i]!; to[o + 1]! += amount * offsets[3 * i + 1]!; to[o + 2]! += amount * offsets[3 * i + 2]!; }
  }
  if (layer.limb && puppet.header.arms) puppet.header.arms.forEach((arm, side) => {
    const up = v[side ? 'arm.right' : 'arm.left'], bend = v[side ? 'elbow.right' : 'elbow.left'];
    const reach = v[side ? 'reach.right' : 'reach.left'] * RAD;
    if (!arm || (!up && !bend && !reach)) return;
    // Both arms rise away from the body. Each point turns by its own share, so sleeves bend instead of breaking.
    const [[sx, sy], [ex, ey]] = arm, turn = side ? RAD : -RAD;
    const length = Math.hypot(ex-sx, ey-sy) || 1, dx0 = (ex-sx)/length, dy0 = (ey-sy)/length;
    const shrink = 1-Math.cos(reach), depth = Math.sin(reach);
    for (let i = 0; i < count; i++) {
      const a = layer.limb![4 * i + 2 * side]! / 255, b = layer.limb![4 * i + 2 * side + 1]! / 255, o = 3 * i;
      if (!a && !b) continue;
      // Rotate the forearm out of the drawing plane about the elbow. Preserve
      // length in 3D as its projected length changes during the reach.
      if (b && reach) {
        const d = ((to[o]!-ex)*dx0 + (to[o+1]!-ey)*dy0)*b;
        to[o]! -= d*shrink*dx0; to[o+1]! -= d*shrink*dy0;
        to[o+2]! += d*depth;
      }
      for (const [angle, x, y] of [[b * bend * turn, ex, ey], [a * up * turn, sx, sy]] as const) {
        const c = Math.cos(angle), s = Math.sin(angle), dx = to[o]! - x, dy = to[o + 1]! - y;
        to[o] = x + c * dx - s * dy; to[o + 1] = y + s * dx + c * dy;
      }
    }
  });
  const eye = part.eye === undefined ? null : turnAbout((v['gaze.x'] * EYE_YAW) / RAD, (v['gaze.y'] * EYE_PITCH) / RAD, 0, puppet.header.eyes[part.eye]!), ground = identity();
  const middle = puppet.header.joints[2][0], wide = 0.09, [body, neck, head] = frames, m = new Float64Array(12);
  for (let i = 0; i < count; i++) {
    const o = 3 * i;
    let x = to[o]!, y = to[o + 1]!, z = to[o + 2]!, nx = layer.normals[o]! / 127, ny = layer.normals[o + 1]! / 127, nz = layer.normals[o + 2]! / 127;
    if (eye) { const ex = eye[0]! * x + eye[1]! * y + eye[2]! * z + eye[3]!, ey = eye[4]! * x + eye[5]! * y + eye[6]! * z + eye[7]!; z = eye[8]! * x + eye[9]! * y + eye[10]! * z + eye[11]!; x = ex; y = ey; }
    const wb = weights[o]! / 255, wn = weights[o + 1]! / 255, wh = weights[o + 2]! / 255, rest = 1 - wb - wn - wh;
    let f: Frame = m;
    if (wh > 0.998) f = head; else if (wb > 0.998) f = body;
    else for (let k = 0; k < 12; k++) m[k] = wb * body[k]! + wn * neck[k]! + wh * head[k]! + rest * ground[k]!;
    let px = f[0]! * x + f[1]! * y + f[2]! * z + f[3]!, py = f[4]! * x + f[5]! * y + f[6]! * z + f[7]!;
    const pz = f[8]! * x + f[9]! * y + f[10]! * z + f[11]!;
    if (layer.sway) {
      const s = layer.sway[i]! / 255;
      if (s > 0) {
        // Between the three groups the swing blends, so neighbouring locks stay together.
        const g = Math.min(2, Math.max(0, 1 + (points[o]! - middle) / wide)), a = Math.min(1, Math.floor(g)), t = g - a;
        px += s * (sway[2 * a]! * (1 - t) + sway[2 * a + 2]! * t); py += s * (sway[2 * a + 1]! * (1 - t) + sway[2 * a + 3]! * t);
      }
    }
    to[o] = px; to[o + 1] = py; to[o + 2] = pz;
    const qx = f[0]! * nx + f[1]! * ny + f[2]! * nz, qy = f[4]! * nx + f[5]! * ny + f[6]! * nz; nz = f[8]! * nx + f[9]! * ny + f[10]! * nz; nx = qx; ny = qy;
    normals[o] = nx; normals[o + 1] = ny; normals[o + 2] = nz;
  }
  return out;
}
