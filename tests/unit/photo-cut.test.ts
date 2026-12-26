// How loose clothes are, how far sleeves reach, and which points of an outline are compared.
import { describe, expect, it } from 'vitest';
import { searchCut, type Cut } from '../../apps/creator/src/photo/align/cut';
import { hexToLab, type Lab } from '../../apps/creator/src/photo/color';
import { readHangingArms } from '../../apps/creator/src/photo/costume';
import { hairGrid, overlap } from '../../apps/creator/src/photo/compare';
import { placements } from '../../apps/creator/src/photo/fit';
import { board, colorScores, outlinePoints, type Board } from '../../apps/creator/src/photo/score';

describe('the cut of clothes', () => {
  /** Overlap falls evenly with the distance from the right cut. */
  const wearing = (right: Cut, trials: Cut[] = []) => async (cut: Cut) => {
    trials.push(cut);
    const top = 0.95 - 0.1 * Math.abs(cut.top - right.top), bottom = 0.95 - 0.1 * Math.abs(cut.bottom - right.bottom);
    return [{ full: 0.9, bands: [top, top, bottom, 0.8] }];
  };
  it('finds a tight top and loose trousers in the same four trials', async () => {
    const trials: Cut[] = [], cut = await searchCut({ top: 0.5, bottom: 0.5 }, wearing({ top: 0.1, bottom: 0.9 }, trials));
    expect(cut.top).toBeLessThan(0.2);
    expect(cut.bottom).toBeGreaterThan(0.8);
    expect(trials).toHaveLength(4);
  });
  it('keeps the cut when no other one is clearly closer', async () => {
    expect(await searchCut({ top: 0.5, bottom: 0.5 }, async () => [{ full: 0.9, bands: [0.9, 0.9, 0.9, 0.9] }])).toEqual({ top: 0.5, bottom: 0.5 });
    // Legs outside the picture say nothing about the trousers.
    expect((await searchCut({ top: 0.5, bottom: 0.5 }, async (cut) => [{ full: 0.9, bands: [1 - cut.top, 1 - cut.top, null, null] }])).bottom).toBe(0.5);
  });
  it('stops when its time is up', async () => {
    const trials: Cut[] = [];
    await searchCut({ top: 0.5, bottom: 0.5 }, wearing({ top: 0, bottom: 0 }, trials), () => true);
    expect(trials).toHaveLength(1);
  });
});

const W = 300, H = 560, CHIN = 60, FEET = 540, SKIN = hexToLab('#E8B99A'), CLOTH = hexToLab('#3A62B8');
/** A figure with hanging arms: cuffs wider than the hands, as in a loose half sleeve. */
function hanging({ sleeve = 260, hands = true } = {}) {
  const lab = new Float32Array(W * H * 3), mask = new Uint8Array(W * H);
  const box = (x0: number, x1: number, y0: number, y1: number, color: Lab) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (const at of [x, W - 1 - x]) {
      mask[y * W + at] = 1;
      lab.set(color, 3 * (y * W + at));
    }
  };
  box(120, 150, CHIN + 20, 280, CLOTH);
  box(115, 143, 280, FEET, hexToLab('#303038'));
  box(135, 150, 10, CHIN + 20, SKIN);
  if (hands) box(84, 104, sleeve, 320, SKIN);
  box(78, 110, CHIN + 24, sleeve, CLOTH);
  box(104, 125, CHIN + 24, CHIN + 50, CLOTH);
  return { lab, mask };
}
const arms = (options = {}) => {
  const { lab, mask } = hanging(options);
  return readHangingArms({ lab, fg: { mask, core: mask, confidence: 1 } as never, hair: new Uint8Array(W * H), w: W, h: H, chin: { x: W / 2, y: CHIN }, body: FEET - CHIN, isSkin: (c) => Math.hypot(c[0] - SKIN[0], c[1] - SKIN[1], c[2] - SKIN[2]) < 5 });
};

describe('arms that hang', () => {
  it('shows more arm below a shorter sleeve', () => {
    const [short, half, long] = [130, 200, 290].map((sleeve) => arms({ sleeve })!) as [number, number, number];
    expect(short).toBeGreaterThan(half + 0.2);
    expect(half).toBeGreaterThan(long + 0.2);
    expect(long).toBeLessThan(0.25);
  });
  it('says nothing about gloves or hidden hands', () => expect(arms({ hands: false })).toBeNull());
  it('takes the fingertips for the hand, not a wide cuff', () => {
    const { lab, mask } = hanging({ sleeve: 200 }), unit = 510;
    const points = outlinePoints(board('body', { width: W, height: H, lab, mask, labels: new Uint8Array(W * H) }, (x, y) => [W / 2 + x * unit, FEET - y * unit]));
    expect(points.handLeft![1]).toBeCloseTo((FEET - 320) / unit, 1);
    expect(points.handRight![1]).toBeCloseTo(points.handLeft![1], 2);
  });
});

describe('comparisons that a small misplacement must not spoil', () => {
  const N = 384, frame = { method: 'face landmarks' as const, x: N / 2, y: N / 2, unit: 52, roll: 0, turn: 0, eyes: [], width: 70, confidence: 1 };
  /** A round head of hair, `size` in face units. */
  const hair = (size: number) => Uint8Array.from({ length: N * N }, (_, i) => +(Math.hypot((i % N) - N / 2, Math.floor(i / N) - N / 2 + 20) < size * 52));
  const seen = (size: number, scale = 1, v = 0) => hairGrid(hair(size), N, N, { ...frame, unit: frame.unit * scale, y: frame.y + v * frame.unit });
  it('lays hair over hair when the face was found a little too large', () => {
    const got = seen(1.4), wrong = seen(1.4, 1.05), lay = placements((_, v, scale) => seen(1.4, 1.05 * scale, v));
    expect(lay(got).overlap).toBeGreaterThan(overlap(wrong, got) + 0.03);
    expect(lay(got).price).toBeGreaterThan(0);
  });
  it('does not move what already agrees, and cannot hide a different haircut', () => {
    const lay = placements((_, v, scale) => seen(1.4, scale, v));
    expect(lay(seen(1.4))).toEqual({ overlap: 1, price: 0 });
    expect(lay(seen(1.8)).overlap).toBeLessThan(0.8);
  });
  const red = hexToLab('#8A4342'), white = hexToLab('#E2DFDC'), blue = hexToLab('#3050A0'), cells = { boots: [...Array(100).keys()] };
  const shoe = (color: Lab, laces: number): Board => ({ layout: 'body', w: 10, h: 10, mask: new Uint8Array(100).fill(1), labels: new Uint8Array(100), lab: Float32Array.from({ length: 300 }, (_, i) => (Math.floor(i / 3) < laces ? white : color)[i % 3]!) });
  const off = (got: Board, sole?: Lab) => colorScores(shoe(red, 0), got, cells, sole).boots!.difference;
  it('leaves white laces out of the color of a shoe', () => {
    expect(off(shoe(red, 60))).toBeGreaterThan(30);
    expect(off(shoe(red, 60), white)).toBeLessThan(1);
  });
  it('still sees a shoe in the wrong color', () => {
    expect(off(shoe(blue, 40), white)).toBeGreaterThan(30);
    expect(off(shoe(white, 100), white)).toBeGreaterThan(30);
  });
});
