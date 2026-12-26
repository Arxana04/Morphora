// Adapted from Humanoit (https://github.com/azakhary/humanoit), src/app/auto-align/silhouette.js,
// drawing.js, drawing-contour.js, fit-drawing.js and drawing-quality.js. MIT License,
// Copyright (c) 2026 Avetis Zakharyan and Humanoit contributors. See THIRD_PARTY_NOTICES.md.
// Changed: one front view; lengths in eye heights, because drawn hair makes the crown useless
// as a ruler; hair counts as unknown; vertical cuts were added so that arms held out are measured.
import type { FaceFrame } from '../regions';

/** Pairs of start and end along a cut. */
export type Runs = [number, number][];

/** Drawn figure. Lengths are in eye heights: soles at y 0, eyes at y 1, x to the viewer's right. */
export interface Drawing {
  /** Horizontal cut. */
  cuts: (y: number) => Runs;
  /** Vertical cut, bottom first. */
  columns: (x: number) => Runs;
  /** 1 figure, 0 background, null hair or outside the picture. */
  inside: (x: number, y: number) => 0 | 1 | null;
  /** Eyes to chin. */
  head: number;
  /** Sideways position of the eyes. */
  eye: number;
  left: number;
  right: number;
  /** Back to pixels: the middle and the soles, and pixels per eye height. */
  pixels: { x: number; y: number; unit: number };
}

export function readDrawing(figure: Uint8Array, hair: Uint8Array | null, w: number, h: number, face: FaceFrame): Drawing | null {
  // Keep the largest connected figure. Dust and signatures would move the soles.
  const mask = new Uint8Array(w * h), queue = new Int32Array(w * h);
  let best = 0, chosen = 0, label = 1;
  const labels = new Uint8Array(w * h);
  const minimum = w * h * 0.002;
  for (let s = 0; s < w * h; s++) if (figure[s] && !labels[s]) {
    let count = 1;
    queue[0] = s;
    labels[s] = label;
    for (let q = 0; q < count; q++) {
      const i = queue[q]!, x = i % w;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && figure[j] && !labels[j]) {
        labels[j] = label;
        queue[count++] = j;
      }
    }
    if (count > best) [best, chosen] = [count, label];
    // Labels of specks can be reused.
    if (count > minimum && label < 250) label++;
    else if (label !== chosen) for (let q = 0; q < count; q++) labels[queue[q]!] = 255;
  }
  if (!best) return null;
  let bottom = 0;
  for (let i = 0; i < w * h; i++) if (labels[i] === chosen) {
    mask[i] = 1;
    bottom = (i / w) | 0;
  }
  bottom++;
  const unit = bottom - face.y;
  // The whole figure must be in the picture.
  if (bottom >= h - 1 || unit < 7 * face.unit || unit < 60) return null;

  const row = (j: number): Runs => {
    const out: Runs = [];
    if (j >= 0 && j < h) for (let x = 0; x < w; x++) if (mask[j * w + x]) {
      const a = x;
      while (x + 1 < w && mask[j * w + x + 1]) x++;
      out.push([a, x + 1]);
    }
    return out;
  };
  // The middle of the body: the median centre of the rows that hold only the torso.
  const centers: number[] = [];
  for (let y = 0.5; y < 0.86; y += 0.012) {
    const runs = row(Math.floor(bottom - y * unit));
    const middle = runs[runs.length >> 1];
    if (middle && runs.length % 2) centers.push((middle[0] + middle[1]) / 2);
  }
  const center = centers.sort((a, b) => a - b)[centers.length >> 1] ?? face.x;
  let left = w, right = 0;
  for (let i = 0; i < w * h; i++) if (mask[i]) {
    left = Math.min(left, i % w);
    right = Math.max(right, (i % w) + 1);
  }
  const X = (x: number) => (x - center) / unit, Y = (y: number) => (bottom - y) / unit;
  return {
    head: face.unit / unit, eye: X(face.x), left: X(left), right: X(right), pixels: { x: center, y: bottom, unit },
    cuts: (y) => row(Math.floor(bottom - y * unit)).map(([a, b]) => [X(a), X(b)]),
    columns(x) {
      const i = Math.floor(center + x * unit), out: Runs = [];
      if (i >= 0 && i < w) for (let j = h - 1; j >= 0; j--) if (mask[j * w + i]) {
        const a = j;
        while (j > 0 && mask[(j - 1) * w + i]) j--;
        out.push([Y(a + 1), Y(j)]);
      }
      return out;
    },
    inside(x, y) {
      const i = Math.floor(center + x * unit), j = Math.floor(bottom - y * unit);
      if (i < 0 || i >= w || j < 0) return null;
      if (j >= h) return 0;
      return hair?.[j * w + i] ? null : (mask[j * w + i] as 0 | 1);
    },
  };
}

