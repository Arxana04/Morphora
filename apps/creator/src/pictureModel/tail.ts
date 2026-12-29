// A braid or ponytail that hangs free behind the back. The side picture shows open space in front of it, which loose hair
// never leaves. It becomes a part of its own, and the clothes go on underneath. Two tails at the sides of the head do the same.
import { distance, rgbToLab, type Lab } from '../photo/color';
import { extend, grow, type Art, type Mask } from '../puppet/picture/pixels';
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

/** Under a tail the clothes go on. Beyond their edge there is nothing. */
function uncover(back: View, hidden: Mask, from: number, unit: number): void {
  const { width: w, height: h } = back, beside = grow(back.hair, w, h, 0.05 * unit), firm = grow(Uint8Array.from({ length: w * h }, (_, i) => Number(back.data[4 * i + 3]! > 127)), w, h, -0.06 * unit), known = new Uint8Array(w * h), need = new Uint8Array(w * h), rgb = new Float32Array(3 * w * h);
  for (let y = 0; y < h; y++) { let a = w, b = -1; for (let x = 0; x < w; x++) { const i = y * w + x; if (back.data[4 * i + 3]! > 127 && !hidden[i] && !back.hair[i]) { a = Math.min(a, x); b = x; } }
    for (let x = 0; x < w; x++) { const i = y * w + x; for (let k = 0; k < 3; k++) rgb[3 * i + k] = back.data[4 * i + k]!; if (!hidden[i] || y < from - 0.05 * unit) { known[i] = Number(firm[i] && !beside[i]); continue; } back.hair[i] = 0; back.extra[i] = 0; if (x > a - 0.1 * unit && x < b + 0.1 * unit) need[i] = 1; else back.data[4 * i + 3] = 0; } }
  extend(rgb, known, need, w, h); for (let i = 0; i < w * h; i++) if (need[i]) { for (let k = 0; k < 3; k++) back.data[4 * i + k] = rgb[3 * i + k]!; back.data[4 * i + 3] = 255; }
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
  uncover(back, grow(own.mask, w, h, 0.12 * unit), from, unit);
  return { rows, back: own, left: l, right: r };
}

/** Where the tail peeks out beside the body in the front picture. */
export function peeking(tail: Tail, data: Uint8ClampedArray, w: number, h: number, unit: number, chin: number, hair: Lab[], other: Lab[]): Mask {
  const near = grow(tail.back.mask, w, h, 0.25 * unit), out = new Uint8Array(w * h), least = (c: Lab, set: Lab[]) => Math.min(...set.map((p) => distance(c, p, 0.8)));
  for (let i = Math.round(chin + 0.8 * unit) * w; i < w * h; i++) if (near[i] && data[4 * i + 3]! > 8) { const c = rgbToLab(data[4 * i]!, data[4 * i + 1]!, data[4 * i + 2]!); if (Math.hypot(c[1], c[2]) > 12 && least(c, hair) < least(c, other)) out[i] = 1; }
  return grow(out, w, h, 0.03 * unit);
}

/** A tail as one picture shows it, from its first row down. */
export interface Cut { art: Art; mask: Mask; from?: number }
export interface SideTail { /** 1 on the character's left. */ sign: 1 | -1; rows: TailRow[]; front: Mask; /** What the front picture loses. */ cut: Mask; back: Cut; side: Cut }
export interface Head { /** The middle of the face. */ x: number; eyes: number; chin: number; /** Half the width of the face. */ half: number }
type Rows = Map<number, [number, number]>;

const middle = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1]!;
/** A drawn line is thinner than this, open ground beside a tail is wider. */
const LINE = 0.06;
/** Runs of hair in one row. A drawn line inside a strand does not part it. */
const strandsOf = (v: View, y: number, unit: number) => runs((x) => !!v.hair[y * v.width + x], v.width).reduce<[number, number][]>((out, r) => { const last = out.at(-1); if (last && r[0] - last[1] < LINE * unit) last[1] = r[1]; else out.push(r); return out; }, []);
/** Follows a strand from row to row, up or down, until it ends or runs into wider hair. */
function follow(v: View, rows: Rows, from: number, step: 1 | -1, until: number, usual: number, unit: number): void {
  let near = rows.get(from)!;
  for (let y = from + step, missed = 0; y !== until && missed < 0.08 * unit; y += step) { const known = rows.get(y); if (known) { near = known; missed = 0; continue; }
    const r = strandsOf(v, y, unit).find((q) => Math.min(q[1], near[1]) > Math.max(q[0], near[0])); if (!r) { missed++; continue; } if (r[1] - r[0] > 1.7 * usual) break; rows.set(y, r); near = r; missed = 0; }
}

