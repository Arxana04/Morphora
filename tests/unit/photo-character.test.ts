import {sheetEyes,traceLowerFace} from '../../apps/creator/src/photo/headSheet';
import { beforeEach, describe, expect, it } from 'vitest';
import { drawnDifference, drawnFrame, readDrawn } from '../../apps/creator/src/photo/align/drawn';
import { chinHints, depthEdge, inkEdge, jawDifference, readJaw } from '../../apps/creator/src/photo/align/jaw';
import { CharacterConfigSchema, hairDesignSchema } from '@character-studio/shared-types';
import { COMMANDS } from '../../apps/creator/src/agent/commands';
import { analyzePhoto, combine, type PhotoAnalysis } from '../../apps/creator/src/photo/analyze';
import { connectAppearance, faceDesignFrom, hairDesignFrom, hairPigment, patchFrom } from '../../apps/creator/src/photo/character';
import { distance, hexToLab, labToHex } from '../../apps/creator/src/photo/color';
import { faceDifference, hairError, hairGrid, overlap } from '../../apps/creator/src/photo/compare';
import { descend } from '../../apps/creator/src/photo/search';
import { applyCharacter, applyPortraitContour } from '../../apps/creator/src/photo/photoCharacter';
import { photoProblem, sizeProblem } from '../../apps/creator/src/photo/readPhoto';
import { faceScore } from '../../apps/creator/src/photo/regions';
import { toLab } from '../../apps/creator/src/photo/color';
import { closestGarment, describeMatch, readGarment } from '../../apps/creator/src/photo/wardrobe';
import { useCreatorStore } from '../../apps/creator/src/store/useCreatorStore';
import { drawFace, encodePng, rgb, type DrawnFace } from '../fixtures/drawn-face';

