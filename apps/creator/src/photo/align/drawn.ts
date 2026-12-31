// Compares drawn eyes, brows and mouths as drawings. The landmark detector was trained on
// people: it reports almost the same eye for a large dark iris and for a small one in a wide
// white opening, and on some drawn faces it finds nothing at all.
import { chroma, distance, rgbToLab, type Lab, type Pixels } from '../color';
import { fromHead, type FaceFrame, type Point } from '../regions';
import type { JawProfile } from './jaw';

/** Eyes to the lower lip, in face widths from the point between the eyes. */
const LEFT = -0.52, TOP = -0.34, CELL = 0.0125, COLUMNS = 84, ROWS = 76, CHANNELS = 3;
const SIZE = COLUMNS * ROWS;
/** Eyes with brows, and the mouth. Between and beside them are only the nose, ears and whatever is behind the head. */
const PARTS = [{ from: TOP, to: 0.17, half: 0.45, share: 0.8 }, { from: 0.28, to: 0.6, half: 0.24, share: 0.2 }] as const;

export interface DrawnFace {
  /** Dark lines, eye white and iris color, each 0 to 1. */
  cells: Float32Array;
  /** 0 where hair covers the face or the picture ends. */
  known: Uint8Array;
}

/** A frame that does not follow the eyes or the chin, because those are what gets fitted. */
/** The detector reports a face about this much wider than its cheeks below the eyes. */
const WIDER = 1.18;
export function drawnFrame(points: Point[], jaw?: JawProfile | null): FaceFrame {
  if (jaw) return { ...jaw.frame, unit: jaw.frame.unit * WIDER };
  const a = points[234]!, b = points[454]!, roll = Math.atan2(points[263]!.y - points[33]!.y, points[263]!.x - points[33]!.x), width = Math.hypot(a.x - b.x, a.y - b.y);
  const eyes = [33, 133, 263, 362].map((i) => points[i]!), y = eyes.reduce((s, p) => s + p.y / 4, 0), x = eyes.reduce((s, p) => s + p.x / 4, 0);
  return { method: 'face landmarks', x, y, unit: width, roll, turn: 0, eyes: [], width, confidence: 1 };
}

const ramp = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v - a) / (b - a)));

export function readDrawn({ data, width, height }: Pixels, frame: FaceFrame, colors: { skin: Lab; iris: Lab | null }, covered?: (x: number, y: number) => boolean): DrawnFace {
  const cells = new Float32Array(SIZE * CHANNELS), known = new Uint8Array(SIZE);
  const { skin, iris } = colors, warm = Math.max(8, chroma(skin)), reach = Math.max(0, Math.round((CELL * frame.unit) / 2 - 0.5));
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLUMNS; c++) {
    const p = fromHead(frame, LEFT + (c + 0.5) * CELL, TOP + (r + 0.5) * CELL), px = Math.round(p.x), py = Math.round(p.y), i = r * COLUMNS + c;
    if (px < reach || py < reach || px >= width - reach || py >= height - reach || covered?.(p.x, p.y)) continue;
    known[i] = 1;
    let n = 0;
    for (let y = py - reach; y <= py + reach; y++) for (let x = px - reach; x <= px + reach; x++) {
      const k = 4 * (y * width + x), lab = rgbToLab(data[k]!, data[k + 1]!, data[k + 2]!);
      const dark = ramp(skin[0] - lab[0], 18, 48), own = iris ? 1 - ramp(distance(lab, iris, 0.7), 8, 24) : 0;
      cells[CHANNELS * i]! += dark;
      cells[CHANNELS * i + 1]! += (1 - dark) * (1 - own) * ramp(1 - Math.hypot(lab[1], lab[2]) / warm, 0.35, 0.75);
      cells[CHANNELS * i + 2]! += own;
      n++;
    }
    for (let k = 0; k < CHANNELS; k++) cells[CHANNELS * i + k]! /= n;
  }
  return { cells, known };
}

/** Means over a square, counting only cells known on both sides. */
function blur(values: Float32Array, known: Uint8Array, radius: number): Float32Array {
  const out = new Float32Array(SIZE), sums = new Float64Array((COLUMNS + 1) * (ROWS + 1)), counts = new Float64Array(sums.length), w = COLUMNS + 1;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLUMNS; c++) {
    const i = r * COLUMNS + c, j = (r + 1) * w + c + 1;
    sums[j] = sums[j - 1]! + sums[j - w]! - sums[j - w - 1]! + (known[i] ? values[i]! : 0);
    counts[j] = counts[j - 1]! + counts[j - w]! - counts[j - w - 1]! + known[i]!;
  }
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLUMNS; c++) {
    const x0 = Math.max(0, c - radius), x1 = Math.min(COLUMNS, c + radius + 1), y0 = Math.max(0, r - radius) * w, y1 = Math.min(ROWS, r + radius + 1) * w;
    const n = counts[y1 + x1]! - counts[y1 + x0]! - counts[y0 + x1]! + counts[y0 + x0]!;
    out[r * COLUMNS + c] = n ? (sums[y1 + x1]! - sums[y1 + x0]! - sums[y0 + x1]! + sums[y0 + x0]!) / n : 0;
  }
  return out;
}

