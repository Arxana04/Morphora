// Scores how much a character looks like its pictures, one card per view. Picture and
// render are laid on the same grid and read with the same code, so the numbers can be
// compared between builds. No rendering here; see scoreCharacter in fit.ts.
import { hairBox, HAIR, SKIN, UNDERCUT, napeLines, type Labels } from './back';
import { distance, labAt, typicalColor, type Lab } from './color';
import type { FaceFrame, Point } from './regions';
import { landmarkDistance } from './align/portrait';

export const scoreParts = ['skin', 'hair', 'undercut', 'jacket', 'collar', 'trousers', 'boots'] as const;
export type ScorePart = (typeof scoreParts)[number];
export const viewNames = { body: 'Front body', face: 'Face', headBack: 'Back of head', bodyBack: 'Back body', bodySide: 'Side body' } as const;
export type ViewName = keyof typeof viewNames;

/** One picture or render: colors, what belongs to the figure, and hair labels where known. */
export interface Sample { width: number; height: number; lab: Float32Array; mask: Uint8Array; labels: Labels }
/** Grid position to pixel. */
export type Map2 = (x: number, y: number) => [number, number];
/** Bodies are laid out in eye heights with y up, heads in units of eyes to chin with y down. */
export type Layout = 'body' | 'head';

const GRID = {
  body: { x0: -0.62, x1: 0.62, y0: 1.28, y1: -0.02, step: 0.004 },
  head: { x0: -2.4, x1: 2.4, y0: -2.6, y1: 1.6, step: 0.02 },
} as const;

export interface Board { layout: Layout; w: number; h: number; lab: Float32Array; /** 1 figure, 0 background, 2 outside the picture. */ mask: Uint8Array; labels: Labels }

export function board(layout: Layout, { width, height, lab, mask, labels }: Sample, at: Map2): Board {
  const { x0, x1, y0, y1, step } = GRID[layout], w = Math.round((x1 - x0) / step), h = Math.round(Math.abs(y1 - y0) / step), down = Math.sign(y1 - y0);
  const out: Board = { layout, w, h, lab: new Float32Array(w * h * 3), mask: new Uint8Array(w * h).fill(2), labels: new Uint8Array(w * h) };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const [px, py] = at(x0 + (i + 0.5) * step, y0 + down * (j + 0.5) * step), x = Math.floor(px), y = Math.floor(py), k = j * w + i;
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const s = y * width + x;
    out.mask[k] = mask[s] ? 1 : 0;
    out.labels[k] = labels[s]!;
    for (let c = 0; c < 3; c++) out.lab[3 * k + c] = lab[3 * s + c]!;
  }
  return out;
}
const place = ({ layout, w }: Board, k: number): [number, number] => {
  const { x0, y0, y1, step } = GRID[layout];
  return [x0 + ((k % w) + 0.5) * step, y0 + Math.sign(y1 - y0) * (((k / w) | 0) + 0.5) * step];
};

/** Silhouette overlap including hair. Cells outside the picture do not count. */
export function boardOverlap(a: Board, b: Board): number {
  let both = 0, either = 0;
  for (let i = 0; i < a.mask.length; i++) if (a.mask[i] !== 2 && b.mask[i] !== 2) {
    both += a.mask[i]! & b.mask[i]!;
    either += a.mask[i]! | b.mask[i]!;
  }
  return either ? both / either : 0;
}

/** Colors read from the pictures. Parts without a color are not scored. */
export type PartColors = Partial<Record<ScorePart, Lab>>;
/** Which cells of the picture show which part. `chin` is its height on a body grid. */
export function partCells(goal: Board, colors: PartColors, chin: number): Partial<Record<ScorePart, number[]>> {
  const out: Partial<Record<ScorePart, number[]>> = {};
  const near = (c: Lab, part: ScorePart, limit: number) => !!colors[part] && distance(c, colors[part], 0.5) < limit;
  const head = goal.layout === 'head';
  for (let k = 0; k < goal.mask.length; k++) if (goal.mask[k] === 1) {
    const [x, y] = place(goal, k), c = labAt(goal.lab, k), label = goal.labels[k];
    // Closest to the edges, colors mix.
    if ([1, -1, goal.w, -goal.w].some((d) => goal.mask[k + d] !== 1)) continue;
    let part: ScorePart | null = null;
    if (label === HAIR) part = 'hair';
    else if (label === UNDERCUT) part = 'undercut';
    else if ((label === SKIN || !label) && near(c, 'skin', 12)) part = 'skin';
    else if (near(c, 'collar', 20) && (head ? y > 1 : y > chin - 0.16 && y < chin + 0.02 && Math.abs(x) < 0.18)) part = 'collar';
    else if (head ? y > 1.1 && near(c, 'jacket', 18) : y > 0.58 && y < chin && near(c, 'jacket', 18)) part = 'jacket';
    else if (!head && y > 0.17 && y < 0.42 && near(c, 'trousers', 18)) part = 'trousers';
    else if (!head && y > 0.012 && y < 0.09 && near(c, 'boots', 20)) part = 'boots';
    if (part && colors[part]) (out[part] ??= []).push(k);
  }
  // A handful of cells is noise.
  for (const part of scoreParts) if (out[part] && out[part].length < goal.mask.length * 0.0004) delete out[part];
  return out;
}

