// Finds arms and legs in the front picture, also when hands rest on the hips.
import { distance, type Lab } from '../photo/color';
import { palette } from './views';
import type { Mask } from '../puppet/picture/pixels';
import { grow, touching } from '../puppet/picture/pixels';

export interface Point { x: number; y: number }
export interface Limb { /** Middle line from the joint outwards, evenly spaced. */ line: Point[]; /** Reach to both sides of the line at each point. */ half: number[]; mask: Mask; /** Place of the elbow or knee and of the wrist or ankle on the line, 0 to 1. */ bend: number; end: number }

/** The middle line of a long shape: cut into slices of equal walking distance from its start. */
export function trace(mask: Mask, w: number, start: Point, count = 22): { line: Point[]; long: number } | null {
  const far = new Float32Array(mask.length).fill(-1); let first = -1, best = Infinity;
  for (let i = 0; i < mask.length; i++) if (mask[i]) { const d = (i % w - start.x) ** 2 + (Math.floor(i / w) - start.y) ** 2; if (d < best) { best = d; first = i; } }
  if (first < 0) return null;
  // Straight and diagonal steps take turns, which comes close to the true distance.
  let ring = [first], d = 0, long = 0; far[first] = 0;
  while (ring.length) {
    d++; const next: number[] = [], wide = d % 2 === 0;
    for (const i of ring) for (const j of wide ? [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1] : [i - 1, i + 1, i - w, i + w]) if (mask[j] && far[j]! < 0) { far[j] = d; next.push(j); }
    if (next.length) long = d; ring = next;
  }
  const sums = Array.from({ length: count }, () => [0, 0, 0]);
  for (let i = 0; i < far.length; i++) if (far[i]! >= 0) { const s = sums[Math.min(count - 1, Math.floor((far[i]! / (long + 1)) * count))]!; s[0]! += i % w; s[1]! += Math.floor(i / w); s[2]!++; }
  const line = sums.filter((s) => s[2]! > 0).map((s) => ({ x: s[0]! / s[2]!, y: s[1]! / s[2]! }));
  return line.length > 6 ? { line, long } : null;
}

export const lengthOf = (line: Point[]) => line.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - line[i]!.x, p.y - line[i]!.y), 0);
export function evenly(line: Point[], count: number): Point[] {
  const total = lengthOf(line), out: Point[] = []; let k = 0, past = 0;
  for (let i = 0; i < count; i++) {
    const at = (total * i) / (count - 1); let step = Math.hypot(line[k + 1]!.x - line[k]!.x, line[k + 1]!.y - line[k]!.y);
    while (k < line.length - 2 && past + step < at) { past += step; k++; step = Math.hypot(line[k + 1]!.x - line[k]!.x, line[k + 1]!.y - line[k]!.y); }
    const t = step ? Math.min(1, (at - past) / step) : 0; out.push({ x: line[k]!.x + t * (line[k + 1]!.x - line[k]!.x), y: line[k]!.y + t * (line[k + 1]!.y - line[k]!.y) });
  }
  return out;
}
const soft = (line: Point[], rounds: number) => { let p = line; for (let r = 0; r < rounds; r++) p = p.map((q, i) => (i && i < p.length - 1 ? { x: (p[i - 1]!.x + 2 * q.x + p[i + 1]!.x) / 4, y: (p[i - 1]!.y + 2 * q.y + p[i + 1]!.y) / 4 } : q)); return p; };

/** Direction across the line at each point. */
export function across(line: Point[], k: number): [number, number] {
  const a = line[Math.max(0, k - 1)]!, b = line[Math.min(line.length - 1, k + 1)]!, long = Math.hypot(b.x - a.x, b.y - a.y) || 1; return [-(b.y - a.y) / long, (b.x - a.x) / long];
}

