// A modeled hand in place of the flat drawn one. The picture gives its length, direction, skin and nail colour.
// The palm faces the body, so the thumb and the index finger are towards the front.
import { distance, rgbToLab, typicalColor, type Lab } from '../photo/color';
import { couldBeSkin } from '../photo/regions';
import { grow, parts, type Art, type Mask } from '../puppet/picture/pixels';
import type { Limb } from './limbs';
import type { Surface } from './tube';

const labOf = (a: Art, i: number): Lab => rgbToLab(a.data[4 * i]!, a.data[4 * i + 1]!, a.data[4 * i + 2]!);

type V = [number, number, number];
export type HandPose = 'relaxed' | 'spread' | 'closed' | 'pointing';
export interface HandShape { /** Place of the wrist in pixels, z to the front. */ wrist: V; /** Unit direction of the fingers in the picture. */ along: [number, number]; /** 1 is the character's left hand, on the right of the picture. */ side: 1 | -1; /** Wrist to fingertips. */ long: number; /** Half the width of the arm at the wrist. */ round: number; /** Only pose the fingers when the drawing supports it. */ pose?: HandPose }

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
export function modelHand({ wrist, along, side, long: seen, round, pose = 'relaxed' }: HandShape): { skin: Surface; nails: Surface } {
  const D: V = [along[0], along[1], 0], [nx, ny] = palmSide(along, side);
  // Visible, separated fingers need a face-on palm. Otherwise keep the original side-on hand.
  const faceOn = pose === 'spread' || pose === 'pointing', N: V = faceOn ? [0, 0, 1] : [nx, ny, 0], Z: V = faceOn ? [nx, ny, 0] : [0, 0, 1];
  // A curled hand has the same finger bones, but their projection is shorter.
  const long = pose === 'closed' ? 1.48 * seen : seen;
  const skin: Surface = { positions: [], uvs: [], along: [], indices: [] }, nails: Surface = { positions: [], uvs: [], along: [], indices: [] };
  const at = (f: number, z: number, n: number): V => add(add(add(wrist, D, f * long), Z, z * long), N, n * long), far = (p: V) => dot(add(p, wrist, -1), D) / seen;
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
  // Bend the three joints along the existing finger lengths; only the index extends in a pointing hand.
  FINGERS.forEach((q, finger) => {
    const curled = pose === 'closed' || (pose === 'pointing' && finger !== 0), straight = pose === 'spread' || (pose === 'pointing' && finger === 0);
    let p = at(q.from - 0.07, q.z, 0), turn = straight ? 0 : 0.06;
    const line = [p], width = [q.r * long], share = [0.12, 0.24, 0.21, 0.17, 0.14, 0.12];
    const bend = curled ? [0.46, 0.78, 0.79, 0.65, 0.43, 0.27] : straight ? [0.01, 0.02, 0.02, 0.02, 0.02, 0.01] : [0.05, 0.1, 0.12, 0.1, 0.08, 0.05];
    const fan = pose === 'spread' ? [0.46, 0.15, -0.17, -0.48][finger]! : curled ? 0 : q.fan;
    const reach = pose === 'pointing' && finger === 0 ? 0.49 : q.long;
    share.forEach((s, k) => { turn += bend[k]! * (curled || straight ? 1 : q.curl); const d = unit(add(add(add([0, 0, 0], D, Math.cos(turn)), N, Math.sin(turn)), Z, fan)); p = add(p, d, s * (reach + 0.07 - q.r) * long); line.push(p); width.push(q.r * long * (1 - 0.045 * (k + 1))); });
    shape(line, width, width.map((v) => 0.94 * v), Z, 2, true);
  });
  // The thumb leaves the palm at its front edge and points forward and along.
  { let p = at(0.12, 0.085, 0.02); const line = [p], width = [0.066 * long], ways: V[] = pose === 'closed' || pose === 'pointing' ? [[0.75, 0.5, 0.3], [0.72, 0.15, 0.48], [0.64, -0.45, 0.38], [0.42, -0.74, 0.24]] : pose === 'spread' ? [[0.45, 0.83, 0.08], [0.57, 0.79, 0.08], [0.72, 0.69, 0.08], [0.8, 0.54, 0.08]] : [[0.62, 0.7, 0.3], [0.72, 0.6, 0.3], [0.85, 0.42, 0.28], [0.93, 0.28, 0.24]], share = [0.12, 0.11, 0.1, 0.07], size = [0.066, 0.056, 0.055, 0.05];
    ways.forEach(([f, z, n], k) => { p = add(p, unit(add(add(add([0, 0, 0], D, f), Z, z), N, n)), share[k]! * long); line.push(p); width.push(size[k]! * long); });
    // Its nail looks away from the palm and to the front.
    shape(line, width, width.map((v) => 0.92 * v), unit(add(add(Z, D, -0.6), N, 0.5)), 2, true); }
  return { skin, nails };
}

