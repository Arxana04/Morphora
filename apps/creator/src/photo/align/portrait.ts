// Fits face settings to a drawn face. Adapted from Humanoit (https://github.com/azakhary/humanoit),
// src/app/auto-align/fit-face.js, face-outline.js (frontEdges) and the landmark weights of
// features.js. MIT License, Copyright (c) 2026 Avetis Zakharyan and Humanoit contributors.
// See THIRD_PARTY_NOTICES.md.
// Changed: Morphora paints brows, eyes and mouth, so they are not on fixed vertices. The same
// landmark detector reads the picture and a render of the character instead.
import type { Pixels } from '../color';
import type { Point } from '../regions';
import { measureIrises, traceBrow, type BrowRow } from './brows';
import { register, type Pair, type Placement } from './lens';
import { robust, solve, sumOfSquares, type Param } from './solve';

/** MediaPipe landmark and how much it can be trusted. */
const marks: [number, number][] = [
  [263, 1], [33, 1], [362, 1], [133, 1], [386, 0.7], [159, 0.7], [374, 0.7], [145, 0.7], [336, 0.45], [107, 0.45], [334, 0.5], [105, 0.5], [300, 0.4], [70, 0.4],
  [358, 0.85], [129, 0.85], [291, 1], [61, 1], [454, 0.6], [234, 0.6], [365, 0.4], [136, 0.4], [377, 0.35], [148, 0.35],
  [6, 0.65], [1, 1], [2, 1], [0, 0.8], [13, 0.4], [14, 0.4], [17, 0.8], [175, 0.45], [152, 1],
];
const oval = [93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323];

export interface JawPoint extends Point { observed: boolean }

/**
 * Refines the detector's oval along its normals. An edge only counts if its inner
 * side looks like the face and neighbouring scans agree. Keeps the landmarks elsewhere.
 */
export function jawEdges({ data, width, height }: Pixels, points: Point[]): JawPoint[] {
  const chain = oval.map((i) => points[i]!), fallback = chain.map(({ x, y }) => ({ x, y, observed: false }));
  const first = chain[0]!, last = chain.at(-1)!, span = Math.hypot(first.x - last.x, first.y - last.y);
  if (span < 95) return fallback;
  const radius = Math.max(1, Math.round(0.009 * span)), limit = Math.round(0.055 * span);
  const color = (x: number, y: number) => {
    const a = Math.floor(x), b = Math.floor(y);
    return a < 0 || b < 0 || a >= width || b >= height ? -1 : 4 * (b * width + a);
  };
  const dist = (i: number, j: number) => Math.hypot(data[i]! - data[j]!, data[i + 1]! - data[j + 1]!, data[i + 2]! - data[j + 2]!);
  const arc: { x: number; y: number; dx: number; dy: number; offset?: number }[] = [];
  for (let i = 0; i < chain.length - 1; i++) {
    const a = chain[i]!, b = chain[i + 1]!, len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-3) return fallback;
    // Points into the face.
    const dx = (b.y - a.y) / len, dy = (a.x - b.x) / len;
    const steps = Math.ceil(len / (span * 0.03));
    for (let j = 0; j < steps; j++) {
      const t = (j + 0.5) / steps, x = a.x + t * (b.x - a.x), y = a.y + t * (b.y - a.y);
      const at = (d: number) => color(x + dx * d, y + dy * d);
      let best = 28, offset: number | undefined;
      for (let d = -limit; d <= limit; d++) {
        const near = at(d + radius), far = at(d - radius), inner = at(d + 4 * radius);
        if (Math.min(near, far, inner) < 0) continue;
        // The outer edge of a shadow doubles back to the tone of the face. That is not the jaw.
        const score = ((dist(inner, far) + dist(near, far) - 1.15 * dist(near, inner)) * 0.5) / (1 + 0.18 * (d / limit) ** 2);
        if (score > best) [best, offset] = [score, d];
      }
      arc.push({ x, y, dx, dy, offset });
    }
  }
  const reliable = arc.map(({ offset }, i) => offset !== undefined && arc.slice(Math.max(0, i - 2), i + 3).filter((p) => p.offset !== undefined && Math.abs(p.offset - offset) <= radius * 2).length >= 2);
  if (reliable.filter(Boolean).length < arc.length * 0.55) return fallback;
  return arc.map(({ x, y, dx, dy, offset }, i) => {
    const nearby = arc.slice(Math.max(0, i - 2), i + 3).flatMap((p, k) => (reliable[Math.max(0, i - 2) + k] ? [p.offset!] : [])).sort((a, b) => a - b);
    const middle = nearby[nearby.length >> 1] ?? 0;
    const d = nearby.length < 2 ? 0 : reliable[i] ? 0.6 * offset! + 0.4 * middle : middle;
    return { x: x + d * dx, y: y + d * dy, observed: reliable[i]! };
  });
}

