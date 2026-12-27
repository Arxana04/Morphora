// A braid or ponytail that hangs free behind the back. The side picture shows open space in front of it, which loose hair
// never leaves. It becomes a part of its own, and the clothes go on underneath.
import { distance, rgbToLab, type Lab } from '../photo/color';
import { extend, grow, type Mask } from '../puppet/picture/pixels';
import { steady } from './tube';
import type { View } from './views';

export interface TailRow { y: number; /** Across, in columns of the back picture. */ x0: number; x1: number; /** Depth, in columns of the side picture. */ z0: number; z1: number }
export interface Tail { rows: TailRow[]; back: { art: View; mask: Mask }; left: { art: View; mask: Mask } | null; right: { art: View; mask: Mask } | null }

const runs = (at: (x: number) => boolean, w: number): [number, number][] => { const out: [number, number][] = []; let a = -1; for (let x = 0; x <= w; x++) { const on = x < w && at(x); if (on && a < 0) a = x; if (!on && a >= 0) { out.push([a, x]); a = -1; } } return out; };

/** The rearmost piece of hair per row, from where it first stands clear of the neck down to its end. */
function hanging(v: View, unit: number, eyes: number): Map<number, [number, number]> | null {
  const { width: w, height: h } = v, found = new Map<number, [number, number]>(), seen = (i: number) => v.data[4 * i + 3]! > 127; let open = 0, last = -1;
  for (let y = Math.round(eyes); y < h; y++) {
    const [r, next] = runs((x) => seen(y * w + x), w); if (!r) { if (last >= 0) break; continue; }
    let hair = 0; for (let x = r[0]; x < r[1]; x++) hair += v.hair[y * w + x]!;
    const clear = !!next && next[0] - r[1] > 0.04 * unit && r[1] - r[0] > 0.06 * unit && hair > 0.7 * (r[1] - r[0]);
    if (last < 0 && !clear) continue;
    if (clear) { found.set(y, r); open++; last = y; continue; }
    // It may touch the clothes further down. There it ends where the colour of hair does.
    let b = r[0], miss = 0; for (let x = r[0]; x < r[1] && miss < 0.04 * unit; x++) if (v.hair[y * w + x]) { b = x + 1; miss = 0; } else miss++;
    if (b - r[0] > 0.12 * unit) { found.set(y, [r[0], b]); last = y; } else if (y - last > 0.25 * unit) { if (open > 0.5 * unit) break; found.clear(); open = 0; last = -1; }
  }
  if (open < 0.5 * unit || found.size < 0.8 * unit) return null;
  // Higher up it lies against the collar. It is followed there as long as it stays a strand and is not yet the hair of the head.
  const sizes = [...found.values()].map((r) => r[1] - r[0]).sort((a, b) => a - b), usual = sizes[sizes.length >> 1]!; let near = found.get(Math.min(...found.keys()))!;
  for (let y = Math.min(...found.keys()) - 1, missed = 0; y > eyes && missed < 0.1 * unit; y--) {
    const r = runs((x) => !!v.hair[y * w + x], w).filter((q) => q[1] - q[0] > 0.1 * unit && Math.min(q[1], near[1]) > Math.max(q[0], near[0]))[0]; if (!r) { missed++; continue; }
    if (r[1] - r[0] > 1.7 * usual) break; found.set(y, r); near = r; missed = 0;
  }
  return found;
}

