// Brings the back and side pictures onto the grid of the front picture: same height, same row for the same place on the
// body. Columns run with the character's x axis in front and back, and with z (front to the right) in both side views.
import { chroma, distance, labAt, rgbToLab, type Lab } from '../photo/color';
import { couldBeSkin } from '../photo/regions';
import { cutOut } from '../puppet/picture/split';
import { grow, parts, touching, type Art, type Mask } from '../puppet/picture/pixels';
import { sampleArt } from './sharpen';

export interface View { width: number; height: number; data: Uint8ClampedArray; /** 1 where the hair is. */ hair: Mask; /** 1 for other parts sitting on the hair. */ extra: Mask }
export interface Extent { top: number; bottom: number }
export type Span = [number, number] | null;

/** Top of the head without single strands, and the soles. */
export function extent(mask: Mask, w: number, h: number): Extent {
  const wide = new Float32Array(h); let most = 0, bottom = 0;
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) wide[y]! += mask[y * w + x]!; most = Math.max(most, wide[y]!); if (wide[y]! > 1) bottom = y; }
  // Arms and skirts can be far wider than a small head, so the head is measured by itself.
  const first = wide.findIndex((v) => v > 1); let head = 0; for (let y = Math.max(0, first); y < first + (bottom - first) / 8; y++) head = Math.max(head, wide[y]!);
  let top = 0; while (top < h && wide[top]! < 0.2 * Math.min(most, 1.6 * head)) top++;
  return { top, bottom };
}

/** One picture without its ground, scaled and moved so that head and soles meet those of the front. */
export function place(art: Art, figure: Mask, clear: boolean, target: Extent, width: number, height: number, flip: boolean): Art & { middle: number } {
  const { rgb, alpha } = cutOut(art, figure, clear), w = art.width, h = art.height, clean: Art = { width: w, height: h, data: new Uint8ClampedArray(4 * w * h) };
  for (let i = 0; i < w * h; i++) { const a = alpha[i]!; for (let k = 0; k < 3; k++) clean.data[4 * i + k] = rgb[3 * i + k]! * a; clean.data[4 * i + 3] = 255 * a; }
  const own = extent(figure, w, h), scale = (own.bottom - own.top) / (target.bottom - target.top), data = new Uint8ClampedArray(4 * width * height);
  let sum = 0, n = 0; for (let i = 0; i < w * h; i++) if (figure[i]) { sum += i % w; n++; }
  const middle = sum / Math.max(1, n), at = [0, 0, 0, 0];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sx = middle + (flip ? -1 : 1) * (x - width / 2) * scale, sy = own.top + (y - target.top) * scale;
    if (sx < 0 || sy < 0 || sx > w - 1 || sy > h - 1) continue;
    sampleArt(clean, sx, sy, at); const a = at[3]! / 255, i = 4 * (y * width + x);
    if (a > 0.004) { for (let k = 0; k < 3; k++) data[i + k] = at[k]! / a; data[i + 3] = at[3]!; }
  }
  return { width, height, data, middle: width / 2 };
}

/** Moves a view sideways. */
export function shift({ width: w, height: h, data }: Art, by: number): Art {
  const d = Math.round(by), out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = x - d; if (s >= 0 && s < w) out.set(data.subarray(4 * (y * w + s), 4 * (y * w + s) + 4), 4 * (y * w + x)); }
  return { width: w, height: h, data: out };
}

/** How far the back has to move so that its outline lies on that of the front. */
export function bestShift(front: Art, back: Art): number {
  let best = 0, least = Infinity; const { width: w, height: h } = front, reach = Math.round(0.12 * w);
  const inside = (a: Art, x: number, y: number) => x >= 0 && x < w && a.data[4 * (y * w + x) + 3]! > 127;
  for (let d = -reach; d <= reach; d += 2) { let miss = 0; for (let y = 0; y < h; y += 6) for (let x = 0; x < w; x += 4) if (inside(front, x, y) !== inside(back, x - d, y)) miss++; if (miss < least) { least = miss; best = d; } }
  return best;
}

