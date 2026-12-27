import { describe, expect, it } from 'vitest';
import { fitBody, type BodyModel, type BodyView, type View } from '../../apps/creator/src/photo/align/body';
import type { Stance } from '../../apps/creator/src/photo/align/figure';
import { project, register, straight } from '../../apps/creator/src/photo/align/lens';
import { observe, readDrawing, sections, silhouette } from '../../apps/creator/src/photo/align/outline';
import { solve } from '../../apps/creator/src/photo/align/solve';
import { HAIR, hairBox, readBack, readHood, UNDERCUT } from '../../apps/creator/src/photo/back';
import { hexToLab, labToHex, distance, toLab } from '../../apps/creator/src/photo/color';
import { clothColor } from '../../apps/creator/src/photo/fit';
import { board, outlinePoints, partCells, scoreTable, scoreView, type Sample } from '../../apps/creator/src/photo/score';
import { rgb } from '../fixtures/drawn-face';

type P = [number, number];
const rad = (d: number) => (d * Math.PI) / 180;
/** A figure of flat limbs in eye heights. Side 0 is the viewer's left. */
function doll({ arm: reach = 1, hip = 1 }: Record<string, number>, stance: Stance, shift = 0): View {
  const points: number[] = [], arm: number[] = [], leg: number[] = [], triangles: number[] = [];
  const limb = ([ax, ay]: P, [bx, by]: P, half: number, isArm: number, isLeg: number) => {
    const l = Math.hypot(bx - ax, by - ay), nx = (-(by - ay) / l) * half, ny = ((bx - ax) / l) * half, n = points.length / 2;
    points.push(ax + nx, ay + ny, ax - nx, ay - ny, bx + nx, by + ny, bx - nx, by - ny);
    for (let i = 0; i < 4; i++) { arm.push(isArm); leg.push(isLeg); }
    triangles.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
  };
  const w = 0.09 * hip;
  limb([0, 0.46], [0, 0.88], w, 0, 0);
  limb([0, 0.86], [0, 1.08], 0.045, 0, 0);
  for (const i of [0, 1] as const) {
    const s = i ? 1 : -1, a = rad(stance.arm[i]), b = rad(stance.arm[i] + stance.elbow[i]), t = rad(stance.leg[i]), k = rad(stance.leg[i] + stance.knee[i]);
    const elbow: P = [s * (0.09 + 0.2 * reach * Math.sin(a)), 0.84 - 0.2 * reach * Math.cos(a)];
    limb([s * 0.09, 0.84], elbow, 0.025, 1, 0);
    limb(elbow, [elbow[0] + s * 0.2 * reach * Math.sin(b), elbow[1] - 0.2 * reach * Math.cos(b)], 0.022, 1, 0);
    const knee: P = [s * (w * 0.55 + 0.24 * Math.sin(t)), 0.5 - 0.24 * Math.cos(t)];
    limb([s * w * 0.55, 0.5], knee, 0.04, 0, s);
    limb(knee, [knee[0] + s * 0.25 * Math.sin(k), 0], 0.035, 0, s);
  }
  return { points: Float32Array.from(points, (v, i) => (i % 2 ? v : v + shift)), arm: Float32Array.from(arm), leg: Float32Array.from(leg), triangles: Uint32Array.from(triangles), eye: shift, head: 0.06 };
}
const rest: Stance = { arm: [15, 15], elbow: [0, 0], leg: [2, 2], knee: [0, 0], lean: 0 };
const W = 640, H = 760, UNIT = 600, FLOOR = 720;
/** Draws a figure into a mask the way a picture would show it. */
function paint({ points: p, triangles: t }: View): Uint8Array {
  const mask = new Uint8Array(W * H), X = (i: number) => W / 2 + p[2 * i]! * UNIT, Y = (i: number) => FLOOR - p[2 * i + 1]! * UNIT;
  for (let k = 0; k < t.length; k += 3) {
    const [a, b, c] = [t[k]!, t[k + 1]!, t[k + 2]!];
    const area = (ax: number, ay: number, bx: number, by: number, x: number, y: number) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    for (let y = Math.max(0, Math.floor(Math.min(Y(a), Y(b), Y(c)))); y < Math.min(H, Math.max(Y(a), Y(b), Y(c))); y++) for (let x = Math.max(0, Math.floor(Math.min(X(a), X(b), X(c)))); x < Math.min(W, Math.max(X(a), X(b), X(c))); x++) {
      const s = [area(X(a), Y(a), X(b), Y(b), x + 0.5, y + 0.5), area(X(b), Y(b), X(c), Y(c), x + 0.5, y + 0.5), area(X(c), Y(c), X(a), Y(a), x + 0.5, y + 0.5)];
      if (s.every((v) => v >= 0) || s.every((v) => v <= 0)) mask[y * W + x] = 1;
    }
  }
  return mask;
}
const face = { method: 'face landmarks' as const, x: W / 2, y: FLOOR - UNIT, unit: 0.06 * UNIT, roll: 0, turn: 0, eyes: [], width: 50, confidence: 1 };
const drawing = (shape: Record<string, number>, stance: Stance) => readDrawing(paint(doll(shape, stance)), null, W, H, face)!;
const model = (keys: string[]): BodyModel => ({
  knobs: keys.map((key) => ({ key, start: 1, min: 0.8, max: 1.3, unit: 0.005 })), rest,
  build: (values, stance) => doll(values, stance),
});

