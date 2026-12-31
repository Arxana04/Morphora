import { describe, expect, it } from 'vitest';
import { findHem, findLegs } from '../../apps/creator/src/pictureModel/limbs';

const W = 300, H = 620, U = 50, SOLES = 600;
/** Fills boxes given as [left, top, right, bottom]. */
const shape = (...boxes: [number, number, number, number][]) => { const m = new Uint8Array(W * H); for (const [a, b, c, d] of boxes) for (let y = b; y < d; y++) m.fill(1, y * W + a, y * W + c); return m; };

describe('the lower edge of clothes', () => {
  it('is found from the side above a shoe longer than the leg is wide', () => {
    const hem = findHem(shape([90, 100, 210, 400], [120, 400, 170, 540], [90, 540, 190, SOLES]), W, H, SOLES, U)!;
    expect(hem).not.toBeNull(); for (let x = 95; x < 205; x++) expect(Math.abs(hem[x]! - 400)).toBeLessThanOrEqual(2);
  });
  it('is not invented for trousers that only get wider', () => {
    const boxes: [number, number, number, number][] = [[90, 540, 190, SOLES]]; for (let y = 100; y < 540; y++) { const half = 25 + (540 - y) * 0.09; boxes.push([Math.round(145 - half), y, Math.round(145 + half), y + 1]); }
    expect(findHem(shape(...boxes), W, H, SOLES, U)).toBeNull();
  });
  it('runs straight over thighs that are wider than the calves', () => {
    const boxes: [number, number, number, number][] = [[60, 100, 240, 350]]; for (let y = 350; y < SOLES; y++) { const half = 22 + Math.max(0, 400 - y) * 0.3; for (const c of [105, 195]) boxes.push([Math.round(c - half), y, Math.round(c + half), y + 1]); }
    const legs = findLegs(shape(...boxes), W, H, 150, U, SOLES, 60)!; expect(legs).not.toBeNull(); for (let x = 65; x < 235; x++) expect(Math.abs(legs.hem[x]! - 350)).toBeLessThanOrEqual(2);
  });
});