function limbOf(mask: Mask, w: number, line: Point[], fallback: number): Limb {
  const even = evenly(soft(line, 3), 34), middle: Point[] = [], half: number[] = [];
  even.forEach((p, k) => {
    // Between spread fingers and beside the thumb there is ground, and still they are one hand.
    const [ax, ay] = across(even, k), open = k > 27 ? 0.5 * fallback : 3, reach = (way: 1 | -1) => { let gap = 0, last = 0; for (let d = 0; d < 3 * fallback; d++) { if (mask[Math.round(p.y + way * ay * d) * w + Math.round(p.x + way * ax * d)]) { last = d; gap = 0; } else if (++gap > open) break; } return last; };
    const a = reach(1), b = reach(-1); middle.push({ x: p.x + (ax * (a - b)) / 2, y: p.y + (ay * (a - b)) / 2 }); half.push((a + b) / 2 + 1.5);
  });
  // The first points lie inside the body, where nothing can be measured.
  const full = half.find((v, k) => k > 1 && v > 0.45 * fallback) ?? 0.5 * fallback; for (let k = 0; k < 6; k++) if (half[k]! < 0.8 * full) { half[k] = full; middle[k] = even[k]!; }
  const calm = half.map((_, k) => { const near = half.slice(Math.max(0, k - 1), k + 2).sort((a, b) => a - b); return Math.max(3, near[near.length >> 1]!); });
  const usual = [...calm].sort((a, b) => a - b)[calm.length >> 1]!; for (let k = 0; k < calm.length; k++) calm[k] = Math.min(calm[k]!, 1.45 * usual);
  const s = even[0]!, e = even.at(-1)!, long = Math.hypot(e.x - s.x, e.y - s.y) || 1; let bend = 0.5, off = 0;
  even.forEach((p, k) => { const d = Math.abs((p.x - s.x) * (e.y - s.y) - (p.y - s.y) * (e.x - s.x)) / long; if (d > off) { off = d; bend = k / (even.length - 1); } });
  return { line: soft(middle, 1), half: calm, mask, bend: off > 0.09 * lengthOf(even) ? Math.min(0.62, Math.max(0.38, bend)) : 0.5, end: 0.84 };
}

