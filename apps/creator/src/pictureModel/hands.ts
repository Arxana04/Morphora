// A modeled hand in place of the flat drawn one. The picture gives its length, direction, skin and nail colour.
// The palm faces the body, so the thumb and the index finger are towards the front.
import { distance, rgbToLab, typicalColor, type Lab } from '../photo/color';
import { couldBeSkin } from '../photo/regions';
import { grow, type Art, type Mask } from '../puppet/picture/pixels';
import type { Limb } from './limbs';
import type { Surface } from './tube';

const labOf = (a: Art, i: number): Lab => rgbToLab(a.data[4 * i]!, a.data[4 * i + 1]!, a.data[4 * i + 2]!);

type V = [number, number, number];
export interface HandShape { /** Place of the wrist in pixels, z to the front. */ wrist: V; /** Unit direction of the fingers in the picture. */ along: [number, number]; /** 1 is the character's left hand, on the right of the picture. */ side: 1 | -1; /** Wrist to fingertips. */ long: number; /** Half the width of the arm at the wrist. */ round: number }

const add = (a: V, b: V, t = 1): V => [a[0] + t * b[0], a[1] + t * b[1], a[2] + t * b[2]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Across the hand, away from the back of it: towards the body, and down when the arm is held out. */
export function palmSide([x, y]: [number, number], side: 1 | -1): [number, number] { const a: [number, number] = [y, -x], good = -side * a[0] + a[1]; return good >= 0 ? a : [-a[0], -a[1]]; }

const FINGERS = [
  { from: 0.5, z: 0.142, long: 0.41, r: 0.049, fan: 0.07, curl: 1 }, { from: 0.52, z: 0.047, long: 0.46, r: 0.05, fan: 0.02, curl: 1.1 },
  { from: 0.505, z: -0.048, long: 0.43, r: 0.048, fan: -0.03, curl: 1.25 }, { from: 0.465, z: -0.136, long: 0.34, r: 0.043, fan: -0.09, curl: 1.4 },
];

/**
 * The hand as one closed skin, and its nails. The first half of the texture runs from shade to light, `along` holds how far a point lies
 * from the wrist, as a share of the length.
 */
export function modelHand({ wrist, along, side, long, round }: HandShape): { skin: Surface; nails: Surface } {
  const D: V = [along[0], along[1], 0], [nx, ny] = palmSide(along, side), N: V = [nx, ny, 0], Z: V = [0, 0, 1];
  const skin: Surface = { positions: [], uvs: [], along: [], indices: [] }, nails: Surface = { positions: [], uvs: [], along: [], indices: [] };
  const at = (f: number, z: number, n: number): V => add(add(add(wrist, D, f * long), Z, z * long), N, n * long), far = (p: V) => dot(add(p, wrist, -1), D) / long;
  // Light comes from above and falls on the front and the back alike, as in the pictures.
  const light = (n: V) => 0.5 + 0.5 * Math.max(-1, Math.min(1, -0.62 * n[1] + 0.55 * Math.abs(n[2]) - 0.25 * dot(n, N)));
  const M = 14, put = (s: Surface, p: V, u: number) => { s.positions.push(...p); s.uvs.push(u, 0.5); s.along.push(far(p), 0); return s.positions.length / 3 - 1; };
  /** A round shape along a line of points. It closes in a dome. `across` is the direction of its width. */
  const shape = (line: V[], wide: number[], thick: number[], across: V, power: number, nail: boolean) => {
    const dirs = line.map((_, k) => unit(add(line[Math.min(line.length - 1, k + 1)]!, line[Math.max(0, k - 1)]!, -1))), rows: { c: V; d: V; a: number; b: number }[] = line.map((c, k) => ({ c, d: dirs[k]!, a: wide[k]!, b: thick[k]! })), end = rows.at(-1)!;
    for (const t of [0.4, 0.7, 0.9, 1]) { const q = Math.sqrt(Math.max(0.0004, 1 - t * t)); rows.push({ c: add(end.c, end.d, t * Math.min(end.a, 1.15 * end.b)), d: end.d, a: q * end.a, b: q * end.b }); }
    const first = skin.positions.length / 3, normals: V[] = [], places: V[] = [];
    rows.forEach(({ c, d, a, b }, k) => {
      const w = unit(add(across, d, -dot(across, d))), v0 = cross(d, w), v = dot(v0, N) >= 0 ? v0 : (v0.map((q) => -q) as V), cap = k >= line.length ? [0.4, 0.7, 0.9, 1][k - line.length]! : 0;
      for (let i = 0; i <= M; i++) { const g = (2 * Math.PI * i) / M, x = Math.cos(g), y = Math.sin(g), px = Math.sign(x) * Math.abs(x) ** (2 / power), py = Math.sign(y) * Math.abs(y) ** (2 / power), p = add(add(c, w, a * px), v, b * py), n = unit(add(add(add([0, 0, 0], w, (Math.sign(x) * Math.abs(x) ** (2 - 2 / power)) / a), v, (Math.sign(y) * Math.abs(y) ** (2 - 2 / power)) / b), d, cap ? (cap / Math.max(0.05, Math.sqrt(1 - Math.min(0.99, cap * cap)))) / Math.max(a, b) : 0)); normals.push(n); places.push(p); put(skin, p, light(n)); }
    });
    const W = M + 1, faces = (i: number, j: number, k: number) => { const [a, b, c] = [places[i]!, places[j]!, places[k]!], n = cross(add(b, a, -1), add(c, a, -1)); return dot(n, add(add(normals[i]!, normals[j]!), normals[k]!)) >= 0 ? [i, j, k] : [i, k, j]; };
    for (let k = 1; k < rows.length; k++) for (let i = 1; i <= M; i++) { const b = k * W + i, a = b - 1, c = a - W, e = c + 1; skin.indices.push(...faces(c, a, e).map((q) => q + first), ...faces(e, a, b).map((q) => q + first)); }
    if (!nail) return;
    // A nail lies on the back of the last joint.
    const { c, d, a, b } = end, w = unit(add(across, d, -dot(across, d))), v0 = cross(d, w), v = dot(v0, N) >= 0 ? (v0.map((q) => -q) as V) : v0, start = nails.positions.length / 3, C = 4, R = 4;
    for (let r = 0; r <= R; r++) for (let q = 0; q <= C; q++) { const t = r / R, s = (2 * q) / C - 1, f = -1.15 * a + 2.35 * a * t, slim = Math.sqrt(Math.max(0.05, 1 - (2 * t - 1) ** 4)) * 0.7, over = Math.max(0, f) / (1.2 * a), x = s * slim, low = Math.sqrt(1 - x * x); put(nails, add(add(add(c, d, f), w, x * a), v, 1.1 * b * low * Math.sqrt(1 - 0.75 * Math.min(1, over) ** 2)), 0.5); }
    for (let r = 1; r <= R; r++) for (let q = 1; q <= C; q++) { const j = start + r * (C + 1) + q, i = j - 1, g = i - C - 1, h = g + 1; nails.indices.push(g, i, h, h, i, j); }
  };
  // From the round wrist into the flat palm.
  const steps = [-0.1, 0.05, 0.14, 0.24, 0.34, 0.44, 0.51], blend = (k: number) => [0, 0.2, 0.55, 0.85, 1, 1, 1][k]!, r = round / long, wide = [0, 0.16, 0.175, 0.19, 0.196, 0.192, 0.178], thick = [0, 0.1, 0.098, 0.092, 0.084, 0.072, 0.058];
  shape(steps.map((f) => at(f, 0, 0)), steps.map((_, k) => long * ((1 - blend(k)) * 0.97 * r + blend(k) * wide[k]!)), steps.map((_, k) => long * ((1 - blend(k)) * 0.98 * r + blend(k) * thick[k]!)), Z, 2.4, false);
  // Relaxed fingers bend a little more at every joint.
  for (const q of FINGERS) {
    let p = at(q.from - 0.07, q.z, 0), turn = 0.06; const line = [p], width = [q.r * long], share = [0.12, 0.24, 0.21, 0.17, 0.14, 0.12], bend = [0.05, 0.1, 0.12, 0.1, 0.08, 0.05];
    share.forEach((s, k) => { turn += bend[k]! * q.curl; const d = unit(add(add(add([0, 0, 0], D, Math.cos(turn)), N, Math.sin(turn)), Z, q.fan)); p = add(p, d, s * (q.long + 0.07 - q.r) * long); line.push(p); width.push(q.r * long * (1 - 0.045 * (k + 1))); });
    shape(line, width, width.map((v) => 0.94 * v), Z, 2, true);
  }
  // The thumb leaves the palm at its front edge and points forward and along.
  { let p = at(0.12, 0.085, 0.02); const line = [p], width = [0.066 * long], ways: V[] = [[0.62, 0.7, 0.3], [0.72, 0.6, 0.3], [0.85, 0.42, 0.28], [0.93, 0.28, 0.24]], share = [0.12, 0.11, 0.1, 0.07], size = [0.066, 0.056, 0.055, 0.05];
    ways.forEach(([f, z, n], k) => { p = add(p, unit(add(add(add([0, 0, 0], D, f), Z, z), N, n)), share[k]! * long); line.push(p); width.push(size[k]! * long); });
    // Its nail looks away from the palm and to the front.
    shape(line, width, width.map((v) => 0.92 * v), unit(add(add(Z, D, -0.6), N, 0.5)), 2, true); }
  return { skin, nails };
}

/** Where a bare hand begins, and its colours. Null for gloves, for hands that rest on the body and for ones that are not all there. */
export function drawnHand(l: Limb, front: Art, figure: Mask, skin: Lab, u: number): { at: number; skin: number[]; nail: number[] | null } | null {
  const w = front.width, h = front.height, n = w * h, last = l.line.length - 1; if (l.bend !== 0.5) return null;
  let wrist = Math.round(0.79 * last); for (let k = Math.round(0.73 * last); k <= 0.84 * last; k++) if (l.half[k]! < 0.97 * l.half[wrist]!) wrist = k;
  const o = l.line[wrist]!, tip = l.line[last]!, long = Math.hypot(tip.x - o.x, tip.y - o.y); if (long < 0.3 * u) return null; const dx = (tip.x - o.x) / long, dy = (tip.y - o.y) / long, own: number[] = [];
  for (let i = 0; i < n; i++) if (l.mask[i] && figure[i]) { const x = (i % w) - o.x, y = Math.floor(i / w) - o.y; if (x * dx + y * dy > 0 && Math.abs(x * dy - y * dx) < 0.6 * long) own.push(i); }
  const bareHere = own.filter((i) => { const c = labOf(front, i); return couldBeSkin(c) && distance(c, skin, 0.4) < 16; }); if (own.length < 0.12 * long * long || bareHere.length < 0.55 * own.length) return null;
  const tone = typicalColor(bareHere.map((i) => labOf(front, i))), mean = (list: number[]) => [0, 1, 2].map((k) => list.reduce((t, i) => t + front.data[4 * i + k]!, 0) / list.length), plain = bareHere.filter((i) => distance(labOf(front, i), tone, 0.6) < 5), core = grow(l.mask, w, h, -0.02 * u);
  // Painted nails are redder or of quite another hue, and lie at the tips.
  const painted = own.filter((i) => { const c = labOf(front, i), x = (i % w) - o.x, y = Math.floor(i / w) - o.y; return core[i] && x * dx + y * dy > 0.45 * long && c[0] > 25 && Math.hypot(c[1] - tone[1], c[2] - tone[2]) > 16; });
  // The lit skin, without the soft edges of the drawn lines.
  const lit = (plain.length > 10 ? plain : bareHere).sort((a, b) => labOf(front, b)[0] - labOf(front, a)[0]); return { at: wrist, skin: mean(lit.slice(0, Math.ceil(0.5 * lit.length))), nail: painted.length > Math.max(6, 0.012 * own.length) ? mean(painted) : null };
}
