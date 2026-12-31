// Small image tools for cutting a picture into layers. Straight (not premultiplied) RGBA, no DOM.

export interface Art { width: number; height: number; /** RGBA, straight. */ data: Uint8ClampedArray }
export type Mask = Uint8Array;

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Grows (or with a negative number shrinks) a mask by whole pixels, in a round shape. */
export function grow(mask: Mask, w: number, h: number, by: number): Mask {
  if (!by) return mask.slice();
  const want = by > 0 ? 1 : 0, far = distanceTo(mask, w, h, want), out = new Uint8Array(mask.length);
  for (let i = 0; i < out.length; i++) out[i] = by > 0 ? Number(far[i]! <= by) : Number(mask[i]! && far[i]! > -by);
  return out;
}

/** Distance of every pixel to the nearest one whose mask value is `value`, by two chamfer passes. */
export function distanceTo(mask: Mask, w: number, h: number, value = 1): Float32Array {
  const d = new Float32Array(mask.length), D = Math.SQRT2;
  for (let i = 0; i < d.length; i++) d[i] = (mask[i] ? 1 : 0) === value ? 0 : 1e9;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; let v = d[i]!;
    if (x) v = Math.min(v, d[i - 1]! + 1);
    if (y) { v = Math.min(v, d[i - w]! + 1); if (x) v = Math.min(v, d[i - w - 1]! + D); if (x < w - 1) v = Math.min(v, d[i - w + 1]! + D); }
    d[i] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x; let v = d[i]!;
    if (x < w - 1) v = Math.min(v, d[i + 1]! + 1);
    if (y < h - 1) { v = Math.min(v, d[i + w]! + 1); if (x) v = Math.min(v, d[i + w - 1]! + D); if (x < w - 1) v = Math.min(v, d[i + w + 1]! + D); }
    d[i] = v;
  }
  return d;
}

/** Keeps the parts of `mask` that touch `seed`. */
export function touching(mask: Mask, seed: Mask, w: number): Mask {
  const out = new Uint8Array(mask.length), queue: number[] = [];
  for (let i = 0; i < mask.length; i++) if (mask[i] && seed[i]) { out[i] = 1; queue.push(i); }
  while (queue.length) {
    const i = queue.pop()!, x = i % w;
    for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < mask.length && mask[j] && !out[j]) { out[j] = 1; queue.push(j); }
  }
  return out;
}

/** Connected parts of a mask, largest first, as lists of pixels. */
export function parts(mask: Mask, w: number): number[][] {
  const left = mask.slice(), out: number[][] = [];
  for (let s = 0; s < left.length; s++) {
    if (!left[s]) continue;
    const part = [s]; left[s] = 0;
    for (let k = 0; k < part.length; k++) { const i = part[k]!, x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < left.length && left[j]) { left[j] = 0; part.push(j); } }
    out.push(part);
  }
  return out.sort((a, b) => b.length - a.length);
}

/** Fills a closed polygon. Points are pixel centres. */
export function polygon(points: readonly { x: number; y: number }[], w: number, h: number): Mask {
  const out = new Uint8Array(w * h);
  const top = Math.max(0, Math.floor(Math.min(...points.map((p) => p.y)))), end = Math.min(h - 1, Math.ceil(Math.max(...points.map((p) => p.y))));
  for (let y = top; y <= end; y++) {
    const cuts: number[] = [];
    points.forEach((a, k) => { const b = points[(k + 1) % points.length]!; if ((a.y <= y) !== (b.y <= y)) cuts.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)); });
    cuts.sort((p, q) => p - q);
    for (let k = 0; k + 1 < cuts.length; k += 2) for (let x = Math.max(0, Math.ceil(cuts[k]!)); x <= Math.min(w - 1, cuts[k + 1]!); x++) out[y * w + x] = 1;
  }
  return out;
}

/** Continues colours smoothly from the pixels in `known` into those in `into`. Everything else is left alone. */
export function spread(rgb: Float32Array, known: Mask, into: Mask, w: number, h: number): void {
  // A pyramid of averages: near known colours decide first, far ones only where nothing is near.
  interface Level { w: number; h: number; c: Float32Array; n: Float32Array }
  const first: Level = { w, h, c: new Float32Array(3 * w * h), n: new Float32Array(w * h) }, levels = [first];
  for (let i = 0; i < w * h; i++) if (known[i]) { first.n[i] = 1; for (let k = 0; k < 3; k++) first.c[3 * i + k] = rgb[3 * i + k]!; }
  while (Math.max(levels.at(-1)!.w, levels.at(-1)!.h) > 1) {
    const a = levels.at(-1)!, bw = Math.ceil(a.w / 2), bh = Math.ceil(a.h / 2), b: Level = { w: bw, h: bh, c: new Float32Array(3 * bw * bh), n: new Float32Array(bw * bh) };
    for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) { const i = y * a.w + x, j = (y >> 1) * bw + (x >> 1), n = a.n[i]!; b.n[j]! += n; for (let k = 0; k < 3; k++) b.c[3 * j + k]! += n * a.c[3 * i + k]!; }
    for (let j = 0; j < bw * bh; j++) { const n = b.n[j]!; if (n) { for (let k = 0; k < 3; k++) b.c[3 * j + k]! /= n; b.n[j] = Math.min(1, n); } }
    levels.push(b);
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const a = levels[l]!, b = levels[l + 1]!;
    for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
      const i = y * a.w + x, n = a.n[i]!;
      if (n >= 1) continue;
      const u = clamp((x - 0.5) / 2, 0, b.w - 1), v = clamp((y - 0.5) / 2, 0, b.h - 1), x0 = Math.floor(u), y0 = Math.floor(v), x1 = Math.min(b.w - 1, x0 + 1), y1 = Math.min(b.h - 1, y0 + 1), fx = u - x0, fy = v - y0;
      for (let k = 0; k < 3; k++) {
        const up = (b.c[3 * (y0 * b.w + x0) + k]! * (1 - fx) + b.c[3 * (y0 * b.w + x1) + k]! * fx) * (1 - fy) + (b.c[3 * (y1 * b.w + x0) + k]! * (1 - fx) + b.c[3 * (y1 * b.w + x1) + k]! * fx) * fy;
        a.c[3 * i + k] = n * a.c[3 * i + k]! + (1 - n) * up;
      }
      a.n[i] = 1;
    }
  }
  for (let i = 0; i < w * h; i++) if (into[i] && !known[i]) for (let k = 0; k < 3; k++) rgb[3 * i + k] = first.c[3 * i + k]!;
}

/** Copies each pixel in `into` from the nearest one in `known`, so edges between two colours stay crisp. */
export function extend(rgb: Float32Array, known: Mask, into: Mask, w: number, h: number): void {
  const from = new Int32Array(w * h).fill(-1);
  let edge: number[] = [];
  for (let i = 0; i < from.length; i++) if (known[i]) { from[i] = i; edge.push(i); }
  while (edge.length) {
    const next: number[] = [];
    for (const i of edge) { const x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < from.length && into[j] && from[j]! < 0) { from[j] = from[i]!; next.push(j); } }
    edge = next;
  }
  for (let i = 0; i < from.length; i++) { const s = from[i]!; if (into[i] && s >= 0 && s !== i) for (let k = 0; k < 3; k++) rgb[3 * i + k] = rgb[3 * s + k]!; }
}
