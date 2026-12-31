import { describe, expect, it, vi } from 'vitest';
import { rgbToLab } from '../../apps/creator/src/photo/color';
import { drawnHand, modelHand, modelHandMarkings, type HandPose } from '../../apps/creator/src/pictureModel/hands';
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


// Drawn original silhouettes in a local wrist frame; no third-party images.
// Each silhouette includes the forearm, a clear wrist and the actual finger gaps.
function poseDrawing(pose: HandPose | 'two-tips' | 'taper' | 'rounded', color: Rgb = SKIN, angle = 0, sleeve = CLOTH, bend = 0.5) {
  const ox = 100, oy = 213.33, c = Math.cos(angle), s = Math.sin(angle);
  const world = (x: number, y: number) => ({ x: ox + c * x - s * y, y: oy + s * x + c * y });
  const line = Array.from({ length: 34 }, (_, k) => world(0, 40 + (220 * k) / 33 - oy));
  const data = new Uint8ClampedArray(4 * n), mask = new Uint8Array(n);
  const inHand = (x: number, y: number) => {
    if (y < 0 || y >= 46.5) return false;
    if (pose === 'spread' || pose === 'two-tips') {
      if (y < 20 && Math.abs(x) < 16) return true;
      const fingers = pose === 'spread' ? [-17, -6, 6, 17] : [-9, 9];
      return fingers.some((mid, j) => Math.abs(x - mid) < 3.6 && y > 16 && y < 46.5 - (j === 0 ? 3 : 0));
    }
    if (pose === 'pointing') return (y < 28 && Math.abs(x) < 15) || (y >= 24 && Math.abs(x - 6) < 3.5);
    if (pose === 'closed') return (y < 9 && Math.abs(x) < 11) || (x / 20) ** 2 + ((y - 24) / 22.5) ** 2 <= 1;
    if (pose === 'taper') return Math.abs(x) < 16 * (1 - y / 54);
    if (pose === 'rounded') return (y < 10 && Math.abs(x) < 10) || (x / 14) ** 2 + ((y - 24) / 22.5) ** 2 <= 1;
    return Math.abs(x) < 13;
  };
  for (let i = 0; i < n; i++) {
    const dx = i % W - ox, dy = Math.floor(i / W) - oy, x = c * dx + s * dy, y = -s * dx + c * dy;
    if (y < 0 && y > -174 && Math.abs(x) < 13) { mask[i] = 1; data.set([...sleeve, 255], 4 * i); }
    else if (inHand(x, y)) { mask[i] = 1; data.set([...color, 255], 4 * i); }
  }
  const limb: Limb = { line, half: line.map(() => 13), mask, bend, end: 0.84 };
  return { limb, art: { width: W, height: H, data }, mask };
}

describe('reading a drawn pose', () => {
  const read = (pose: Parameters<typeof poseDrawing>[0], color: Rgb = SKIN, angle = 0, sleeve = CLOTH, bend = 0.5) => {
    const { limb, art, mask } = poseDrawing(pose, color, angle, sleeve, bend);
    return drawnHand(limb, art, mask, rgbToLab(...SKIN), U);
  };
  for (const pose of ['spread', 'closed', 'pointing'] as const) {
    it(`recognises the drawn ${pose} silhouette`, () => { expect(read(pose)?.pose).toBe(pose); });
    it(`reads ${pose} along a rotated arm`, () => { expect(read(pose, SKIN, 0.29)?.pose).toBe(pose); });
    it(`models a distinctly coloured ${pose} glove without nails`, () => {
      const glove: Rgb = [36, 42, 49], got = read(pose, glove);
      expect(got?.pose).toBe(pose); expect(got?.glove).toBe(true); expect(got?.skin).toEqual(glove); expect(got?.nail).toBeNull();
    });
  }
  it.each(['relaxed', 'two-tips', 'taper'] as const)('keeps %s ambiguous rather than guessing', (pose) => expect(read(pose)?.pose).toBe('relaxed'));
  it('keeps a clearly outlined glove relaxed when the fingers are unclear', () => {
    const got = read('rounded', [36, 42, 49]); expect(got?.pose).toBe('relaxed'); expect(got?.glove).toBe(true);
  });
  it('does not model a cuff with the same colour as its sleeve', () => { expect(read('spread', CLOTH)).toBeNull(); });
  it('allows a clear bare pose on a bent arm, not an ambiguous rectangular shape', () => {
    expect(read('spread', SKIN, 0, CLOTH, 0.45)?.pose).toBe('spread');
    expect(read('relaxed', SKIN, 0, CLOTH, 0.45)).toBeNull();
  });
});