export interface PartScore { picture: Lab; render: Lab; difference: number }
/**
 * Compares typical colors over the same places. `sole` is the color of rubber and laces next to the upper of a shoe:
 * they lie a cell or two beside it, and the cells of the picture never include them. A shoe that shows little else counts whole.
 */
export function colorScores(goal: Board, got: Board, cells: Partial<Record<ScorePart, number[]>>, sole?: Lab): Partial<Record<ScorePart, PartScore>> {
  return Object.fromEntries(Object.entries(cells).flatMap(([part, list]) => {
    const shared = list.filter((k) => got.mask[k] === 1);
    // The part is somewhere else on the character, so there is nothing to compare.
    if (shared.length < 0.25 * list.length) return [];
    const upper = part === 'boots' && sole ? shared.filter((k) => distance(labAt(got.lab, k), sole, 0.5) > 20) : shared, own = upper.length >= 0.3 * shared.length ? upper : shared;
    const picture = typicalColor(shared.map((k) => labAt(goal.lab, k)), 0.1, 0.9), render = typicalColor(own.map((k) => labAt(got.lab, k)), 0.1, 0.9);
    return [[part, { picture, render, difference: distance(picture, render) }]];
  }));
}

/** Height where one cloth ends and the next begins: top and legs down the middle of a body grid, or trousers and shoes. */
export function hemHeight(b: Board, top: Lab, legs: Lab, feet = false): number | null {
  const [from, to, wide, least] = feet ? [0.17, 0.015, 0.2, 0.03] : [0.7, 0.25, 0.05, 0.05], { step, y0 } = GRID.body;
  const reach = Math.round(wide / step), middle = b.w >> 1, rows = feet ? 3 : 5;
  let run = 0;
  for (let j = Math.round((y0 - from) / step); j < Math.round((y0 - to) / step); j++) {
    let below = 0, seen = 0;
    for (let i = middle - reach; i <= middle + reach; i++) {
      const k = j * b.w + i;
      if (b.mask[k] !== 1) continue;
      const c = labAt(b.lab, k);
      seen++;
      // Folds are darker and lighter than the cloth, so its tint counts more.
      const light = feet ? 1 : 0.3;
      if (distance(c, legs, light) < distance(c, top, light)) below++;
    }
    run = seen > least / step && below > 0.6 * seen ? run + 1 : 0;
    if (run === rows) return place(b, (j - rows + 1) * b.w)[1];
  }
  return null;
}