/** A few typical colours of a set of pixels. */
export function palette(colors: Lab[], count: number): Lab[] {
  if (!colors.length) return [];
  let out = Array.from({ length: Math.min(count, colors.length) }, (_, k) => [...colors.sort((a, b) => a[0] - b[0])[Math.floor(((k + 0.5) / count) * colors.length)]!] as unknown as Lab);
  for (let round = 0; round < 12; round++) {
    const sum = out.map(() => [0, 0, 0, 0]);
    for (const c of colors) { let k = 0, d = Infinity; out.forEach((p, j) => { const e = distance(c, p, 1); if (e < d) { d = e; k = j; } }); for (let j = 0; j < 3; j++) sum[k]![j]! += c[j]!; sum[k]![3]!++; }
    out = out.map((p, k) => (sum[k]![3]! > 0.015 * colors.length ? ([0, 1, 2].map((j) => sum[k]![j]! / sum[k]![3]!) as unknown as Lab) : p));
  }
  return out;
}

export interface Colors { hair: Lab[]; /** Colours of the hair above the chin. Dyed ends can look like a cheek. */ crown?: Lab[]; other: Lab[]; /** The lit skin of the face. */ skin: Lab }

/** Finds the hair in a back or side view by the colours the front view gave to hair and to everything else. */
export function label(art: Art, { hair, crown = hair, other, skin }: Colors, unit: number, chin: number): View {
  const { width: w, height: h, data } = art, n = w * h, near = new Uint8Array(n), seen = new Uint8Array(n), lab = new Float32Array(3 * n);
  const nearest = (c: Lab, set: Lab[]) => set.reduce((d, p) => Math.min(d, distance(c, p, 0.8)), Infinity);
  for (let i = 0; i < n; i++) {
    if (data[4 * i + 3]! < 128) continue;
    const c = rgbToLab(data[4 * i]!, data[4 * i + 1]!, data[4 * i + 2]!); lab.set(c, 3 * i); seen[i] = 1;
    near[i] = Number(nearest(c, i < (chin + 0.1 * unit) * w ? crown : hair) < nearest(c, other));
  }
  // Hair hangs together and begins at the head. Drawn lines inside and around it belong to it.
  const core = grow(near, w, h, -1), chunks = parts(core, w), main = new Uint8Array(n), top = chunks[0] ?? [];
  for (const part of [top, ...chunks.slice(1).filter((c) => c.length > 0.01 * unit * unit && c.some((i) => Math.floor(i / w) < chin + 0.4 * unit))]) for (const i of part) main[i] = 1;
  // Skin that shows through a thin gap is as colourful as a drawn line, but it is no hair. The shine on ginger hair could be
  // skin too, so only what is close to the skin of this face counts.
  const closed = grow(grow(main, w, h, 0.05 * unit), w, h, -0.035 * unit), mask = new Uint8Array(n), extra = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (seen[i] && (main[i] || (closed[i] && (near[i] || lab[3 * i]! < 45 || (chroma(labAt(lab, i)) > 25 && !(couldBeSkin(labAt(lab, i)) && distance(labAt(lab, i), skin, 0.4) < 14)))))) mask[i] = 1;
  // Something else with hair on most sides, above the chin, is worn in the hair.
  const over = Uint8Array.from(seen, (v, i) => Number(v && !mask[i] && Math.floor(i / w) < chin - 0.35 * unit)), thick = grow(over, w, h, -0.035 * unit), beside = grow(mask, w, h, 0.06 * unit), held = touching(over, thick, w);
  for (const part of parts(held, w)) if (part.length > 0.05 * unit * unit && part.filter((i) => beside[i]).length > 0.05 * part.length && !skinLike(part, lab)) for (const i of part) extra[i] = 1;
  return { ...art, hair: mask, extra };
}
/** Pale and warm on average: a face, not an ornament. */
function skinLike(part: number[], lab: Float32Array): boolean {
  const L = part.reduce((s, i) => s + lab[3 * i]!, 0) / part.length; return L > 66;
}

/** First and last column of a mask in every row. */
export function spans(mask: ArrayLike<number>, w: number, h: number, from = 0, to = w): Span[] {
  return Array.from({ length: h }, (_, y) => { let a = -1, b = -1; for (let x = from; x < to; x++) if (mask[y * w + x]) { if (a < 0) a = x; b = x; } return a < 0 ? null : [a, b + 1]; });
}
