// Cuts one front picture into layers that can move. A visible pixel always keeps its own colour, so the layers laid
// back on each other are the picture again. Only what was hidden is filled in, from the colours around it.
import { typicalColor, chroma, distance, labAt, rgbToLab, type Lab } from '../../photo/color';
import { couldBeSkin, frameFromLandmarks, fromHead, type FaceFrame, type Point } from '../../photo/regions';
import { clamp, distanceTo, extend, grow, parts, polygon, spread, touching, type Art, type Mask } from './pixels';

export type LayerKind = 'back hair' | 'body' | 'face' | 'eye white' | 'iris' | 'lashes' | 'brow' | 'lower lip' | 'upper lip' | 'hair';
export interface PictureLayer {
  kind: LayerKind;
  /** 0 is the eye on the viewer's left. */
  side?: 0 | 1;
  x: number; y: number; width: number; height: number;
  data: Uint8ClampedArray;
}
export interface EyeShape { x0: number; x1: number; /** Height of the lids across the eye, from x0 to x1. */ upper: number[]; lower: number[]; iris: { x: number; y: number; rx: number; ry: number } }
export interface MouthShape { x0: number; x1: number; /** Where the lips meet, from x0 to x1. */ line: number[]; dark: [number, number, number] }
export interface ArmShape { shoulder: Point; elbow: Point; wrist: Point; end: Point; pit: Point; width: number; /** Where the arm begins, seen from the body, from the armpit down to its end. */ inner: number[] }
export interface PictureSplit {
  width: number; height: number;
  frame: FaceFrame;
  /** Half the width of the face and of the hair, and where the chin is, in pixels. */
  half: number; hairHalf: number; /** Shaded hair ends that hang behind the body. */ far?: Mask; chin: number; neck: { x: number; y: number; half: number };
  bottom: number;
  /** Back to front. */
  layers: PictureLayer[];
  eyes: [EyeShape, EyeShape]; mouth: MouthShape;
  arms: [ArmShape | null, ArmShape | null];
  /** The picture as the layers were cut from it: clean edges on a clear ground. */
  cutout: Art;
  notes: string[];
}
export interface SplitInput { art: Art; /** The figure without its background. */ figure: Mask; hair: Mask; /** 478 face points in pixels of `art`. */ face: Point[]; clear: boolean; /** Width of the blurred edge of an enlarged picture, in pixels. */ soft?: number }

export class PictureSplitError extends Error {}

const OVAL = [454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234];
const LIDS = [[[33, 246, 161, 160, 159, 158, 157, 173, 133], [33, 7, 163, 144, 145, 153, 154, 155, 133]], [[362, 398, 384, 385, 386, 387, 388, 466, 263], [362, 382, 381, 380, 374, 373, 390, 249, 263]]] as const;
const BROWS = [[70, 63, 105, 66, 107, 55, 65, 52, 53, 46], [300, 293, 334, 296, 336, 285, 295, 282, 283, 276]] as const;
const LIPS = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146] as const;
const MEET = [[61, 61], [78, 78], [191, 95], [80, 88], [81, 178], [82, 87], [13, 14], [312, 317], [311, 402], [310, 318], [415, 324], [308, 308], [291, 291]] as const;

/** Height of a line of points at `x`. */
function along(points: Point[], x: number): number {
  const p = [...points].sort((a, b) => a.x - b.x);
  if (x <= p[0]!.x) return p[0]!.y;
  for (let i = 1; i < p.length; i++) if (x <= p[i]!.x) { const a = p[i - 1]!, b = p[i]!; return b.x - a.x < 1e-6 ? b.y : a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y); }
  return p.at(-1)!.y;
}
const sample = (points: Point[], x0: number, x1: number, n = 17) => Array.from({ length: n }, (_, i) => along(points, x0 + ((x1 - x0) * i) / (n - 1)));

/** Edge pixels hold a mix of figure and background. This takes the background out again. */
export function cutOut({ data, width: w, height: h }: Art, figure: Mask, clear: boolean, /** Width of the blurred edge, in pixels. */ soft = 1.5): { rgb: Float32Array; alpha: Float32Array } {
  const n = w * h, rgb = new Float32Array(3 * n), alpha = new Float32Array(n);
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) rgb[3 * i + k] = data[4 * i + k]!; alpha[i] = clear ? data[4 * i + 3]! / 255 : figure[i] ? 1 : 0; }
  const inside = distanceTo(figure, w, h, 0), outside = distanceTo(figure, w, h, 1), all = new Uint8Array(n).fill(1);
  const inner = Float32Array.from(rgb), outer = Float32Array.from(rgb), deep = new Uint8Array(n), far = new Uint8Array(n);
  for (let i = 0; i < n; i++) { deep[i] = Number(figure[i] && inside[i]! > soft); far[i] = Number(!figure[i] && outside[i]! > soft + 1); }
  extend(inner, deep, all, w, h);
  if (!clear) extend(outer, far, all, w, h);
  for (let i = 0; i < n; i++) {
    if (clear) { if (alpha[i]! < 0.98) for (let k = 0; k < 3; k++) rgb[3 * i + k] = inner[3 * i + k]!; continue; }
    if (deep[i] || outside[i]! > soft + 1) continue;
    let dot = 0, long = 0;
    for (let k = 0; k < 3; k++) { const f = inner[3 * i + k]! - outer[3 * i + k]!; dot += f * (rgb[3 * i + k]! - outer[3 * i + k]!); long += f * f; }
    if (long < 300) continue;
    const a = clamp(dot / long);
    alpha[i] = a < 0.06 ? 0 : a > 0.96 ? 1 : a;
    if (alpha[i]! > 0 && alpha[i]! < 1) for (let k = 0; k < 3; k++) rgb[3 * i + k] = clamp((rgb[3 * i + k]! - (1 - a) * outer[3 * i + k]!) / a, 0, 255);
  }
  return { rgb, alpha };
}

