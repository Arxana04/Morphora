// @vitest-environment node
// Readings that bring a character closer to a photo-like picture. Each has an original example it must
// recognize and one it must leave alone.
import { describe, expect, it } from 'vitest';
import { analyzePhoto, combine } from '../../apps/creator/src/photo/analyze';
import { distance, hexToLab, type Lab } from '../../apps/creator/src/photo/color';
import { fringeFrom, hairStyleFrom, isParted } from '../../apps/creator/src/photo/character';
import { goOn } from '../../apps/creator/src/photo/compare';
import { closeUpScale, fitsFace, isTurned, type FitGoal } from '../../apps/creator/src/photo/fit';
import type { HairShape } from '../../apps/creator/src/photo/measure';
import { keepShoes } from '../../apps/creator/src/photo/regions';
import { board, hemHeight } from '../../apps/creator/src/photo/score';
import { drawFace } from '../fixtures/drawn-face';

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

describe('the color of a shoe with a white sole', () => {
  const shoes = (color: string, from: number, to: number) => analyzePhoto(drawFace({ fullBody: true, size: 700, background: '#8FA6B8', bottom: '#33507A', shoes: '#ECEAE8', upper: { color, from, to } })).analysis.outfit.design.shoes!;
  it.each(['#C8443C', '#2F6B4F', '#26242A'])('is the cloth above it, %s', (color) => {
    expect(distance(hexToLab(shoes(color, 11.8, 12.6).color), hexToLab(color))).toBeLessThan(8);
  });
  it('is white when there is only a shadow under the trousers', () => {
    expect(hexToLab(shoes('#4A2E22', 11.8, 11.95).color)[0]).toBeGreaterThan(85);
  });
});

describe('the size of the head', () => {
  it('follows the close-up where the small picture clearly puts the chin too low', () => {
    // Eyes and hair agree that the face was read too long.
    expect(closeUpScale(0.73, 0.76)).toBe(0.76);
    // Only the eyes say so.
    expect(closeUpScale(0.85, 1.01)).toBe(1);
    // A few percent are noise.
    expect(closeUpScale(0.95, 0.94)).toBe(1);
    // Without hair, a few percent are noise and far more is another picture.
    expect(closeUpScale(0.73, null)).toBe(0.73);
    expect(closeUpScale(1.05, null)).toBe(1);
    expect(closeUpScale(1.05, null, true)).toBe(1.05);
    expect(closeUpScale(0.4, null)).toBe(1);
  });
});

describe('a tail seen from the side', () => {
  it('settles the cut, unless two tails were seen from the front', () => {
    const tail = { tie: 0.6, length: 2 };
    expect(hairStyleFrom(shape(() => 0.3, { tail }), 'spikes')).toBe('ponytail');
    expect(hairStyleFrom(shape(() => 0.3, { tail, lowTails: true }), 'spikes')).toBe('twinTails');
    expect(hairStyleFrom(shape(() => 0.3), 'spikes')).not.toBe('ponytail');
  });
});

describe('socks on bare legs', () => {
  const skirt = (socks?: { color: string; from: number }) => analyzePhoto(drawFace({ fullBody: true, size: 700, background: '#8FA6B8', top: '#31406A', skirt: { color: '#8C2F39', tights: '#E8B99A' }, shoes: '#3A1E16', socks })).analysis.outfit.design.bottom!;
  it('reads their color, and higher socks as higher', () => {
    const low = skirt({ color: '#F0F0F4', from: 10.3 }), high = skirt({ color: '#22222A', from: 9.4 });
    expect(distance(hexToLab(low.sockColor!), hexToLab('#F0F0F4'))).toBeLessThan(6);
    expect(distance(hexToLab(high.sockColor!), hexToLab('#22222A'))).toBeLessThan(6);
    expect(high.sockHeight!).toBeGreaterThan(low.sockHeight! + 0.05);
  });
  it('claims none on bare legs', () => expect(skirt().sockColor).toBeUndefined());
});

describe('leather shoes', () => {
  const read = (look: Parameters<typeof drawFace>[0]) => analyzePhoto(drawFace({ fullBody: true, size: 700, background: '#8FA6B8', top: '#3F5B3A', ...look })).analysis.outfit.design.shoes;
  it('sees brown boots on a character whose skin is brown too, by their dark sole', () => {
    const shoes = read({ skin: '#B87F56', bottom: '#2B2B33', shoes: '#8A5A34', sole: '#17120F' })!;
    expect(distance(hexToLab(shoes.color), hexToLab('#8A5A34'))).toBeLessThan(8);
  });
  it('leaves bare feet bare', () => expect(read({ skin: '#B87F56', bottom: '#2B2B33', shoes: '#B87F56' })).toBeUndefined());
  it('takes very dark brown leather for dress shoes, but not a cloth shoe with a white sole', () => {
    expect(read({ bottom: '#2B3A67', shoes: '#3A1E16', sole: '#0C0B0E' })!.kind).toBe('dress');
    expect(read({ bottom: '#2B3A67', shoes: '#C23B6B', sole: '#F4F3F7' })!.kind).toBe('sneakers');
  });
});

describe('which way a face looks', () => {
  it('follows a turn to the side, but no slight tilt of a drawn face', () => {
    expect(isTurned({ yaw: 12, pitch: 2.5, before: 2.96, after: 1.28 }, false)).toBe(true);
    expect(isTurned({ yaw: 4, pitch: 13.5, before: 3.6, after: 1.66 }, false)).toBe(false);
    expect(isTurned({ yaw: 4, pitch: 13.5, before: 3.6, after: 1.66 }, true)).toBe(true);
    expect(isTurned({ yaw: 3, pitch: 2, before: 2, after: 1 }, true)).toBe(false);
  });
});

describe('the neckline', () => {
  const base = () => analyzePhoto(drawFace({ fullBody: true, size: 700, background: '#8FA6B8' })).analysis;
  let original: ReturnType<typeof base>;
  const read = (collar: 'none' | 'crew' | 'stand', closure: 'hidden' | 'open' = 'hidden') => {
    original ??= base();
    const analysis = structuredClone(original);
    Object.assign(analysis.outfit.design.top!, { collar, closure });
    return analysis;
  };
  it('is that of the face picture when it shows a bare neck', () => {
    const crew = read('crew'), none = read('none');
    expect(combine(crew, none).outfit.design.top!.collar).toBe('none');
    // Under an open jacket that is the shirt.
    expect(combine(read('crew', 'open'), none).outfit.design.top!.collar).toBe('crew');
  });
  it('stays that of the full figure when the face picture shows a collar, or the figure a standing one', () => {
    const stand = read('stand');
    expect(combine(read('crew'), stand).outfit.design.top!.collar).toBe('crew');
    expect(combine(stand, read('none')).outfit.design.top!.collar).toBe('stand');
  });
});