/** The strand on one side in the front or back picture. Beside the neck the front shows open ground between it and the body.
 * In the back picture paper that is closed in by hair and shoulders may still be there, so it only has to stand apart from other hair. */
function beside(v: View, sign: 1 | -1, unit: number, head: Head, ground: boolean): { rows: Rows; /** Without its root, which reaches into the hair of the head. */ cut: Rows } | null {
  const { width: w, height: h } = v, open: Rows = new Map(), seen = (i: number) => v.data[4 * i + 3]! > 127, mid = Math.round(head.x);
  const inner = (r: [number, number]) => (sign > 0 ? r[0] - head.x : head.x - r[1]);
  for (let y = Math.round(head.eyes - 0.3 * unit); y < head.chin + 1.5 * unit && y < h; y++) {
    if (!ground) { const r = strandsOf(v, y, unit).at(sign > 0 ? -1 : 0); if (r && inner(r) > LINE * unit && r[1] - r[0] > 0.06 * unit) open.set(y, r); continue; }
    let d = 0, gap = 0; const on = () => { const x = mid + sign * d; return x >= 0 && x < w && seen(y * w + x); }, inside = () => mid + sign * d >= 0 && mid + sign * d < w;
    while (inside() && on()) d++; while (inside() && !on()) { d++; gap++; } if (!inside() || gap < LINE * unit) continue;
    const x = mid + sign * d, r = strandsOf(v, y, unit).find((q) => x >= q[0] - 0.04 * unit && x < q[1]); if (r && r[1] - r[0] > 0.06 * unit) open.set(y, r);
  }
  if (open.size < 0.5 * unit) return null;
  const usual = middle([...open.values()].map((r) => r[1] - r[0])), ys = [...open.keys()], top = ys[0]!;
  // Hair that is only brought forward, or strands that frame the face, lie along the cheek. A tail stands away from it and is thicker than such a strand.
  if (usual < 0.35 * unit || usual > 1.2 * unit || middle([...open.values()].map(inner)) < 1.2 * head.half) return null;
  follow(v, open, top, 1, h, usual, unit);
  // Where it joins the head only what stands out from the head belongs to it.
  const edge = Math.max(inner(open.get(top)!), 1.3 * head.half), limit = Math.round(head.x + sign * edge), root = Math.round(0.12 * unit), cut: Rows = new Map(open);
  for (let y = top - 1; y > head.eyes - unit; y--) {
    const near = open.get(y + 1)!, r = strandsOf(v, y, unit).find((q) => Math.min(q[1], near[1]) > Math.max(q[0], near[0])); if (!r) break;
    const own: [number, number] = sign > 0 ? [Math.max(r[0], limit), r[1]] : [r[0], Math.min(r[1], limit)]; if (own[1] - own[0] < 0.3 * usual || own[1] - own[0] > 1.7 * usual) break; cut.set(y, own); open.set(y, sign > 0 ? [Math.max(r[0], own[0] - root), own[1]] : [own[0], Math.min(r[1], own[1] + root)]);
  }
  return open.size < 0.8 * unit ? null : { rows: open, cut };
}

/** The same tail seen from its side, below the head. Null when it hangs in front of the ear, as strands of the face do. */
function flank(v: View, unit: number, head: Head): Rows | null {
  const rows: Rows = new Map(), start = Math.round(head.chin + 0.35 * unit), first = strandsOf(v, start, unit).sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0]; if (!first || first[1] - first[0] < 0.06 * unit) return null;
  const usual = first[1] - first[0]; rows.set(start, first); follow(v, rows, start, 1, v.height, usual, unit); follow(v, rows, start, -1, Math.round(head.eyes), usual, unit); if (rows.size < 0.5 * unit) return null;
  let a = v.width, b = 0; for (let y = Math.round(head.eyes - 0.8 * unit); y < head.eyes - 0.3 * unit; y++) for (const r of strandsOf(v, Math.max(0, y), unit)) { a = Math.min(a, r[0]); b = Math.max(b, r[1]); }
  return b > a && middle([...rows.values()].map((r) => (r[0] + r[1]) / 2)) < a + 0.68 * (b - a) ? rows : null;
}

