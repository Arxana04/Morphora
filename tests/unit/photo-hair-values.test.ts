import { describe, expect, it, vi } from 'vitest';
import { distance, hexToLab } from '../../apps/creator/src/photo/color';
import { analyzePhoto, withBack, type PhotoAnalysis } from '../../apps/creator/src/photo/analyze';
import type { BackReading } from '../../apps/creator/src/photo/back';
import { patchFrom, tousledFrom } from '../../apps/creator/src/photo/character';
import { drawFace } from '../fixtures/drawn-face';

// Builds with the tousled style and painted shading. Here so the values can be checked before they are merged.
vi.mock('@character-studio/shared-types', async (load) => {
  const real = await load<typeof import('@character-studio/shared-types')>();
  return {
    ...real,
    hairStyles: [...new Set([...real.hairStyles, 'tousled'])],
    hairControls: { ...real.hairControls, shade: { min: 0, max: 1, step: 0.05 } },
    hairPreset: (id: string) => ({ ...real.hairPreset(id === 'tousled' ? 'spiky' : (id as 'spiky')), style: id }),
    editHairDesign: (now: object, patch: object) => ({ design: { ...now, ...patch }, warnings: [] }),
  };
});

/** Measurements like those of short, messy, two-toned hair. */
function messy(base: string, shade: string, undercut: string | null): PhotoAnalysis {
  const a = analyzePhoto(drawFace({ hair: base })).analysis;
  a.hair.base.value = base;
  a.hair.shade = { value: shade, confidence: 0.6 };
  a.hair.undercut = { value: undercut, confidence: 0.9 };
  a.hair.tip.value = null;
  Object.assign(a.hair.shape.value, { crown: 1.7, reach: 1.1, drop: [0, 0.05], jagged: 0.055, fringe: Array.from({ length: 21 }, () => 0.45), overSkin: 1, tails: [false, false], lowTails: false });
  return a;
}
const like = (a: string, b: string, by: number) => expect(distance(hexToLab(a), hexToLab(b)), `${a} and ${b}`).toBeLessThan(by);

describe('messy anime hair', () => {
  it.each([['#E59490', '#A35457', '#3C2A29'], ['#EAE6E9', '#A99AB8', null], ['#5B86D8', '#33508F', null]])('keeps the lit and shaded colors of %s', (base, shade, undercut) => {
    const { hairDesign } = patchFrom(messy(base, shade, undercut), 'male') as { hairDesign: Record<string, unknown> };
    expect(hairDesign.style).toBe('tousled');
    like(hairDesign.baseColor as string, base, 5);
    like(hairDesign.tipColor as string, shade, 5);
    expect(hairDesign.tipBlend).toBe(0.5);
    expect(hairDesign.shade).toBeGreaterThanOrEqual(0.3);
    expect(hairDesign.shade).toBeLessThanOrEqual(0.9);
    if (undercut) like(hairDesign.undercutColor as string, undercut, 5);
    else expect(hairDesign).not.toHaveProperty('undercutColor');
  });
  it('follows the picture: a higher fringe is shorter, wider hair is longer, ragged hair is spikier', () => {
    const shape = messy('#E59490', '#A35457', null).hair.shape.value, now = tousledFrom(shape);
    expect(tousledFrom({ ...shape, fringe: shape.fringe.map(() => 0.7) }).frontLength).toBeLessThan(now.frontLength!);
    expect(tousledFrom({ ...shape, reach: 1.3 }).sideLength).toBeGreaterThan(now.sideLength!);
    expect(tousledFrom({ ...shape, jagged: 0.07 }).spike).toBe(1);
    expect(tousledFrom({ ...shape, crown: 1 }).volume).toBe(0.5);
  });
  it('takes the shaved nape and the hood from the back', () => {
    const front = messy('#E59490', '#A35457', null), size = 400;
    front.outfit.design.top = { kind: 'jacket', color: '#191824', accentColor: '#353156', collar: 'high', collarHeight: 1, sleeve: 1, length: 0.35, fit: 0.5, closure: 'side', collarColor: '#C42F36' };
    const mask = new Uint8Array(size * size), lab = new Float32Array(size * size * 3), face = { method: 'face landmarks' as const, x: 200, y: 40, unit: 20, roll: 0, turn: 0, eyes: [], width: 28, confidence: 1 };
    for (let y = 20; y < 390; y++) for (let x = 140; x < 260; x++) {
      mask[y * size + x] = 1;
      lab.set(hexToLab(y > 56 && y < 84 - 0.5 * Math.abs(x - 200) && Math.abs(x - 200) < 34 ? '#C42F36' : '#191824'), 3 * (y * size + x));
    }
    const body: BackReading = { width: size, height: size, lab, mask, face, labels: new Uint8Array(size * size), undercut: hexToLab('#3C2A29'), hairline: 0.15, nape: 0.7 };
    const both = withBack(front, { body });
    expect(both.outfit.design.top!.collar).toBe('cowl');
    expect(both.outfit.measured).toContain('top.hood');
    like(both.hair.undercut.value!, '#3C2A29', 1);
    expect(both.back).toMatchObject({ hairline: 0.15, nape: 0.7, hood: { color: '#C42F36' } });
    // The close-up of the head knows better than the small figure.
    expect(withBack(front, { head: { ...body, undercut: null }, body }).hair.undercut.value).toBeNull();
    expect(front.outfit.design.top!.collar).toBe('high');
  });
});