export interface FoundArm extends Limb { /** Edge of the body behind the arm, per row. */ edge: Map<number, number> }
/** `side` is 1 for the character's left, on the right of the picture. */
export function findArm(body: Mask, skin: Mask, w: number, h: number, axis: number, neckY: number, neckHalf: number, unit: number, side: 1 | -1): FoundArm | null {
  // Runs of body in a row, ordered from the middle outwards.
  const runs = (y: number) => { const out: [number, number][] = []; let from = -1; for (let d = 0; d < w; d++) { const x = axis + side * d; if (x < 0 || x >= w) break; const on = !!body[y * w + x]; if (on && from < 0) from = d; if (!on && from >= 0) { out.push([from, d - 1]); from = -1; } } if (from >= 0) out.push([from, w]); return out.filter((r) => r[1] - r[0] > 0.02 * unit); };
  // The longest gap counts. Shorter ones lie between strands of hair or folds.
  const found: { top: number; low: number; inner: Map<number, number> }[] = []; let now: (typeof found)[number] | null = null;
  for (let y = Math.round(neckY); y < Math.min(h, neckY + 7 * unit); y++) {
    const r = runs(y), open = r.length > 1 && r[0]![0] < 0.25 * unit && r[1]![0] - r[0]![1] > 2;
    if (open) { if (!now) found.push((now = { top: y, low: y, inner: new Map() })); now.low = y; now.inner.set(y, r[0]![1]); } else if (now && y - now.low > 0.08 * unit) now = null;
  }
  const { top, low, inner } = found.sort((a, b) => b.low - b.top - (a.low - a.top))[0] ?? { top: -1, low: -1, inner: new Map<number, number>() };
  if (top < 0 || low - top < 0.25 * unit) return null;
  const pit = inner.get(top)!, last = inner.get(low)!, before = inner.get(Math.max(top, low - Math.round(0.35 * unit))) ?? last, slope = Math.min(0.5, Math.max(-0.1, (last - before) / Math.max(1, Math.min(low - top, 0.35 * unit))));
  // Below the gap the hand lies on the body until the outline of the body goes on where it left off.
  let end = low, closed = 0; const outer = (y: number) => runs(y).at(-1)?.[1] ?? 0;
  const apart = (runs(low + 2)[0]?.[1] ?? 0) - last < 0.05 * unit;
  if (!apart) for (let y = low + 1; y < Math.min(h, low + 1.6 * unit); y++) { const want = last + slope * (y - low); closed = outer(y) < want + 0.05 * unit ? closed + 1 : 0; end = y; if (closed > 0.05 * unit) { end = y - closed; break; } }
  // An arm that reaches out begins on a line across it, from the armpit up to the shoulder. The cap of the shoulder is body.
  const centre = (y: number) => { const r = runs(y)[1]; return r ? (r[0] + r[1]) / 2 : null; }, ya = Math.min(low, Math.round(top + 0.15 * unit)), yb = Math.min(low, Math.round(top + 0.9 * unit)), ca = centre(ya), cb = centre(yb);
  const out = ca !== null && cb !== null && yb > ya ? Math.max(0, (cb - ca) / (yb - ya)) : 0, lean = out > 0.25 ? Math.min(0.9, out) : 0, cut = (y: number) => pit + lean * (top - y);
  let shoulder = top; for (let y = top; y > neckY - 0.3 * unit; y--) { if (outer(y) < cut(y) + 0.02 * unit) break; shoulder = y; }
  const mask = new Uint8Array(w * h), edge = new Map<number, number>();
  for (let y = shoulder; y <= end; y++) {
    const e = y < top ? cut(y) : inner.get(y) ?? (y > low ? last + slope * (y - low) : pit); edge.set(y, e);
    for (let d = Math.ceil(e); d < w; d++) { const x = axis + side * d; if (x < 0 || x >= w) break; if (body[y * w + x]) mask[y * w + x] = 1; }
  }
  // Fingers that lie on the clothes.
  const bare = new Uint8Array(w * h); for (let y = Math.max(0, low - Math.round(0.5 * unit)); y < Math.min(h, end + 0.4 * unit); y++) for (let d = Math.max(0, Math.round(last - 0.7 * unit)); d < last + unit; d++) { const x = axis + side * d, i = y * w + x; if (x >= 0 && x < w && skin[i] && body[i]) bare[i] = 1; }
  const hand = grow(touching(bare, grow(mask, w, h, 0.05 * unit), w), w, h, 0.015 * unit); for (let i = 0; i < mask.length; i++) if (hand[i] && body[i]) mask[i] = 1;
  const wide = lean ? Math.hypot(cut(shoulder) - pit, top - shoulder) : (outer(Math.round((shoulder + top) / 2)) - pit) || 0.4 * unit, start = lean ? { x: axis + side * (pit + cut(shoulder)) / 2, y: (shoulder + top) / 2 } : { x: axis + side * pit, y: shoulder + 0.4 * (top - shoulder) }, line = trace(mask, w, start);
  if (!line || line.long < 0.8 * unit) return null;
  void neckHalf;
  // The sleeve begins inside the body, so no gap opens at the shoulder.
  const long = Math.hypot(1, out), first = lean ? { x: start.x - (side * 0.3 * unit * out) / long, y: start.y - (0.3 * unit) / long } : { x: start.x - side * 0.22 * unit, y: start.y };
  // The last slice ends at its middle. The fingertips reach on from there.
  { const p = line.line.at(-1)!, q = line.line.at(-4)!, l = Math.hypot(p.x - q.x, p.y - q.y) || 1, dx = (p.x - q.x) / l, dy = (p.y - q.y) / l; let far = 0; for (let i = 0; i < mask.length; i++) if (mask[i]) { const x = (i % w) - p.x, y = Math.floor(i / w) - p.y, d = x * dx + y * dy; if (d > far && Math.abs(x * dy - y * dx) < 0.4 * unit) far = d; } if (far > 0.02 * unit && far < unit) line.line.push({ x: p.x + dx * far, y: p.y + dy * far }); }
  return { ...limbOf(mask, w, [first, start, ...line.line.slice(1)], Math.max(0.2 * unit, Math.min(0.7 * unit, wide))), edge };
}

