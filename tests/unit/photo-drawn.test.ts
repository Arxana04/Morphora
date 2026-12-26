import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CharacterConfigSchema, createDefaultCharacterConfig, outfitDesignSchema, outfitPresets } from '@character-studio/shared-types';
import { fitFace, type Portrait } from '../../apps/creator/src/photo/align/portrait';
import { analyzePhoto } from '../../apps/creator/src/photo/analyze';
import { distance, hexToLab, toLab } from '../../apps/creator/src/photo/color';
import { endHair, hairGrid, looseTop, thinHair } from '../../apps/creator/src/photo/compare';
import { readDrawnLandmarks } from '../../apps/creator/src/photo/drawnFace';
import { headSizeFor, withCrown } from '../../apps/creator/src/photo/fit';
import { missing, type Rule } from '../../apps/creator/src/photo/rules';
import { shoulderWidth } from '../../apps/creator/src/photo/pictures';
import { frameFromLandmarks, openLegs, type FaceFrame } from '../../apps/creator/src/photo/regions';
import { drawFace, rgb } from '../fixtures/drawn-face';

type Shape = (x: number, y: number) => boolean;
const N = 300;
const oval = (cx: number, cy: number, a: number, b: number): Shape => (x, y) => ((x - cx) / a) ** 2 + ((y - cy) / b) ** 2 <= 1;
/** An invented face with very large, wide-set eyes, 110 apart, and the chin 100 below them. */
function bigEyes({ mouth = true, second = true } = {}) {
  const data = new Uint8ClampedArray(N * N * 4).fill(255);
  const paint = (hex: string, inside: Shape) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (inside(x, y)) data.set(rgb(hex), (y * N + x) * 4); };
  paint('#4A6058', () => true);
  paint('#3A62B8', oval(150, 120, 135, 110));
  paint('#F3CDB2', (x, y) => oval(150, 140, 105, 100)(x, y) && y > 85);
  for (const x of second ? [95, 205] : [95]) {
    paint('#1A1420', oval(x, 140, 30, 34));
    paint('#FFFFFF', oval(x, 142, 27, 29));
    paint('#C07A20', oval(x, 142, 16, 24));
    paint('#1A1420', oval(x, 142, 7, 11));
  }
  if (mouth) paint('#7A3A30', (x, y) => Math.abs(x - 150) < 24 && Math.abs(y - 200) < 2);
  return { data, width: N, height: N };
}

describe('faces the detector cannot read', () => {
  it('measures eyes, mouth and chin on the drawing', () => {
    const pixels = bigEyes(), points = readDrawnLandmarks(pixels, toLab(pixels))!;
    expect(points).toHaveLength(478);
    const { eyes: [left, right], x, unit } = frameFromLandmarks(points);
    expect(Math.abs(left!.x - 95)).toBeLessThan(5);
    expect(Math.abs(right!.x - 205)).toBeLessThan(5);
    expect(Math.abs(x - 150)).toBeLessThan(4);
    expect(Math.abs(unit - 100)).toBeLessThan(6);
    expect(Math.abs(points[13]!.y - 200)).toBeLessThan(4);
  });

  it('claims no face without a mouth or a second eye', () => {
    for (const pixels of [bigEyes({ mouth: false }), bigEyes({ second: false })]) expect(readDrawnLandmarks(pixels, toLab(pixels))).toBeUndefined();
  });
});

describe('the size of a drawn head', () => {
  it('makes eyes to chin take the wanted part of the eye height', () => {
    const head = new THREE.Object3D(), eyes = new THREE.Vector3(0, 0.08, 0.1), chin = new THREE.Vector3(0, -0.02, 0.1);
    head.position.y = 1.4;
    head.updateMatrixWorld(true);
    const size = headSizeFor(0.11, head, eyes, chin);
    head.scale.setScalar(size);
    head.updateMatrixWorld(true);
    const eye = head.localToWorld(eyes.clone()).y;
    expect((eye - head.localToWorld(chin.clone()).y) / eye).toBeCloseTo(0.11, 5);
    // A face larger than the figure allows is a misreading.
    expect(headSizeFor(5, head, eyes, chin)).toBe(1);
  });

  it('only adds a high crown to heads that are clearly large', () => {
    expect(withCrown(1.1, 2.2)).toBe(1.1);
    expect(withCrown(1.6, 1.4)).toBe(1.6);
    expect(withCrown(1.6, 2.2)).toBeGreaterThan(1.6);
  });

  it('keeps older saves valid at the usual size', () => {
    const config = createDefaultCharacterConfig('female', 'female_slim'), { headSize, ...older } = config.body.proportions;
    expect(headSize).toBe(1);
    const read = CharacterConfigSchema.parse({ ...config, body: { ...config.body, proportions: older } });
    expect(read.body.proportions.headSize).toBe(1);
    const sized = (value: number) => CharacterConfigSchema.safeParse({ ...config, body: { ...config.body, proportions: { ...older, headSize: value } } }).success;
    expect([sized(1.9), sized(2.4), sized(0.5)]).toEqual([true, false, false]);
  });

  it('finds the shoulders below the chin of a large head', () => {
    // A head as wide as a body from the front, on a body seen from its side.
    const mask = Uint8Array.from({ length: 100 * 200 }, (_, i) => { const y = Math.floor(i / 100), x = Math.abs((i % 100) - 50); return +(y >= 10 && y < 190 && x < (y < 65 ? 30 : 10)); });
    expect(shoulderWidth(mask, 100, 200)).toBeGreaterThan(0.3);
    expect(shoulderWidth(mask, 100, 200, 62)).toBeLessThan(0.15);
  });
});