export function splitPicture({ art, figure, hair: roughHair, face, clear, soft }: SplitInput): PictureSplit {
  const { width: w, height: h } = art, n = w * h, notes: string[] = [], frame = frameFromLandmarks(face), u = frame.unit;
  if (u < 28) throw new PictureSplitError(`The face is only ${Math.round(2 * u)} pixels tall in this picture. Use a larger picture.`);
  if (frame.turn > 0.42) throw new PictureSplitError('The face is turned to the side. Use a picture that looks straight at you.');
  if (Math.abs(frame.roll) > 0.3) throw new PictureSplitError('The head is tilted. Use a picture with an upright head.');
  const { rgb, alpha } = cutOut(art, figure, clear, soft), lab = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) lab.set(rgbToLab(rgb[3 * i]!, rgb[3 * i + 1]!, rgb[3 * i + 2]!), 3 * i);
  const at = (i: number): Lab => labAt(lab, i), seen = (i: number) => alpha[i]! > 0;
  const index = (p: Point) => clamp(Math.round(p.y), 0, h - 1) * w + clamp(Math.round(p.x), 0, w - 1);

  // The colour of the lit skin: the middle of the cheeks, nose and forehead points that are not under hair.
  const skins = [50, 280, 205, 425, 4, 195, 151, 9, 101, 330].map((k) => index(face[k]!)).filter((i) => !roughHair[i] && seen(i)).map(at).sort((a, b) => a[0] - b[0]);
  const skin: Lab = skins[skins.length >> 1] ?? [80, 14, 18];

  // Hair, with its own drawn outline. The model's mask is coarse, so its edge follows the colours.
  // Eyes and brows can have the colour of the hair, so nothing near them is added to it.
  const kept = new Uint8Array(n);
  for (const [k, ids] of [...LIDS.map(([a, b]) => [...a, ...[...b].reverse()]), ...BROWS].entries()) { const area = grow(polygon(ids.map((p) => face[p]!), w, h), w, h, (k < 2 ? 0.1 : 0.025) * u); for (let i = 0; i < n; i++) if (area[i]) kept[i] = 1; }
  const { hair, loose, far } = hairOf(lab, alpha, roughHair, w, h, Math.max(3, 0.07 * u), kept, skin, frame, face);

  // The head: the jaw as drawn, a rounded skull hidden under the hair, and the ears.
  const jaw = OVAL.map((k) => face[k]!), centre = fromHead(frame, 0, 0.35);
  const push = jaw.map((p, k) => {
    if (k < 2 || k > jaw.length - 3) return 0;
    const dx = p.x - centre.x, dy = p.y - centre.y, long = Math.hypot(dx, dy) || 1;
    // The first drop in brightness is the drawn jaw or the shadow under it. The line ends at its darkest place.
    let start: number | null = null, best = 0, dark = Infinity, lit = -Infinity;
    for (let t = -0.1 * u; t <= 0.08 * u; t += 0.5) {
      const i = index({ x: p.x + (dx / long) * t, y: p.y + (dy / long) * t }), L = lab[3 * i]!;
      if (hair[i] || !seen(i)) break;
      if (start === null) { lit = Math.max(lit, L); if (L < lit - 7) start = t; }
      if (start !== null) { if (t > start + 0.045 * u) break; if (L < dark) { dark = L; best = t; } }
    }
    return start === null ? null : best + 0.5;
  });
  const steady = push.map((_, k) => { const near = push.slice(Math.max(0, k - 3), k + 4).filter((v): v is number => v !== null).sort((a, b) => a - b); return near[near.length >> 1] ?? 0; });
  const contour = jaw.map((p, k) => { const dx = p.x - centre.x, dy = p.y - centre.y, long = Math.hypot(dx, dy) || 1; return { x: p.x + (dx / long) * steady[k]!, y: p.y + (dy / long) * steady[k]! }; });
  const half = Math.abs(jaw[0]!.x - jaw.at(-1)!.x) / 2;
  let chin = contour[10]!.y;
  let crown = h;
  for (let y = 0; y < h && crown === h; y++) for (let x = Math.max(0, Math.round(frame.x - half)); x < Math.min(w, frame.x + half); x++) if (alpha[y * w + x]! > 0.5) { crown = y; break; }
  const top = Math.min(frame.y - 0.5 * u, crown + 0.14 * u), skull: Point[] = [];
  for (let k = 1; k < 24; k++) { const t = Math.PI * (k / 24), left = jaw.at(-1)!, right = jaw[0]!; skull.push({ x: frame.x - ((left.x - right.x) / -2) * Math.cos(t) * 0.99, y: (left.y + right.y) / 2 - ((left.y + right.y) / 2 - top) * Math.sin(t) ** 0.8 }); }
  const headShape = polygon([...contour, ...skull], w, h), head = new Uint8Array(n), drawn = drawnFace(lab, alpha, hair, w, h, frame, half, chin, skin);
  if (drawn) for (let y = Math.round(frame.y - 0.2 * u); y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (y > drawn.level) headShape[i] = Number(drawn.mask[i] || (headShape[i] && y < frame.y + 0.5 * u)); else if (drawn.mask[i]) headShape[i] = 1; }
  if (drawn) chin = drawn.chin;
  const ear = new Uint8Array(n);
  for (let y = Math.max(0, Math.round(frame.y - 0.45 * u)); y < Math.min(h, frame.y + 0.62 * u); y++) for (let x = Math.max(0, Math.round(frame.x - half - 0.45 * u)); x < Math.min(w, frame.x + half + 0.45 * u); x++) {
    const i = y * w + x;
    if (!hair[i] && seen(i) && Math.abs(x - frame.x) > 0.8 * half && couldBeSkin(at(i))) ear[i] = 1;
  }
  const ears = grow(touching(ear, headShape, w), w, h, 0.03 * u + 1);
  for (let i = 0; i < n; i++) head[i] = Number((headShape[i] && alpha[i]! > 0.98) || ((headShape[i] || ears[i]) && !hair[i] && seen(i)));
  // What is neither hair nor head nor hangs on the body is the outline of the hair.
  const rest = Uint8Array.from(head, (v, i) => Number(!v && !hair[i] && !loose[i] && seen(i))), solid = grow(rest, w, h, -1.5), main = new Uint8Array(n);
  // Long hair can cut an arm off from the body. A big piece that reaches far below the hair of the head is still no hair.
  parts(solid, w).forEach((part, k) => { if (k === 0 || (part.length > 0.3 * u * u && part.some((i) => Math.floor(i / w) > chin + 1.4 * u))) for (const i of part) main[i] = 1; });
  const trunk = grow(main, w, h, 3);
  for (let i = 0; i < n; i++) if (rest[i] && !trunk[i] && Math.floor(i / w) < chin + 1.2 * u && !(Math.floor(i / w) > chin - 0.1 * u && Math.abs((i % w) - frame.x) < 0.7 * half)) hair[i] = 1;
  // Half-covered pixels along a strand are hair, or they would stay behind on the skin.
  const beside = grow(hair, w, h, 2);
  for (let i = 0; i < n; i++) if (head[i] && beside[i] && !hair[i] && !kept[i] && !loose[i] && distance(at(i), skin, 0.6) > 9 && lab[3 * i]! < skin[0] + 3) hair[i] = 1;
  const visible = Uint8Array.from(head, (v, i) => Number(v && !hair[i] && !loose[i]));

  // Drawn features on the face: whatever is clearly not skin.
  const mark = (i: number, limit = 9) => { const c = at(i); return distance(c, skin, c[0] < skin[0] ? 0.75 : 0.4) > limit || (c[0] > skin[0] + 3 && chroma(c) < 0.5 * chroma(skin)); };
  const box = (x0: number, y0: number, x1: number, y1: number, test: (i: number, x: number, y: number) => boolean): Mask => {
    const out = new Uint8Array(n);
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(h - 1, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(w - 1, x1); x++) { const i = y * w + x; if (visible[i] && test(i, x, y)) out[i] = 1; }
    return out;
  };
  const taken = new Uint8Array(n), take = (m: Mask) => { for (let i = 0; i < n; i++) if (m[i]) taken[i] = 1; };
  const pieces: { kind: LayerKind; side?: 0 | 1; mask: Mask; soft?: number; colors?: Float32Array }[] = [];

  const hairL: number[] = []; for (let i = 0; i < n; i += 13) if (hair[i]) hairL.push(lab[3 * i]!); hairL.sort((a, b) => a - b); const hairLight = hairL[hairL.length >> 1] ?? 0;
  const eyes = LIDS.map(([upperIds, lowerIds], side) => {
    let upper: Point[] = upperIds.map((k) => face[k]!), lower: Point[] = lowerIds.map((k) => face[k]!), x0 = Math.min(...upper.map((p) => p.x)), x1 = Math.max(...upper.map((p) => p.x)), wide = x1 - x0;
    const tall = Math.max(...lower.map((p) => p.y)) - Math.min(...upper.map((p) => p.y));
    let ring = polygon([...upper, ...[...lower].reverse()], w, h);
    const browLow = Math.max(...BROWS[side]!.slice(5).map((k) => face[k]!.y)), y0 = Math.max(browLow + 0.35 * (Math.min(...upper.map((p) => p.y)) - browLow), Math.min(...upper.map((p) => p.y)) - 0.7 * tall), y1 = Math.max(...lower.map((p) => p.y)) + 0.45 * tall;
    const near = box(x0 - 0.4 * wide, y0, x1 + 0.4 * wide, y1, (i) => !!ring[i] || mark(i, 13)), patch = touching(near, ring, w);
    const whitish = (i: number) => { const v = at(i); return v[0] > 68 && chroma(v) < Math.max(Math.min(9, 0.6 * chroma(skin)), 0.55 * chroma(skin)); };
    // Drawn eyes are often larger than the points say. White and iris continue the opening up to the lids.
    const open = touching(Uint8Array.from(patch, (v, i) => Number(v && (ring[i] || whitish(i) || (at(i)[0] > 45 && chroma(at(i)) > 1.4 * chroma(skin) + 6)))), ring, w), columns: { x: number; a: number; b: number }[] = [];
    for (let x = Math.max(0, Math.round(x0 - 0.35 * wide)); x <= Math.min(w - 1, x1 + 0.35 * wide); x++) { let a = -1, b = -1; for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(h - 1, y1); y++) if (open[y * w + x]) { if (a < 0) a = y; b = y; } if (a >= 0) columns.push({ x, a, b }); }
    if (columns.length > 5) {
      const mean = (k: number, key: 'a' | 'b') => { const near = columns.slice(Math.max(0, k - 1), k + 2); return near.reduce((s, c) => s + c[key], 0) / near.length; };
      upper = columns.map((c, k) => ({ x: c.x, y: mean(k, 'a') })); lower = columns.map((c, k) => ({ x: c.x, y: mean(k, 'b') }));
      x0 = columns[0]!.x; x1 = columns.at(-1)!.x; wide = x1 - x0;
      ring = new Uint8Array(n); for (const { x, a, b } of columns) for (let y = a; y <= b; y++) if (visible[y * w + x]) ring[y * w + x] = 1;
    }
    // The iris: the coloured or dark middle, with its highlights.
    const widen = (test: (i: number) => boolean) => {
      const next = touching(Uint8Array.from(patch, (v, i) => Number(v && test(i))), ring, w), found: typeof columns = [];
      for (let x = Math.max(0, Math.round(x0 - 0.1 * wide)); x <= Math.min(w - 1, x1 + 0.1 * wide); x++) { let a = -1, b = -1; for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(h - 1, y1); y++) if (next[y * w + x]) { if (a < 0) a = y; b = y; } if (a >= 0) found.push({ x, a, b }); }
      return found;
    };
    // The largest patch in the opening that is not white, away from the lashes at its rim.
    const deepRing = grow(ring, w, h, -Math.max(1, 0.05 * wide)), blob = parts(Uint8Array.from(deepRing, (v, i) => Number(v && !whitish(i) && mark(i, 16))), w)[0] ?? [], seenIris = blob.length > 0.05 * wide * wide;
    const c = seenIris ? { x: blob.reduce((s, i) => s + (i % w), 0) / blob.length, y: blob.reduce((s, i) => s + Math.floor(i / w), 0) / blob.length } : face[side ? 473 : 468]!;
    const spreadX = seenIris ? Math.sqrt(blob.reduce((s, i) => s + ((i % w) - c.x) ** 2, 0) / blob.length) : 0, reach = seenIris ? Math.min(0.45 * wide, 2.25 * spreadX + 1) : 0.36 * wide;
    const iris = new Uint8Array(n), patchOf = new Uint8Array(n); for (const i of blob) patchOf[i] = 1;
    const ofIris = seenIris ? grow(patchOf, w, h, Math.max(1, 0.05 * wide)) : ring;
    if (seenIris) {
      // Now that the iris is known, the opening ends where white and iris end. The dark lid line stays with the lashes.
      const tight = widen((i) => whitish(i) || !!ofIris[i]);
      if (tight.length > 0.5 * wide) {
        const mid = (k: number, key: 'a' | 'b') => { const near = tight.slice(Math.max(0, k - 2), k + 3).map((c) => c[key]).sort((p, q) => p - q); return near[near.length >> 1]!; };
        upper = tight.map((c, k) => ({ x: c.x, y: mid(k, 'a') })); lower = tight.map((c, k) => ({ x: c.x, y: mid(k, 'b') })); x0 = tight[0]!.x; x1 = tight.at(-1)!.x; wide = x1 - x0;
        ring = new Uint8Array(n); tight.forEach((c, k) => { for (let y = upper[k]!.y; y <= lower[k]!.y; y++) if (visible[y * w + c.x]) ring[y * w + c.x] = 1; });
        const near = grow(ring, w, h, 0.24 * wide); for (let i = 0; i < n; i++) if (!near[i]) patch[i] = 0;
      }
    }
    let [a, b, t, e] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(h - 1, y1); y++) {
      let from = Infinity, to = -Infinity;
      for (let x = Math.max(0, Math.floor(c.x - reach)); x <= Math.min(w - 1, c.x + reach); x++) { const i = y * w + x; if (ring[i] && ofIris[i] && visible[i] && !whitish(i) && mark(i, 16)) { from = Math.min(from, x); to = Math.max(to, x); } }
      if (to - from < 1 || from > c.x + 0.1 * wide || to < c.x - 0.1 * wide) continue;
      for (let x = from; x <= to; x++) iris[y * w + x] = 1;
      a = Math.min(a, from); b = Math.max(b, to); t = Math.min(t, y); e = Math.max(e, y);
    }
    if (b < a) { [a, b, t, e] = [c.x - 0.22 * wide, c.x + 0.22 * wide, c.y - 0.22 * wide, c.y + 0.22 * wide]; }
    const rx = (b - a + 1) / 2, ry = Math.max((e - t + 1) / 2, rx), cx = (a + b) / 2, cy = (e - t + 1) / 2 < rx ? (t + e) / 2 : (t + e) / 2;
    const disc = box(cx - rx - 1, cy - ry - 1, cx + rx + 1, cy + ry + 1, (_, x, y) => ((x - cx) / (rx + 0.5)) ** 2 + ((y - cy) / (ry + 0.5)) ** 2 <= 1);
    for (let i = 0; i < n; i++) if (iris[i]) disc[i] = 1;
    const irisColors = rgb.slice(); extend(irisColors, iris, disc, w, h);
    const whites = Uint8Array.from(ring, (v, i) => Number(v && !iris[i] && whitish(i))), whiteArea = grow(ring, w, h, 2), whiteColors = rgb.slice();
    if (whites.reduce((s, v) => s + v, 0) > 6) spread(whiteColors, whites, Uint8Array.from(whiteArea, (v, i) => Number(v && (iris[i] || !ring[i]))), w, h);
    else for (let i = 0; i < n; i++) if (whiteArea[i] && iris[i]) whiteColors.set([240, 238, 241], 3 * i);
    const lashes = grow(Uint8Array.from(patch, (v, i) => Number(v || ring[i])), w, h, 2);
    for (let i = 0; i < n; i++) if (!visible[i] || (ring[i] && (iris[i] || whites[i])) || (whiteArea[i] && whitish(i) && !iris[i])) lashes[i] = 0;
    // Single lashes that lie apart, and those drawn over a strand of light hair, close with the eye as well.
    const spot = Math.max(2, Math.round(0.045 * u)), around = grow(ring, w, h, 0.42 * wide), fits = (i: number) => {
      if (!around[i] || lashes[i] || ring[i] || iris[i]) return false; const x = i % w, y = Math.floor(i / w), L = lab[3 * i]!; if (y < y0 || !head[i]) return false;
      if (hair[i]) return hairLight > 45 && L < 0.55 * hairLight && L < 34;
      if (!visible[i] || L > skin[0] - 4) return false;
      let sum = 0, c = 0; for (let dy = -spot; dy <= spot; dy += 2) for (let dx = -spot; dx <= spot; dx += 2) { const j = i + dy * w + dx; if (j >= 0 && j < n && visible[j] && !taken[j]) { sum += lab[3 * j]!; c++; } } return c > 0 && sum / c - L > 4;
    }, single = new Uint8Array(n);
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(h, y1 + 0.3 * wide); y++) for (let x = Math.max(0, Math.floor(x0 - 0.45 * wide)); x < Math.min(w, x1 + 0.45 * wide); x++) if (fits(y * w + x)) single[y * w + x] = 1;
    const wider = grow(single, w, h, 1.5); for (let i = 0; i < n; i++) if (single[i] || (wider[i] && around[i] && visible[i] && !taken[i] && !ring[i])) { if (hair[i]) { hair[i] = 0; visible[i] = 1; } lashes[i] = 1; }
    take(patch); take(ring); take(lashes);
    pieces.push({ kind: 'eye white', side: side as 0 | 1, mask: whiteArea, colors: whiteColors }, { kind: 'iris', side: side as 0 | 1, mask: disc, colors: irisColors }, { kind: 'lashes', side: side as 0 | 1, mask: lashes, soft: 1 });
    return { x0, x1, upper: sample(upper, x0, x1), lower: sample(lower, x0, x1), iris: { x: cx, y: cy, rx, ry } } satisfies EyeShape;
  }) as [EyeShape, EyeShape];

  BROWS.forEach((ids, side) => {
    const p = ids.map((k) => face[k]!), x0 = Math.min(...p.map((q) => q.x)), x1 = Math.max(...p.map((q) => q.x)), y0 = Math.min(...p.map((q) => q.y)), y1 = Math.max(...p.map((q) => q.y));
    const near = box(x0 - 0.08 * u, y0 - 0.1 * u, x1 + 0.08 * u, y1 + 0.06 * u, (i) => !taken[i] && mark(i, 8)), brow = touching(near, grow(polygon(p, w, h), w, h, 0.03 * u), w), wide = grow(brow, w, h, 2), reach = grow(polygon(p, w, h), w, h, 0.055 * u);
    for (let i = 0; i < n; i++) if (!visible[i] || taken[i] || !reach[i]) wide[i] = 0;
    if (brow.reduce((s, v) => s + v, 0) < 6) return;
    take(wide); pieces.push({ kind: 'brow', side: side as 0 | 1, mask: wide, soft: 1 });
  });

  // The mouth, cut along the line where the lips meet.
  const lips = LIPS.map((k) => face[k]!), mx0 = Math.min(...lips.map((p) => p.x)), mx1 = Math.max(...lips.map((p) => p.x)), my0 = Math.min(...lips.map((p) => p.y)), my1 = Math.max(...lips.map((p) => p.y));
  const meet = MEET.map(([a, b]) => ({ x: (face[a]!.x + face[b]!.x) / 2, y: (face[a]!.y + face[b]!.y) / 2 })), gap = face[14]!.y - face[13]!.y;
  const lipRing = polygon(lips, w, h), nose = face[2]!.y;
  const mouthNear = box(mx0 - 0.12 * u, Math.max(nose + 0.08 * u, my0 - 0.05 * u), mx1 + 0.12 * u, Math.min(chin - 0.1 * u, my1 + 0.06 * u), (i) => !!lipRing[i] || mark(i, 7));
  const mouthMask = grow(touching(mouthNear, lipRing, w), w, h, 3);
  for (let i = 0; i < n; i++) if (!visible[i] || taken[i]) mouthMask[i] = 0;
  const line = sample(meet, mx0, mx1).map((y, k) => {
    // The drawn line is the darkest place close to where the lips should meet.
    const x = Math.round(mx0 + ((mx1 - mx0) * k) / 16); let best = y, dark = Infinity;
    for (let d = -0.05 * u; d <= 0.05 * u; d += 0.5) { const L = lab[3 * index({ x, y: y + d })]! + Math.abs(d) * (12 / u); if (L < dark) { dark = L; best = y + d; } }
    return best;
  }).map((_, k, all) => { const near = all.slice(Math.max(0, k - 2), k + 3).sort((a, b) => a - b); return near[near.length >> 1]!; });
  const lineAt = (x: number) => { const t = clamp((x - mx0) / Math.max(1, mx1 - mx0)) * 16, k = Math.min(15, Math.floor(t)); return line[k]! + (t - k) * (line[k + 1]! - line[k]!); };
  if (gap > 0.09 * u) notes.push('The mouth is open in this picture, so it closes only partly.');
  const lineColors: Lab[] = []; const darkRgb: [number, number, number] = [0, 0, 0];
  for (let x = Math.round(mx0 + 0.2 * (mx1 - mx0)); x < mx1 - 0.2 * (mx1 - mx0); x++) { const i = index({ x, y: lineAt(x) }); lineColors.push(at(i)); for (let k = 0; k < 3; k++) darkRgb[k]! += rgb[3 * i + k]!; }
  for (let k = 0; k < 3; k++) darkRgb[k] = Math.round(darkRgb[k]! / Math.max(1, lineColors.length));
  const lowerLip = Uint8Array.from(mouthMask, (v, i) => Number(v && ((i / w) | 0) >= lineAt(i % w) - 0.5)), upperLip = Uint8Array.from(mouthMask, (v, i) => Number(v && ((i / w) | 0) <= lineAt(i % w) + Math.max(1, 0.012 * u)));
  take(mouthMask);
  pieces.push({ kind: 'lower lip', mask: lowerLip, soft: 1 }, { kind: 'upper lip', mask: upperLip, soft: 1 });

  // Skin under the features and under the hair.
  const clean = grow(visible, w, h, -2), faceColors = rgb.slice(), hidden = new Uint8Array(n);
  for (let i = 0; i < n; i++) { if (taken[i] || (hair[i] && head[i])) hidden[i] = 1; if (taken[i] || distance(at(i), skin, 0.8) > 16 || !couldBeSkin(at(i))) clean[i] = 0; }
  if (clean.reduce((s, v) => s + v, 0) < u) throw new PictureSplitError('The skin of the face could not be read. Use a clearer picture.');
  spread(faceColors, clean, hidden, w, h);

  // Everything below the head.
  const body = new Uint8Array(n);
  for (let i = 0; i < n; i++) body[i] = Number(seen(i) && !hair[i] && !loose[i] && !visible[i]);
  const neck = neckOf(body, w, h, frame, chin, u, half), under = new Uint8Array(n);
  for (let y = Math.max(0, Math.round(chin - 0.6 * u)); y <= Math.min(h - 1, neck.y + 0.1 * u); y++) for (let x = Math.max(0, Math.round(neck.x - neck.half)); x <= Math.min(w - 1, neck.x + neck.half); x++) { const i = y * w + x; if (!body[i] && alpha[i]! > 0.98) under[i] = 1; }
  for (let y = Math.round(chin); y < h; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) if (body[y * w + x]) { if (a < 0) a = x; b = x; }
    if (a >= 0 && y > neck.y) for (let x = a; x <= b; x++) { const i = y * w + x; if (hair[i] && !far[i] && alpha[i]! > 0.98) under[i] = 1; }
  }
  const bodyColors = rgb.slice(), firm = grow(body, w, h, -3);
  const reachable = Uint8Array.from(under, (v, i) => Number(v || (body[i] && !firm[i]) || (visible[i] && !under[i]))); extend(bodyColors, firm, reachable, w, h);
  for (let i = 0; i < n; i++) if (body[i]) for (let k = 0; k < 3; k++) bodyColors[3 * i + k] = rgb[3 * i + k]!;
  const blurred = bodyColors.slice(); spread(blurred, firm, under, w, h);
  for (let i = 0; i < n; i++) if (under[i]) for (let k = 0; k < 3; k++) bodyColors[3 * i + k] = 0.7 * bodyColors[3 * i + k]! + 0.3 * blurred[3 * i + k]!;
  const bodyMask = Uint8Array.from(body, (v, i) => Number(v || under[i]));

  // Hair behind the neck. It only shows once the head turns.
  let hairLeft = w, hairRight = -1, count = 0; const shades: { L: number; i: number }[] = [];
  for (let i = 0; i < n; i++) if (hair[i]) { count++; const x = i % w, y = (i / w) | 0; if (y < chin) { hairLeft = Math.min(hairLeft, x); hairRight = Math.max(hairRight, x); } if (alpha[i]! > 0.98 && !(i % 3)) shades.push({ L: lab[3 * i]!, i }); }
  const back = new Uint8Array(n), backColors = rgb.slice();
  if (count > 40) {
    shades.sort((a, b) => a.L - b.L);
    const part = shades.slice(Math.floor(0.12 * shades.length), Math.max(1, Math.floor(0.4 * shades.length))), shade = [0, 1, 2].map((k) => part.reduce((s, v) => s + rgb[3 * v.i + k]!, 0) / Math.max(1, part.length)) as [number, number, number];
    for (let y = 0; y < Math.min(h, chin + 0.8 * u); y++) {
      let a = -1, b = -1;
      for (let x = Math.max(0, Math.round(frame.x - 2 * half)); x < Math.min(w, frame.x + 2 * half); x++) if (hair[y * w + x]) { if (a < 0) a = x; b = x; }
      if (a < 0 || a > frame.x || b < frame.x) continue;
      for (let x = Math.round(a + 0.05 * u); x <= b - 0.05 * u; x++) { const i = y * w + x; if (alpha[i]! > 0.98) { back[i] = 1; backColors.set(shade, 3 * i); } }
    }
  } else notes.push('No hair was found in this picture.');
  for (let i = 0; i < n; i++) if (loose[i]) { back[i] = 1; for (let k = 0; k < 3; k++) backColors[3 * i + k] = rgb[3 * i + k]!; }

  const layers: PictureLayer[] = [], add = (kind: LayerKind, mask: Mask, colors: Float32Array, soft = 0, side?: 0 | 1) => {
    // A soft edge lies over the same colours below, so it does not show until the layer moves.
    const rim = soft ? distanceTo(mask, w, h, 0) : null;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let i = 0; i < n; i++) if (mask[i]) { const x = i % w, y = (i / w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 < 0) return;
    const width = x1 - x0 + 1, height = y1 - y0 + 1, data = new Uint8ClampedArray(4 * width * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y + y0) * w + x + x0, o = 4 * (y * width + x);
      for (let k = 0; k < 3; k++) data[o + k] = Math.round(colors[3 * i + k]!);
      if (!mask[i]) continue;
      // Only skin fades out. Drawn lines stay whole, or their ghost would be left behind on the face.
      const differs = rim && [0, 1, 2].some((k) => Math.abs(colors[3 * i + k]! - faceColors[3 * i + k]!) > 10);
      data[o + 3] = Math.round(255 * (rim && !differs ? Math.min(1, rim[i]! / (soft + 1)) : 1) * (hidden[i] || under[i] || (back[i] && !loose[i]) ? 1 : alpha[i]!));
    }
    layers.push({ kind, ...(side !== undefined && { side }), x: x0, y: y0, width, height, data });
  };
  if (back.some(Boolean)) add('back hair', back, backColors);
  add('body', bodyMask, bodyColors);
  add('face', head, faceColors);
  for (const kind of ['lower lip', 'upper lip', 'eye white', 'iris', 'lashes', 'brow'] as const) for (const p of pieces) if (p.kind === kind) add(kind, p.mask, p.colors ?? rgb, p.soft, p.side);
  if (count > 40) add('hair', hair, rgb);

  let bottom = 0; for (let i = 0; i < n; i++) if (alpha[i]! > 0.5) bottom = (i / w) | 0;
  const cutout: Art = { width: w, height: h, data: new Uint8ClampedArray(4 * n) };
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) cutout.data[4 * i + k] = Math.round(rgb[3 * i + k]!); cutout.data[4 * i + 3] = Math.round(255 * alpha[i]!); }
  const arms = [findArm(bodyMask, w, h, neck, u, 0), findArm(bodyMask, w, h, neck, u, 1)] as [ArmShape | null, ArmShape | null];
  if (!arms[0] || !arms[1]) notes.push('The arms touch the body or leave the picture, so they stay still. Arms move when they are drawn away from the body.');
  return { width: w, height: h, frame, half, hairHalf: count > 40 ? Math.max(half, (hairRight - hairLeft) / 2) : half, chin, neck, bottom, layers, eyes, mouth: { x0: mx0, x1: mx1, line, dark: darkRgb }, arms, cutout, notes, ...(far.some(Boolean) && { far }) };
}