const analyze = (options: DrawnFace = {}) => analyzePhoto(drawFace(options)).analysis;
const near = (hex: string | null, expected: string, by = 6) => {
  expect(hex).toMatch(/^#[0-9A-F]{6}$/);
  expect(distance(hexToLab(hex!), hexToLab(expected)), `${hex} should look like ${expected}`).toBeLessThan(by);
};

describe('reading colors from a drawn character', () => {
  it.each(['#F6DDCF', '#E8B99A', '#C08A62', '#8A5A3C', '#5A3726'])('measures skin %s', (skin) => {
    near(analyze({ skin, hair: '#3A6FB0' }).skin.value, skin);
  });

  it.each(['#17141C', '#5A3524', '#E8C860', '#ECE8F0', '#3A62B8', '#E46A9A', '#3E8E5A'])('measures hair %s', (hair) => {
    const { hair: found } = analyze({ hair });
    near(found.base.value, hair);
    expect(found.base.confidence).toBeGreaterThan(0.4);
    expect(found.tip.value).toBeNull();
  });

  it('finds a second color at the tips when the hair model marks it', () => {
    const image = drawFace({ cut: 'long', hair: '#ECE8F0', tip: '#8A5AC0' });
    const tip = rgb('#8A5AC0');
    const hair = Uint8Array.from({ length: image.width * image.height }, (_, i) => (tip.every((c, k) => image.data[i * 4 + k] === c) ? 1 : 0));
    near(analyzePhoto(image, { hair }).analysis.hair.tip.value, '#8A5AC0', 10);
  });

  it.each(['#2F6FC0', '#3FA060', '#9C5A20'])('measures iris %s', (iris) => near(analyze({ iris }).iris.value, iris, 10));

  it('separates top and bottom, and reports nothing for legs outside the picture', () => {
    const { outfit } = analyze({ fullBody: true, size: 480, top: '#B03030', bottom: '#20304A' });
    near(outfit.design.top!.color, '#B03030');
    near(outfit.design.bottom!.color, '#20304A');
    near(outfit.design.shoes!.color, '#181818');
    expect(outfit.design.bottom!.kind).toBe('trousers');
    expect(outfit.measured).toContain('top.color');
    expect(outfit.measured).not.toContain('top.fit');
    const portrait = analyze();
    expect(portrait.outfit.design.bottom).toBeUndefined();
    expect(portrait.notes.join(' ')).toMatch(/legs are not visible/);
  });

  it('tells long sleeves from short ones', () => {
    const long = analyze({ fullBody: true, size: 480 }).outfit.design.top!.sleeve;
    const short = analyze({ fullBody: true, size: 480, sleeves: 'short' }).outfit.design.top!.sleeve;
    expect(long).toBeGreaterThan(0.8);
    expect(short).toBeLessThan(0.5);
  });
});

describe('reading hair shape', () => {
  it('orders short, long and spiky silhouettes', () => {
    const short = analyze({ cut: 'short' }).hair.shape.value, long = analyze({ cut: 'long' }).hair.shape.value, spiky = analyze({ cut: 'spiky' }).hair.shape.value;
    expect(Math.max(...long.drop)).toBeGreaterThan(2.5);
    expect(Math.max(...short.drop)).toBeLessThan(1);
    expect(spiky.jagged).toBeGreaterThan(3 * short.jagged);
    expect(hairDesignFrom(analyze({ cut: 'spiky' })).style).toBe('tousled');
    expect(['long', 'hime']).toContain(hairDesignFrom(analyze({ cut: 'long' })).style);
    expect(hairDesignFrom(analyze({ cut: 'long' })).backLength).toBeGreaterThan(30);
    expect(hairDesignFrom(analyze({ cut: 'short' })).sideLength).toBeLessThan(12);
  });

  it('says so when there is no hair', () => {
    const analysis = analyze({ cut: 'bald' });
    expect(analysis.hair.found).toBe(false);
    expect(analysis.hair.base.confidence).toBe(0);
    expect(analysis.notes.join(' ')).toMatch(/No hair/);
    expect(hairDesignSchema.safeParse(hairDesignFrom(analysis)).success).toBe(true);
  });

  it('does not take a dark shirt for dark hair', () => {
    const { hair } = analyze({ hair: '#15131A', top: '#17151C', cut: 'long' });
    expect(Math.max(...hair.shape.value.drop)).toBeLessThan(4.2);
  });
});

describe('difficult pictures', () => {
  it('respects transparency and ignores the colors hidden under it', () => {
    // White hair, near-black clothes and visible hands, as in a typical character cutout.
    const analysis = analyze({ background: 'clear', fullBody: true, size: 640, cut: 'spiky', hair: '#ECE8F0', skin: '#E5C0B2', iris: '#4FA0D0', top: '#100F18', bottom: '#100E17' });
    expect(analysis.outline.method).toBe('transparency');
    near(analysis.hair.base.value, '#ECE8F0');
    near(analysis.skin.value, '#E5C0B2');
    near(analysis.iris.value, '#4FA0D0', 14);
    near(analysis.outfit.design.top!.color, '#100F18');
    near(analysis.outfit.design.bottom!.color, '#100E17');
    expect(analysis.face.tiltDegrees).toBe(0);
  });

  it('erodes ragged colored edges before sampling', () => {
    const image = drawFace({ background: 'clear', hair: '#ECE8F0', cut: 'spiky' });
    const { width: w, data } = image;
    const solid = Uint8Array.from({ length: data.length / 4 }, (_, i) => data[i * 4 + 3]!);
    for (let i = w; i < solid.length - w; i++) if (solid[i] && (!solid[i - 1] || !solid[i + 1] || !solid[i - w] || !solid[i + w])) data.set([0, 255, 40, 200], i * 4);
    near(analyzePhoto(image).analysis.hair.base.value, '#ECE8F0');
  });

  it('works on a busy background with lower confidence', () => {
    const plain = analyze(), busy = analyze({ background: 'busy' });
    expect(busy.outline.confidence).toBeLessThan(plain.outline.confidence);
    expect(busy.hair.base.confidence).toBeLessThan(plain.hair.base.confidence);
    near(busy.skin.value, '#E8B99A');
    expect(busy.notes.join(' ')).toMatch(/busy/);
  });

  it('reads tiny drawings and is deterministic', () => {
    near(analyze({ size: 72 }).skin.value, '#E8B99A', 10);
    expect(analyze()).toEqual(analyze());
  });

  it('explains when there is no character', () => {
    const image = drawFace();
    for (let i = 0; i < image.data.length; i += 4) image.data.set([120, 150, 180, 255], i);
    expect(() => analyzePhoto(image)).toThrow(/No character|No face/);
    for (let i = 3; i < image.data.length; i += 4) image.data[i] = 0;
    expect(() => analyzePhoto(image)).toThrow(/No character/);
  });

  it('refuses unusable files with a reason', () => {
    const png = encodePng(drawFace({ size: 64 }));
    expect(photoProblem(png.subarray(0, 32), png.length)).toBeNull();
    expect(photoProblem(new Uint8Array(), 0)).toMatch(/empty/);
    expect(photoProblem(new TextEncoder().encode('GIF89a, not supported here......'), 900)).toMatch(/not a PNG/);
    expect(photoProblem(png.subarray(0, 32), 16 * 1024 * 1024)).toMatch(/15 MB/);
    const huge = Buffer.from(png.subarray(0, 32));
    huge.writeUInt32BE(60_000, 16);
    huge.writeUInt32BE(60_000, 20);
    expect(photoProblem(huge, 900)).toMatch(/too large/);
    expect(sizeProblem(20, 900)).toMatch(/only 20 × 900/);
    expect(sizeProblem(1200, 1600)).toBeNull();
  });

  it('rejects a face the model imagines on something that is not skin', () => {
    const image = drawFace({ skin: '#7FA0D0' });
    const points = Array.from({ length: 478 }, () => ({ x: 160, y: 150 }));
    expect(faceScore(points, image, toLab(image))).toBe(0);
  });
});

describe('skirts', () => {
  it('reads a pale skirt over tights, which has almost the color of skin', () => {
    const { outfit } = analyze({ fullBody: true, size: 600, top: '#984433', skirt: { color: '#EEE3CA', tights: '#3D393A' }, shoes: '#64422D' });
    expect(outfit.design.bottom).toMatchObject({ kind: 'skirt', sockHeight: 1 });
    near(outfit.design.bottom!.color, '#EEE3CA');
    near(outfit.design.bottom!.sockColor!, '#3D393A', 10);
    expect(outfit.measured).toEqual(expect.arrayContaining(['bottom.kind', 'bottom.flare', 'bottom.sockColor']));
  });

  it('keeps trousers as trousers', () => {
    const { bottom } = analyze({ fullBody: true, size: 600 }).outfit.design;
    expect(bottom!.kind).toBe('trousers');
    expect(bottom).not.toHaveProperty('sockHeight');
  });
});

describe('details of the clothing and hair', () => {
  const figure: DrawnFace = { fullBody: true, tPose: true, size: 600, top: '#1A1826', bottom: '#1A1826', shoes: '#A03038', trim: { collar: '#C42F36', buttons: '#C09A38' }, hair: '#E59490', undercut: '#241B18' };

  it('reads collar, cuffs, side buttons and shaved sides', () => {
    const { outfit, hair } = analyze(figure);
    near(outfit.design.top!.collarColor!, '#C42F36');
    near(outfit.design.top!.cuffColor!, '#C42F36');
    near(outfit.design.top!.buttonColor!, '#C09A38', 12);
    expect(outfit.design.top!.closure).toBe('side');
    expect(outfit.measured).toEqual(expect.arrayContaining(['top.collarColor', 'top.cuffColor', 'top.closure']));
    near(hair.base.value, '#E59490');
    near(hair.undercut.value, '#241B18', 12);
  });

  it('invents none of it on plain clothes', () => {
    const { outfit, hair } = analyze({ ...figure, trim: undefined, undercut: undefined });
    expect(outfit.design.top).not.toHaveProperty('collarColor');
    expect(outfit.design.top).not.toHaveProperty('cuffColor');
    expect(outfit.design.top!.closure).toBe('hidden');
    expect(hair.undercut.value).toBeNull();
  });

  it('takes the head from a close-up and the clothing from the full figure', () => {
    const both = combine(analyze(figure), analyze({ hair: '#3A62B8', skin: '#8A5A3C', iris: '#3FA060' }));
    near(both.hair.base.value, '#3A62B8');
    near(both.skin.value, '#8A5A3C');
    near(both.outfit.design.top!.color, '#1A1826');
    expect(both.notes.join(' ')).not.toMatch(/legs are not visible/);
  });
});

describe('comparing and refining', () => {
  const view = (options: DrawnFace) => {
    const { analysis, regions: r } = analyzePhoto(drawFace(options));
    return { grid: hairGrid(r.hair.mask, r.width, r.height, r.face), shape: analysis.hair.shape.value, frontal: true, regions: r };
  };

  it('scores the same haircut alike at any size and another one worse', () => {
    const goal = view({ cut: 'spiky', size: 400 });
    expect(overlap(goal.grid, goal.grid)).toBe(1);
    expect(hairError(goal, goal)).toBe(0);
    const smaller = hairError(goal, view({ cut: 'spiky', size: 250 }));
    expect(smaller).toBeLessThan(0.3);
    expect(hairError(goal, view({ cut: 'long', size: 400 }))).toBeGreaterThan(smaller * 2);
  });

  it('counts hair over eyes that are free in the picture', () => {
    const goal = view({ size: 400 });
    const covered = { ...goal, grid: goal.grid.map((v, i) => (Math.floor(i / 100) >= 51 && Math.floor(i / 100) <= 56 && v !== 2 ? 1 : v)) };
    expect(hairError(goal, covered)).toBeGreaterThan(1);
  });

  it('only compares what both sides show', () => {
    expect(faceDifference({ jawWidth: 0.7, browAngle: null }, { jawWidth: 0.61, browAngle: 0.2 })).toEqual({ jawWidth: expect.closeTo(1, 5) });
  });

  it('never ends worse than it started and stops when told', async () => {
    const knobs = ['a', 'b'].map((key) => ({ key, min: -5, max: 5, step: 1, finest: 0.05 }));
    const bowl = ({ a, b }: { a: number; b: number }) => (a - 2.3) ** 2 + (b + 1.1) ** 2 + 0.3 * Math.abs(a + b);
    const found = await descend({ a: 0, b: 0 }, knobs, bowl, { stop: () => false });
    expect(found.after).toBeLessThan(0.4);
    expect(found.after).toBeLessThanOrEqual(found.before);
    let calls = 0;
    const cut = await descend({ a: 0, b: 0 }, knobs, (v) => { calls++; return bowl(v); }, { stop: () => calls > 4 });
    expect(calls).toBeLessThan(8);
    expect(cut.after).toBeLessThanOrEqual(cut.before);
  });
});

describe('from measurements to a character', () => {
  const withFace = (turned: number): PhotoAnalysis => {
    const analysis = analyze();
    analysis.face.turned = turned;
    analysis.ratios.value = { jawWidth: 0.65, chinLength: 0.34, cheekWidth: 1.38, eyeSize: 0.6, eyeSpacing: 0.245, eyeTilt: 0.15, noseLength: 0.465, noseWidth: 0.256, mouthWidth: 0.24, lipFullness: 0.183, browHeight: 0.24 };
    analysis.look.value = 'anime';
    return analysis;
  };

  it('keeps the authored face at zero and clamps the rest', () => {
    const face = faceDesignFrom(withFace(0), 'male');
    expect(face).toMatchObject({ version: 1, chinLength: 0, noseWidth: 0, eyeSize: 1, browAngle: 0 });
    expect(face.jawWidth).toBeLessThan(-0.5);
    expect(face.irisColor).toMatch(/^#/);
  });

  it('trusts a turned face less, and pixels alone not at all', () => {
    expect(Math.abs(faceDesignFrom(withFace(0.6), 'male').jawWidth)).toBeLessThan(0.3);
    const plain = faceDesignFrom(analyze(), 'female');
    expect(plain.jawWidth).toBe(0);
  });

  it('never describes who the person is', () => {
    expect(JSON.stringify([analyze(), patchFrom(analyze(), 'male')])).not.toMatch(/gender|ethnic|race|\bage\b|male/i);
  });

  it('stores a darker hair pigment by as much as the shader brightens it', () => {
    expect(hairPigment('#000000')).toBe('#000000');
    expect(hexToLab(hairPigment('#ECE8F0', 1.75))[0]).toBeLessThan(hexToLab('#ECE8F0')[0] - 10);
    // Painted shading keeps the color nearly as it is.
    const drop = hexToLab('#ECE8F0')[0] - hexToLab(hairPigment('#ECE8F0'))[0];
    expect(drop).toBeGreaterThan(0);
    expect(drop).toBeLessThan(4);
    expect(labToHex(hexToLab('#3A62B8'))).toBe('#3A62B8');
  });

  it('updates only the selected native design', () => {
    const patch = patchFrom(analyze(), 'male');
    const { appearance, applied } = connectAppearance({ skinTone: '#FFFFFF' }, patch,
      new Set(['skinTone', 'look', 'faceDesign', 'outfitDesign']));
    expect(applied).toEqual(['Hair']);
    expect(appearance).toEqual({ skinTone: '#FFFFFF', hairDesign: expect.any(Object) });
  });

  it('applies fields the schema has and names the ones it lacks', () => {
    const { appearance, applied, unavailable } = connectAppearance({ skinTone: '#FFFFFF', alexEyes: 'composed' }, patchFrom(analyze(), 'male'));
    expect(appearance.alexEyes).toBe('composed');
    expect(appearance.hairDesign).toBeDefined();
    expect(applied).toEqual(expect.arrayContaining(['Skin tone', 'Hair']));
    expect(applied.length + unavailable.filter((name) => !name.includes(':')).length).toBe(5);
    expect(CharacterConfigSchema.shape.appearance.parse(appearance)).toEqual(appearance);
  });

  it('drops only the settings an older build does not know', () => {
    const patch = { ...patchFrom(analyze(), 'male') };
    patch.hairDesign = { ...patch.hairDesign, undercutColor: '#201A1A', futureSetting: 3 } as typeof patch.hairDesign;
    const { appearance, unavailable } = connectAppearance({ skinTone: '#FFFFFF' }, patch);
    expect(appearance.hairDesign!.baseColor).toBe(patch.hairDesign.baseColor);
    expect(appearance.hairDesign).not.toHaveProperty('futureSetting');
    expect(unavailable).toContain('Hair: future setting');
  });

  it('picks clothing by color and length and says what is missing', () => {
    const cloth = (id: string, colors: string[], w = 40, h = 40) => {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let y = 4; y < h - 4; y++) for (let x = 4; x < w - 4; x++) data.set([...rgb(colors[Math.floor((x / w) * colors.length)]!), 255], (y * w + x) * 4);
      return readGarment({ width: w, height: h, data }, { id, version: '1', name: id }, w === h ? 'top' : 'bottom');
    };
    const shelf = [cloth('white tee', ['#F4F4F4']), cloth('black hoodie', ['#17161B']), cloth('black jacket with white shirt', ['#17161B', '#F4F4F4', '#17161B'])];
    const match = closestGarment({ colors: [{ color: hexToLab('#100F18'), share: 1 }], long: true, collar: 'high' }, shelf)!;
    expect(match).toMatchObject({ id: 'black hoodie', color: 'close' });
    expect(describeMatch(match)).toMatch(/close color, no high collar/);
    expect(closestGarment({ colors: [] }, shelf)).toBeNull();
    expect(cloth('trousers', ['#222222'], 20, 60).long).toBe(true);
  });
});

describe('applying to the studio', () => {
  const initial = useCreatorStore.getState();
  beforeEach(() => {
    localStorage.clear();
    useCreatorStore.setState(initial, true);
    useCreatorStore.getState().createNewCharacter('male');
    useCreatorStore.setState({ hasEnteredStudio: true, isLoadingCharacter: false });
  });

  it.each(['male', 'female'] as const)('is one undo step on the %s body', async (body) => {
    const before = structuredClone(useCreatorStore.getState().config);
    const patch = patchFrom(analyze({ hair: '#3A62B8' }), body);
    await applyCharacter({ body, patch, clothing: { shoes: null } });
    const { config, undoStack } = useCreatorStore.getState();
    expect(undoStack).toHaveLength(1);
    expect(config.gender).toBe(body);
    expect(config.appearance.skinTone).toBe(patch.skinTone);
    expect(config.appearance.hairDesign).toEqual(patch.hairDesign);
    expect(CharacterConfigSchema.safeParse(config).success).toBe(true);
    useCreatorStore.getState().undo();
    expect(useCreatorStore.getState().config).toEqual(before);
  });

  it('checks agent arguments before touching anything', async () => {
    await expect(COMMANDS.character_from_image!({})).rejects.toThrow(/No reference photo/);
    await expect(COMMANDS.character_from_image!({ body: 'robot' })).rejects.toThrow(/male/);
    await expect(COMMANDS.character_from_image!({ apply: 'yes' })).rejects.toThrow(/apply/);
    await expect(COMMANDS.character_from_image!({ fitSeconds: 600 })).rejects.toThrow(/fitSeconds/);
    await expect(COMMANDS.character_from_image!({ blobId: '../x' })).rejects.toThrow(/Invalid upload/);
    expect(useCreatorStore.getState().undoStack).toHaveLength(0);
  });
});

describe('drawn faces', () => {
  const skin = hexToLab('#FACBA9'), W = 300, H = 300;
  /** A face with a V-shaped jaw, 100 pixels wide, on a neck of the same color. */
  const face = (chin: number, eye: { w: number; h: number; iris: number }, { lines = true, shadow = false, collar = 999 } = {}) => {
    const data = new Uint8ClampedArray(W * H * 4);
    const put = (x: number, y: number, [r, g, b]: number[]) => data.set([r!, g!, b!, 255], 4 * (y * W + x));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = Math.abs(x - 150), v = y - 120, half = v < 45 ? 50 : 50 * (1 - (v - 45) / (chin - 45)) + 6;
      const line = lines && (v > -60 && v <= chin && Math.abs(u - half) < 1.5 || Math.abs(v - chin) < 1.5 && u < 8);
      const inside = v > -60 && v < chin && u < half, neck = v > 30 && u < 36;
      const e = Math.hypot((u - 24) / eye.w, v / eye.h), i = Math.hypot(u - 24, v) / eye.iris;
      put(x, y, v > collar && u < 60 ? [122, 36, 48] : shadow && neck && !inside && v > 40 ? [226, 176, 142] : line ? [30, 20, 20] : inside && i < 1 && e < 1 ? [60, 35, 28] : inside && e < 1 ? [245, 245, 250] : inside || neck ? [250, 203, 169] : [255, 255, 255]);
    }
    const points = Array.from({ length: 478 }, () => ({ x: 150, y: 120, z: 0 }));
    for (const [k, x, y] of [[33, 112, 120], [133, 138, 120], [362, 162, 120], [263, 188, 120], [152, 150, 120 + 0.95 * chin], [234, 92, 130], [454, 208, 130], [1, 150, 150]] as const) points[k] = { x, y, z: 0 };
    return { image: { data, width: W, height: H }, points };
  };
  const round = { w: 14, h: 10, iris: 5 }, dark = { w: 14, h: 6, iris: 9 };

  it('finds cheeks and chin at the drawn line, not where the detector puts them', () => {
    const { image, points } = face(88, round), jaw = readJaw(image, points, inkEdge(image, skin))!;
    expect(jaw.frame.unit).toBeGreaterThan(90);
    expect(jaw.frame.unit).toBeLessThan(102);
    expect(jaw.chin * jaw.frame.unit).toBeCloseTo(86, -0.7);
    const widths = jaw.widths.filter((w) => w !== null);
    expect(widths.length).toBeGreaterThan(3);
    expect(widths).toEqual([...widths].sort((a, b) => b - a));
    const long = face(100, round), other = readJaw(long.image, long.points, inkEdge(long.image, skin))!;
    expect(jawDifference(jaw, jaw)).toBe(0);
    expect(jawDifference(jaw, other)!).toBeGreaterThan(0.05);
  });

  it('ends a chin without a line at its shadow, and does not take the neck for a jaw', () => {
    const read = (options: Parameters<typeof face>[2]) => {
      const { image, points } = face(88, round, options);
      return readJaw(image, points, inkEdge(image, skin), chinHints(image, skin));
    };
    const jaw = read({ lines: false, shadow: true, collar: 100 })!;
    expect(jaw.chin * jaw.frame.unit).toBeCloseTo(88, -0.7);
    const widths = jaw.widths.filter((w) => w !== null);
    for (const [i, w] of widths.entries()) if (i > 2) expect(w).toBeLessThan(widths[i - 1]!);
    // Nothing tells the chin from the neck above a collar. That is no reading at all.
    expect(read({ lines: false, collar: 100 })).toBeNull();
    // A line still counts, right above a collar too.
    const lined = read({ collar: 91 })!;
    expect(lined.chin * lined.frame.unit).toBeCloseTo(86, -0.7);
  });

  it('ends the chin of a model where the depth drops to the neck', () => {
    const { points } = face(88, round);
    const depth = Uint8Array.from({ length: W * H }, (_, k) => {
      const u = Math.abs((k % W) - 150), v = Math.floor(k / W) - 120, half = v < 45 ? 50 : 50 * (1 - (v - 45) / 43) + 6;
      return v > -60 && v < 88 && u < half ? 180 : v > 30 && u < 36 ? 120 : 0;
    });
    const jaw = readJaw({ width: W, height: H }, points, depthEdge(depth))!;
    expect(jaw.chin * jaw.frame.unit).toBeCloseTo(88, -0.7);
    expect(jaw.frame.unit).toBeCloseTo(100, -1);
  });

  it('tells a small iris in a white eye from a large dark one, and leaves out what hair covers', () => {
    const read = (eye: typeof round, covered?: (x: number, y: number) => boolean) => {
      const { image, points } = face(88, eye);
      return readDrawn(image, drawnFrame(points), { skin, iris: hexToLab('#3C231C') }, covered);
    };
    const goal = read(round), near = read({ w: 14, h: 9, iris: 6 }), far = read(dark);
    expect(drawnDifference(goal, read(round))).toBe(0);
    expect(drawnDifference(goal, near)).toBeLessThan(drawnDifference(goal, far));
    const hidden = read(dark, (_, y) => y < 135);
    expect(drawnDifference(goal, hidden)).toBeLessThan(0.3 * drawnDifference(goal, far));
  });
});

