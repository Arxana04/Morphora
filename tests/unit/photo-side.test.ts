// A picture from the side: which way it faces, what hair hides, and the depth it gives to a real body.
import { describe, expect, it } from 'vitest';
import { fitBody, type View } from '../../apps/creator/src/photo/align/body';
import { bodyKnobs } from '../../apps/creator/src/photo/align/knobs';
import { project } from '../../apps/creator/src/photo/align/lens';
import { improvesOutline, observeProfile, profileOf, readDrawing } from '../../apps/creator/src/photo/align/outline';
import { HAIR, SKIN, showsFace, type BackReading } from '../../apps/creator/src/photo/back';
import { facing, readProfile, readTail } from '../../apps/creator/src/photo/profile';
import { clipPlanes } from '../../apps/creator/src/photo/stage';
import { board, scoreView } from '../../apps/creator/src/photo/score';
import { bare, known, load, random, sheets, torsoDepth } from '../bench/known-shape';

const W = 400, H = 700, FLOOR = 660, EYE = 100, UNIT = 34;
/** A figure of boxes that looks to the right, with hair down to `hair`. */
function profile({ left = false, hair = 150, bald = false, tail = 0, loose = false } = {}): BackReading {
  const mask = new Uint8Array(W * H), labels = new Uint8Array(W * H);
  const box = (x0: number, x1: number, y0: number, y1: number, label = 0) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = y * W + (left ? W - 1 - x : x);
      mask[i] = 1;
      if (label) labels[i] = label;
    }
  };
  box(170, 230, 150, 420);
  box(180, 225, 420, FLOOR);
  box(180, 250, FLOOR - 20, FLOOR);
  box(170, 240, 60, 150, SKIN);
  if (!bald) box(150, 200, 40, hair, HAIR);
  // A tail leaves the back of the head and hangs clear of the neck. Loose hair lies against the back.
  if (tail) { box(110, 150, 50, 75, HAIR); box(110, 132, 50, 75 + tail, HAIR); }
  if (loose) box(140, 172, 60, 330, HAIR);
  return { width: W, height: H, lab: new Float32Array(W * H * 3), mask, labels, undercut: null, hairline: null, nape: null, face: { method: 'face landmarks', x: left ? 210 : 190, y: EYE, unit: UNIT, roll: 0, turn: 0, eyes: [], width: 48, confidence: 1 } };
}

describe('reading a side picture', () => {
  it('knows which way the figure looks, and does not guess without hair', () => {
    expect(facing(profile())).toBe(1);
    expect(facing(profile({ left: true }))).toBe(-1);
    expect(facing(profile({ bald: true }))).toBeNull();
    expect(readProfile(profile({ bald: true }))).toBeNull();
  });
  it('finds a tail that hangs clear of the neck, whichever way the figure looks', () => {
    for (const left of [false, true]) {
      const tail = readTail(readProfile(profile({ tail: 200, left }))!)!;
      expect(tail.tie).toBeCloseTo((EYE - 75) / UNIT, 1);
      expect(tail.length).toBeCloseTo(200 / UNIT, 0);
    }
  });
  it('takes neither loose hair nor a short tuft for a tail', () => {
    expect(readTail(readProfile(profile())!)).toBeNull();
    expect(readTail(readProfile(profile({ loose: true }))!)).toBeNull();
    expect(readTail(readProfile(profile({ tail: 12 }))!)).toBeNull();
  });
  it('turns every figure to the right', () => {
    const right = readProfile(profile())!, left = readProfile(profile({ left: true }))!;
    expect(left.mask).toEqual(right.mask);
    expect(left.labels).toEqual(right.labels);
    // The toes are in front.
    const [[heel, toe]] = right.drawing.cuts(0.01) as [[number, number]];
    expect(toe).toBeGreaterThan(-heel);
  });
  it('does not take long hair for the back', () => {
    /** Edges in pixels of the picture: long hair moves what counts as the middle of the figure. */
    const at = (hair: number) => {
      const { drawing } = readProfile(profile({ hair }))!, { x, unit } = drawing.pixels, row = observeProfile(drawing, 0.008, 0.9).rows[Math.round(0.7 / 0.008)]!;
      return { front: x + row.front * unit, rear: x + row.rear * unit };
    };
    expect(at(150).rear).toBeCloseTo(170);
    expect(at(400).rear).toBeNaN();
    expect(at(400).front).toBeCloseTo(230);
    expect(at(150).front).toBeCloseTo(230);
  });
  it('scores the outline, but no hands or feet', () => {
    const { drawing, ...sample } = readProfile(profile())!, { x, y, unit } = drawing.pixels;
    const grid = board('body', sample, (u, v) => [x + u * unit, y - v * unit]);
    const score = scoreView({ view: 'bodySide', board: grid, cells: {}, head: drawing.head }, grid);
    expect(score).toMatchObject({ overlap: 1, landmarks: null, points: {} });
  });
});

