import { describe, expect, it } from 'vitest';
import { lowerArms, outArms } from '../../apps/creator/src/pictureModel/arms';
import { takeTail } from '../../apps/creator/src/pictureModel/tail';
import type { View } from '../../apps/creator/src/pictureModel/views';

// Simple drawn figures: gray cloth, red hair, nothing taken from a real picture.
const W = 400, H = 420, U = 40, RED = [180, 40, 50], GRAY = [60, 62, 70];
type Box = [number, number, number, number];
function draw(boxes: [Box, number[]][], ground = 255) {
  const data = new Uint8ClampedArray(4 * W * H), mask = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) data.set([255, 255, 255, ground], 4 * i);
  for (const [[a, b, c, d], color] of boxes) for (let y = b; y < d; y++) for (let x = a; x < c; x++) { data.set([...color, 255], 4 * (y * W + x)); mask[y * W + x] = 1; }
  return { width: W, height: H, data, mask };
}
const body: [Box, number[]][] = [[[175, 10, 225, 65], RED], [[190, 65, 210, 80], GRAY], [[160, 78, 240, 230], GRAY], [[165, 230, 195, 410], GRAY], [[205, 230, 235, 410], GRAY]];

describe('arms held straight out', () => {
  const out = draw([...body, [[40, 90, 160, 112], GRAY], [[240, 90, 360, 112], GRAY]]);
  it('are found on both sides', () => {
    const arms = outArms(out.mask, W, H)!; expect(arms).not.toBeNull();
    for (const a of [arms.left, arms.right]) { expect(Math.abs(a.y - 101)).toBeLessThan(3); expect(Math.abs(a.slope)).toBeLessThan(0.05); expect(Math.abs(a.half - 11)).toBeLessThan(2); }
  });
  it('hang down afterwards and keep their length and thickness', () => {
    const low = lowerArms(out, out.mask, outArms(out.mask, W, H)!), at = (x: number, y: number) => low.data[4 * (y * W + x) + 1]! < 128;
    expect(at(60, 101)).toBe(false); expect(at(340, 101)).toBe(false);
    let area = 0, before = 0, deep = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (at(x, y)) { area++; if (x < 155 || x > 245) deep = Math.max(deep, y); } before += out.mask[y * W + x]!; }
    expect(Math.abs(area / before - 1)).toBeLessThan(0.04); expect(deep).toBeGreaterThan(180); expect(deep).toBeLessThan(230);
  });
  it('are not seen in arms that already hang away from the body', () => {
    const boxes: [Box, number[]][] = [...body]; for (let i = 0; i < 110; i++) { const x = Math.round(i * 0.6), y = 88 + i; boxes.push([[160 - x - 14, y, 160 - x + 10, y + 1], GRAY], [[240 + x - 10, y, 240 + x + 14, y + 1], GRAY]); }
    expect(outArms(draw(boxes).mask, W, H)).toBeNull();
  });
});

describe('a braid', () => {
  const view = (boxes: [Box, number[]][]): View => { const { data } = draw(boxes, 0), hair = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) hair[i] = Number(data[4 * i + 3]! > 0 && data[4 * i]! === RED[0]); return { width: W, height: H, data, hair, extra: new Uint8Array(W * H) }; };
  // Seen from the left the front is on the right.
  const side: [Box, number[]][] = [[[170, 10, 230, 70], RED], [[180, 70, 220, 410], GRAY]];
  it('that hangs free of the back is taken off and the cloth goes on under it', () => {
    const back = view([...body, [[190, 60, 210, 200], RED]]), left = view([...side, [[150, 60, 166, 200], RED]]), tail = takeTail(back, left, null, U, 40)!;
    expect(tail).not.toBeNull(); expect(tail.rows.at(-1)!.y).toBeGreaterThan(190);
    const i = 4 * (150 * W + 200); expect(back.data[i + 3]).toBe(255); expect(Math.abs(back.data[i]! - GRAY[0]!)).toBeLessThan(12); expect(left.data[4 * (150 * W + 158) + 3]).toBe(0);
  });
  it('is not seen in loose hair that lies on the back', () => {
    const back = view([...body, [[165, 60, 235, 200], RED]]), left = view([...side, [[160, 60, 182, 200], RED]]), before = left.data.slice();
    expect(takeTail(back, left, null, U, 40)).toBeNull(); expect(left.data).toEqual(before);
  });
});