export interface Figure {
  /** x, y pairs in eye heights, soles at 0. */
  points: Float32Array;
  /** Above half: part of an arm. */
  arm: Float32Array;
  /** -1 leg on the viewer's left, 1 on the right, 0 elsewhere. */
  leg: Float32Array;
  triangles: Uint32Array;
}

/** Overlap with the drawing per band of the body, and over everything. */
export interface Score { full: number; bands: (number | null)[] }

/**
 * Independent check on the outline, including the gaps between limbs. Rasterizes
 * the triangles without WebGL, so lighting and materials do not take part.
 */
export function silhouette(drawing: Drawing, { rows = 360, top = 1, cuts = [0.72, 0.5, 0.12] }: { rows?: number; top?: number; cuts?: number[] } = {}) {
  const reach = Math.max(-drawing.left, drawing.right, 0.35) + 0.12;
  const scale = rows / top, h = Math.ceil(rows * 1.02), w = Math.ceil(2 * reach * scale);
  // Row 0 is at the top. Some rows below the soles catch a foot that points down.
  const goal = new Uint8Array(w * h), mesh = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) goal[j * w + i] = drawing.inside((i + 0.5) / scale - reach, top - (j + 0.5) / scale) ?? 2;
  const ends = [...cuts.map((c) => Math.round((top - c) * scale) * w), w * h];
  let pixels = new Float32Array(0);
  const fill = (a: number, b: number, c: number) => {
    const ax = pixels[a]!, ay = pixels[a + 1]!, bx = pixels[b]!, by = pixels[b + 1]!, cx = pixels[c]!, cy = pixels[c + 1]!;
    for (let y = Math.max(0, Math.ceil(ay)), end = Math.min(h, Math.ceil(cy)); y < end; y++) {
      const u = ax + ((cx - ax) * (y - ay)) / (cy - ay);
      const v = y < by ? ax + ((bx - ax) * (y - ay)) / (by - ay) : bx + ((cx - bx) * (y - by)) / (cy - by);
      const from = Math.max(0, Math.ceil(Math.min(u, v))), to = Math.min(w, Math.ceil(Math.max(u, v)));
      if (from < to) mesh.fill(1, y * w + from, y * w + to);
    }
  };
  return ({ points, triangles }: Pick<Figure, 'points' | 'triangles'>): Score => {
    mesh.fill(0);
    if (pixels.length !== points.length) pixels = new Float32Array(points.length);
    for (let i = 0; i < points.length; i += 2) {
      pixels[i] = (points[i]! + reach) * scale - 0.5;
      pixels[i + 1] = (top - points[i + 1]!) * scale - 0.5;
    }
    for (let i = 0; i < triangles.length; i += 3) {
      let a = 2 * triangles[i]!, b = 2 * triangles[i + 1]!, c = 2 * triangles[i + 2]!;
      const row = Math.ceil(pixels[a + 1]!);
      // Most triangles are smaller than a row and lie between two of them.
      if (row === Math.ceil(pixels[b + 1]!) && row === Math.ceil(pixels[c + 1]!)) continue;
      if (pixels[a + 1]! > pixels[b + 1]!) [a, b] = [b, a];
      if (pixels[b + 1]! > pixels[c + 1]!) [b, c] = [c, b];
      if (pixels[a + 1]! > pixels[b + 1]!) [a, b] = [b, a];
      fill(a, b, c);
    }
    let both = 0, either = 0, start = 0;
    const bands = ends.map((end) => {
      let shared = 0, total = 0;
      for (let i = start; i < end; i++) if (goal[i] !== 2) {
        shared += goal[i]! & mesh[i]!;
        total += goal[i]! | mesh[i]!;
      }
      start = end;
      both += shared;
      either += total;
      return total ? shared / total : null;
    });
    return { full: either ? both / either : 0, bands };
  };
}

/** From here on a region of the body agrees with the drawing. */
const AGREES = 0.9;
/**
 * A better outline overall that does not spoil a region which already agreed. Such a region still has to agree
 * and may lose no more than the whole figure gains: thin bands like the feet move by a percent from noise alone.
 * `shared` is the mean gain of all views, because one body has to explain all of them.
 */
export function improvesOutline(before: Score, after: Score, least = 0.0005, shared = 0): boolean {
  const gain = after.full - before.full, slack = Math.max(0.005, gain, shared);
  return gain > least && before.bands.every((v, i) => v === null || v < AGREES || (after.bands[i] ?? 0) >= Math.max(v - slack, Math.min(v - 0.005, AGREES)));
}

export type Field = 'inner' | 'outer' | 'armIn' | 'armOut' | 'span' | 'over' | 'under' | 'gap';
export interface Observation {
  field: Field;
  /** 0: viewer's left half, 1: right half. */
  side: 0 | 1;
  /** Row or column number. */
  i: number;
  value: number;
  weight: number;
}
export interface Stations {
  /** Eye heights between cuts. */
  pitch: number;
  rows: number;
  columns: number;
  list: Observation[];
}