/** Look across the wrist-to-tip axis, not the image rows. A run needs two samples and a real gap.
 * A single ambiguous shape must not be interpreted as an individual finger. */
function readPose(on: (along: number, across: number) => boolean, pixels: number): { pose: HandPose; shaped: boolean } {
  // Below this resolution a few aliased pixels could look like separate fingers.
  if (pixels < 24) return { pose: 'relaxed', shaped: false };
  const steps = 48, minimum = Math.max(2, Math.ceil(2 * steps / pixels)), rows: { span: number; runs: number }[] = [];
  for (let k = 0; k < steps; k++) {
    const runs: [number, number][] = []; let start = 0, active = false;
    for (let j = -30; j <= 30; j++) {
      const hit = j < 30 && on((k + 0.5) / steps, j / steps);
      if (hit && !active) { start = j; active = true; }
      if (!hit && active) { if (j - start >= minimum) { const previous = runs.at(-1); if (previous && start - previous[1] < minimum) previous[1] = j; else runs.push([start, j]); } active = false; }
    }
    rows.push({ span: runs.length ? runs.at(-1)![1] - runs[0]![0] : 0, runs: runs.length });
  }
  const window = (a: number, b: number) => rows.slice(Math.round(steps * a), Math.round(steps * b));
  const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;
  const palm = window(0.22, 0.48), width = median(palm.map((r) => r.span)), wrist = median(window(0.04, 0.16).map((r) => r.span));
  if (width < 0.30 * steps || palm.filter((r) => r.runs === 1).length < 0.7 * palm.length) return { pose: 'relaxed', shaped: false };
  let separated = 0;
  for (const row of window(0.5, 0.9)) {
    separated = row.runs >= 3 && row.span > 0.85 * width ? separated + 1 : 0;
    if (separated >= 4) return { pose: 'spread', shaped: true };
  }
  // A pointing finger is a single narrow extension, rather than a tapering mitten or sleeve.
  const distal = window(0.67, 0.90), narrow = median(distal.map((r) => r.span));
  if (narrow >= 0.09 * steps && narrow < 0.45 * width &&
      distal.every((r) => r.runs === 1 && Math.abs(r.span - narrow) < 0.19 * width) &&
      median(window(0.48, 0.59).map((r) => r.span)) > 1.45 * narrow) return { pose: 'pointing', shaped: true };
  // A compact fist swells past the wrist and stays broad until the rounded knuckles.
  const blunt = median(window(0.72, 0.84).map((r) => r.span)), tip = median(window(0.91, 0.99).map((r) => r.span));
  if (width > 0.64 * steps && wrist > 0 && wrist < 0.82 * width &&
      blunt > 0.68 * width && tip > 0.18 * width && tip < 0.72 * width &&
      window(0.48, 0.95).every((r) => r.runs <= 1)) return { pose: 'closed', shaped: true };
  // A rounded palm that widens past a distinct wrist can support a glove, even when individual fingers cannot be read.
  return { pose: 'relaxed', shaped: wrist > 0 && wrist < 0.88 * width && tip > 0.12 * width && tip < 0.72 * width };
}

export interface HandMarkings extends Art { x: number; y: number }
export interface DrawnHand { at: number; skin: number[]; nail: number[] | null; pose: HandPose; glove: boolean; markings?: HandMarkings }

/** Keep small contrasting marks in the interior of a drawn hand, in their original positions and colours.
 * They are paint on the observed side only, not invented wrap-around jewellery or hidden tattoos. */
