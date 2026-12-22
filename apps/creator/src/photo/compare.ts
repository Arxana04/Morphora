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
