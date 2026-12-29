import { describe, expect, it } from 'vitest';
import { createDefaultCharacterConfig, editOutfitDesign, neutralFace } from '@character-studio/shared-types';
import { analyzePhoto, type PhotoAnalysis } from '../../apps/creator/src/photo/analyze';
import { labToHex, hexToLab, toLab } from '../../apps/creator/src/photo/color';
import { buildFrom } from '../../apps/creator/src/photo/character';
import { readRobe, readSpreadArms, type Figure } from '../../apps/creator/src/photo/costume';
import { readFaceMarks, sternness } from '../../apps/creator/src/photo/faceMarks';
import type { FaceFrame, Point } from '../../apps/creator/src/photo/regions';
import { checkRules, describeRules, shortfall, type Measured } from '../../apps/creator/src/photo/rules';
import { drawFace, rgb } from '../fixtures/drawn-face';

const painter = (w: number, h: number) => {
  const data = new Uint8ClampedArray(w * h * 4);
  const fill = (hex: string, inside: (x: number, y: number) => boolean) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x, y)) data.set([...rgb(hex), 255], (y * w + x) * 4);
  };
  return { data, fill, mask: () => Uint8Array.from({ length: w * h }, (_, i) => +(data[i * 4 + 3]! > 0)) };
};
const SKIN = '#EDB48C';

/** An invented wanderer: blue robe, yellow sash with a tail, bare chest, a dark band on one arm. */
function figure({ sash = true } = {}): Figure {
  const w = 460, h = 480, { data, fill, mask } = painter(w, h), cx = 230;
  fill(SKIN, (x, y) => Math.abs(x - cx) < 14 && y > 30 && y < 80);
  fill(SKIN, (x, y) => y > 78 && y < 104 && Math.abs(x - cx) < 210);
  fill('#2B4A7A', (x, y) => y > 74 && y < 108 && Math.abs(x - cx) < 140);
  fill('#1A1A1C', (x, y) => y > 74 && y < 108 && x > cx + 95 && x < cx + 112);
  fill('#2B4A7A', (x, y) => y > 70 && y < 380 && Math.abs(x - cx) < 48 + Math.max(0, y - 200) * 0.25);
  fill(SKIN, (x, y) => y > 60 && y < 186 && Math.abs(x - cx) < 24 - Math.max(0, y - 100) * 0.12);
  if (sash) {
    fill('#D8B040', (x, y) => y > 184 && y < 212 && Math.abs(x - cx) < 52);
    fill('#D8B040', (x, y) => y >= 212 && y < 310 && x > cx + 20 && x < cx + 42);
  }
  fill('#202022', (x, y) => y >= 380 && y < 460 && Math.abs(x - cx) > 14 && Math.abs(x - cx) < 44);
  const m = mask(), skin = hexToLab(SKIN);
  return {
    lab: toLab({ data, width: w, height: h }), fg: { mask: m, core: m } as unknown as Figure['fg'], hair: new Uint8Array(w * h), w, h, chin: { x: cx, y: 50 }, body: 410,
    isSkin: (c) => Math.hypot((c[0] - skin[0]) * 0.5, c[1] - skin[1], c[2] - skin[2]) < 14,
  };
}

/** A plain drawn head: one unit is the distance from the eyes to the chin. */
function head({ shut = false, scar = false, gold = false, neck = 0.3, brow = 0, iris = '' } = {}) {
  const w = 600, h = 640, unit = 200, cx = 300, cy = 260, { data, fill, mask } = painter(w, h);
  const at = (x: number, y: number) => [(x - cx) / unit, (y - cy) / unit] as const;
  const paint = (hex: string, inside: (u: number, v: number) => boolean) => fill(hex, (x, y) => inside(...at(x, y)));
  paint(SKIN, (u, v) => Math.abs(u) < neck && v > 0.5 && v < 1.6);
  paint(SKIN, (u, v) => (u / 0.68) ** 2 + ((v - 0.1) / 0.9) ** 2 < 1);
  for (const side of [-1, 1]) {
    if (side > 0 && shut) paint('#101010', (u, v) => Math.abs(u - 0.33) < 0.16 && Math.abs(v) < 0.012);
    else {
      paint('#FFFFFF', (u, v) => ((u - side * 0.33) / 0.18) ** 2 + (v / 0.09) ** 2 < 1);
      if (iris) paint(iris, (u, v) => Math.hypot(u - side * 0.33, v) < 0.085);
      paint('#101010', (u, v) => Math.hypot(u - side * 0.33, v) < 0.04);
    }
    paint('#201008', (u, v) => Math.abs(Math.abs(u) - 0.33) < 0.2 && Math.abs(v + 0.25 - (0.33 - Math.abs(u)) * Math.tan(brow)) < 0.015);
  }
  if (scar) paint('#7A2A20', (u, v) => Math.abs(u - 0.35) < 0.008 && v > -0.42 && v < 0.3);
  if (gold) for (const k of [0, 1]) paint('#E0B830', (u, v) => Math.abs(u - 0.78 - k * 0.07) < 0.02 && v > 0.3 && v < 0.55);
  const face: FaceFrame = { method: 'face landmarks', x: cx, y: cy, unit, roll: 0, turn: 0, eyes: [], width: 1.36 * unit, confidence: 0.9 };
  const landmarks: Point[] = Array.from({ length: 478 }, () => ({ x: cx, y: cy, z: 0 }));
  const put = (k: number, u: number, v: number) => { landmarks[k] = { x: cx + u * unit, y: cy + v * unit, z: 0 }; };
  [[33, 160, 159, 158, 133, 153, 145, 144], [263, 387, 386, 385, 362, 380, 374, 373]].forEach((ring, k) => ring.forEach((id, i) => {
    const a = (i / 8) * 2 * Math.PI, side = k ? 1 : -1;
    put(id, side * (0.33 + 0.18 * Math.cos(a)), -0.09 * Math.sin(a));
  }));
  put(234, -0.68, 0.1);
  put(454, 0.68, 0.1);
  const m = mask();
  return readFaceMarks(toLab({ data, width: w, height: h }), w, h, face, landmarks, hexToLab(SKIN), new Uint8Array(w * h), (x, y) => !!m[y * w + x]);
}