describe('when an outline counts as better', () => {
  const score = (full: number, ...bands: number[]) => ({ full, bands });
  it('lets a thin region give back less than the figure gains', () => {
    expect(improvesOutline(score(0.913, 0.92, 0.88, 0.94, 0.965), score(0.968, 0.97, 0.97, 0.97, 0.958))).toBe(true);
    expect(improvesOutline(score(0.95, 0.95, 0.965), score(0.952, 0.97, 0.955))).toBe(false);
  });
  it('never gives up a region that agreed', () => {
    expect(improvesOutline(score(0.8, 0.7, 0.93), score(0.9, 0.92, 0.88))).toBe(false);
    expect(improvesOutline(score(0.9, 0.9), score(0.9, 0.9))).toBe(false);
  });
});

describe('depth of a real body', () => {
  const rebuild = async (i: number, use: 'side' | 'slanted' | null) => {
    const { start, truth } = known(i), height = start.body.height, model = await load(truth), trial = await load(start), pictures = sheets(model, height, random(1000 + i));
    const { knobs, depth, apply, shapeOf } = bodyKnobs(trial.assembler, start, trial.instance.capabilities.supportedMorphs);
    const put = (values: Record<string, number>) => { trial.figure.pose(null); apply(values); };
    const fit = await fitBody([{ drawing: pictures.front, back: false }, { drawing: pictures.back, back: true }], {
      knobs, depth, rest: trial.figure.stance(),
      build(values, stance, lens, back): View { put(values); trial.figure.pose(stance); return trial.figure.view(project(lens, height / 2, back)); },
      buildSide(values, stance, yaw): View { put(values); trial.figure.poseSide(stance); return trial.figure.view(project({ inverse: 0, pitch: 0, yaw }, height / 2)); },
    }, { side: use && pictures[use] });
    const wanted = torsoDepth(await load(bare(truth)), height), got = torsoDepth(await load(bare({ ...start, body: { ...start.body, ...shapeOf(fit.values) } })), height);
    return { fit, off: wanted.reduce((s, v, k) => s + Math.abs(v - got[k]!), 0) / wanted.length };
  };
  it.each([4, 9])('is closer with a side picture and holds the other views, character %s', async (i) => {
    const [plain, deep] = [await rebuild(i, null), await rebuild(i, 'side')];
    expect(plain.fit.side).toBeNull();
    expect(deep.fit.side!.used).toBe(true);
    expect(deep.off).toBeLessThan(2.5);
    expect(deep.off).toBeLessThan(plain.off);
    deep.fit.views.forEach((v, k) => expect(v.outline.after.full).toBeGreaterThanOrEqual(plain.fit.views[k]!.outline.after.full - 0.003));
  }, 60_000);
  it('refuses a three-quarter view, which would make the chest too deep', async () => {
    const [plain, slanted] = [await rebuild(4, null), await rebuild(4, 'slanted')];
    expect(slanted.fit.side).toMatchObject({ slanted: true, used: false });
    expect(slanted.fit.values).toEqual(plain.fit.values);
  }, 60_000);
  it('measures the same edges as it draws', async () => {
    const { start } = known(0), m = await load(start);
    m.figure.poseSide({ arm: 0, elbow: 0, leg: 0, lean: 0 });
    const figure = m.figure.view(project({ inverse: 0, pitch: 0, yaw: 90 }, start.body.height / 2)), { side } = sheets(m, start.body.height, () => 0.5);
    const { rows } = observeProfile(side, 0.008, 0.9), { front } = profileOf(figure, observeProfile(side, 0.008, 0.9));
    const row = Math.round(0.7 / 0.008);
    expect(Math.abs(rows[row]!.front - rows[row]!.rear)).toBeGreaterThan(0.08);
    expect(Number.isFinite(front[row]!)).toBe(true);
  });
  it('needs feet in the picture', () => {
    const { mask, labels, face } = profile();
    expect(readDrawing(mask.slice(0, W * 500), labels.slice(0, W * 500), W, 500, face)).toBeNull();
  });
});

describe('a face without open eyes', () => {
  it('is not taken for the back of a head', () => {
    const w = 100, h = 100, face = { x: 50, y: 50, unit: 30 } as BackReading['face'], mask = new Uint8Array(w * h).fill(1);
    const labels = (skinFrom: number) => Uint8Array.from({ length: w * h }, (_, i) => (Math.floor(i / w) > skinFrom ? SKIN : HAIR));
    expect(showsFace({ width: w, height: h, face, mask, labels: labels(45) })).toBe(true);
    // Only the nape shows under short hair.
    expect(showsFace({ width: w, height: h, face, mask, labels: labels(64) })).toBe(false);
  });
});

describe('the camera that photographs the character', () => {
  it('keeps the character between its planes, however far away it stands', () => {
    for (const distance of [2, 16, 143, 5000]) {
      const [near, far] = clipPlanes(distance, 1.12);
      expect(near).toBeLessThan(Math.max(0.06, distance - 1.5));
      expect(far).toBeGreaterThan(distance + 1.5);
    }
  });
});