describe('the bounded solver', () => {
  it('finds the minimum inside the box and respects its limits', async () => {
    const evaluate = ([a, b]: number[]) => ({ model: null, residual: [a! - 3, 2 * (b! - 9), 0.1 * a! * b!] });
    const { x, start, end } = await solve({ params: [{ lo: -5, hi: 5 }, { lo: -5, hi: 5 }], probe: 1, penalty: 0, quantum: 0.25, iterations: 8, refresh: 1 }, evaluate);
    expect(x[1]).toBe(5);
    expect(x[0]).toBeGreaterThan(1);
    expect(end).toBeLessThan(start);
  });
  it('gets there with fewer measurements when slopes are corrected on the way', async () => {
    const run = async (secant: boolean) => {
      let count = 0;
      const { end } = await solve({ params: Array.from({ length: 6 }, () => ({ lo: -20, hi: 20 })), probe: 1, penalty: 0, quantum: 0.01, iterations: 8, refresh: secant ? 8 : 1, secant }, (x) => {
        count++;
        return { model: null, residual: x.map((v, i) => v - i + 0.02 * v * v) };
      });
      return { count, end };
    };
    const plain = await run(false), quick = await run(true);
    expect(quick.end).toBeLessThan(0.01);
    expect(quick.count).toBeLessThan(plain.count);
  });
});