/** Reads the drawing at evenly spaced cuts. The fields say which edge of the figure each one is. */
export function observe(drawing: Drawing, pitch: number, top: number): Stations {
  const rows = Math.floor(top / pitch), columns = Math.floor(Math.max(-drawing.left, drawing.right) / pitch) + 1;
  const list: Observation[] = [];
  // The torso without arms: the narrowest full rows between hip and chest.
  const widths: number[] = [];
  for (let i = Math.round(0.56 / pitch); i < 0.8 / pitch; i++) for (const [a, b] of drawing.cuts(i * pitch)) if (a < 0 && b > 0) widths.push(Math.max(-a, b));
  const torso = widths.sort((a, b) => a - b)[Math.floor(widths.length * 0.3)] ?? 0.1;

  // Legs are told apart by order, not by the middle line: a drawn stance is seldom symmetric.
  const legs = Math.round(0.44 / pitch);
  for (let i = Math.max(1, Math.round(0.02 / pitch)); i < legs; i++) {
    const runs = drawing.cuts(i * pitch), own = runs.length > 3 ? runs.slice(1, -1) : runs;
    if (!own.length || own.length > 2) continue;
    const [first] = own, last = own.at(-1)!;
    list.push({ field: 'outer', side: 0, i, value: -first![0], weight: 0.7 }, { field: 'outer', side: 1, i, value: last[1], weight: 0.7 });
    if (own.length === 2) list.push({ field: 'inner', side: 0, i, value: -first![1], weight: 0.65 }, { field: 'inner', side: 1, i, value: last[0], weight: 0.65 });
    else list.push({ field: 'gap', side: 0, i, value: 0, weight: 0.65 });
  }
  for (const side of [0, 1] as const) {
    const half = (cuts: Runs): Runs => cuts.map(([a, b]): [number, number] => (side ? [a, b] : [-b, -a])).filter(([, b]) => b > 0).sort((a, b) => a[0] - b[0]);
    for (let i = legs; i < rows; i++) {
      const y = i * pitch, runs = half(drawing.cuts(y));
      if (!runs.length) continue;
      const add = (field: Field, value: number, weight: number) => list.push({ field, side, i, value, weight });
      const [, b] = runs[0]!, last = runs.at(-1)!;
      if (runs.length > 1) {
        add('outer', b, 0.72);
        add('armOut', last[1], 0.6);
        add('armIn', runs[1]![0], 0.5);
      } else add('span', b, y > 0.86 ? 0.45 : 0.72);
    }
    // Beyond the torso every column crosses the arm alone.
    for (let i = Math.ceil((torso * 1.45) / pitch); i < columns; i++) {
      const x = i * pitch, runs = drawing.columns(side ? x : -x).filter(([, b]) => b > 0.42);
      const [first] = runs;
      if (!first || runs.length > 1) continue;
      list.push({ field: 'under', side, i, value: first[0], weight: 0.7 }, { field: 'over', side, i, value: first[1], weight: 0.7 });
    }
  }
  // Weight steep sections by their normal distance. A small vertical change can
  // move a horizontal cut by a lot.
  const previous = new Map<string, Observation>();
  for (const o of list) {
    const key = o.field + o.side, last = previous.get(key);
    if (last && o.i === last.i + 1) o.weight /= Math.max(1, Math.min(8, Math.abs(o.value - last.value) / pitch));
    previous.set(key, o);
  }
  return { pitch, rows, columns, list };
}

const known = new WeakMap<Uint32Array, Uint32Array>();
/** Every edge once. Neighboring triangles share most of them. The list of triangles never changes while fitting. */
function edgesOf(triangles: Uint32Array): Uint32Array {
  let edges = known.get(triangles);
  if (!edges) {
    const seen = new Set<number>(), list: number[] = [];
    for (let e = 0; e < triangles.length; e++) {
      const a = triangles[e]!, b = triangles[e % 3 === 2 ? e - 2 : e + 1]!, key = Math.min(a, b) * 0x4000000 + Math.max(a, b);
      if (a === b || seen.has(key)) continue;
      seen.add(key);
      list.push(a, b);
    }
    known.set(triangles, edges = Uint32Array.from(list));
  }
  return edges;
}