describe('hair outlines', () => {
  const face = { x: 150, y: 150, unit: 60, roll: 0, turn: 0, eyes: [], width: 80, confidence: 1, method: 'face landmarks' } as FaceFrame;
  const grid = (inside: Shape, height = 300) => hairGrid(Uint8Array.from({ length: 300 * height }, (_, i) => +inside(i % 300, Math.floor(i / 300))), 300, height, face);
  const cap = oval(150, 120, 70, 60), spikes: Shape = (x, y) => y > 60 + 40 * Math.abs(((x / 24) % 1) - 0.5) * 2 && y < 150 && Math.abs(x - 150) < 80;

  it('counts loose strands, not closed hair', () => {
    expect(thinHair(grid(cap))).toBeLessThan(0.05);
    expect(thinHair(grid((x, y) => y > 60 && y < 220 && Math.abs(x - 150) < 80 && x % 24 < 9))).toBeGreaterThan(0.8);
    expect(thinHair(grid(() => false))).toBe(0);
  });

  it('sees one strand that stands up, but not spikes or a plain crown', () => {
    expect(looseTop(grid((x, y) => cap(x, y) || (Math.abs(x - 150) < 5 && y > 40 && y < 70)))).toBe(true);
    expect(looseTop(grid(cap))).toBe(false);
    expect(looseTop(grid(spikes))).toBe(false);
    // Cut off by the edge of the picture.
    expect(looseTop(grid((x, y) => cap(x, y) || (Math.abs(x - 150) < 5 && y < 70)))).toBe(false);
  });

  it('knows that hair ended above the edge of a portrait', () => {
    const row = 155, short = endHair(grid(cap, 230)), long = endHair(grid((x, y) => cap(x, y) || (Math.abs(x - 150) < 40 && y > 120), 230));
    const below = (g: Uint8Array) => g[row * 100 + 50];
    expect(below(short)).toBe(0);
    // Hair that runs out of the picture may go on.
    expect(below(long)).toBe(2);
  });
});

describe('dresses', () => {
  const figure = (options: Parameters<typeof drawFace>[0]) => analyzePhoto(drawFace({ fullBody: true, size: 600, top: '#2E4A7A', shoes: '#30241E', ...options })).analysis.outfit.design;
  const near = (hex: string | undefined, wanted: string, by = 9) => expect(distance(hexToLab(hex!), hexToLab(wanted)), `${hex} should look like ${wanted}`).toBeLessThan(by);

  it('reads one cloth to a wide hem as a top and skirt with a band and tights', () => {
    const { top, bottom } = figure({ dress: { band: '#D8D0B0', legs: '#F4F2F5' } });
    expect(bottom).toMatchObject({ kind: 'skirt', color: top!.color, sockHeight: 1 });
    expect(bottom!.length).toBeGreaterThan(0.2);
    near(bottom!.hemColor, '#D8D0B0');
    near(bottom!.sockColor, '#F4F2F5');
  });

  it('adds no band and no tights to a plain dress over bare legs', () => {
    const { bottom } = figure({ dress: { legs: '#E8B99A' } });
    expect(bottom!.kind).toBe('skirt');
    expect(bottom).not.toHaveProperty('hemColor');
    expect(bottom).not.toHaveProperty('sockColor');
  });

  it('keeps a top over trousers of the same color', () => {
    expect(figure({ bottom: '#2E4A7A' }).bottom!.kind).toBe('trousers');
  });

  it('accepts the band as an optional setting', () => {
    const skirt = { ...outfitPresets.bottom.skirt, hemColor: '#C09A38', hemWidth: 0.4 };
    expect(outfitDesignSchema.parse({ version: 1, bottom: skirt }).bottom).toMatchObject(skirt);
    expect(outfitDesignSchema.safeParse({ version: 1, bottom: { ...skirt, hemWidth: 2 } }).success).toBe(false);
  });
});

it('sees the gap between two legs as background', () => {
  // A torso on two legs, with the gap closed at the bottom by the shoes.
  const w = 80, h = 160, wide = () => Uint8Array.from({ length: w * h }, (_, i) => { const x = i % w, y = Math.floor(i / w); return +(y > 10 && y < 150 && Math.abs(x - 40) < 20); });
  const open = wide(), solid = wide();
  openLegs(open, w, h, (i) => Math.floor(i / w) > 90 && Math.abs((i % w) - 40) < 7);
  openLegs(solid, w, h, () => false);
  expect(open[120 * w + 40]).toBe(0);
  expect(open[120 * w + 25]).toBe(1);
  expect(solid).toEqual(wide());
});

it('leaves the face alone when its starting point cannot be seen', async () => {
  let calls = 0;
  // Seen from the second look on, which once mixed results of different lengths.
  const fit = await fitFace({} as Portrait, [{ key: 'jawWidth', start: 0.2 }], async () => (calls++ ? ({ portrait: {} as Portrait, scale: 1 }) : null), () => false);
  expect(fit).toBeNull();
  expect(calls).toBe(1);
});

it('does not let a result win by leaving rules unmeasured', () => {
  const rule = (id: string) => ({ id }) as Rule;
  expect(missing(null)).toBe(true);
  expect(missing([rule('hair')], [rule('hair'), rule('face.drawn')])).toBe(true);
  expect(missing([rule('hair'), rule('face.drawn')], [rule('hair')])).toBe(false);
  expect(missing([rule('hair')])).toBe(false);
});