describe('reading a drawn figure', () => {
  const tPose: Stance = { ...rest, arm: [90, 90] };
  it('measures the same edges in the drawing and on the character', () => {
    const goal = drawing({}, tPose), stations = observe(goal, 0.0125, 0.92), got = sections(doll({}, tPose), stations);
    const off = stations.list.map((o, i) => Math.abs(got[i]! - o.value)).filter(Number.isFinite);
    expect(off.length).toBeGreaterThan(100);
    expect(off.sort((a, b) => a - b)[Math.floor(off.length * 0.9)]).toBeLessThan(0.006);
    expect(silhouette(goal, { top: 0.92 })(doll({}, tPose)).full).toBeGreaterThan(0.97);
  });
  it('needs the whole figure', () => {
    const cut = paint(doll({}, rest)).slice(0, W * 700);
    expect(readDrawing(cut, null, W, 700, face)).toBeNull();
  });
  it('mirrors a rear lens back to the front', () => {
    const front: P = [0, 0], back: P = [0, 0];
    project(straight, 0.8)(0.3, 1, 0.1, front);
    project(straight, 0.8, true)(0.3, 1, 0.1, back);
    expect(back[0]).toBeCloseTo(front[0]);
    project({ inverse: 0.2, pitch: 0, yaw: 0 }, 0.8)(0.3, 1, 0.1, front);
    project({ inverse: 0.2, pitch: 0, yaw: 0 }, 0.8, true)(0.3, 1, 0.1, back);
    // What is near in front is far from behind.
    expect(front[0]).toBeGreaterThan(back[0]);
  });
  it('registers by moving, scaling and turning', () => {
    const model = [[0, 0], [10, 0], [4, 7]].map(([x, y]) => ({ x: x!, y: y! })), c = Math.cos(0.3), s = Math.sin(0.3);
    const rows = model.map((q) => ({ model: q, weight: 1, photo: { x: 2 * (c * q.x - s * q.y) + 5, y: 2 * (s * q.x + c * q.y) - 3 } }));
    const { height, angle, at } = register(rows, true);
    expect(height).toBeCloseTo(0.5);
    expect(angle).toBeCloseTo(-0.3);
    expect(at(rows[2]!.photo).y).toBeCloseTo(7);
  });
});

describe('fitting one body to several pictures', () => {
  const views = (shape: Record<string, number>): BodyView[] => [
    { drawing: drawing(shape, { ...rest, arm: [90, 90] }), back: false },
    { drawing: drawing(shape, { ...rest, arm: [45, 45], leg: [6, 6] }), back: true },
  ];
  it('finds hands on the hips, on both sides or one', async () => {
    for (const stance of [{ ...rest, arm: [48, 48], elbow: [-100, -100] }, { ...rest, arm: [48, 15], elbow: [-100, 0] }] as Stance[]) {
      const { views: [view] } = await fitBody([{ drawing: drawing({}, stance), back: false }], model([]));
      expect(view!.outline.registered.full).toBeGreaterThan(0.94);
      for (const side of [0, 1] as const) expect(Math.abs(view!.stance.elbow[side] - stance.elbow[side])).toBeLessThan(12);
    }
  });
  it('explains different poses by the poses, not by the shape', async () => {
    const fit = await fitBody(views({}), model(['arm', 'hip']));
    expect(fit.values.arm).toBeCloseTo(1, 1);
    expect(fit.values.hip).toBeCloseTo(1, 1);
    expect(fit.views[0]!.stance.arm[0]).toBeGreaterThan(82);
    expect(Math.abs(fit.views[1]!.stance.arm[0] - 45)).toBeLessThan(8);
    expect(fit.views.every((v) => v.outline.registered.full > 0.93)).toBe(true);
  });
  it('recovers one shape from both and never ends worse', async () => {
    const fit = await fitBody(views({ arm: 1.15, hip: 1.12 }), model(['arm', 'hip']));
    expect(fit.accepted).toBe(true);
    expect(Math.abs(fit.values.arm! - 1.15)).toBeLessThan(0.05);
    expect(Math.abs(fit.values.hip! - 1.12)).toBeLessThan(0.06);
    for (const v of fit.views) expect(v.outline.after.full).toBeGreaterThanOrEqual(v.outline.registered.full - 0.003);
  });
  it('only registers without settings, and stops when told', async () => {
    const fit = await fitBody(views({ arm: 1.2 }), model([]));
    expect(fit.accepted).toBe(false);
    expect(fit.values).toEqual({});
    const stopped = await fitBody(views({ arm: 1.2 }), model(['arm']), { stop: () => true });
    expect(stopped.values).toEqual({ arm: 1 });
  });
});

