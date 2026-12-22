// Adapted from Humanoit (https://github.com/azakhary/humanoit), src/app/auto-align/brow-trace.js
// and iris-height.js (irisPositions). MIT License, Copyright (c) 2026 Avetis Zakharyan and
// Humanoit contributors. See THIRD_PARTY_NOTICES.md.
// Changed: TypeScript, pixel coordinates with y down, both eyes seen as drawn, no mirrored retry.
import type { Pixels } from '../color';
import type { Point } from '../regions';

/** Upper and lower brow landmarks from the nose outwards, the brow on the viewer's left first. */
const chains = [
  [[107, 66, 105, 63, 70], [55, 65, 52, 53, 46]],
  [[336, 296, 334, 293, 300], [285, 295, 282, 283, 276]],
] as const;
const median = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1]!;

/** One cut through a brow, in outer-eye spans from the outer corner of the left eye. */
export interface BrowRow { station: number; u: number; y: number; width: number; weight: number }

/**
 * Landmarks only seed the search. Measures a dark narrow ridge flanked by skin on
 * both sides, in a frame that follows the roll of the eyes.
 */
export function traceBrow({ data, width, height }: Pixels, points: Point[], side: 0 | 1, wide = false): BrowRow[] {
  const a = points[33]!, b = points[263]!, span = Math.hypot(b.x - a.x, b.y - a.y);
  if (span < 70) return [];
  const c = (b.x - a.x) / span, s = (b.y - a.y) / span;
  const local = (p: Point) => [(p.x - a.x) * c + (p.y - a.y) * s, (p.y - a.y) * c - (p.x - a.x) * s] as const;
  const [upper, lower] = chains[side]!;
  const seed = upper.map((id, i) => {
    const t = local(points[id]!), d = local(points[lower[i]!]!);
    return [(t[0] + d[0]) / 2, (t[1] + d[1]) / 2] as const;
  });
  const radius = Math.max(1, Math.round(span * 0.005));
  const read = (u: number, v: number) => {
    let red = 0, green = 0, blue = 0;
    for (let k = -radius; k <= radius; k++) {
      const x = Math.round(a.x + c * (u + k) - s * v), y = Math.round(a.y + s * (u + k) + c * v);
      if (x < 0 || y < 0 || x >= width || y >= height) return null;
      const i = 4 * (y * width + x);
      red += data[i]!; green += data[i + 1]!; blue += data[i + 2]!;
    }
    const n = 2 * radius + 1;
    return { l: (0.28 * red + 0.57 * green + 0.15 * blue) / n, chroma: (red - green) / (red + green + 24 * n) };
  };
  const rows: BrowRow[] = [];
  for (let i = 0; i <= 32; i++) {
    const j = Math.min(3, i >> 3), t = i / 8 - j;
    const u = seed[j]![0] + (seed[j + 1]![0] - seed[j]![0]) * t, v = seed[j]![1] + (seed[j + 1]![1] - seed[j]![1]) * t;
    const r = Math.ceil(span * (wide ? 0.1 : 0.072));
    const col = Array.from({ length: 2 * r + 1 }, (_, k) => read(u, v + k - r)).filter((p) => p !== null);
    if (col.length < 2 * r + 1) continue;
    const band = Math.max(2, Math.round(span * 0.014));
    // The best continuous window of skin. A fringe may leave only a few pixels of forehead above the brow.
    const best = (lo: number, hi: number) => {
      let start = lo, score = -1;
      for (let k = lo; k <= hi - band; k++) {
        const floor = Math.min(...col.slice(k, k + band).map((p) => p.l));
        if (floor > score) [start, score] = [k, floor];
      }
      return start;
    };
    const top = best(0, r - band), bottom = best(r + band, col.length);
    const up = col.slice(top, top + band), down = col.slice(bottom, bottom + band);
    const above = median(up.map((p) => p.l)), below = median(down.map((p) => p.l));
    // A fringe usually joins a dark mass above. Colored locks differ from the skin in hue even when narrow.
    if (Math.min(above, below) < 0.63 * Math.max(above, below)) continue;
    const skin = median([...up, ...down].map((p) => p.chroma));
    const lum = col.map((p, k) => (col[Math.max(0, k - 1)]!.l + 2 * p.l + col[Math.min(k + 1, 2 * r)]!.l) / 4);
    let k = top + band;
    for (let z = k; z < bottom; z++) if (lum[z]! + Math.abs(z - r) * 0.45 < lum[k]! + Math.abs(k - r) * 0.45) k = z;
    const level = Math.min(above, below), contrast = level - lum[k]!;
    if (contrast < Math.max(12, 0.13 * level) || Math.abs(k - r) > 0.046 * span) continue;
    const edge = level - 0.38 * contrast;
    let lo = k, hi = k;
    while (lo > 0 && lum[lo - 1]! < edge) lo--;
    while (hi < 2 * r && lum[hi + 1]! < edge) hi++;
    const thickness = hi - lo + 1;
    if (lo < top + band - 1 || hi > bottom || thickness < 0.012 * span || thickness > (wide ? 0.148 : 0.092) * span) continue;
    if (col.slice(lo, hi + 1).some((p) => p.chroma > skin + 0.129)) continue;
    const y = v + (lo + hi) / 2 - r;
    if (Math.abs(y - v) > 0.043 * span) continue;
    rows.push({ station: i, u: u / span, y: y / span, width: thickness / span, weight: Math.min(1, contrast / (level * 0.38)) });
  }
  // A coherent trace, not a few isolated dark flecks.
  const clean = rows.filter((p) => rows.filter((q) => Math.abs(q.station - p.station) <= 3 && Math.abs(q.y - p.y) < 0.024).length >= 4);
  if (wide) return clean;
  // For very broad brows the narrow window ends inside the hair.
  const extended = traceBrow({ data, width, height }, points, side, true);
  let run = 0;
  for (const [k, p] of extended.entries()) {
    run = p.width > 0.092 ? (extended[k - 1]?.station === p.station - 1 ? run + 1 : 1) : 0;
    if (run >= 6) return extended;
  }
  return clean;
}

/** Iris width over eye width, and how far down the opening it sits. Null unless both eyes are open and clear. */
export function measureIrises(p: Point[]): { size: number; height: number } | null {
  if (p.length < 478) return null;
  const a = p[33]!, b = p[263]!, span = Math.hypot(b.x - a.x, b.y - a.y);
  const x = (i: number) => ((b.x - a.x) * p[i]!.x + (b.y - a.y) * p[i]!.y) / span;
  const y = (i: number) => ((b.x - a.x) * p[i]!.y - (b.y - a.y) * p[i]!.x) / span;
  const eyes = ([[33, 133, 159, 145, 468], [362, 263, 386, 374, 473]] as const).map(([l, r, t, d, c]) => {
    const width = x(r) - x(l), gap = y(d) - y(t);
    return { width, gap, size: Math.abs(x(c + 1) - x(c + 3)) / width, height: (y(c) - y(t)) / gap };
  });
  const [l, r] = eyes as [(typeof eyes)[0], (typeof eyes)[0]];
  if (Math.min(l.width, r.width) < 0.72 * Math.max(l.width, r.width) || Math.min(l.gap, r.gap) < 3) return null;
  return { size: (l.size + r.size) / 2, height: (l.height + r.height) / 2 };
}