/** Everything the fit compares, read the same way from a picture and from a render. */
export interface Portrait { points: Point[]; jaw: JawPoint[]; brows: [BrowRow[], BrowRow[]]; iris: { size: number; height: number } | null }
export function readPortrait(image: Pixels, points: Point[]): Portrait {
  return { points, jaw: jawEdges(image, points), brows: [traceBrow(image, points, 0), traceBrow(image, points, 1)], iris: measureIrises(points) };
}

/** Where the eyes and chin of one face land after laying all its landmarks over another face. */
export function landmarkFrame(goal: Point[], got: Point[]): { x: number; y: number; unit: number; roll: number } {
  const { at } = register(marks.map(([i, weight]) => ({ photo: goal[i]!, model: got[i]!, weight })), true);
  const side = (a: number, b: number) => at({ x: (goal[a]!.x + goal[b]!.x) / 2, y: (goal[a]!.y + goal[b]!.y) / 2 });
  const left = side(33, 133), right = side(263, 362), chin = at(goal[152]!), x = (left.x + right.x) / 2, y = (left.y + right.y) / 2;
  return { x, y, unit: Math.hypot(chin.x - x, chin.y - y), roll: Math.atan2(right.y - left.y, right.x - left.x) };
}

/** Mean distance of the landmarks after moving, scaling and turning one face onto the other, over the head height. */
export function landmarkDistance(goal: Point[], got: Point[]): number {
  const rows = marks.map(([i, weight]) => ({ photo: goal[i]!, model: got[i]!, weight })), { at } = register(rows, true);
  const middle = (p: Point[]) => [33, 133, 263, 362].reduce((s, i) => ({ x: s.x + p[i]!.x / 4, y: s.y + p[i]!.y / 4 }), { x: 0, y: 0 });
  const eyes = middle(got), head = 2 * Math.hypot(eyes.x - got[152]!.x, eyes.y - got[152]!.y);
  return rows.reduce((s, { photo, model }) => {
    const p = at(photo);
    return s + Math.hypot(p.x - model.x, p.y - model.y);
  }, 0) / rows.length / head;
}

function place(goal: Portrait, got: Portrait): { rows: Pair[]; placement: Placement } {
  const rows = marks.map(([i, weight]) => ({ photo: goal.points[i]!, model: got.points[i]!, weight }));
  return { rows, placement: register(rows, true) };
}

/** Signed distance from a point to a polyline, positive inside the face. */
function offLine(p: Point, line: Point[]): number {
  let best = Infinity, signed = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!, dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
    if (!l) continue;
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l));
    const ex = p.x - a.x - t * dx, ey = p.y - a.y - t * dy, d = ex * ex + ey * ey;
    if (d < best) [best, signed] = [d, Math.sqrt(d) * Math.sign(ex * dy - ey * dx)];
  }
  return signed;
}

/** Differences in millimetres on the character. `scale` is millimetres per pixel of the render. */
export function portraitResidual(goal: Portrait, got: Portrait, scale: number) {
  const { rows, placement } = place(goal, got);
  const landmarks = rows.flatMap(({ photo, model, weight }) => {
    const p = placement.at(photo), gain = Math.sqrt(weight) * scale;
    return [(model.x - p.x) * gain, (model.y - p.y) * gain];
  });
  const jaw = goal.jaw.map((p) => offLine(placement.at(p), got.jaw) * scale);
  const eyes = (got.points[263]!.x - got.points[33]!.x) * scale;
  const brows = ([0, 1] as const).flatMap((side) => Array.from({ length: 11 }, (_, k) => {
    const near = (list: BrowRow[]) => list.find((r) => Math.abs(r.station - k * 3) <= 1);
    const a = near(goal.brows[side]), b = near(got.brows[side]);
    return a && b ? [(b.y - a.y) * eyes * 0.6, (b.width - a.width) * eyes * 0.8] : [0, 0];
  }).flat());
  const iris = goal.iris && got.iris ? [(got.iris.size - goal.iris.size) * eyes * 0.4] : [0];
  // Confidence follows what was really seen. A fallback to landmarks counts less.
  const residual = [...landmarks.map((d) => robust(d, 4)), ...jaw.map((d, i) => robust(d, 3) * (goal.jaw[i]!.observed ? 1.35 : 0.55) * 0.6), ...brows.map((d) => robust(d, 3)), ...iris];
  const distance = (list: number[]) => Math.sqrt(list.reduce((s, v) => s + Math.min(100, v * v), 0) / Math.max(1, list.length));
  return { residual, gap: distance([...landmarks, ...jaw]), jaw: distance(jaw), roll: placement.angle };
}

