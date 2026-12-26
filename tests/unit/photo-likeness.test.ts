// Readings that bring a character closer to a photo-like picture. Each has an original example it must
// recognize and one it must leave alone.
import { describe, expect, it } from 'vitest';
import { hexToLab, type Lab } from '../../apps/creator/src/photo/color';
import { fringeFrom, isParted } from '../../apps/creator/src/photo/character';
import { goOn } from '../../apps/creator/src/photo/compare';
import { fitsFace, type FitGoal } from '../../apps/creator/src/photo/fit';
import type { HairShape } from '../../apps/creator/src/photo/measure';
import { keepShoes } from '../../apps/creator/src/photo/regions';
import { board, hemHeight } from '../../apps/creator/src/photo/score';

const N = 21, shape = (edge: (t: number) => number, more: Partial<HairShape> = {}): HairShape => ({
  crown: 1.1, reach: 0.9, drop: [1.8, 1.8], jagged: 0.008, fringe: Array.from({ length: N }, (_, i) => edge(i / (N - 1))), overSkin: 1, tails: [false, false], lowTails: false, area: 2.8, ...more,
});
/** From a parting at 0.7 the hair falls to both temples. */
const parting = (t: number) => 0.73 - Math.abs(t - 0.7) * (t < 0.7 ? 0.65 : 1.4);

describe('hair without a fringe', () => {
  it('reads a side parting, on the side where it lies', () => {
    const { fringe, part } = fringeFrom(shape(parting));
    expect(fringe).toBe('parted');
    expect(part).toBeGreaterThan(0.2);
    expect(fringeFrom(shape((t) => parting(1 - t))).part).toBeCloseTo(-part, 1);
  });
  it.each([
    ['a straight fringe', shape(() => 0.3)],
    ['a ragged one', shape(parting, { jagged: 0.04 })],
    ['a gap between strands', shape((t) => (Math.abs(t - 0.5) < 0.04 || Math.abs(t - 0.2) < 0.04 ? 0.7 : 0.35))],
    ['short hair combed up', shape(parting, { drop: [0.1, 0.1] })],
    ['a band over the forehead', shape(parting, { overSkin: 0.2 })],
  ])('does not take %s for a parting', (_, seen) => {
    expect(isParted(seen)).toBe(false);
    expect(fringeFrom(seen).fringe).not.toBe('parted');
  });
  it('goes on in the picture of the whole figure where the portrait ends', () => {
    expect([...goOn(Uint8Array.of(0, 1, 2, 2), Uint8Array.of(1, 0, 1, 0))]).toEqual([0, 1, 1, 0]);
  });
});

describe('white shoes on a white ground', () => {
  const w = 40, h = 200;
  const body = () => Uint8Array.from({ length: w * h }, (_, i) => +(Math.floor(i / w) >= 10 && Math.floor(i / w) < 180 && Math.abs((i % w) - 20) < 6));
  const known = body(), seen = (from: number, to: number, trust: number) => known.map((v, i) => { const y = Math.floor(i / w); return v ? 255 : y >= from && y < to && Math.abs((i % w) - 20) < 8 ? trust : 0; });
  it('keeps the feet that the person model sees', () => {
    const mask = body();
    keepShoes(mask, w, seen(180, 190, 160));
    expect(mask[185 * w + 20]).toBe(1);
    expect(mask[195 * w + 20]).toBe(0);
  });
  it('adds nothing where the model is unsure, or higher up', () => {
    const shadow = body(), arm = body();
    keepShoes(shadow, w, seen(180, 190, 60));
    keepShoes(arm, w, seen(60, 80, 160));
    expect(shadow).toEqual(body());
    expect(arm).toEqual(body());
  });
});

describe('where one garment ends', () => {
  const W = 300, H = 330, UNIT = 250, FLOOR = 320, CLOTH = hexToLab('#24344E'), JEANS = hexToLab('#4A4B4C'), WHITE = hexToLab('#E4E2DE');
  const figure = (at: (y: number) => Lab) => {
    const lab = new Float32Array(W * H * 3), mask = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 120; x < 180; x++) {
      const up = (FLOOR - y) / UNIT;
      if (up < 0 || up > 1.1) continue;
      mask[y * W + x] = 1;
      lab.set(at(up), 3 * (y * W + x));
    }
    return board('body', { width: W, height: H, lab, mask, labels: new Uint8Array(W * H) }, (x, y) => [W / 2 + x * UNIT, FLOOR - y * UNIT]);
  };
  it('finds the hem of a shirt and of trousers', () => {
    const b = figure((y) => (y > 0.52 ? CLOTH : y > 0.07 ? JEANS : WHITE));
    expect(hemHeight(b, CLOTH, JEANS)).toBeCloseTo(0.52, 1);
    expect(hemHeight(b, JEANS, WHITE, true)).toBeCloseTo(0.07, 1);
  });
  it('is not misled by a dark fold, and finds none in one cloth', () => {
    const b = figure((y) => (Math.abs(y - 0.6) < 0.006 ? JEANS : CLOTH));
    expect(hemHeight(b, CLOTH, JEANS)).toBeNull();
  });
});

describe('faces from photographs', () => {
  const goal = (photo: boolean) => ({ portrait: {}, photo }) as unknown as FitGoal;
  it('are followed point by point only by a modeled adult face', () => {
    expect(fitsFace(goal(true), 'body_female_adult_v3')).toBe(true);
    expect(fitsFace(goal(true), 'body_female_anya_v2')).toBe(false);
    expect(fitsFace(goal(false), 'body_female_anya_v2')).toBe(true);
  });
});
