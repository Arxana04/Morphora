import { describe, expect, it } from 'vitest';
import { analyzePhoto, type PhotoAnalysis } from '../../apps/creator/src/photo/analyze';
import { SKIN } from '../../apps/creator/src/photo/back';
import { agreed, backView, figureSize, frontView, isNarrow, isProfile, mergeReadings, shoulderWidth } from '../../apps/creator/src/photo/pictures';
import { drawFace } from '../fixtures/drawn-face';

const read = (options: Parameters<typeof drawFace>[0]): PhotoAnalysis => analyzePhoto(drawFace({ background: 'clear', size: 512, ...options })).analysis;

describe('any number of character pictures', () => {
  it('tells a whole figure from a close-up', () => {
    const mask = new Uint8Array(100 * 100);
    for (let y = 10; y < 90; y++) for (let x = 40; x < 60; x++) mask[y * 100 + x] = 1;
    const size = figureSize(mask, 100, 100);
    expect(size).toEqual({ width: 20, height: 80, usual: 20, cropped: false });
    expect(frontView(size.height, 5)).toBe('body');
    expect(frontView(size.height, 20)).toBe('face');
    expect(backView(size)).toBe('bodyBack');
    expect(backView({ width: 90, height: 95 })).toBe('headBack');
    // Arms held out make a figure as wide as it is tall.
    for (let y = 22; y < 28; y++) for (let x = 5; x < 95; x++) mask[y * 100 + x] = 1;
    expect(backView(figureSize(mask, 100, 100))).toBe('bodyBack');
    // The back of a head, cut off at the chest, with both arms held out.
    expect(backView({ width: 100, height: 78, usual: 31, cropped: true })).toBe('headBack');
    expect(backView({ width: 100, height: 98, usual: 25, cropped: true })).toBe('bodyBack');
  });

  it('knows a profile from the back of a head', () => {
    const face = { x: 50, y: 40, unit: 20, roll: 0, turn: 0, eyes: [], width: 28, confidence: 1, method: 'face landmarks' as const };
    const picture = (from: number, to: number) => {
      const labels = new Uint8Array(100 * 100);
      for (let y = 36; y < 54; y++) for (let x = from; x < to; x++) labels[y * 100 + x] = SKIN;
      return { labels, width: 100, height: 100, face };
    };
    expect(isProfile(picture(28, 48))).toBe(true);
    expect(isProfile(picture(38, 62))).toBe(false);
    // A whole cheek and ear that reach past the middle, unlike any neck.
    expect(isProfile(picture(24, 60))).toBe(true);
    expect(isProfile(picture(0, 0))).toBe(false);
  });

  it('tells a side view by its narrow shoulders', () => {
    /** A head on a body with shoulders of this width. */
    const figure = (wide: number) => Uint8Array.from({ length: 100 * 200 }, (_, i) => +(Math.floor(i / 100) >= 10 && Math.floor(i / 100) < 190 && Math.abs((i % 100) - 50) < (Math.floor(i / 100) < 38 ? 10 : wide / 2)));
    const width = (wide: number) => shoulderWidth(figure(wide), 100, 200);
    expect(isNarrow(width(24), width(52))).toBe(true);
    expect(isNarrow(width(50), width(52))).toBe(false);
    // Three quarters.
    expect(isNarrow(width(41), width(52))).toBe(false);
    expect(shoulderWidth(new Uint8Array(100), 10, 10)).toBe(0);
  });

  it('lets several agreeing pictures outvote one, but not a single one', () => {
    const blue = { value: '#3A62B8', confidence: 0.8 }, red = { value: '#B83A3A', confidence: 0.8 };
    expect(agreed([red, blue])).toBe(0);
    expect(agreed([red, blue, blue, blue])).toBeGreaterThan(0);
    expect(agreed([{ value: null, confidence: 0 }, blue])).toBe(1);
  });

  it('fills clothing the main picture does not show and flags another character', () => {
    const main = read({ hair: '#3A62B8' }), full = read({ hair: '#3A62B8', fullBody: true, bottom: '#15131A' }), stranger = read({ hair: '#E8D050' });
    expect(main.outfit.design.bottom).toBeFalsy();
    expect(full.outfit.design.bottom).toBeTruthy();
    const merged = mergeReadings(main, [{ name: 'full.png', analysis: full }, { name: 'other.png', analysis: stranger }]);
    expect(merged.outfit.design.bottom).toEqual(full.outfit.design.bottom);
    expect(merged.hair.shape).toEqual(main.hair.shape);
    expect(merged.notes.join()).toMatch(/other\.png: the hair has a very different color/);
    expect(merged.notes.join()).not.toMatch(/full\.png|legs are not visible/);
    expect(main.outfit.design.bottom).toBeFalsy();
  });
});
