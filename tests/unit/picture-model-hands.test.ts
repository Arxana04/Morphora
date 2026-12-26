import { describe, expect, it, vi } from 'vitest';
import { rgbToLab } from '../../apps/creator/src/photo/color';
import { drawnHand, modelHand } from '../../apps/creator/src/pictureModel/hands';
import { closeGaps, type Limb } from '../../apps/creator/src/pictureModel/limbs';

vi.mock('../../apps/creator/src/photo/models', () => ({}));

// Simple drawn shapes, nothing taken from a real picture.
const W = 200, H = 300, n = W * H, U = 60;
type Rgb = [number, number, number];
const SKIN: Rgb = [244, 214, 196], CLOTH: Rgb = [60, 80, 150], NAIL: Rgb = [170, 40, 70];

describe('a drawn hand', () => {
  // An arm hangs straight down. The hand begins at row 205 and ends at row 260.
  const line = Array.from({ length: 34 }, (_, k) => ({ x: 100, y: 40 + (220 * k) / 33 })), arm = (x: number, y: number) => y >= 40 && y < 260 && Math.abs(x - 100) < 13;
  const read = (hand: Rgb, tips: Rgb, bend = 0.5) => {
    const mask = Uint8Array.from({ length: n }, (_, i) => Number(arm(i % W, Math.floor(i / W)))), data = new Uint8ClampedArray(4 * n);
    for (let i = 0; i < n; i++) if (mask[i]) { const y = Math.floor(i / W); data.set([...(y < 200 ? CLOTH : y < 248 ? hand : tips), 255], 4 * i); }
    const limb: Limb = { line, half: line.map(() => 13), mask, bend, end: 0.84 }; return drawnHand(limb, { width: W, height: H, data }, mask, rgbToLab(...SKIN), U);
  };
  it('is found with its skin and without nail color', () => {
    const got = read(SKIN, SKIN)!; expect(got).not.toBeNull(); expect(got.nail).toBeNull(); SKIN.forEach((v, k) => expect(Math.abs(got.skin[k]! - v)).toBeLessThan(2)); expect(line[got.at]!.y).toBeGreaterThan(190);
  });
  it('keeps painted nails', () => { const got = read(SKIN, NAIL)!; NAIL.forEach((v, k) => expect(Math.abs(got.nail![k]! - v)).toBeLessThan(2)); });
  it('is not seen in a glove', () => { expect(read([40, 40, 48], [40, 40, 48])).toBeNull(); });
  it('is not seen where the arm is bent to the body', () => { expect(read(SKIN, SKIN, 0.45)).toBeNull(); });
});

describe('a modeled hand', () => {
  for (const side of [1, -1] as const) it(`${side > 0 ? 'left' : 'right'}: has the drawn length, five nails and the thumb in front`, () => {
    const { skin, nails } = modelHand({ wrist: [100, 200, 0], along: [0.6 * side, 0.8], side, long: 50, round: 9 }), far = skin.along.filter((_, i) => i % 2 === 0), z = skin.positions.filter((_, i) => i % 3 === 2);
    expect(skin.positions.every(Number.isFinite)).toBe(true); expect(Math.max(...skin.indices)).toBeLessThan(skin.positions.length / 3);
    expect(Math.max(...far)).toBeGreaterThan(0.88); expect(Math.max(...far)).toBeLessThan(1.02); expect(nails.positions.length / 3).toBe(5 * 25);
    // The thumb stands out to the front further than the little finger does to the back.
    expect(Math.max(...z)).toBeGreaterThan(-Math.min(...z) + 3);
  });
});

describe('the edge of the hair', () => {
  const edge = (inner: number): (number | null)[] => Array.from({ length: 60 }, (_, y) => (y >= 25 && y < 33 ? inner : 150));
  it('runs on past an ear that opens it for a few rows', () => { const figure = new Uint8Array(200 * 60).fill(1); expect(closeGaps(edge(120), 1, figure, 200, 12, 2).every((v) => v === 150)).toBe(true); });
  it('does not jump over open ground to a hanging tail', () => {
    const figure = Uint8Array.from({ length: 200 * 60 }, (_, i) => Number(i % 200 < 121 || i % 200 > 135)); expect(closeGaps(edge(120), 1, figure, 200, 12, 2)[28]).toBe(120);
  });
});