function hairOf(lab: Float32Array, alpha: Float32Array, rough: Mask, w: number, h: number, reach: number, kept: Mask, skin: Lab, frame: FaceFrame, face: Point[]): { hair: Mask; /** Hair seen behind the neck, apart from the rest. */ loose: Mask; /** Shaded ends that hang behind the body. */ far: Mask } {
  const n = w * h, u = frame.unit, hair = hairEdge(lab, alpha, rough, w, h, reach), near = new Uint8Array(n), loose = new Uint8Array(n);
  const half = Math.abs(face[454]!.x - face[234]!.x) / 2, inner = grow(hair, w, h, -reach / 2);
  if (!inner.some(Boolean)) return { hair, loose, far: loose };
  // Cel shading gives hair a second, darker colour of the same hue. That only tells hair apart where its hue is far from skin.
  const sureColors: Lab[] = []; for (let i = 0; i < n; i += 5) if (inner[i]) sureColors.push(labAt(lab, i));
  const hue = (c: Lab) => Math.atan2(c[2], c[1]), apartBy = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const base = sureColors.sort((a, b) => a[0] - b[0])[Math.floor(0.6 * sureColors.length)] ?? skin, vivid = chroma(base) > 11 && apartBy(hue(base), hue(skin)) > 0.4;
  const shaded = (c: Lab) => vivid && c[0] < base[0] + 6 && c[0] > 0.35 * base[0] && chroma(c) > 0.8 * chroma(base) && chroma(c) < 2.1 * chroma(base) && apartBy(hue(c), hue(base)) < 0.26;
  // The neck lies in the shadow of the hair, where the model often takes it along.
  if (vivid) { const chin = Math.max(...OVAL.map((k) => face[k]!.y)); for (let i = 0; i < n; i++) { const y = Math.floor(i / w), c = labAt(lab, i); if (hair[i] && y > chin - 0.05 * u && y < chin + u && Math.abs((i % w) - frame.x) < 0.75 * half && !shaded(c) && distance(c, base, 0.8) > 14) hair[i] = 0; } }
  const sure = grow(hair, w, h, -reach / 2), colors = lab.slice();
  for (let y = 0; y < Math.min(h, frame.y + 2.1 * u); y++) for (let x = Math.max(0, Math.round(frame.x - 2.6 * half)); x < Math.min(w, frame.x + 2.6 * half); x++) { const i = y * w + x; if (alpha[i]! > 0) near[i] = 1; }
  extend(colors, sure, near, w, h);
  // Tips and strands that the model missed have the colour of the hair next to them.
  const alike = Uint8Array.from(near, (v, i) => { if (!v || hair[i] || kept[i]) return 0; const c = labAt(lab, i), d = distance(c, labAt(colors, i), 0.6); return Number((d < 13 && d < 0.6 * distance(c, skin, 0.6)) || shaded(c)); });
  const joined = touching(Uint8Array.from(alike, (v, i) => v || hair[i]!), hair, w);
  const low = frame.y + (vivid ? 2.1 : 1.35) * u;
  for (let i = 0; i < n; i++) if (joined[i] && (i / w) < low) hair[i] = 1;
  const apart = Uint8Array.from(alike, (v, i) => Number(v && !hair[i] && Math.abs((i % w) - frame.x) < 1.5 * half && i / w > frame.y + 0.3 * u));
  for (const part of parts(apart, w)) if (part.length > 0.03 * u * u) for (const i of part) loose[i] = 1;
  if (loose.some(Boolean)) { const wide = grow(loose, w, h, 2); for (let i = 0; i < n; i++) if (wide[i] && !hair[i] && near[i] && distance(labAt(lab, i), labAt(colors, i), 0.3) < distance(labAt(lab, i), skin, 0.3)) loose[i] = 1; }
  const far = dyedEnds(lab, alpha, hair, loose, kept, w, h, u, Math.max(...OVAL.map((k) => face[k]!.y)));
  return { hair, loose, far };
}