export interface FoundLegs { left: Limb; right: Limb; /** Lowest row of the clothes or hips for every column. */ hem: Float32Array; crotch: number }
export function findLegs(body: Mask, w: number, h: number, axis: number, unit: number, soles: number, neckY: number): FoundLegs | null {
  // From the soles up, the legs are two runs with ground between them.
  const rows: [[number, number], [number, number]][] = []; let crotch = -1;
  const all = (y: number) => { const out: [number, number][] = []; let a = -1; for (let x = 0; x <= w; x++) { const on = x < w && !!body[y * w + x]; if (on && a < 0) a = x; if (!on && a >= 0) { if (x - a > 0.03 * unit) out.push([a, x]); a = -1; } } return out; };
  let missed = 0;
  for (let y = Math.round(soles - 0.12 * unit); y > neckY + unit; y--) {
    // Higher up, body and hanging arm are two runs as well, but the gap between them is not in the middle.
    const r = all(y), l = r.filter((s) => (s[0] + s[1]) / 2 < axis).at(-1), q = r.find((s) => (s[0] + s[1]) / 2 >= axis), gap = l && q && q[0] - l[1] > 2 && l[1] < axis + 0.25 * unit && q[0] > axis - 0.25 * unit;
    if (gap) { rows[y] = [l, q]; crotch = y; missed = 0; } else if (crotch >= 0 && ++missed > 0.05 * unit) break;
  }
  if (crotch < 0 || soles - crotch < 0.6 * unit) return null;
  // A hem is wider than the two legs that come out of it.
  const hem = new Float32Array(w).fill(crotch), low = Math.min(soles - 1, Math.round(crotch + 0.35 * (soles - crotch)));
  const legAt = (y: number, k: 0 | 1) => { for (let d = 0; d < 0.4 * unit; d++) { const r = rows[y + d] ?? rows[y - d]; if (r) return r[k]; } return null; };
  const wide = (k: 0 | 1) => { const v: number[] = []; for (let y = low; y < soles - 0.45 * unit; y += 2) { const r = legAt(y, k); if (r) v.push(r[1] - r[0]); } v.sort((a, b) => a - b); return v[v.length >> 1] ?? 0.4 * unit; };
  const usual = [wide(0), wide(1)] as const, inLeg = new Uint8Array(w);
  const line = ([0, 1] as const).map((k) => { let sx = 0, sy = 0, xx = 0, xy = 0, n = 0; for (let y = low; y < soles - 0.45 * unit; y++) { const r = legAt(y, k); if (!r) continue; const c = (r[0] + r[1]) / 2; sx += y; sy += c; xx += y * y; xy += y * c; n++; } const m = (n * xy - sx * sy) / (n * xx - sx * sx || 1); return { m, b: (sy - m * sx) / Math.max(1, n) }; });
  const first = Math.max(0, crotch - Math.round(0.4 * unit)); let left = w, right = -1;
  for (let x = 0; x < w; x++) if (body[first * w + x]) { left = Math.min(left, x); right = Math.max(right, x); }
  const lowest = new Float32Array(w).fill(-1);
  for (let x = Math.max(0, left - Math.round(0.4 * unit)); x < Math.min(w, right + 0.4 * unit); x++) {
    // The clothes end where the column first meets the ground.
    let y = first; while (y < soles && !body[y * w + x]) y++;
    if (y > crotch + 0.7 * unit) continue;
    while (y < soles && body[y * w + x]) y++;
    lowest[x] = y;
  }
  for (let x = 0; x < w; x++) for (const k of [0, 1] as const) { const c = line[k]!.m * (lowest[x]! > 0 ? Math.min(lowest[x]!, crotch + 0.3 * unit) : crotch) + line[k]!.b; if (lowest[x]! > crotch + 0.55 * unit || Math.abs(x - c) < 0.62 * usual[k]) inLeg[x] = 1; }
  // A thigh is wider than the calf below it, so the columns right under the clothes are looked at too.
  for (const k of [0, 1] as const) for (let y = crotch; y < Math.min(soles, crotch + 0.5 * unit); y++) { const r = rows[y]?.[k]; if (r && r[1] - r[0] < 1.8 * usual[k]) for (let x = Math.max(0, r[0] - Math.round(0.04 * unit)); x < Math.min(w, r[1] + 0.04 * unit); x++) inLeg[x] = 1; }
  // Where a column runs down the side of a leg its end jumps from one to the next. A hem does not.
  const d = Math.max(2, Math.round(0.02 * unit)), between = [line[0]!.m * crotch + line[0]!.b, line[1]!.m * crotch + line[1]!.b] as const, steep = (x: number) => { if (x < between[0] || x > between[1]) return false; const a = lowest[x - d] ?? -1, b = lowest[x + d] ?? -1; return a > 0 && b > 0 && Math.abs(a - b) > 1.8 * d; };
  const known: number[] = []; for (let x = 0; x < w; x++) if (lowest[x]! > 0 && !inLeg[x] && !steep(x)) known.push(x);
  if (known.length) { let k = 0; for (let x = 0; x < w; x++) { while (k < known.length - 1 && known[k + 1]! <= x) k++; const a = known[k]!, b = known[Math.min(known.length - 1, k + 1)]!; hem[x] = x <= a ? lowest[a]! : x >= b ? lowest[b]! : lowest[a]! + ((x - a) / (b - a)) * (lowest[b]! - lowest[a]!); } }
  // Below the lowest point of the hem above it, a leg stands free.
  const clear = ([0, 1] as const).map((k) => { let y = crotch; const c = line[k]!.m * crotch + line[k]!.b; for (let x = Math.max(0, Math.round(c - 0.6 * usual[k])); x < Math.min(w, c + 0.6 * usual[k]); x++) y = Math.max(y, hem[x]!); return Math.min(low, y + 0.05 * unit); }) as [number, number];
  const make = (k: 0 | 1): Limb => {
    const mask = new Uint8Array(w * h), { m, b } = line[k]!, start = crotch - 0.9 * unit, points: Point[] = [], half: number[] = [], count = 60;
    for (let i = 0; i < count; i++) {
      const y = start + ((soles - start) * i) / (count - 1), r = y > clear[k] ? legAt(Math.round(Math.min(y, soles - 1)), k) : null;
      points.push({ x: r ? (r[0] + r[1]) / 2 : m * y + b, y }); half.push(r ? (r[1] - r[0]) / 2 + 1 : -1);
    }
    // Under the clothes the leg goes on as it comes out of them.
    const seen = half.findIndex((v) => v > 0), shift = seen > 0 ? points[seen]!.x - (m * points[seen]!.y + b) : 0; for (let i = 0; i < seen; i++) { half[i] = half[Math.min(count - 1, seen + 2)]!; points[i]!.x += shift; }
    // A drawn leg is smooth. What wobbles is the edge of the pixels.
    for (let round = 0; round < 5; round++) { const even = (v: number[]) => v.map((q, i) => (i > 0 && i < 46 ? (v[i - 1]! + 2 * q + v[i + 1]!) / 4 : q)), wide = even(half), mid = even(points.map((p) => p.x)); half.splice(0, count, ...wide.slice(0, count)); points.forEach((p, i) => { p.x = mid[i]!; }); }
    for (let y = crotch - Math.round(unit); y <= soles; y++) for (let x = 0; x < w; x++) if (body[y * w + x] && y >= hem[x]! - 2 && (k === 0) === (x < (rows[y] ? (rows[y]![0][1] + rows[y]![1][0]) / 2 : axis))) mask[y * w + x] = 1;
    return { line: points, half, mask, bend: 0.5, end: 0.92 };
  };
  return { left: make(1), right: make(0), hem, crotch };
}