const COLORS = { hair: '#E08E8A', shade: '#A05558', skin: '#F6CBA8', dark: '#33262A', collar: '#C42F36', jacket: '#1A1825' };
/** The back of a head: hair with a zigzag edge, a shaved nape, the neck and a red collar. */
function drawBack({ shaved = true, hood = true, size = 480 } = {}) {
  const data = new Uint8ClampedArray(size * size * 4).fill(255), u = size / 6, cx = size / 2, cy = size * 0.36;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const a = (x - cx) / u, b = (y - cy) / u, zig = 0.06 * Math.abs(((a * 6) % 2) - 1);
    let c: string | null = null;
    if (Math.abs(a) < 1.7 && b > 1.55) c = COLORS.jacket;
    // Lower in the middle, like cloth hanging from the neck.
    if (Math.abs(a) < 0.9 && b > 1.1 && b < (hood ? 2.1 - 0.7 * Math.abs(a) : 1.6)) c = COLORS.collar;
    if (Math.abs(a) < 0.5 && b > 0 && b <= 1.1) c = COLORS.skin;
    if (Math.hypot(a, b + 0.3) < 0.85 && b < 0.7) c = shaved ? COLORS.dark : COLORS.hair;
    if (Math.hypot(a, b + 0.45) < 1.05 && b < 0.1 + zig) c = b > -0.15 ? COLORS.shade : COLORS.hair;
    if (c) data.set([...rgb(c), 255], 4 * (y * size + x));
  }
  return { image: { width: size, height: size, data }, face: { x: cx, y: cy, unit: u } };
}
const seen = { hair: hexToLab(COLORS.hair), shade: hexToLab(COLORS.shade), skin: hexToLab(COLORS.skin), collar: hexToLab(COLORS.collar) };

describe('reading the back of the head', () => {
  const read = (options = {}) => {
    const { image, face: f } = drawBack(options);
    return readBack(image, {}, seen, (box) => ({ ...f, x: (box.left + box.right) / 2 }))!;
  };
  it('finds the shaved color, the hair edge and the nape', () => {
    const back = read();
    expect(distance(back.undercut!, hexToLab(COLORS.dark))).toBeLessThan(4);
    expect(back.hairline).toBeCloseTo(0.13, 1);
    expect(Math.abs(back.nape! - 0.6)).toBeLessThan(0.12);
    expect(back.face.x).toBeCloseTo(240, -1);
  });
  it('does not invent a shaved nape', () => {
    const back = read({ shaved: false });
    expect(back.undercut).toBeNull();
    expect(back.nape).toBeNull();
    expect(back.labels.includes(UNDERCUT)).toBe(false);
  });
  it('does not take a dark collar in the color of the jacket for shaved hair or a hood', () => {
    const { image, face: f } = drawBack(), dark = hexToLab(COLORS.dark);
    const back = readBack(image, {}, { ...seen, collar: null, cloth: [hexToLab(COLORS.jacket), dark] }, () => f)!;
    expect(back.undercut).toBeNull();
    expect(back.labels.includes(UNDERCUT)).toBe(false);
    const soles = f.y + 10 * f.unit, red = hexToLab(COLORS.collar);
    expect(readHood(read(), soles, hexToLab(COLORS.jacket), null)).not.toBeNull();
    expect(readHood(read(), soles, hexToLab(COLORS.jacket), null, red)).toBeNull();
  });
  it('tells a hanging hood from a level collar', () => {
    const f = drawBack().face, soles = f.y + 10 * f.unit;
    const hood = readHood(read(), soles, hexToLab(COLORS.jacket), seen.collar)!, level = readHood(read({ hood: false }), soles, hexToLab(COLORS.jacket), seen.collar)!;
    expect(hood.hang).toBeGreaterThan(0.012);
    expect(hood.depth).toBeGreaterThan(0.05);
    expect(level.hang).toBeLessThan(0.012);
    expect(readHood(read(), soles, hexToLab(COLORS.collar), seen.collar)).toBeNull();
  });
  it('measures hair without its longest spike', () => {
    const w = 60, mask = new Uint8Array(w * 60);
    for (let y = 20; y < 40; y++) for (let x = 10; x < 50; x++) mask[y * w + x] = 1;
    for (let y = 2; y < 20; y++) mask[y * w + 30] = 1;
    expect(hairBox(mask, w, 60)).toEqual({ left: 10, right: 49, top: 20, bottom: 39 });
  });
});