/** Hair whose ends fade into another colour. The change is followed down the strand, row by row; cloth beside it begins at an edge. */
export function dyedEnds(lab: Float32Array, alpha: Float32Array, hair: Mask, loose: Mask, kept: Mask, w: number, h: number, u: number, chin: number): Mask {
  const shade = new Uint8Array(w * h), n = w * h, near = Math.max(2, Math.round(0.06 * u)), up = Math.max(2, Math.round(0.08 * u)), added = new Uint8Array(n), start = Math.max(0, Math.round(chin)), color = (i: number) => Math.hypot(lab[3 * i + 1]!, lab[3 * i + 2]!);
  const crown: Lab[] = []; for (let i = 0; i < start * w; i += 5) if (hair[i]) crown.push(labAt(lab, i)); if (crown.length < 20) return shade; const typical = typicalColor(crown);
  // Sums over the rows above, one column strip at a time, give the mean colour of the strand just above a pixel.
  let last = start; for (let i = start * w; i < n; i++) if (hair[i]) last = Math.floor(i / w);
  const sum = new Float32Array(4 * w), change = (y: number, by: number) => { if (y >= start - up && y >= 0) for (let x = 0; x < w; x++) { const i = y * w + x; if ((hair[i] || added[i]) && alpha[i]! > 0.98 && color(i) > 12) { for (let k = 0; k < 3; k++) sum[4 * x + k]! += by * lab[3 * i + k]!; sum[4 * x + 3]! += by; } } };
  for (let y = Math.max(0, start - up); y < start; y++) change(y, 1);
  for (let y = start; y < h && y < last + 3 * u; y++) {
    let any = false; const mean = [0, 0, 0, 0]; for (let x = 0; x < near; x++) for (let k = 0; k < 4; k++) mean[k]! += sum[4 * x + k]!;
    for (let x = 0; x < w; x++) {
      if (x + near < w) for (let k = 0; k < 4; k++) mean[k]! += sum[4 * (x + near) + k]!; if (x - near - 1 >= 0) for (let k = 0; k < 4; k++) mean[k]! -= sum[4 * (x - near - 1) + k]!;
      const i = y * w + x; if (hair[i]) { any = true; continue; } if (mean[3]! < 0.12 * near * up || kept[i] || alpha[i]! < 0.5 || color(i) < 12) continue;
      if (distance(labAt(lab, i), [mean[0]! / mean[3]!, mean[1]! / mean[3]!, mean[2]! / mean[3]!] as unknown as Lab, 0.6) < 9) { added[i] = 1; any = true; }
    }
    if (!any) break; change(y, 1); change(y - up, -1);
  }
  // Only a clear change of colour counts. Anything else is cloth that happens to look like the hair.
  const ends: Lab[] = [], strong = new Uint8Array(n); for (const part of parts(touching(added, added, w), w)) { let far = 0; for (const i of part) if (distance(labAt(lab, i), typical, 0.4) > 16) far++; if (part.length > 0.02 * u * u && far > 0.35 * part.length) for (const i of part) { strong[i] = 1; if (distance(labAt(lab, i), typical, 0.4) > 16) ends.push(labAt(lab, i)); } }
  if (ends.length < 0.05 * u * u) return shade;
  // The same colour in shadow, and the drawn lines inside, belong to it.
  const end = typicalColor(ends), angle = Math.atan2(end[2], end[1]), ys: number[] = []; for (let i = 0; i < n; i += 3) if (strong[i]) ys.push(Math.floor(i / w)); ys.sort((a, b) => a - b); const y0 = ys[0]! - 0.3 * u, y1 = ys.at(-1)! + 0.4 * u, dyed = Uint8Array.from(strong);
  for (let i = Math.max(0, Math.round(y0)) * w; i < Math.min(h, y1) * w; i++) if (!hair[i] && !kept[i] && alpha[i]! > 0.5 && color(i) > 13 && lab[3 * i]! < end[0] + 8) { const turn = Math.atan2(lab[3 * i + 2]!, lab[3 * i + 1]!) - angle; if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < 0.35) dyed[i] = 1; }
  const all = touching(Uint8Array.from(dyed, (v, i) => Number(v || hair[i])), Uint8Array.from(strong), w), rim = grow(strong, w, h, 0.08 * u);
  for (const part of parts(dyed, w)) if (part.some((i) => all[i] || rim[i])) for (const i of part) { hair[i] = 1; loose[i] = 0; }
  const closed = grow(grow(hair, w, h, 0.035 * u), w, h, -0.035 * u); for (let i = Math.max(0, Math.round(y0)) * w; i < n; i++) if (closed[i] && !kept[i] && alpha[i]! > 0.5 && !hair[i] && lab[3 * i]! < 60) hair[i] = 1;
  for (let i = 0; i < n; i++) if (dyed[i] && hair[i] && !strong[i] && lab[3 * i]! < end[0] - 10) shade[i] = 1;
  for (const part of parts(shade, w)) if (part.length < 0.02 * u * u) for (const i of part) shade[i] = 0;
  return grow(shade, w, h, 0.02 * u);
}

