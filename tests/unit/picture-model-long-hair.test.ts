import { describe, expect, it, vi } from 'vitest';
import { rgbToLab } from '../../apps/creator/src/photo/color';
import { findHem } from '../../apps/creator/src/pictureModel/limbs';
import { flatGround } from '../../apps/creator/src/puppet/picture/readFront';
import { dyedEnds } from '../../apps/creator/src/puppet/picture/split';

// The picture reader pulls in the face model, which needs a browser. Nothing here uses it.
vi.mock('../../apps/creator/src/photo/models', () => ({}));

// Simple drawn figures, nothing taken from a real picture.
const W = 300, H = 400, n = W * H;
type Rgb = [number, number, number];
const board = (color: (x: number, y: number) => Rgb) => { const lab = new Float32Array(3 * n); for (let i = 0; i < n; i++) lab.set(rgbToLab(...color(i % W, Math.floor(i / W))), 3 * i); return lab; };

describe('the ground below the feet', () => {
  const inBox = (x: number, y: number, [a, b, c, d]: number[]) => x >= a! && x < c! && y >= b! && y < d!;
  const body = (x: number, y: number) => inBox(x, y, [110, 20, 190, 340]);
  it('takes in a soft shadow and leaves the shoes', () => {
    const shade = (x: number, y: number): Rgb => { const d = Math.hypot((x - 150) / 100, (y - 365) / 22), v = Math.round(255 - 60 * Math.max(0, 1 - d)); return [v, v, v]; };
    const figure = flatGround(board((x, y) => (body(x, y) ? [60, 70, 120] : inBox(x, y, [115, 340, 185, 368]) ? [90, 50, 40] : shade(x, y))), W, H)!;
    expect(figure[372 * W + 150]).toBe(0); expect(figure[362 * W + 200]).toBe(0); expect(figure[355 * W + 150]).toBe(1); expect(figure[200 * W + 150]).toBe(1);
  });
  it('leaves a light gray shoe, because it begins at an edge', () => {
    const figure = flatGround(board((x, y) => (body(x, y) ? [60, 70, 120] : inBox(x, y, [115, 340, 185, 368]) ? [205, 205, 205] : [255, 255, 255])), W, H)!;
    for (const [x, y] of [[120, 345], [150, 355], [180, 364]] as const) expect(figure[y * W + x]).toBe(1);
  });
});

describe('dyed ends', () => {
  // Hair runs down one side of the body. The chin is at row 120, and one unit is 40 rows.
  const U = 40, CHIN = 120, alpha = new Float32Array(n).fill(1), none = () => new Uint8Array(n), GOLD: Rgb = [235, 190, 110], ROSE: Rgb = [215, 90, 100];
  const strand = (x: number, y: number) => x >= 60 && x < 100 && y >= 20 && y < 255, start = () => Uint8Array.from({ length: n }, (_, i) => Number(strand(i % W, Math.floor(i / W)) && Math.floor(i / W) < 140));
  it('that fade in are followed to the tip, and the shirt beside them is not', () => {
    const hair = start(), mix = (y: number): Rgb => { const t = Math.min(1, Math.max(0, (y - 140) / 90)); return GOLD.map((v, k) => Math.round(v + t * (ROSE[k]! - v))) as Rgb; };
    dyedEnds(board((x, y) => (strand(x, y) ? mix(y) : [240, 240, 245])), alpha, hair, none(), none(), W, H, U, CHIN);
    expect(hair[248 * W + 80]).toBe(1); expect(hair[200 * W + 80]).toBe(1); expect(hair[200 * W + 130]).toBe(0); expect(hair[248 * W + 130]).toBe(0);
  });
  it('are not seen in cloth of another colour that begins where the hair stops', () => {
    const hair = start(), before = hair.slice(); dyedEnds(board((x, y) => (strand(x, y) ? (y < 140 ? GOLD : ROSE) : [240, 240, 245])), alpha, hair, none(), none(), W, H, U, CHIN); expect(hair).toEqual(before);
  });
  it('are not seen in cloth of the same colour as the hair', () => {
    const hair = start(), before = hair.slice(); dyedEnds(board((x, y) => (y >= 140 && x >= 40 && x < 260 ? GOLD : strand(x, y) ? GOLD : [240, 240, 245])), alpha, hair, none(), none(), W, H, U, CHIN); expect(hair).toEqual(before);
  });
});

describe('the hem from the side', () => {
  // The leg is three quarters as wide as the skirt above it, so the legs alone do not give the hem away.
  const figure = (skirt: number) => Uint8Array.from({ length: n }, (_, i) => { const x = i % W, y = Math.floor(i / W); return Number(y >= 40 && y < 390 && Math.abs(x - 150) < (y < 220 ? skirt : y < 372 ? 33 : 40)); });
  it('is found where the front picture shows it, with legs almost as wide as the skirt', () => {
    expect(findHem(figure(44), W, H, 390, 60)).toBeNull();
    const low = findHem(figure(44), W, H, 390, 60, undefined, undefined, 214)!; expect(low).not.toBeNull(); expect(Math.abs(low[110]! - 220)).toBeLessThan(4);
  });
  it('is not made up where nothing ends', () => { expect(findHem(figure(33), W, H, 390, 60, undefined, undefined, 214)).toBeNull(); });
});