it('reads paired narrow eyes from a sheet without applying a one-eye guess',()=>{
  const data=new Uint8ClampedArray(200*200*4);
  const box={x:0,y:0,width:200,height:200};
  const image={...box,data};
  const draw=(cx:number)=>{
    for(let x=-14;x<=14;x++){
      for(let y=100;y<108;y++){
        const value=Math.abs(x)<=3&&y<105?20:240;
        data.set([value,value,value,255],4*(200*y+cx+x));
      }
    }
  };
  for(let i=0;i<data.length;i+=4)data.set([242,184,145,255],i);
  draw(70);
  expect(sheetEyes(image,box)).toBeUndefined();
  draw(130);
  const measured=sheetEyes(image,box);
  expect(measured?.irisSize).toBeLessThan(0);
  expect(measured?.eyeOpen).toBeLessThan(0);
  const face=faceDesignFrom({...analyze(),sheetEyes:measured},'male');
  expect(face.irisColor).toBe('#14110F');
  expect(face.irisSize).toBe(measured?.irisSize);
  const withLandmarks=analyze();
  withLandmarks.ratios.value={jawWidth:.7,chinLength:.34,cheekWidth:1.38,eyeSize:.4,eyeSpacing:.245,
    eyeTilt:.15,noseLength:.465,noseWidth:.256,mouthWidth:.24,lipFullness:.183,browHeight:.24};
  applyPortraitContour(withLandmarks,image,box);
  expect(faceDesignFrom(withLandmarks,'male')).toMatchObject({
    eyeStyle:'angular_portrait',irisSize:measured?.irisSize,eyeOpen:measured?.eyeOpen
  });
});

