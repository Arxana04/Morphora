// Compares the hair and face of a picture with a render of the character, both in
// head coordinates, so size, position and head tilt do not count as differences.
import { faceRatioNames, type FaceRatios, type HairShape } from './measure';
import type { Strokes } from './details';
import type { FaceFrame } from './regions';

const STEP = 0.05, LEFT = -2.5, TOP = -2.7, COLUMNS = 100, ROWS = 124;
/** 1 hair, 0 other, 2 outside the picture. */
export type HairGrid = Uint8Array;

export function hairGrid(mask: Uint8Array, w: number, h: number, face: FaceFrame): HairGrid {
  const count = new Uint16Array(COLUMNS * ROWS), hits = new Uint16Array(COLUMNS * ROWS);
  const c = Math.cos(face.roll) * face.unit, s = Math.sin(face.roll) * face.unit;
  const out = new Uint8Array(COLUMNS * ROWS).fill(2);
  // Sample 3 × 3 points per cell and vote.
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLUMNS; i++) {
    const k = j * COLUMNS + i;
    for (const dy of [1 / 6, 0.5, 5 / 6]) for (const dx of [1 / 6, 0.5, 5 / 6]) {
      const u = LEFT + (i + dx) * STEP, v = TOP + (j + dy) * STEP;
      const x = Math.round(face.x + u * c - v * s), y = Math.round(face.y + u * s + v * c);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      count[k]!++;
      if (mask[y * w + x]) hits[k]!++;
    }
    if (count[k]! > 4) out[k] = hits[k]! * 2 > count[k]! ? 1 : 0;
  }
  return out;
}

/** Overlap of the two hair silhouettes, 0 to 1. */
export function overlap(a: HairGrid, b: HairGrid): number {
  let both = 0, either = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== 2 && b[i] !== 2) {
    both += a[i]! & b[i]!;
    either += a[i]! | b[i]!;
  }
  return either ? both / either : 1;
}

/** Share of the eye area that hair covers in `got` but not in `goal`. */
function overEyes(goal: HairGrid, got: HairGrid): number {
  let covered = 0, cells = 0;
  for (let j = Math.round((-0.14 - TOP) / STEP); j < (0.12 - TOP) / STEP; j++) for (let i = 0; i < COLUMNS; i++) {
    const u = Math.abs(LEFT + (i + 0.5) * STEP);
    if (u < 0.16 || u > 0.52) continue;
    cells++;
    if (got[j * COLUMNS + i] === 1 && goal[j * COLUMNS + i] !== 1) covered++;
  }
  return covered / cells;
}

export interface HairView { grid: HairGrid; shape: HairShape }
/** Silhouette first, then where the fringe ends, how ragged the outline is, and that the eyes stay free. */
export function hairError(goal: HairView & { frontal: boolean }, got: HairView): number {
  const pairs = goal.shape.fringe.map((v, i) => [v ?? 0.95, got.shape.fringe[i] ?? 0.95] as const);
  // A turned head shows its fringe elsewhere, and a headband hides it.
  const fringe = goal.frontal && goal.shape.overSkin >= 0.4 ? pairs.reduce((s, [a, b]) => s + Math.abs(a - b), 0) / pairs.length : 0;
  return 1 - overlap(goal.grid, got.grid) + 0.8 * fringe + 4 * Math.abs(goal.shape.jagged - got.shape.jagged) + 1.5 * overEyes(goal.grid, got.grid);
}

export type FaceMeasures = Partial<Record<keyof FaceRatios | keyof Strokes, number | null>>;
/** A difference this large fills a slider. */
export const FACE_RANGE: Record<keyof FaceRatios | keyof Strokes, number> = {
  jawWidth: 0.09, chinLength: 0.08, cheekWidth: 0.35, eyeSize: 0.11, eyeSpacing: 0.06, eyeTilt: 0.16, noseLength: 0.09, noseWidth: 0.08, mouthWidth: 0.14, lipFullness: 0.06, browHeight: 0.07,
  browAngle: 0.3, browThickness: 0.05, mouthCurve: 0.12,
};
export const faceMeasureNames = [...faceRatioNames, 'browAngle', 'browThickness', 'mouthCurve'] as const;

/** Signed differences in slider units, where both sides were measured. */
export function faceDifference(goal: FaceMeasures, got: FaceMeasures): Partial<Record<(typeof faceMeasureNames)[number], number>> {
  return Object.fromEntries(faceMeasureNames.flatMap((k) => (goal[k] == null || got[k] == null ? [] : [[k, (goal[k]! - got[k]!) / FACE_RANGE[k]]])));
}
export function faceError(goal: FaceMeasures, got: FaceMeasures): number {
  // One feature the head cannot reach must not outweigh all others.
  const d = Object.values(faceDifference(goal, got)).map((v) => Math.min(2, Math.abs(v)) ** 2);
  return d.length ? Math.sqrt(d.reduce((s, v) => s + v, 0) / d.length) : 0;
}

/** Proportions of a straight, standing figure. */
export interface BodyMeasures {
  /** Eyes to chin over total height. */
  head: number;
  /** Height of the point where the legs part over total height. */
  legs: number | null;
  /** Fingertip to fingertip over total height, with the arms straight out. */
  span: number | null;
}
export function measureBody(mask: Uint8Array, w: number, h: number, face: FaceFrame): BodyMeasures | null {
  let top = h, feet = 0, left = w, right = 0;
  for (let i = 0; i < w * h; i++) if (mask[i]) {
    const y = (i / w) | 0, x = i % w;
    top = Math.min(top, y);
    feet = Math.max(feet, y);
    left = Math.min(left, x);
    right = Math.max(right, x);
  }
  // Hair height varies, so measure from the eyes down.
  const tall = feet - face.y;
  if (tall < 9 * face.unit || feet >= h - 2) return null;
  const crotch = (() => {
    let run = 0;
    for (let y = feet - Math.round(tall * 0.12); y > face.y + tall * 0.3; y--) {
      // The gap between the legs, near the middle of the body.
      let gap = 0;
      for (let x = Math.round(face.x - tall * 0.06); x < face.x + tall * 0.06; x++) if (!mask[y * w + x]) gap++;
      run = gap ? 0 : run + 1;
      if (run > 3) return y + 3;
    }
    return null;
  })();
  const arms = Math.max(...[0.1, 0.13, 0.16, 0.19, 0.22].map((part) => {
    const y = Math.round(face.y + part * tall);
    let a = w, b = 0;
    for (let x = 0; x < w; x++) if (mask[y * w + x]) {
      a = Math.min(a, x);
      b = Math.max(b, x);
    }
    return b - a;
  }));
  const spread = right - left;
  return { head: face.unit / tall, legs: crotch && feet - crotch > tall * 0.25 ? (feet - crotch) / tall : null, span: arms > 0.8 * tall && spread > 0.85 * tall ? spread / tall : null };
}