/**
 * The face as one flat patch of skin, bounded by its drawn line. Large drawn cheeks lie outside the face points.
 * Null where the patch runs on into the neck, so the points decide there.
 */
function drawnFace(lab: Float32Array, alpha: Float32Array, hair: Mask, w: number, h: number, frame: FaceFrame, half: number, chin: number, skin: Lab): { mask: Mask; level: number; chin: number } | null {
  const u = frame.unit, n = w * h, lit = new Uint8Array(n), seed = new Uint8Array(n), x0 = Math.round(frame.x - 2 * half), x1 = Math.round(frame.x + 2 * half);
  for (let y = Math.max(0, Math.round(frame.y - 0.3 * u)); y < Math.min(h, chin + 0.7 * u); y++) for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) { const i = y * w + x; if (alpha[i]! > 0.9 && !hair[i] && distance(labAt(lab, i), skin, 1) < 13) lit[i] = 1; }
  const from = fromHead(frame, 0, 0.72); for (let y = -0.08 * u; y < 0.08 * u; y++) for (let x = -0.3 * half; x < 0.3 * half; x++) { const i = Math.round(from.y + y) * w + Math.round(from.x + x); if (lit[i]) seed[i] = 1; }
  // Thin gaps in the drawn line do not count as an opening.
  const gap = Math.max(1, 0.012 * u), body = grow(touching(grow(lit, w, h, -gap), seed, w), w, h, gap), mask = new Uint8Array(n);
  let low = -1, area = 0;
  for (let y = Math.max(0, Math.round(frame.y - 0.3 * u)); y < h; y++) { let a = -1, b = -1; for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) if (body[y * w + x] && lit[y * w + x]) { if (a < 0) a = x; b = x; } if (a < 0) { if (low >= 0) break; continue; } low = y; area += b - a;
    // Where hair covers one cheek, the other one shows how far the face goes.
    const covered = (x: number, way: 1 | -1) => { for (let d = 1; d < 0.08 * u; d++) if (hair[y * w + x + way * d]) return true; return false; }, left = covered(a, -1), right = covered(b, 1);
    if (left && !right) a = Math.min(a, Math.round(2 * frame.x - b)); if (right && !left) b = Math.max(b, Math.round(2 * frame.x - a));
    for (let x = a; x <= b; x++) mask[y * w + x] = 1; }
  if (low < 0 || low > chin + 0.35 * u || low < chin - 0.3 * u || area < 0.5 * half * u) return null;
  // The last row of a closed patch is short. A wide one is cut by the search, not by a line.
  const line = grow(mask, w, h, Math.max(1.5, 0.018 * u));
  return { mask: line, level: Math.round(frame.y + 0.05 * u), chin: low + 0.018 * u };
}