function handMarkings(art: Art, own: number[], bare: number[], core: Mask, tone: Lab, o: { x: number; y: number }, dx: number, dy: number, long: number): HandMarkings | undefined {
  const w = art.width, h = art.height, selected = new Uint8Array(w * h), skin = new Uint8Array(w * h);
  for (const i of bare) skin[i] = 1;
  for (const i of own) {
    const f = ((i % w - o.x) * dx + (Math.floor(i / w) - o.y) * dy) / long;
    if (core[i] && f > 0.07 && f < 0.73 && distance(labOf(art, i), tone, 0.8) > 21) selected[i] = 1;
  }
  const marks: number[] = [];
  for (const group of parts(selected, w)) {
    if (group.length < Math.max(3, 0.001 * long * long) || group.length > 0.12 * own.length) continue;
    // Thin lines along the fingers are drawing strokes, not surface markings. Measure in the wrist frame
    // so a tilted hand has the same rule; keep compact patches and narrow bands across the fingers.
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const i of group) {
      const x = i % w - o.x, y = Math.floor(i / w) - o.y, a = x * dx + y * dy, b = -x * dy + y * dx;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
    }
    const length = a1 - a0 + 1, width = b1 - b0 + 1;
    if (length >= Math.max(5, 0.12 * long) && width <= 0.35 * length &&
        group.length / length <= Math.max(2.5, 0.055 * long)) continue;
    // A contrasting patch must have nearby skin on its own side of the wrist, not be a cuff or background.
    let near = 0;
    for (const i of group) {
      const x = i % w, y = Math.floor(i / w), r = Math.max(2, Math.round(0.045 * long));
      if (y >= r && y + r < h && x >= r && x + r < w && (skin[i - r] || skin[i + r] || skin[i - r * w] || skin[i + r * w])) near++;
    }
    if (near >= 0.45 * group.length) marks.push(...group);
  }
  if (!marks.length) return undefined;
  let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (const i of marks) { x0 = Math.min(x0, i % w); x1 = Math.max(x1, i % w); y0 = Math.min(y0, Math.floor(i / w)); y1 = Math.max(y1, Math.floor(i / w)); }
  // Transparent padding also makes sampling outside the crop harmless.
  x0--; x1++; y0--; y1++;
  const width = x1 - x0 + 1, height = y1 - y0 + 1, data = new Uint8ClampedArray(width * height * 4);
  for (const i of marks) data.set(art.data.subarray(4 * i, 4 * i + 4), 4 * ((Math.floor(i / w) - y0) * width + i % w - x0));
  return { x: x0, y: y0, width, height, data };
}

/** Project the actual marks on front-facing triangles only. The original hand remains underneath. */
export function modelHandMarkings(hand: Surface, marks: HandMarkings, long: number): Surface {
  const out: Surface = { positions: [], uvs: [], along: [], indices: [], flat: 0 };
  const at = (i: number): V => [hand.positions[3 * i]!, hand.positions[3 * i + 1]!, hand.positions[3 * i + 2]!];
  for (let k = 0; k < hand.indices.length; k += 3) {
    const ids = hand.indices.slice(k, k + 3), [a, b, c] = ids.map(at) as [V, V, V];
    const normal = unit(cross(add(b, a, -1), add(c, a, -1)));
    if (normal[2] < 0.2) continue;
    const vertices = [a, b, c];
    if (Math.max(...vertices.map((p) => p[0])) < marks.x || Math.min(...vertices.map((p) => p[0])) > marks.x + marks.width ||
        Math.max(...vertices.map((p) => p[1])) < marks.y || Math.min(...vertices.map((p) => p[1])) > marks.y + marks.height) continue;
    for (let j = 0; j < 3; j++) {
      const p = vertices[j]!, i = ids[j]!;
      out.indices.push(out.positions.length / 3); out.positions.push(p[0], p[1], p[2] + 0.001 * long);
      out.uvs.push((p[0] - marks.x + 0.5) / marks.width, (p[1] - marks.y + 0.5) / marks.height);
      out.along.push(hand.along[2 * i]!, hand.along[2 * i + 1]!);
    }
  }
  return out;
}