describe('posed hand surfaces', () => {
  const hand = (pose: HandPose, side: 1 | -1 = 1) => modelHand({ wrist: [0, 0, 0], along: [0, 1], side, long: 50, round: 9, pose });
  const tips = (pose: HandPose) => {
    const { positions } = hand(pose).nails;
    return Array.from({ length: 5 }, (_, i) => {
      const points = positions.slice(i * 75, (i + 1) * 75);
      return [0, 1, 2].map((k) => points.filter((_, j) => j % 3 === k).reduce((a, b) => a + b, 0) / 25);
    });
  };
  it('spreads the fingers across the picture instead of only in depth', () => {
    const ranges = tips('spread').slice(0, 4).map((p) => p[0]!);
    expect(Math.max(...ranges) - Math.min(...ranges)).toBeGreaterThan(20);
  });
  it('curls all four fingers in a closed hand', () => {
    const open = tips('spread'), closed = tips('closed');
    for (let i = 0; i < 4; i++) expect(closed[i]![1]!).toBeLessThan(open[i]![1]! - 3);
  });
  it('extends the index beyond the three curled fingers', () => {
    const t = tips('pointing'); expect(t[0]![1]!).toBeGreaterThan(Math.max(...t.slice(1, 4).map((p) => p[1]!)) + 8);
  });
  it.each(['spread', 'closed', 'pointing'] as const)('%s has finite vertices and indices and five nails on both hands', (pose) => {
    for (const side of [1, -1] as const) {
      const { skin, nails } = hand(pose, side);
      for (const surface of [skin, nails]) {
        expect(surface.positions.every(Number.isFinite)).toBe(true); expect(surface.uvs.every(Number.isFinite)).toBe(true);
        expect(Math.max(...surface.indices)).toBeLessThan(surface.positions.length / 3);
      }
      expect(nails.positions.length / 3).toBe(125);
      expect(Math.max(...skin.along.filter((_, i) => i % 2 === 0))).toBeGreaterThan(0.75);
      expect(Math.max(...skin.along.filter((_, i) => i % 2 === 0))).toBeLessThan(1.12);
    }
  });
});