describe('portrait jaw and mouth measurements',()=>{
  function fixture(jaw:number,half:number,rise:number,scale=1,base=6,shoulder=0){
    const size=200*scale,data=new Uint8ClampedArray(size*size*4);
    for(let i=0;i<data.length;i+=4)data.set([234,178,144,255],i);
    const ink=(x:number,y:number)=>{
      for(let j=0;j<scale;j++)for(let i=0;i<scale;i++)
        data.set([44,25,18,255],4*((y*scale+j)*size+x*scale+i));
    };
    for(const sign of [-1,1]){
      for(let dy=20;dy<80;dy++){
        const radius=dy<=52?56+(jaw-56)*(dy-24)/28:jaw+(16-jaw)*(dy-52)/20;
        ink(100+sign*Math.round(radius),70+dy);
      }
      for(let x=0;x<=base;x++)ink(100+sign*x,150);
      for(let x=base;x<base+shoulder;x++)ink(100+sign*x,149);
      if(half)for(let x=0;x<=half;x++)ink(100+sign*x,120-Math.round(rise*(x/half)**2));
    }
    const analysis=analyze();
    analysis.ratios.value={ jawWidth:.7, chinLength:.34, cheekWidth:1.38, eyeSize:.4, eyeSpacing:.245,
      eyeTilt:.15, noseLength:.465, noseWidth:.256, mouthWidth:.24, lipFullness:.183, browHeight:.24 };
    const before=faceDesignFrom(analysis,'male');
    applyPortraitContour(analysis,{width:size,height:size,data},{x:0,y:0,width:size,height:size},{
      x:100*scale,y:70*scale,width:112*scale,unit:80*scale,turn:0,roll:0,method:'face landmarks',confidence:.9,
      eyes:[{x:70*scale,y:70*scale},{x:130*scale,y:70*scale}]
    });
    const after=faceDesignFrom(analysis,'male');
    expect(after.chinFlatness).toBeDefined();
    expect(after.eyeSize).toEqual(before.eyeSize);
    expect(after.irisColor).toEqual(before.irisColor);
    return traceLowerFace({width:size,height:size,data},{width:size,height:size,x:0,y:0},100*scale,70*scale,60*scale);
  }
  it.each([1,2])('excludes sloping sides above the chin base at %ix',scale=>{
    const plain=fixture(40,12,0,scale,6)!;
    const sloped=fixture(40,12,0,scale,6,4)!;
    expect(sloped.flatness).toBeDefined();
    expect(sloped.flatness).toEqual(plain.flatness);
  });
  it('separates a flat chin base from jaw width and mouth shape',()=>{
    const pointed=fixture(40,12,0,1,2)!,flat=fixture(40,12,0,1,10)!;
    expect(flat.flatness).toBeGreaterThan(.8);
    expect(pointed.flatness).toBeLessThan(0);
    expect(flat.jaw).toEqual(pointed.jaw);
    expect(flat.chin).toEqual(pointed.chin);
    expect(flat.mouth).toEqual(pointed.mouth);
  });
  it.each([1,2])('follows the silhouette and lip corners at %ix',scale=>{
    const narrow=fixture(36,10,-2,scale)!,wide=fixture(46,19,3,scale)!;
    expect(wide.jaw).toBeGreaterThan(narrow.jaw);
    expect(wide.mouth!.width).toBeGreaterThan(narrow.mouth!.width);
    expect(wide.mouth!.curve).toBeGreaterThan(0);
    expect(narrow.mouth!.curve).toBeLessThan(0);
    expect(wide.mouth!.height).toBeCloseTo(.375,2);
    expect(fixture(40,0,0,scale)?.mouth).toBeUndefined();
  });
});