/** Takes the tail out of the views, which are changed. Null, and nothing is changed, when there is none. */
export function takeTail(back: View | null, left: View | null, right: View | null, unit: number, eyes: number): Tail | null {
  if (!back) return null; const { width: w, height: h } = back, L = left && hanging(left, unit, eyes), R = right && hanging(right, unit, eyes), deep = L ?? R; if (!deep) return null;
  const ys = [...deep.keys()].sort((a, b) => a - b), wide = new Map<number, [number, number]>(); let prev: [number, number] | null = null;
  for (const y of ys) { const r = runs((x) => !!back.hair[y * w + x], w).filter((q) => q[1] - q[0] > 0.06 * unit); if (!r.length) continue;
    const over = (q: [number, number]) => (prev ? Math.min(q[1], prev[1]) - Math.max(q[0], prev[0]) : q[1] - q[0]), pick = r.reduce((a, b) => (over(b) > over(a) ? b : a)); if (prev && over(pick) < 0) continue; wide.set(y, pick); prev = pick; }
  if (wide.size < 0.7 * ys.length) return null; const sizes = [...wide.values()].map((r) => r[1] - r[0]).sort((a, b) => a - b); if (sizes[sizes.length >> 1]! > 1.8 * unit) return null;
  // A few loose hairs far below its end are not part of it.
  const cutOff = ys.findIndex((y, i) => i > 0 && y - ys[i - 1]! > 0.05 * unit && i > 0.5 * ys.length); if (cutOff > 0) for (const y of ys.splice(cutOff)) { L?.delete(y); R?.delete(y); wide.delete(y); }
  const from = ys[0]!, to = ys.at(-1)!, line = (m: Map<number, [number, number]>, k: 0 | 1) => steady(Array.from({ length: to - from + 1 }, (_, i) => m.get(from + i)?.[k] ?? null), 2), x0 = line(wide, 0), x1 = line(wide, 1), z0 = line(deep, 0), z1 = line(deep, 1);
  const rows = x0.map((_, i): TailRow => ({ y: from + i, x0: x0[i]!, x1: x1[i]!, z0: z0[i]!, z1: z1[i]! }));
  const cut = (v: View, m: Map<number, [number, number]>) => { const mask = new Uint8Array(w * h), art: View = { ...v, data: v.data.slice() }; for (const [y, [a, b]] of m) for (let x = a; x < b; x++) mask[y * w + x] = Number(v.data[4 * (y * w + x) + 3]! > 127); return { art, mask }; };
  const own = cut(back, wide), side = (v: View | null, m: Map<number, [number, number]> | null | false) => { if (!v || !m) return null; const c = cut(v, m), rim = grow(c.mask, w, h, 0.03 * unit); for (let i = 0; i < w * h; i++) if (c.mask[i] || (rim[i] && (v.hair[i] || v.data[4 * i + 3]! < 250))) { v.data[4 * i + 3] = 0; v.hair[i] = 0; }
    // What is left of its edge would stand out from the back like a thorn.
    const left = Uint8Array.from({ length: w * h }, (_, i) => Number(v.data[4 * i + 3]! > 127)), firm = grow(grow(left, w, h, -0.09 * unit), w, h, 0.11 * unit), about = grow(c.mask, w, h, 0.3 * unit); for (let i = 0; i < w * h; i++) if (about[i] && !firm[i]) { v.data[4 * i + 3] = 0; v.hair[i] = 0; }
    return c; };
  const l = side(left, L), r = side(right, R);
  // Under the tail the back of the clothes goes on. Beyond their edge there is nothing.
  const hidden = grow(own.mask, w, h, 0.12 * unit), beside = grow(back.hair, w, h, 0.05 * unit), firm = grow(Uint8Array.from({ length: w * h }, (_, i) => Number(back.data[4 * i + 3]! > 127)), w, h, -0.06 * unit), known = new Uint8Array(w * h), need = new Uint8Array(w * h), rgb = new Float32Array(3 * w * h);
  for (let y = 0; y < h; y++) { let a = w, b = -1; for (let x = 0; x < w; x++) { const i = y * w + x; if (back.data[4 * i + 3]! > 127 && !hidden[i] && !back.hair[i]) { a = Math.min(a, x); b = x; } }
    for (let x = 0; x < w; x++) { const i = y * w + x; for (let k = 0; k < 3; k++) rgb[3 * i + k] = back.data[4 * i + k]!; if (!hidden[i] || y < from - 0.05 * unit) { known[i] = Number(firm[i] && !beside[i]); continue; } back.hair[i] = 0; back.extra[i] = 0; if (x > a - 0.1 * unit && x < b + 0.1 * unit) need[i] = 1; else back.data[4 * i + 3] = 0; } }
  extend(rgb, known, need, w, h); for (let i = 0; i < w * h; i++) if (need[i]) { for (let k = 0; k < 3; k++) back.data[4 * i + k] = rgb[3 * i + k]!; back.data[4 * i + 3] = 255; }
  return { rows, back: own, left: l, right: r };
}

/** Where the tail peeks out beside the body in the front picture. */
export function peeking(tail: Tail, data: Uint8ClampedArray, w: number, h: number, unit: number, chin: number, hair: Lab[], other: Lab[]): Mask {
  const near = grow(tail.back.mask, w, h, 0.25 * unit), out = new Uint8Array(w * h), least = (c: Lab, set: Lab[]) => Math.min(...set.map((p) => distance(c, p, 0.8)));
  for (let i = Math.round(chin + 0.8 * unit) * w; i < w * h; i++) if (near[i] && data[4 * i + 3]! > 8) { const c = rgbToLab(data[4 * i]!, data[4 * i + 1]!, data[4 * i + 2]!); if (Math.hypot(c[1], c[2]) > 12 && least(c, hair) < least(c, other)) out[i] = 1; }
  return grow(out, w, h, 0.03 * unit);
}