/** The lower edge of the clothes seen from the side: every column ends where the wide shape stops above the legs. */
export function findHem(body: Mask, w: number, h: number, soles: number, unit: number, colorAt?: (i: number) => Lab, skin?: Lab, /** The row where the front picture shows the hem. */ near?: number): Float32Array | null {
  const wide = new Float32Array(h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) wide[y]! += body[y * w + x]!;
  const legs: number[] = []; for (let y = Math.round(soles - unit); y < soles - 0.45 * unit; y++) legs.push(wide[y]!); legs.sort((a, b) => a - b); const leg = legs[legs.length >> 1] ?? 0; if (!leg) return null;
  const thin = ankle();
  return hemAbove(leg, false) ?? (thin ? hemAbove(thin[0], true, thin[1]) : null) ?? stepAt();
  // A thigh can be nearly as wide as a short skirt. There the front picture tells where to look for the step.
  function stepAt(): Float32Array | null { if (near === undefined) return null; const gap = Math.round(0.1 * unit); let best = 1.18, row = 0; for (let y = Math.round(near - 0.4 * unit); y < near + 0.4 * unit; y++) { const k = wide[y - gap]! / Math.max(1, wide[y + gap]!); if (k > best) { best = k; row = y; } } return row ? hemAbove((1.1 * wide[row + gap]!) / 1.5, false, row + gap) : null; }
  // From the side a shoe is longer than the leg above it is wide, so the leg is measured where it is narrowest. The clothes must then end in a clear step.
  function ankle(): [number, number] | null { let least = Infinity, row = 0; const size = Math.round(0.4 * unit); for (let y = Math.round(soles - 2.2 * unit); y < soles - 0.45 * unit - size; y += 2) { let most = 0; for (let k = 0; k < size; k++) most = Math.max(most, wide[y + k]!); if (most > 0.2 * unit && most < least) { least = most; row = y; } } return row ? [least, row] : null; }
  function hemAbove(leg: number, step: boolean, from = Math.round(soles - 0.45 * unit)): Float32Array | null {
  let y0 = from; // A second shoe is wide too, but only for a few rows.
  const long = Math.round(0.6 * unit), held = (y: number) => { let c = 0; for (let k = 0; k < long; k++) if (wide[y - k]! >= 1.5 * leg) c++; return c > 0.95 * long; }; while (y0 > long && !held(y0)) y0--; if (y0 <= long || soles - y0 < 0.4 * unit) return null;
  if (step && wide[y0 - Math.round(0.12 * unit)]! < 1.35 * wide[y0 + Math.round(0.25 * unit)]!) return null;
  // The legs keep their columns; around them the clothes end at the ground.
  let a = w, b = -1; for (let y = y0 + Math.round(0.1 * unit); y < y0 + 0.3 * unit; y++) for (let x = 0; x < w; x++) if (body[y * w + x]) { a = Math.min(a, x); b = Math.max(b, x); }
  const top = Math.max(0, y0 - Math.round(1.1 * unit)), low = new Float32Array(w).fill(-1), known: number[] = [];
  for (let x = 0; x < w; x++) { if (x >= a - 0.04 * unit && x <= b + 0.04 * unit) continue; let y = Math.min(h - 1, y0 + Math.round(0.4 * unit)); while (y > top && !body[y * w + x]) y--; if (y > top) { low[x] = y + 1; known.push(x); } }
  if (known.length < 0.3 * unit) return null;
  let k = 0; const line = low.map((_, x) => { while (k < known.length - 1 && known[k + 1]! <= x) k++; const p = known[k]!, q = known[Math.min(known.length - 1, k + 1)]!; return x <= p ? low[p]! : x >= q ? low[q]! : low[p]! + ((x - p) / (q - p)) * (low[q]! - low[p]!); });
  return colorAt && b >= a ? trimHem(line, body, w, h, unit, colorAt, skin) : line;
  }
}