describe('the scorecard', () => {
  const sampleOf = (options = {}): { sample: Sample; at: (u: number, v: number) => P } => {
    const { image, face: f } = drawBack(options), back = readBack(image, {}, seen, () => f)!;
    return { sample: back, at: (u, v) => [f.x + u * f.unit, f.y + v * f.unit] };
  };
  const colors = { hair: seen.hair, undercut: hexToLab(COLORS.dark), skin: seen.skin, collar: seen.collar, jacket: hexToLab(COLORS.jacket) };
  const goalOf = () => {
    const { sample, at } = sampleOf(), grid = board('head', sample, at);
    return { view: 'headBack' as const, board: grid, cells: partCells(grid, colors, 1), head: 1 };
  };
  it('is perfect for the same picture at another size', () => {
    const goal = goalOf(), { sample, at } = sampleOf({ size: 640 });
    const score = scoreView(goal, board('head', sample, at));
    expect(score.overlap).toBeGreaterThan(0.97);
    expect(score.landmarks).toBeLessThan(3);
    // Only a sliver of the jacket is on the head grid, too little to judge.
    expect(Object.keys(score.colors).sort()).toEqual(['collar', 'hair', 'skin', 'undercut']);
    for (const v of Object.values(score.colors)) expect(v).toBeLessThan(4);
  });
  it('charges a different color to the right part only', () => {
    const goal = goalOf(), { sample, at } = sampleOf(), blue = hexToLab('#2040C0');
    const lab = sample.lab.slice();
    sample.labels.forEach((v, i) => { if (v === HAIR) lab.set(blue, 3 * i); });
    const { colors: off } = scoreView(goal, board('head', { ...sample, lab }, at));
    expect(off.hair).toBeGreaterThan(50);
    expect(off.skin).toBeLessThan(2);
  });
  it('finds hands, crotch and feet, also with the hands beside the legs', () => {
    for (const [stance, hand] of [[{ ...rest, arm: [90, 90] }, 0.49], [{ ...rest, arm: [30, 30], leg: [6, 6] }, 0.29]] as [Stance, number][]) {
      const mask = paint(doll({}, stance)), lab = new Float32Array(W * H * 3);
      const points = outlinePoints(board('body', { width: W, height: H, lab, mask, labels: new Uint8Array(W * H) }, (x, y) => [W / 2 + x * UNIT, FLOOR - y * UNIT]));
      expect(Math.abs(points.handRight![0] - hand)).toBeLessThan(0.03);
      expect(points.handLeft![0]).toBeCloseTo(-points.handRight![0], 1);
      expect(Math.abs(points.crotch![0])).toBeLessThan(0.02);
      expect(points.crotch![1]).toBeGreaterThan(0.3);
      expect(points.footLeft![0]).toBeLessThan(0);
      expect(points.footRight![0]).toBeGreaterThan(0);
    }
  });
  it('prints both sides, with a dash where nothing could be measured', () => {
    const one = { view: 'headBack' as const, overlap: 0.5, landmarks: null, points: {}, colors: { hair: 9 } };
    expect(scoreTable({ before: [one], after: [{ ...one, overlap: 0.7, landmarks: 2, colors: { hair: 1 } }] })).toBe('Back of head: overlap 0.5 → 0.7, landmarks - → 2%, color hair 9 → 1');
  });
  it('never chases dark cloth into pure black', () => {
    const own = hexToLab('#100E18');
    const next = clothColor(own, { picture: own, render: [22, 5, -8] });
    expect(next[0]).toBeGreaterThanOrEqual(Math.min(own[0], 6) - 0.01);
    expect(labToHex(next)).not.toBe('#000000');
    expect(toLab({ width: 1, height: 1, data: new Uint8ClampedArray([16, 14, 24, 255]) })[0]).toBeCloseTo(own[0], 3);
  });
});