/**
 * The viewing angle of the picture, found with the face itself held fixed. `see` renders the
 * character from an angle and finds its landmarks. Reading both sides with the same detector
 * matters: on drawn faces it reports only about half of a turn.
 */
export async function estimateView(goal: Point[], see: (yaw: number, pitch: number) => Promise<Point[] | null>) {
  const evaluate = async ([yaw, pitch]: number[]) => {
    const got = await see(yaw!, pitch!);
    if (!got) return { model: null, residual: marks.flatMap(() => [20, 20]) };
    const rows = marks.map(([i, weight]) => ({ photo: goal[i]!, model: got[i]!, weight })), { at } = register(rows, true);
    // About a hundredth of the face width per unit.
    const scale = 140 / Math.hypot(got[454]!.x - got[234]!.x, got[454]!.y - got[234]!.y);
    return { model: null, residual: rows.flatMap(({ photo, model, weight }) => {
      const p = at(photo);
      return [model.x - p.x, model.y - p.y].map((d) => robust(d * scale * Math.sqrt(weight), 4));
    }) };
  };
  const cost = async (x: number[]) => sumOfSquares((await evaluate(x)).residual);
  const before = await cost([0, 0]);
  let initial = [0, 0], low = before;
  for (const yaw of [-30, -15, 15, 30]) {
    const c = await cost([yaw, 0]);
    if (c < low) [initial, low] = [[yaw, 0], c];
  }
  const { x, end } = await solve({ params: [{ lo: -45, hi: 45 }, { lo: -28, hi: 28 }], initial, probe: 4, penalty: 0.01, quantum: 0.5, iterations: 5, refresh: 1 }, evaluate);
  const rms = (v: number) => Math.sqrt(v / marks.length);
  return { yaw: x[0]!, pitch: x[1]!, before: rms(before), after: rms(end) };
}

export interface FaceKnob { key: string; start: number }
/** `see` renders the settings and reads them back, or returns null if no face was found. */
export async function fitFace(goal: Portrait, knobs: FaceKnob[], see: (values: Record<string, number>) => Promise<{ portrait: Portrait; scale: number } | null>, stop: () => boolean) {
  const UNIT = 0.02;
  // Stay near the first guess. Extremes look worse than they measure.
  const params: Param[] = knobs.map(({ start }) => ({ lo: Math.max(-1, start - 0.6) / UNIT, hi: Math.min(1, start + 0.6) / UNIT }));
  const read = (x: number[]) => Object.fromEntries(knobs.map((k, i) => [k.key, Math.round(x[i]! * UNIT * 100) / 100]));
  // Without a view of the start there is nothing to compare a step with.
  const first = await see(read(knobs.map((k) => k.start / UNIT)));
  if (!first) return null;
  const size = portraitResidual(goal, first.portrait, first.scale).residual.length;
  let before: number | null = null, best: { values: Record<string, number>; gap: number } | null = null;
  await solve<number | null>({
    params, initial: knobs.map((k) => k.start / UNIT), probe: 10, penalty: 0.02, quantum: 1, iterations: 14, refresh: 7, secant: true, stop,
    valid: (_, gap) => gap !== null,
    observe: (x, gap) => {
      if (gap !== null && gap < (best?.gap ?? before!) - 0.01) best = { values: read(x), gap };
    },
  }, async (x) => {
    const seen = await see(read(x));
    if (!seen) return { model: null, residual: new Array<number>(size).fill(20) };
    const { residual, gap } = portraitResidual(goal, seen.portrait, seen.scale);
    before ??= gap;
    return { model: gap, residual };
  });
  return before === null ? null : { before, after: (best as { gap: number } | null)?.gap ?? before, values: (best as { values: Record<string, number> } | null)?.values ?? null };
}