/** Named points of an outline, for views without a face. */
export function outlinePoints(b: Board): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  const at = (i: number, j: number) => place(b, j * b.w + i);
  const { step } = GRID[b.layout];
  const on = (i: number, j: number) => b.mask[j * b.w + i] === 1;
  if (b.layout === 'head') {
    const labels = Uint8Array.from(b.labels, (v) => +(v === HAIR || v === UNDERCUT)), box = hairBox(labels, b.w, b.h);
    if (!box) return out;
    const x = (box.left + box.right) >> 1;
    out.crown = at(x, box.top);
    out.hairLeft = at(box.left, box.top);
    out.hairRight = at(box.right, box.top);
    // Only their sideways or vertical position means something.
    out.hairLeft[1] = out.hairRight[1] = 0;
    out.crown[0] = 0;
    const face = { x: -GRID.head.x0 / step, y: -GRID.head.y0 / step, unit: 1 / step } as FaceFrame;
    const { hairline, nape } = napeLines(b.labels, b.w, b.h, face);
    if (hairline !== null) out.hairline = [0, hairline];
    if (nape !== null) out.nape = [0, nape];
    return out;
  }
  // Fingertips: follow the outer edge down from the shoulder. Below the hand it jumps in to the legs. The
  // tip is the point before that farthest from the shoulder, so a wide cuff or elbow is not taken for a hand.
  for (const [name, from, side] of [['handLeft', 0, 1], ['handRight', b.w - 1, -1]] as const) {
    let far = 0, last: number | null = null, tip: [number, number] | null = null;
    for (let j = 0; j < b.h; j++) {
      const y = place(b, j * b.w)[1];
      if (y > 0.86) continue;
      if (y < 0.3) { tip = null; break; }
      let i = from;
      while (i >= 0 && i < b.w && !on(i, j)) i += side;
      if (i < 0 || i >= b.w) break;
      if (last !== null && side * (i - last) * step > 0.035) break;
      last = i;
      const p = at(i, j), d = Math.hypot(p[0] + side * 0.1, p[1] - 0.8);
      if (d > far) [far, tip] = [d, p];
    }
    if (tip) out[name] = tip;
  }
  // Where the legs part: the highest background enclosed by both legs.
  let j = b.h - Math.round(0.14 / step);
  const gap = (row: number) => {
    // Hands may hang beside the legs, so take the gap nearest the middle.
    const free: number[] = [];
    for (let i = 1, a = -1; i < b.w; i++) {
      if (on(i - 1, row) && !on(i, row)) a = i;
      else if (a > 0 && on(i, row) && !on(i - 1, row)) free.push((a + i) / 2);
    }
    const near = free.sort((p, q) => Math.abs(p - b.w / 2) - Math.abs(q - b.w / 2))[0];
    return near !== undefined && Math.abs(near - b.w / 2) * step < 0.08 ? near : null;
  };
  let last: [number, number] | null = null;
  for (let miss = 0; j > 0 && miss < 4 && place(b, j * b.w)[1] < 0.62; j--) {
    const x = gap(j);
    if (x === null) miss++;
    else [last, miss] = [[Math.round(x), j], 0];
  }
  if (last) out.crotch = at(...last);
  // Feet: middle of the lowest cloth on each side.
  const row = b.h - 1 - Math.round((0.03 - GRID.body.y1) / step), xs = [...Array(b.w).keys()].filter((i) => on(i, row)), middle = last?.[0] ?? b.w / 2;
  for (const [name, own] of [['footLeft', xs.filter((i) => i < middle)], ['footRight', xs.filter((i) => i >= middle)]] as const) if (own.length > 2) out[name] = [at((own[0]! + own.at(-1)!) >> 1, row)[0], 0];
  return out;
}

export interface ViewScore {
  view: ViewName;
  /** Silhouette overlap with hair, 0 to 1. */
  overlap: number;
  /** Mean landmark distance in percent of the head height, taken as twice the distance from eyes to chin. */
  landmarks: number | null;
  /** Which landmarks were compared, with their own error. The face lists only how many. */
  points: Record<string, number>;
  /** CIE76 color difference per part, on the places where the picture shows it. */
  colors: Partial<Record<ScorePart, number>>;
}

export interface ScoreGoal { view: ViewName; board: Board; cells: Partial<Record<ScorePart, number[]>>; /** Color of the soles, where it differs clearly from the shoe. */ sole?: Lab; /** Eyes to chin on this grid. */ head: number; face?: Point[] }
export function scoreView({ view, board: goal, cells, head, face, sole }: ScoreGoal, got: Board, seen?: Point[] | null): ViewScore {
  const round = (v: number, by: number) => Math.round(v * by) / by;
  const points: Record<string, number> = {};
  let landmarks: number | null = null;
  if (face) {
    if (seen) {
      landmarks = landmarkDistance(face, seen) * 100;
      points.face = round(landmarks, 10);
    }
  } else if (view !== 'bodySide') {
    // Hands, crotch and feet cannot be told apart in a profile.
    const a = outlinePoints(goal), b = outlinePoints(got);
    for (const name of Object.keys(a)) if (b[name]) points[name] = round((100 * Math.hypot(a[name]![0] - b[name][0], a[name]![1] - b[name][1])) / (2 * head), 10);
    const all = Object.values(points);
    if (all.length) landmarks = all.reduce((s, v) => s + v, 0) / all.length;
  }
  return {
    view, overlap: round(boardOverlap(goal, got), 1000), landmarks: landmarks === null ? null : round(landmarks, 10), points,
    colors: Object.fromEntries(Object.entries(colorScores(goal, got, cells, sole)).map(([k, v]) => [k, round(v.difference, 10)])),
  };
}

export interface Scorecard { before: ViewScore[]; after: ViewScore[] }
/** The card as plain text rows, before and after. */
export function scoreTable({ before, after }: Scorecard): string {
  const pair = (a: number | null | undefined, b: number | null | undefined, unit = '') => (a == null && b == null ? '-' : `${a ?? '-'} → ${b ?? '-'}${unit}`);
  return after.map((view, i) => {
    const first = before[i]!;
    const colors = scoreParts.flatMap((part) => (view.colors[part] == null && first.colors[part] == null ? [] : [`${part} ${pair(first.colors[part], view.colors[part])}`]));
    return `${viewNames[view.view]}: overlap ${pair(first.overlap, view.overlap)}, landmarks ${pair(first.landmarks, view.landmarks, '%')}, color ${colors.join(', ') || '-'}`;
  }).join('\n');
}