/** Moves the edge of a coarse hair mask to where the colours change. */
function hairEdge(lab: Float32Array, alpha: Float32Array, rough: Mask, w: number, h: number, reach: number): Mask {
  const n = w * h, hair = Uint8Array.from(rough, (v, i) => Number(v && alpha[i]! > 0)), other = Uint8Array.from(rough, (v, i) => Number(!v && alpha[i]! > 0)), toHair = distanceTo(hair, w, h, 0), toOther = distanceTo(other, w, h, 0);
  const sureHair = Uint8Array.from(hair, (v, i) => Number(v && toHair[i]! > reach)), sureOther = Uint8Array.from(other, (v, i) => Number(v && toOther[i]! > reach)), near = Uint8Array.from(alpha, (v) => Number(v > 0));
  const a = lab.slice(), b = lab.slice();
  extend(a, sureHair, near, w, h); extend(b, sureOther, near, w, h);
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!near[i]) continue;
    if (sureHair[i] || sureOther[i]) { out[i] = sureHair[i]!; continue; }
    const c = labAt(lab, i), p = distance(c, labAt(a, i), 0.8), q = distance(c, labAt(b, i), 0.8);
    // Ink between the two belongs to the hair that it outlines.
    out[i] = Number(p < q * 1.15 || (c[0] < Math.min(a[3 * i]!, b[3 * i]!) - 10 && toOther[i]! < 0.5 * reach));
  }
  // Single pixels follow their neighbours.
  const calm = out.slice();
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!near[i]) continue; let s = 0; for (const j of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) s += out[j]!; if (s <= 2) calm[i] = 0; else if (s >= 6) calm[i] = 1; }
  return touching(calm, sureHair, w);
}