/** Measures the character at the same cuts, in one pass over the edges of its triangles. */
export function sections({ points: p, arm, leg, triangles: t }: Figure, { pitch, rows, columns, list }: Stations): number[] {
  const low = (n: number) => new Float32Array(n).fill(Infinity), high = (n: number) => new Float32Array(n).fill(-Infinity);
  const sides = [0, 1].map(() => ({ inner: low(rows), outer: high(rows), armIn: low(rows), armOut: high(rows), span: high(rows), under: low(columns), over: high(columns) }));
  const edges = edgesOf(t);
  for (let e = 0; e < edges.length; e += 2) {
    const a = edges[e]!, b = edges[e + 1]!;
    const ax = p[2 * a]!, ay = p[2 * a + 1]!, bx = p[2 * b]!, by = p[2 * b + 1]!;
    for (let j = Math.max(1, Math.ceil(Math.min(ay, by) / pitch)), end = Math.max(ay, by) / pitch; j < rows && j < end; j++) {
      const f = (j * pitch - ay) / (by - ay), x = ax + f * (bx - ax), u = Math.abs(x), s = sides[+(x >= 0)]!;
      const l = leg[a]! + f * (leg[b]! - leg[a]!);
      if (arm[a]! + f * (arm[b]! - arm[a]!) > 0.5) {
        s.armIn[j] = Math.min(s.armIn[j]!, u);
        s.armOut[j] = Math.max(s.armOut[j]!, u);
      } else if (Math.abs(l) > 0.5) {
        const own = sides[+(l > 0)]!, v = l > 0 ? x : -x;
        own.inner[j] = Math.min(own.inner[j]!, v);
        own.outer[j] = Math.max(own.outer[j]!, v);
      } else {
        s.inner[j] = Math.min(s.inner[j]!, u);
        s.outer[j] = Math.max(s.outer[j]!, u);
      }
      s.span[j] = Math.max(s.span[j]!, u);
    }
    if (arm[a]! + arm[b]! <= 1 || ax * bx <= 0) continue;
    const s = sides[+(ax >= 0)]!, ua = Math.abs(ax), ub = Math.abs(bx);
    for (let j = Math.max(1, Math.ceil(Math.min(ua, ub) / pitch)), end = Math.max(ua, ub) / pitch; j < columns && j < end; j++) {
      const y = ay + ((j * pitch - ua) / (ub - ua)) * (by - ay);
      s.under[j] = Math.min(s.under[j]!, y);
      s.over[j] = Math.max(s.over[j]!, y);
    }
  }
  return list.map(({ field, side, i }) => (field === 'gap' ? Math.max(0, sides[0]!.inner[i]! + sides[1]!.inner[i]!) : sides[side]![field][i]!));
}

/** Front and rear edge of a figure seen from its side, per row. NaN where the drawing does not show it. */
export interface ProfileStations { pitch: number; rows: { front: number; rear: number; weight: number }[] }
export function observeProfile(drawing: Drawing, pitch: number, top: number): ProfileStations {
  const rows = Array.from({ length: Math.floor(top / pitch) }, (_, i) => {
    const y = i * pitch, runs = i ? drawing.cuts(y) : [];
    // Feet and shins say little about depth, and both legs overlap there.
    if (!runs.length) return { front: NaN, rear: NaN, weight: 0 };
    // Where hair is the outermost thing, the body ends somewhere behind it.
    const bare = (x: number) => (drawing.inside(x, y) === null ? NaN : x), hair = 0.004;
    return { front: Number.isNaN(bare(runs.at(-1)![1] - hair)) ? NaN : runs.at(-1)![1], rear: Number.isNaN(bare(runs[0]![0] + hair)) ? NaN : runs[0]![0], weight: y < 0.06 ? 0.3 : y < 0.45 ? 0.5 : 0.8 };
  });
  // Steep places, such as under a raised hand, count by their normal distance.
  for (let i = 2; i < rows.length; i++) {
    const a = rows[i - 1]!, b = rows[i]!, jump = Math.max(Math.abs(a.front - b.front) || 0, Math.abs(a.rear - b.rear) || 0) / pitch;
    if (jump > 1) b.weight /= Math.min(8, jump);
  }
  return { pitch, rows };
}
/** The same edges on the character. */
export function profileOf({ points: p, triangles: t }: Pick<Figure, 'points' | 'triangles'>, { pitch, rows }: ProfileStations) {
  const front = new Float32Array(rows.length).fill(-Infinity), rear = new Float32Array(rows.length).fill(Infinity), edges = edgesOf(t);
  for (let e = 0; e < edges.length; e += 2) {
    const a = edges[e]!, b = edges[e + 1]!;
    const ay = p[2 * a + 1]!, by = p[2 * b + 1]!, ax = p[2 * a]!, bx = p[2 * b]!;
    for (let j = Math.max(1, Math.ceil(Math.min(ay, by) / pitch)), end = Math.max(ay, by) / pitch; j < rows.length && j < end; j++) {
      const x = ax + ((j * pitch - ay) / (by - ay)) * (bx - ax);
      if (x > front[j]!) front[j] = x;
      if (x < rear[j]!) rear[j] = x;
    }
  }
  return { front, rear };
}