describe('drawn hand details', () => {
  const marked = () => {
    const { limb, art, mask } = poseDrawing('spread');
    const ink = [44, 47, 58, 255], ring = [200, 166, 51, 255];
    for (let y = 218; y < 221; y++) for (let x = 98; x < 103; x++) art.data.set(ink, 4 * (y * W + x));
    for (let y = 237; y < 240; y++) for (let x = 105; x < 109; x++) art.data.set(ring, 4 * (y * W + x));
    return { got: drawnHand(limb, art, mask, rgbToLab(...SKIN), U), ink, ring };
  };
  it('retains the actual wrist mark and ring colour, without treating them as painted nails', () => {
    const { got, ink, ring } = marked();
    expect(got?.pose).toBe('spread'); expect(got?.nail).toBeNull();
    const marks = got!.markings!;
    const pixel = (x: number, y: number) => Array.from(marks.data.subarray(4 * ((y - marks.y) * marks.width + x - marks.x), 4 * ((y - marks.y) * marks.width + x - marks.x) + 4));
    expect(pixel(100, 219)).toEqual(ink); expect(pixel(106, 238)).toEqual(ring);
    expect(marks.data[3]).toBe(0);
  });
  it('does not invent markings on an unmarked hand or a glove', () => {
    for (const color of [SKIN, [36, 42, 49] as Rgb]) {
      const { limb, art, mask } = poseDrawing('spread', color);
      expect(drawnHand(limb, art, mask, rgbToLab(...SKIN), U)?.markings).toBeUndefined();
    }
  });
  it.each([0, 0.29, -0.43, Math.PI / 4])('ignores thin finger separator lines in a relaxed hand at angle %s', (angle) => {
    const { limb, art, mask } = poseDrawing('relaxed', SKIN, angle), c = Math.cos(angle), s = Math.sin(angle);
    for (let i = 0; i < n; i++) {
      if (!mask[i]) continue;
      const dx = i % W - 100, dy = Math.floor(i / W) - 213.33, x = c * dx + s * dy, y = -s * dx + c * dy;
      if (y > 18 && y < 33 && (Math.abs(x - 4.2) < 0.8 || Math.abs(x + 4.2) < 0.8)) art.data.set([44, 47, 58, 255], 4 * i);
    }
    const got = drawnHand(limb, art, mask, rgbToLab(...SKIN), U);
    expect(got?.pose).toBe('relaxed');
    expect(got?.markings).toBeUndefined();
  });
  it('retains a short crosswise ring and a compact tattoo alongside a separator line', () => {
    const { limb, art, mask } = poseDrawing('relaxed');
    for (let y = 231; y < 246; y++) for (let x = 95; x < 97; x++) art.data.set([44, 47, 58, 255], 4 * (y * W + x));
    for (let y = 218; y < 222; y++) for (let x = 100; x < 104; x++) art.data.set([44, 47, 58, 255], 4 * (y * W + x));
    for (let x = 104; x < 110; x++) art.data.set([200, 166, 51, 255], 4 * (237 * W + x));
    const got = drawnHand(limb, art, mask, rgbToLab(...SKIN), U);
    const marks = got!.markings!, pixel = (x: number, y: number) => {
      if (x < marks.x || y < marks.y || x >= marks.x + marks.width || y >= marks.y + marks.height) return [0, 0, 0, 0];
      return Array.from(marks.data.subarray(4 * ((y - marks.y) * marks.width + x - marks.x), 4 * ((y - marks.y) * marks.width + x - marks.x) + 4));
    };
    expect(pixel(95, 235)[3]).toBe(0);
    expect(pixel(101, 219)).toEqual([44, 47, 58, 255]);
    expect(pixel(106, 237)).toEqual([200, 166, 51, 255]);
  });
  it('projects marks onto the visible front of the posed hand only', () => {
    const { got } = marked(), { skin } = modelHand({ wrist: [100, 213.33, 0], along: [0, 1], side: 1, long: 46.67, round: 13, pose: 'spread' });
    const surface = modelHandMarkings(skin, got!.markings!, 46.67);
    expect(surface.indices.length).toBeGreaterThan(0);
    for (let i = 0; i < surface.positions.length; i += 9) {
      const [ax, ay, , bx, by, , cx, cy] = surface.positions.slice(i, i + 9);
      expect((bx! - ax!) * (cy! - ay!) - (by! - ay!) * (cx! - ax!)).toBeGreaterThan(0);
    }
  });
});

describe('the edge of the hair', () => {
  const edge = (inner: number): (number | null)[] => Array.from({ length: 60 }, (_, y) => (y >= 25 && y < 33 ? inner : 150));
  it('runs on past an ear that opens it for a few rows', () => { const figure = new Uint8Array(200 * 60).fill(1); expect(closeGaps(edge(120), 1, figure, 200, 12, 2).every((v) => v === 150)).toBe(true); });
  it('does not jump over open ground to a hanging tail', () => {
    const figure = Uint8Array.from({ length: 200 * 60 }, (_, i) => Number(i % 200 < 121 || i % 200 > 135)); expect(closeGaps(edge(120), 1, figure, 200, 12, 2)[28]).toBe(120);
  });
});