function neckOf(body: Mask, w: number, h: number, frame: FaceFrame, chin: number, u: number, half: number) {
  const widths: { y: number; a: number; b: number }[] = [];
  for (let y = Math.round(chin + 0.06 * u); y < Math.min(h, chin + 1.4 * u); y++) {
    const x0 = clamp(Math.round(frame.x), 0, w - 1); if (!body[y * w + x0]) continue;
    // Dark cloth and folds can look like hair and leave holes. The row goes on behind them.
    const reach = (way: 1 | -1) => { let last = x0; for (let x = x0, gap = 0; x > 0 && x < w - 1 && gap < 0.45 * u; ) { x += way; if (body[y * w + x]) { last = x; gap = 0; } else gap++; } return last; }, a = reach(-1), b = reach(1);
    widths.push({ y, a, b });
    // Below the shoulders nothing can be the neck any more.
    if (b - a > 3.4 * half) break;
  }
  if (!widths.length) return { x: frame.x, y: chin + 0.4 * u, half: 0.5 * half };
  const narrow = widths.reduce((s, r) => (r.b - r.a < s.b - s.a ? r : s)), wide = Math.min(narrow.b - narrow.a, 1.5 * half), base = widths.find((r) => r.y > narrow.y && r.b - r.a > 1.7 * wide)?.y ?? chin + 0.5 * u;
  return { x: clamp((narrow.a + narrow.b) / 2, frame.x - 0.3 * half, frame.x + 0.3 * half), y: Math.max(base, chin + 0.2 * u), half: clamp(wide / 2, 0.3 * half, 0.8 * half) };
}