/** Where a leg shows below the clothes there is no gap to see, so the clothes end where the colours of the leg begin. */
export function trimHem(line: Float32Array, body: Mask, w: number, h: number, unit: number, colorAt: (i: number) => Lab, skin?: Lab): Float32Array {
  const below = Uint8Array.from(line, (y, x) => { let c = 0; for (let k = 0.1; k < 0.4; k += 0.03) c += Number(y > 0 && !!body[Math.min(h - 1, Math.round(y + k * unit)) * w + x]); return Number(c > 7); });
  const pick = (from: number, to: number) => { const out: Lab[] = []; for (let x = 0; x < w; x += 2) if (below[x]) for (let y = Math.max(0, Math.round(line[x]! + from * unit)); y < Math.min(h, line[x]! + to * unit); y += 2) if (body[y * w + x]) out.push(colorAt(y * w + x)); return out.length ? palette(out, 5) : []; };
  const leg = pick(0.12, 0.4), cloth = pick(-0.6, -0.25), nearest = (c: Lab, set: Lab[]) => Math.min(...set.map((p) => distance(c, p, 0.7))); if (!leg.length || !cloth.length) return line;
  // Trousers in the colour of the jacket above them tell nothing about where it ends.
  if (leg.map((c) => nearest(c, cloth)).sort((a, b) => a - b)[leg.length >> 1]! < 5) return line;
  // Bare skin may show in a narrow band between the hem and a stocking.
  if (skin && nearest(skin, cloth) > 18) leg.push(skin);
  const edge = line.slice(), wide = Math.round(0.03 * unit), near = Uint8Array.from(below, (_, x) => Number(below.subarray(Math.max(0, x - wide), x + wide + 1).some(Boolean)));
  for (let x = 0; x < w; x++) if (near[x]) { let y = Math.min(h - 1, Math.round(line[x]! + 0.12 * unit)), miss = 0, last = y; const top = Math.max(0, line[x]! - 0.3 * unit); while (y > top && miss < 0.03 * unit) { const i = y * w + x, c = colorAt(i); if (!body[i] || nearest(c, leg) < nearest(c, cloth)) { last = y; miss = 0; } else miss++; y--; } edge[x] = last; }
  const r = Math.round(0.05 * unit); return edge.map((v, x) => { if (!near[x]) return v; const some = [...edge.slice(Math.max(0, x - r), x + r + 1)].sort((p, q) => p - q); return some[some.length >> 1]!; });
}

/**
 * How far the hair reaches out in every row, with the gaps closed that an ear or an earring opens for a few rows. `sign` is 1 for the right
 * edge. Open ground between the head and a hanging tail is no such gap.
 */
export function closeGaps(v: (number | null)[], sign: 1 | -1, figure: Mask, w: number, rows: number, /** Widest stretch of ground that is passed over. */ ground: number): (number | null)[] {
  const R = Math.round(rows), far = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : sign * Math.max(sign * a, sign * b));
  return v.map((q, y) => {
    if (q === null) return q;
    let up: number | null = null, low: number | null = null, bare = 0; for (let d = 0; d <= R; d++) { up = far(up, v[y - d] ?? null); low = far(low, v[y + d] ?? null); }
    if (up === null || low === null) return q;
    const to = sign * Math.max(sign * q, Math.min(sign * up, sign * low)); for (let x = q + sign; sign * (to - x) >= 0; x += sign) if (figure[y * w + x]) bare = 0; else if (++bare > ground) return q;
    return to;
  });
}