/** 0 for the same drawing, about 1 when nothing lines up. Coarse scales pull parts together from afar. */
export function drawnDifference(goal: DrawnFace, got: DrawnFace): number {
  let total = 0, shares = 0;
  for (const { from, to, half, share } of PARTS) {
    const known = goal.known.map((v, i) => {
      const u = Math.abs(LEFT + ((i % COLUMNS) + 0.5) * CELL), y = TOP + (Math.floor(i / COLUMNS) + 0.5) * CELL;
      return v & got.known[i]! & +(u < half && y > from && y < to);
    });
    const off = partDifference(goal, got, known);
    if (off === null) continue;
    total += share * off;
    shares += share;
  }
  return shares ? total / shares : 0;
}

function partDifference(goal: DrawnFace, got: DrawnFace, known: Uint8Array): number | null {
  let total = 0, weights = 0;
  for (const [k, weight] of [[0, 1], [1, 0.8], [2, 0.5]] as const) {
    const take = ({ cells }: DrawnFace) => Float32Array.from({ length: SIZE }, (_, i) => cells[CHANNELS * i + k]!);
    const a = take(goal), b = take(got);
    let ink = 0;
    for (let i = 0; i < SIZE; i++) if (known[i]) ink += a[i]! + b[i]!;
    if (ink < 8) continue;
    weights += weight;
    for (const [radius, share] of [[0, 0.3], [2, 0.35], [5, 0.35]] as const) {
      const p = radius ? blur(a, known, radius) : a, q = radius ? blur(b, known, radius) : b;
      let off = 0;
      for (let i = 0; i < SIZE; i++) if (known[i]) off += Math.abs(p[i]! - q[i]!);
      total += (weight * share * off) / ink;
    }
  }
  return weights ? total / weights : null;
}

/** The line between the lips: its width, and how much lower its middle is than its ends, both in face widths. */
export function mouthLine({ cells, known }: DrawnFace): { width: number; bend: number } | null {
  const c0 = Math.ceil((-0.24 - LEFT) / CELL), c1 = Math.floor((0.24 - LEFT) / CELL), r0 = Math.ceil((0.33 - TOP) / CELL), r1 = Math.floor((0.55 - TOP) / CELL);
  const ink = (r: number, c: number) => (known[r * COLUMNS + c] ? cells[CHANNELS * (r * COLUMNS + c)]! : 0);
  // The darkest unbroken way from left to right. Nostrils and the shadow below the lip are dark too, but shorter.
  const wide = c1 - c0 + 1, tall = r1 - r0 + 1, sum = new Float32Array(wide * tall), from = new Int8Array(wide * tall);
  for (let c = 0; c < wide; c++) for (let r = 0; r < tall; r++) {
    let best = c ? -Infinity : 0;
    if (c) for (const d of [0, -1, 1]) {
      const before = r + d >= 0 && r + d < tall ? sum[(r + d) * wide + c - 1]! - 0.02 * Math.abs(d) : -Infinity;
      if (before > best) [best, from[r * wide + c]] = [before, d];
    }
    sum[r * wide + c] = best + Math.min(0.5, ink(r0 + r, c0 + c));
  }
  let r = 0;
  for (let k = 1; k < tall; k++) if (sum[k * wide + wide - 1]! > sum[r * wide + wide - 1]!) r = k;
  const line: { r: number; ink: number }[] = [];
  for (let c = wide - 1; c >= 0; c--) {
    line[c] = { r, ink: ink(r0 + r, c0 + c) };
    r += from[r * wide + c]!;
  }
  const end = (way: 1 | -1) => {
    const middle = Math.round((wide - 1) / 2);
    let last = middle;
    for (let c = middle; line[c] && Math.abs(c - last) < 4; c += way) if (line[c]!.ink > 0.15) last = c;
    return last;
  };
  const a = end(-1), b = end(1), span = b - a;
  if (span < 5) return null;
  const mean = (x: number, y: number) => { const part = line.slice(Math.round(x), Math.round(y) + 1); return part.reduce((s, p) => s + p.r, 0) / part.length; };
  return { width: (span + 1) * CELL, bend: (mean(a + 0.35 * span, b - 0.35 * span) - (mean(a, a + 0.12 * span) + mean(b - 0.12 * span, b)) / 2) * CELL };
}