/** An arm that hangs or reaches away from the body: the outer run of each row below the armpit. */
function findArm(body: Mask, w: number, h: number, neck: { x: number; y: number }, u: number, side: 0 | 1): ArmShape | null {
  const step = side ? 1 : -1, rows: { y: number; inner: number; outer: number }[] = [], middle = Math.round(neck.x);
  for (let y = Math.round(neck.y + 0.3 * u); y < Math.min(h, neck.y + 9 * u); y++) {
    let x = middle; const inside = (v: number) => v >= 0 && v < w;
    while (inside(x) && body[y * w + x]) x += step;
    const from = x; while (inside(x) && !body[y * w + x]) x += step;
    if (!inside(x) || Math.abs(x - from) < 2) { if (rows.length > 0.6 * u) break; rows.length = 0; continue; }
    const inner = x; let outer = x;
    while (inside(x)) { if (body[y * w + x]) outer = x; x += step; }
    if (outer <= 1 || outer >= w - 2) return null;
    rows.push({ y, inner, outer });
  }
  if (rows.length < 1.6 * u) return null;
  const mid = (r: { inner: number; outer: number }) => (r.inner + r.outer) / 2, first = rows[Math.round(0.04 * rows.length)]!, last = rows.at(-1)!, dx = mid(last) - mid(first), dy = last.y - first.y, long = Math.hypot(dx, dy), dir = { x: dx / long, y: dy / long };
  const early = rows.slice(0, Math.max(3, Math.round(0.3 * rows.length))).map((r) => Math.abs(r.outer - r.inner) * dir.y).sort((a, b) => a - b), width = early[early.length >> 1]!;
  if (width > 1.6 * u || long < 1.6 * u) return null;
  const shoulder = { x: mid(first) - dir.x * 0.75 * width, y: first.y - dir.y * 0.75 * width }, full = Math.hypot(mid(last) - shoulder.x, last.y - shoulder.y);
  const on = (t: number): Point => { const y = shoulder.y + t * (last.y - shoulder.y), r = rows.reduce((s, q) => (Math.abs(q.y - y) < Math.abs(s.y - y) ? q : s)); return { x: mid(r), y: r.y }; };
  return full < 1.8 * u ? null : { shoulder, elbow: on(0.45), wrist: on(0.82), end: { x: mid(last), y: last.y }, pit: { x: rows[0]!.inner, y: rows[0]!.y }, width, inner: Array.from({ length: 33 }, (_, k) => rows[Math.round((k / 32) * (rows.length - 1))]!.inner) };
}

/** Lays the layers on each other as the player does at rest. */
export function flatten({ width: w, height: h, layers }: PictureSplit, only?: (l: PictureLayer) => boolean): Art {
  const sum = new Float32Array(4 * w * h);
  const white: Record<number, PictureLayer | undefined> = {}; for (const l of layers) if (l.kind === 'eye white') white[l.side!] = l;
  for (const l of layers) {
    if (only && !only(l)) continue;
    for (let y = 0; y < l.height; y++) for (let x = 0; x < l.width; x++) {
      const o = 4 * ((y + l.y) * w + x + l.x), p = 4 * (y * l.width + x); let a = l.data[p + 3]! / 255;
      if (l.kind === 'iris') { const c = white[l.side!]!, cx = x + l.x - c.x, cy = y + l.y - c.y; if (cx < 0 || cy < 0 || cx >= c.width || cy >= c.height || c.data[4 * (cy * c.width + cx) + 3]! < 128) a = 0; }
      if (!a) continue;
      for (let k = 0; k < 3; k++) sum[o + k] = l.data[p + k]! * a + sum[o + k]! * (1 - a);
      sum[o + 3] = a + sum[o + 3]! * (1 - a);
    }
  }
  const data = new Uint8ClampedArray(sum.length);
  for (let i = 0; i < w * h; i++) { const a = sum[4 * i + 3]!; if (a) for (let k = 0; k < 3; k++) data[4 * i + k] = Math.round(sum[4 * i + k]! / a); data[4 * i + 3] = Math.round(255 * a); }
  return { width: w, height: h, data };
}