describe('brows and eyes of ordinary faces', () => {
  it('takes only brows steeper than an ordinary arch for a frown', () => {
    expect(sternness(head().frown)).toBe(0);
    expect(sternness(head({ brow: 0.28 }).frown)).toBe(0);
    expect(sternness(head({ brow: 0.45 }).frown)).toBeGreaterThan(0.6);
  });
  it('does not take a brown iris for an eye without one', () => {
    expect(head().pupil).toBeGreaterThan(0.1);
    for (const iris of ['#926232', '#5C3B1C', '#2F6FC0']) expect(head({ iris }).pupil).toBeNull();
  });
});

describe('garments a plain top cannot describe', () => {
  it('reads a robe with its sash, tail, open chest and hem', () => {
    const robe = readRobe(figure())!;
    expect(robe.top).toMatchObject({ kind: 'coat', closure: 'wrap', collar: 'stand', color: '#2B4A7A', sashColor: '#D8B040' });
    expect(robe.top.sashTail).toBeGreaterThan(0);
    expect(robe.hem).toBeCloseTo(330 / 410, 1);
    expect(robe.below && labToHex(robe.below)).toBe('#202022');
  });
  it('claims no robe without a sash', () => expect(readRobe(figure({ sash: false }))).toBeNull());
  it('reads sleeves and an armband from arms held out', () => {
    const arms = readSpreadArms(figure(), hexToLab('#2B4A7A'))!;
    expect(arms.sleeve).toBeGreaterThan(0.45);
    expect(arms.sleeve).toBeLessThan(0.75);
    // On the right of the picture is the character's left arm.
    expect(arms.armband).toEqual({ side: 'left', color: '#1A1A1C' });
  });
});

describe('marks of a drawn face', () => {
  it('claims nothing on a plain face', () => {
    expect(head()).toMatchObject({ closed: null, scar: null, earrings: null, sideburns: 0 });
  });
  it('finds a shut eye, a scar and gold earrings on the right side', () => {
    const marks = head({ shut: true, scar: true, gold: true });
    expect(marks.closed).toBe('left');
    expect(marks.scar?.side).toBe('left');
    expect(marks.earrings).toMatchObject({ side: 'left', count: 2, style: 'drop' });
  });
  it('takes only a neck about as wide as the face for a trained body', () => {
    const build = (neck: number) => buildFrom({ marks: head({ neck }) } as unknown as PhotoAnalysis);
    expect(build(0.3)).toBeUndefined();
    expect(build(0.62)!.muscularity).toBeGreaterThan(0.4);
  });
});

describe('match rules', () => {
  const analysis = analyzePhoto(drawFace({ background: 'clear', size: 512 })).analysis;
  const good: Measured = {
    hairOverlap: [0.5, 0.9], drawnFace: [0.6, 0.3], jaw: [0.1, 0.02],
    scores: { before: [], after: [{ view: 'face', overlap: 0.95, landmarks: 2, points: {}, colors: { skin: 2, hair: 3 } }, { view: 'body', overlap: 0.9, landmarks: 6, points: {}, colors: { hair: 40, jacket: 2 } }] },
  };
  const { appearance } = createDefaultCharacterConfig('male');

  it('passes a close match and judges each color where it shows best', () => {
    const rules = checkRules(analysis, good, appearance);
    expect(rules.length).toBeGreaterThan(8);
    expect(rules.filter((r) => !r.pass)).toEqual([]);
    expect(shortfall(rules)).toBe(0);
  });
  it('names every miss and grows with the distance', () => {
    const miss = (overlap: number) => checkRules(analysis, { ...good, hairOverlap: [0.2, overlap] }, appearance);
    expect(miss(0.7).filter((r) => !r.pass).map((r) => r.id)).toEqual(['hair.outline']);
    expect(shortfall(miss(0.5))).toBeGreaterThan(shortfall(miss(0.7)));
    expect(describeRules(miss(0.7)).join(' ')).toMatch(/Missed: Hair outline \(70%, needs at least 85%\).*not read from pictures/);
  });
  it('needs every detail that was read on the finished character', () => {
    const seen = structuredClone(analysis);
    seen.marks = { closed: 'left', scar: { side: 'left', color: '#7A2A20' }, pupil: null, frown: null, earrings: null, neck: null, sideburns: 0 };
    seen.outfit.design.top!.sashColor = '#D8B040';
    const failed = (a: typeof appearance) => checkRules(seen, good, a).filter((r) => !r.pass).map((r) => r.id);
    expect(failed(appearance)).toEqual(['detail.closed', 'detail.scar', 'detail.sash']);
    expect(failed({
      ...appearance, faceDesign: { ...neutralFace(), eyesClosed: 'left', marks: [{ kind: 'eyeScar', side: 'left', color: '#7A2A20' }] },
      outfitDesign: editOutfitDesign(undefined, { top: { kind: 'coat', sashColor: '#D8B040' } })!,
    })).toEqual([]);
  });
});