/** Where a hand begins, its reliable silhouette pose and colours. Unclear hands keep the old relaxed model, or remain flat. */
export function drawnHand(l: Limb, front: Art, figure: Mask, skin: Lab, u: number): DrawnHand | null {
  const w = front.width, h = front.height, n = w * h, last = l.line.length - 1;
  let wrist = Math.round(0.79 * last); for (let k = Math.round(0.73 * last); k <= 0.84 * last; k++) if (l.half[k]! < 0.97 * l.half[wrist]!) wrist = k;
  const o = l.line[wrist]!, tip = l.line[last]!, long = Math.hypot(tip.x - o.x, tip.y - o.y); if (long < 0.3 * u) return null; const dx = (tip.x - o.x) / long, dy = (tip.y - o.y) / long, own: number[] = [];
  for (let i = 0; i < n; i++) if (l.mask[i] && figure[i]) { const x = (i % w) - o.x, y = Math.floor(i / w) - o.y; if (x * dx + y * dy > 0 && Math.abs(x * dy - y * dx) < 0.6 * long) own.push(i); }
  if (own.length < 0.12 * long * long) return null;
  const bareHere = own.filter((i) => { const c = labOf(front, i); return couldBeSkin(c) && distance(c, skin, 0.4) < 16; });
  const bare = bareHere.length >= 0.55 * own.length, glove = !bare, mean = (list: number[]) => [0, 1, 2].map((k) => list.reduce((t, i) => t + front.data[4 * i + k]!, 0) / list.length);
  // On a bent arm, only a clearly separate skin-coloured outline is trustworthy.
  const pixels = new Set(l.bend !== 0.5 && bare ? bareHere : own);
  const { pose, shaped } = readPose((f, a) => {
    const x = Math.round(o.x + long * (f * dx - a * dy)), y = Math.round(o.y + long * (f * dy + a * dx));
    return x >= 0 && x < w && y >= 0 && y < h && pixels.has(y * w + x);
  }, long);
  if (l.bend !== 0.5 && (pose === 'relaxed' || glove)) return null;
  if (glove) {
    // A glove must have both a hand silhouette and a coherent colour separated from the sleeve.
    // In particular, do not turn a long sleeve ending in a rectangle into five new fingers.
    if (!shaped || bareHere.length > 0.18 * own.length) return null;
    const tone = typicalColor(own.map((i) => labOf(front, i))), same = own.filter((i) => distance(labOf(front, i), tone, 0.6) < 12);
    if (same.length < 0.75 * own.length) return null;
    const cuff: Lab[] = [];
    for (let i = 0; i < n; i++) if (l.mask[i] && figure[i]) {
      const x = i % w - o.x, y = Math.floor(i / w) - o.y, f = (x * dx + y * dy) / long;
      if (f > -0.35 && f < -0.17 && Math.abs(x * dy - y * dx) < 0.7 * l.half[wrist]!) cuff.push(labOf(front, i));
    }
    if (cuff.length < 6 || distance(tone, typicalColor(cuff), 0.75) < 13) return null;
    return { at: wrist, skin: mean(same), nail: null, pose, glove: true };
  }
  const tone = typicalColor(bareHere.map((i) => labOf(front, i))), plain = bareHere.filter((i) => distance(labOf(front, i), tone, 0.6) < 5), core = grow(l.mask, w, h, -0.02 * u);
  // Painted nails are redder or of quite another hue, and lie at the tips.
  const painted = own.filter((i) => { const c = labOf(front, i), x = (i % w) - o.x, y = Math.floor(i / w) - o.y; return core[i] && x * dx + y * dy > 0.73 * long && c[0] > 25 && Math.hypot(c[1] - tone[1], c[2] - tone[2]) > 16; });
  // The lit skin, without the soft edges of the drawn lines.
  const lit = (plain.length > 10 ? plain : bareHere).sort((a, b) => labOf(front, b)[0] - labOf(front, a)[0]); return { at: wrist, skin: mean(lit.slice(0, Math.ceil(0.5 * lit.length))), nail: painted.length > Math.max(6, 0.012 * own.length) ? mean(painted) : null, pose, glove: false, markings: handMarkings(front, own, bareHere, core, tone, o, dx, dy, long) };
}