/** Takes two tails at the sides of the head out of the views, which are changed. Null, and nothing is changed, unless both are there. */
export function takeSideTails(front: View, back: View | null, left: View | null, right: View | null, unit: number, head: Head): SideTail[] | null {
  if (!back || !(left ?? right)) return null; const { width: w, height: h } = back;
  // Loose hair and a braid cover the nape. Between two side tails it is bare.
  let hair = 0, all = 0; for (let y = Math.round(head.chin + 0.1 * unit); y < head.chin + 0.6 * unit; y++) for (let x = Math.round(head.x - 0.35 * head.half); x < head.x + 0.35 * head.half; x++) { all++; hair += back.hair[y * w + x]!; } if (hair > 0.1 * all) return null;
  const found = ([1, -1] as const).map((sign) => { const f = beside(front, sign, unit, head, true), b = f && beside(back, sign, unit, head, false), view = sign > 0 ? left ?? right! : right ?? left!, s = b && flank(view, unit, head); return s && { sign, f, b, s, view }; });
  if (!found[0] || !found[1]) return null;
  const maskOf = (v: View, rows: Rows): Mask => { const m = new Uint8Array(w * h); for (const [y, [a, b]] of rows) for (let x = a; x < b; x++) m[y * w + x] = Number(v.data[4 * (y * w + x) + 3]! > 127); return m; }, kept = (v: View): View => ({ ...v, data: v.data.slice(), hair: v.hair.slice() });
  const tails = (found as NonNullable<(typeof found)[0]>[]).map(({ sign, f, b, s, view }): SideTail => {
    const ys = [...f.rows.keys()], from = Math.min(...ys), to = Math.max(...ys), line = (m: Rows, k: 0 | 1, r: number) => steady(Array.from({ length: to - from + 1 }, (_, i) => m.get(from + i)?.[k] ?? null), r), x0 = line(f.rows, 0, 2), x1 = line(f.rows, 1, 2), z0 = line(s, 0, 4), z1 = line(s, 1, 4);
    return { sign, rows: x0.map((_, i) => ({ y: from + i, x0: x0[i]!, x1: x1[i]!, z0: z0[i]!, z1: z1[i]! })), front: maskOf(front, f.rows), cut: maskOf(front, f.cut), back: { art: kept(back), mask: maskOf(back, b.rows), from: Math.min(...b.rows.keys()) }, side: { art: kept(view), mask: maskOf(view, s), from: Math.min(...s.keys()) } };
  });
  // The hair of the head beside a tail stays. Only the thin edge that the tail leaves behind goes with it.
  const clean = (v: View, masks: Mask[]) => { const own = Uint8Array.from({ length: w * h }, (_, i) => Number(masks.some((m) => m[i]))), rim = grow(own, w, h, 0.03 * unit), hidden = Uint8Array.from(grow(own, w, h, 0.12 * unit), (q, i) => Number(q && (rim[i] || !v.hair[i]))); uncover(v, hidden, own.indexOf(1) / w, unit); };
  // Paper in the back picture between a tail and the neck goes where the front picture shows open ground.
  for (const { sign, b } of found as NonNullable<(typeof found)[0]>[]) for (const [y, r] of b.cut) if (y < head.chin + unit) for (let x = sign > 0 ? Math.round(head.x) : r[1]; x < (sign > 0 ? r[0] : head.x); x++) { const i = y * w + x; if (!back.hair[i] && front.data[4 * i + 3]! < 128) back.data[4 * i + 3] = 0; }
  clean(back, found.map((q) => maskOf(back, q!.b.cut))); if (left) clean(left, tails.filter((t) => t.sign > 0 || !right).map((t) => t.side.mask)); if (right) clean(right, tails.filter((t) => t.sign < 0 || !left).map((t) => t.side.mask));
  // The front picture is cut into layers already, so what lies under its hair is known.
  for (const { cut: m } of tails) { const rim = grow(m, w, h, 0.03 * unit); for (let i = 0; i < w * h; i++) if (rim[i]) front.hair[i] = 0; }
  return tails;
}
