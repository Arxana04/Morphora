// Fits stance, proportions and body shape to a drawn figure. Adapted from Humanoit
// (https://github.com/azakhary/humanoit), src/app/auto-align/fit-drawing.js, drawing-contour.js,
// controls.js (seedPose) and contact.js. MIT License, Copyright (c) 2026 Avetis Zakharyan and
// Humanoit contributors. See THIRD_PARTY_NOTICES.md.
// Changed: works on a front view and an optional back view, and on Morphora's own sliders.
// Every view has its own stance, solved per side, because a single drawing is rarely symmetric, and is only used for the comparison.
import { estimateLens, estimateRearLens, straight, type Lens } from './lens';
import { improvesOutline, observe, observeProfile, profileOf, sections, silhouette, type Drawing, type Figure, type Score } from './outline';
import { robust, solve, type Param } from './solve';
import type { SideStance, Stance } from './figure';

/** One setting of the character. `unit` is how much one solver step changes it. */
export interface Knob { key: string; start: number; min: number; max: number; unit: number }
export type Values = Record<string, number>;

export type View = Figure & { head: number; eye: number };

export interface BodyModel {
  knobs: Knob[];
  /** The stance of the character before the fit. */
  rest: Stance;
  /** Applies settings and a stance, then reports the figure in eye heights. From behind it is mirrored, like the drawing. */
  build: (values: Values, stance: Stance, lens: Lens, back: boolean) => View;
  /** Settings that only show from the side, and the figure seen from there, facing to the right. */
  depth?: Knob[];
  /** `yaw` is 90 for a true profile. */
  buildSide?: (values: Values, stance: SideStance, yaw: number) => View;
}

/** A back view is mirrored when it is read, so that both views share their left and right. */
export interface BodyView { drawing: Drawing; back: boolean }
export interface ViewFit {
  back: boolean;
  stance: Stance;
  lens: Lens;
  /** Where the middle of the drawing really is, in eye heights. */
  offset: number;
  /** Outline overlap: authored stance, registered stance and lens, final shape. */
  outline: { start: Score; registered: Score; after: Score };
  /** Root mean square distance between the outlines, in thousandths of the eye height. */
  gap: { registered: number; after: number };
  /** Stance and lens that belong to the registered overlap. */
  before: { stance: Stance; lens: Lens; offset: number };
  /** False when the pose could not be matched, so this view did not shape the body. */
  used: boolean;
}
/** The side view: pose and outline overlap with the shape from the front, and with the final shape. */
export interface SideFit { stance: SideStance; offset: number; outline: { registered: Score; after: Score }; before: { stance: SideStance; offset: number }; used: boolean; /** The picture fits a figure seen at an angle better than a profile. */ slanted: boolean }
export interface BodyFit { values: Values; views: ViewFit[]; accepted: boolean; side: SideFit | null }

const JOINTS = ['arm', 'elbow', 'leg', 'knee'] as const;
/** Below this overlap the pose was not really matched, and a new shape would be a guess. */
export const TRUSTED = 0.78;
/** Loose clothes keep a well matched figure a little lower. Then the gain has to be a clear one. */
const NEAR = 0.74, CLEAR = 0.05;
/** Only the head tells a larger body from a smaller head. Any less and all limbs settle a few percent too long. */
const HEAD = 6000;
const LIMITS = { arm: [-10, 140], elbow: [-135, 150], leg: [-12, 45], knee: [-20, 20] } as const;
// Pose settings: four joints on two sides, the lean, and where the middle of the drawing is.
const flat = (s: Stance, offset: number) => [...JOINTS.flatMap((j) => s[j]), s.lean, offset];
const stanceOf = (v: number[]): Stance => ({ ...(Object.fromEntries(JOINTS.map((j, k) => [j, [v[2 * k]!, v[2 * k + 1]!]])) as unknown as Omit<Stance, 'lean'>), lean: v[8]! });

/** Without evidence for more, people stand upright with straight limbs and both sides alike. */
const upright = (p: number[]) => [...[2, 3, 6, 7].map((k) => p[k]! * 0.6), ...[0, 2, 4, 6].map((k) => (p[k]! - p[k + 1]!) * 1.5), p[8]! * 12];

type Stations = ReturnType<typeof observe>;
interface Placed { stance: Stance; offset: number; lens: Lens }
/** The score is drawn only when it is asked for: trials for a slope need just the residual. */
interface Look { readonly score: Score; residual: number[]; head: number }
function later(work: () => Score): { readonly score: Score } {
  let done: Score | null = null;
  return { get score() { return (done ??= work()); } };
}

/** One drawing: what was measured in it and how far a figure is from that. */
class Sheet {
  readonly coarse: Stations;
  readonly dense: Stations;
  readonly overlap: (figure: Pick<Figure, 'points' | 'triangles'>) => Score;
  private readonly wide: Stations['list'];
  private readonly hanging: (number | null)[];
  private last = { key: '', look: null as unknown as Look };

  constructor(readonly drawing: Drawing, readonly back: boolean, private readonly model: BodyModel) {
    const top = Math.max(0.8, 1 - 1.15 * drawing.head);
    this.coarse = observe(drawing, 0.0125, top);
    this.dense = observe(drawing, 0.004, top);
    // Everything below the chin. Hair and face are compared separately.
    this.overlap = silhouette(drawing, { top });
    this.wide = this.coarse.list.filter((o) => o.field === 'over');
    this.hanging = [0, 1].map((side) => {
      const rows = this.coarse.list.filter((o) => o.side === side && o.field === 'armOut').map((o) => o.i * this.coarse.pitch);
      return rows.length > 11 ? Math.min(...rows) : null;
    });
  }

  figure(values: Values, { stance, offset, lens }: Placed): View {
    const figure = this.model.build(values, stance, lens, this.back);
    // The guessed middle of the drawing can be off by a few millimetres.
    if (offset) for (let i = 0; i < figure.points.length; i += 2) figure.points[i]! += offset;
    figure.eye += offset;
    return figure;
  }
  /** Differences in thousandths of the eye height. */
  measure(figure: View, stations: Stations, soft: number): number[] {
    const got = sections(figure, stations);
    return stations.list.map((o, k) => {
      // Where one side has no such edge, the reach of the arm takes over.
      const d = got[k]! - o.value;
      return Number.isFinite(d) ? 1000 * o.weight * robust(d, soft) : 0;
    });
  }
  ends(figure: View): number[] {
    const { drawing } = this;
    let left = 0, right = 0;
    const low = [Infinity, Infinity];
    for (let i = 0; i < figure.arm.length; i++) if (figure.arm[i]! > 0.5) {
      const x = figure.points[2 * i]!, y = figure.points[2 * i + 1]!;
      left = Math.min(left, x);
      right = Math.max(right, x);
      low[+(x > 0)] = Math.min(low[+(x > 0)]!, y);
    }
    return [900 * robust(figure.eye - drawing.eye, 0.03), ...([0, 1] as const).map((side) => {
      const edge = side ? drawing.right : -drawing.left, mine = side ? right : -left;
      if (this.wide.filter((o) => o.side === side).length > 6) return 1350 * robust(mine - edge, 0.05);
      return this.hanging[side] == null ? 0 : 1350 * robust(low[side]! - this.hanging[side]!, 0.05);
    })];
  }
  gap(figure: Figure): number {
    const { list } = this.dense;
    const d = sections(figure, this.dense).map((v, k) => (Number.isFinite(v) ? Math.min(0.06, Math.abs(v - list[k]!.value)) : 0.06) * 1000);
    return Math.sqrt(d.reduce((s, v, k) => s + list[k]!.weight * v * v, 0) / list.reduce((s, o) => s + o.weight, 0));
  }
  /** Probing the pose of one view leaves the other view as it was. */
  look(values: Values, placed: Placed, stations: Stations, soft: number): Look {
    const key = JSON.stringify([values, placed, stations.pitch, soft]);
    if (key !== this.last.key) {
      const figure = this.figure(values, placed);
      const look = later(() => this.overlap(this.figure(values, placed))) as Look;
      this.last = { key, look: Object.assign(look, { residual: [...this.measure(figure, stations, soft), ...this.ends(figure)], head: figure.head }) };
    }
    return this.last.look;
  }

  /** The closest standard stance. Straight arms also say where their tips are. */
  seed(values: Values): Stance {
    const { drawing, model } = this;
    const shoulder = 0.86;
    const straightArm = ([0, 1] as const).map((side) => {
      const x = side ? drawing.right : -drawing.left;
      const runs = drawing.columns((side ? 1 : -1) * (x - 0.01));
      const y = runs.length ? (runs.at(-1)![0] + runs.at(-1)![1]) / 2 : 0.5;
      return (Math.atan2(x - 0.11, shoulder - y) * 180) / Math.PI;
    }) as [number, number];
    const cost = (stance: Stance) => this.look(values, { stance, offset: 0, lens: straight }, this.coarse, 0.018).residual.reduce((s, v) => s + v * v, 0);
    let stance = model.rest, low = cost(stance);
    const consider = (next: Stance) => {
      const c = cost(next);
      if (c < low * 0.95) [stance, low] = [next, c];
    };
    for (const side of [0, 1] as const) for (const [arm, elbow] of [[20, 0], [45, 0], [90, 0], [straightArm[side], 0], [15, 135], [45, 60], [15, 45], [45, -95], [60, -120]] as const) {
      const put = (v: [number, number], x: number) => (side ? [v[0], x] : [x, v[1]]) as [number, number];
      consider({ ...stance, arm: put(stance.arm, arm), elbow: put(stance.elbow, elbow) });
    }
    for (const legs of [[8, 8], [12, 2], [2, 12]] as [number, number][]) consider({ ...stance, leg: legs, knee: [0, 0] });
    return stance;
  }
}

const joints: Param[] = [...JOINTS.flatMap((j) => [0, 1].map(() => ({ lo: LIMITS[j][0], hi: LIMITS[j][1], probe: 2 }))), { lo: -20, hi: 20, probe: 2 }, { lo: -80, hi: 80, probe: 2 }];
const POSE = joints.length;

/**
 * Fits one body to every drawing at once. Each view keeps its own stance and lens, so arms
 * that are raised in one picture and lowered in the other do not count as a different shape.
 */
export async function fitBody(drawings: BodyView[], model: BodyModel, { stop = () => false, stopSide = stop, pause = async () => {}, side }: { stop?: () => boolean; /** The side view has its own time. */ stopSide?: () => boolean; pause?: () => Promise<void>; /** Facing to the right. */ side?: Drawing | null } = {}): Promise<BodyFit> {
  const { knobs } = model, n = knobs.length;
  const starting = Object.fromEntries(knobs.map((k) => [k.key, k.start]));
  const place = (x: number[], lens: Lens): Placed => ({ stance: stanceOf(x), offset: Math.round(x[9]!) * 0.001, lens });

  // 1. Registration: stance only, with the character's own shape. This is the baseline a new shape has to beat.
  const views = [];
  for (const { drawing, back } of drawings) {
    const sheet = new Sheet(drawing, back, model);
    const start = sheet.overlap(sheet.figure(starting, { stance: model.rest, offset: 0, lens: straight }));
    const seed = flat(sheet.seed(starting), 0);
    const view = { sheet, start, pose: seed, lens: straight, registered: sheet.overlap(sheet.figure(starting, place(seed, straight))), before: seed, used: true };
    await solve<Score>({
      params: joints, initial: seed, probe: 2, penalty: 0.02, quantum: 0.25, iterations: 8, refresh: 2, stop,
      observe: (x, score) => {
        if (score.full > view.registered.full) [view.registered, view.pose, view.before] = [score, [...x], [...x]];
      },
    }, async (x) => {
      await pause();
      const look = sheet.look(starting, place(x, straight), sheet.coarse, 0.018);
      return { get model() { return look.score; }, residual: [...look.residual, ...upright(x)] };
    });
    views.push(view);
  }
  // A view whose pose does not fit would push its error into the shape.
  const high = Math.max(...views.map((v) => v.registered.full));
  for (const v of views) v.used = v.registered.full > high - 0.15;
  const used = views.filter((v) => v.used);

  // 2. Shape and stances together. 3. The same on every row, with the stances nearly settled.
  const params: Param[] = knobs.map((k) => ({ lo: (k.min - k.start) / k.unit, hi: (k.max - k.start) / k.unit, probe: 4 }));
  const read = (x: number[]) => Object.fromEntries(knobs.map((k, i) => [k.key, Math.round((k.start + x[i]! * k.unit) * 1000) / 1000]));
  const poseOf = (x: number[], k: number) => x.slice(n + k * POSE, n + (k + 1) * POSE);
  let x: number[] = [...knobs.map(() => 0), ...used.flatMap((v) => v.pose)];
  let scores = used.map((v) => v.registered);
  const mean = (list: Score[]) => list.reduce((s, v) => s + v.full, 0) / list.length;
  const improves = (now: Score[]) => mean(now) - mean(used.map((v) => v.registered)) > 0.0005 && used.every((v, k) => improvesOutline(v.registered, now[k]!, used.length > 1 ? -0.003 : 0.0005, mean(now) - mean(used.map((u) => u.registered))));
  if (n) for (const pass of [{ fine: false, soft: 0.018, penalty: 0.075, iterations: 6 }, { fine: true, soft: 0.007, penalty: 0.15, iterations: 5 }]) {
    if (stop()) break;
    if (pass.fine) for (const [k, v] of used.entries()) {
      if (scores[k]!.full <= 0.72) continue;
      // The lens comes after a first shape, with everything else locked. The starting shape is then scored
      // again through it, so that a better projection does not count as a better body.
      const { sheet } = v, values = read(x);
      const score = (lens: Lens) => sheet.overlap(sheet.figure(values, place(poseOf(x, k), lens)));
      const found = v.sheet.back ? estimateRearLens(score) : estimateLens((l) => score(l).full)?.lens;
      if (!found) continue;
      const again = sheet.overlap(sheet.figure(starting, place(v.before, found)));
      if (again.full > v.registered.full) v.registered = again;
      v.lens = found;
      scores[k] = score(found);
    }
    const settled = [...x];
    const root = used.map(({ sheet: { coarse, dense } }) => (pass.fine ? Math.sqrt(coarse.list.length / dense.list.length) : 1));
    const weight = Math.sqrt(pass.penalty * used.length);
    await solve<Score[]>({
      params: [...params, ...used.flatMap(() => joints)], initial: [...x], probe: 2, penalty: 0, quantum: 0.25, iterations: pass.iterations, refresh: 2, stop,
      observe: (next, now) => {
        // Compare with the baseline, so the passes can trade gains between regions.
        if (mean(now) > mean(scores) && improves(now)) [x, scores] = [[...next], now];
      },
    }, async (v) => {
      await pause();
      const values = read(v);
      const looks = used.map(({ sheet, lens }, k) => sheet.look(values, place(poseOf(v, k), lens), pass.fine ? sheet.dense : sheet.coarse, pass.soft));
      return {
        get model() { return looks.map((l) => l.score); },
        residual: [
          ...looks.flatMap(({ residual, head }, k) => [
            ...residual.map((r) => r * root[k]!),
            // Head size against height. The outline below the chin cannot see it.
            HEAD * robust(head - used[k]!.sheet.drawing.head, 0.02), ...upright(poseOf(v, k)),
          ]),
          ...v.slice(0, n).map((p) => p * weight), ...v.slice(n).map((p, i) => (p - settled[n + i]!) * 0.15),
        ],
      };
    });
  }

  const values = read(x);
  const off = (head: number, v: (typeof used)[number]) => Math.abs(head - v.sheet.drawing.head);
  const headCloser = used.every((v, k) => off(v.sheet.figure(values, place(poseOf(x, k), v.lens)).head, v) <= off(v.sheet.figure(starting, place(v.before, v.lens)).head, v) + 0.002);
  const accepted = x.slice(0, n).some(Boolean) && headCloser && scores.every((s, k) => s.full > TRUSTED || (s.full > NEAR && s.full - used[k]!.registered.full > CLEAR)) && improves(scores);
  // 4. Depth from the side, once the widths are known. The front views stay in the sum and hold them.
  const facing = accepted ? values : starting;
  const holding = used.map((v, k) => ({ sheet: v.sheet, placed: accepted ? place(poseOf(x, k), v.lens) : place(v.before, v.lens), score: accepted ? scores[k]! : v.registered }));
  const seen = side && model.buildSide ? await fitSide(side, model, facing, holding, { stop: stopSide, pause }) : null;
  const deep = seen?.accepted ?? false, final = deep ? seen!.values : facing;
  if (deep) for (const [k, v] of used.entries()) scores[k] = v.sheet.overlap(v.sheet.figure(final, holding[k]!.placed));
  return {
    values: final, accepted: accepted || deep, side: seen?.fit ?? null,
    views: views.map((v) => {
      const { sheet, lens } = v, k = used.indexOf(v);
      const before = place(v.before, lens), shaped = (accepted || deep) && k >= 0;
      const after = accepted && k >= 0 ? place(poseOf(x, k), lens) : before;
      const gap = sheet.gap(sheet.figure(starting, before));
      return {
        back: sheet.back, ...after, before, used: v.used,
        outline: { start: v.start, registered: v.registered, after: shaped ? scores[k]! : v.registered },
        gap: { registered: gap, after: shaped ? sheet.gap(sheet.figure(final, after)) : gap },
      };
    }),
  };
}

interface Holding { sheet: Sheet; placed: Placed; score: Score }
const SIDE: Param[] = [{ lo: -60, hi: 95, probe: 2 }, { lo: -10, hi: 120, probe: 2 }, { lo: -12, hi: 12, probe: 1 }, { lo: -15, hi: 15, probe: 1 }, { lo: -25, hi: 25, probe: 2 }, { lo: -120, hi: 120, probe: 2 }];

/**
 * Turns the settings that show from the side until front and rear edge agree, without giving up
 * what the other views already say. Only a clearly better side view changes the shape.
 */
async function fitSide(drawing: Drawing, model: BodyModel, start: Values, holding: Holding[], { stop, pause }: { stop: () => boolean; pause: () => Promise<void> }) {
  const top = Math.max(0.8, 1 - 1.15 * drawing.head), knobs = [...model.knobs, ...(model.depth ?? [])], n = knobs.length;
  const overlap = silhouette(drawing, { top }), stations = observeProfile(drawing, 0.008, top);
  const first: Values = { ...Object.fromEntries(knobs.map((k) => [k.key, k.start])), ...start };
  const stanceAt = (v: number[]): SideStance => ({ arm: v[0]!, elbow: v[1]!, leg: v[2]!, lean: v[3]!, neck: v[4]! });
  const look = (values: Values, pose: number[], yaw = 90) => {
    const place = () => {
      const figure = model.buildSide!(values, stanceAt(pose), yaw), offset = pose[5]! * 0.001;
      for (let i = 0; i < figure.points.length; i += 2) figure.points[i]! += offset;
      return figure;
    };
    const { front, rear } = profileOf(place(), stations);
    return Object.assign(later(() => overlap(place())), {
      residual: stations.rows.flatMap(({ front: f, rear: r, weight }, i) => [front[i]! - f, rear[i]! - r].map((d) => (weight && Number.isFinite(d) ? 1000 * weight * robust(d, 0.012) : 0))),
    });
  };
  const calm = (p: number[]) => [p[0]! * 0.4, p[1]! * 0.4, p[2]! * 4, p[3]! * 3, p[4]!];
  const cost = (p: number[]) => [...look(first, p).residual, ...calm(p)].reduce((s, v) => s + v * v, 0);
  let pose = [0, 0, 0, 0, 0, 0], low = Infinity;
  for (const [arm, elbow] of [[0, 0], [0, 25], [20, 0], [-20, 0], [90, 0], [20, 90]] as const) {
    const c = cost([arm, elbow, 0, 0, 0, 0]);
    if (c < low * 0.95) [pose, low] = [[arm, elbow, 0, 0, 0, 0], c];
  }
  let registered = look(first, pose).score;
  await solve<Score>({
    params: SIDE, initial: pose, probe: 2, penalty: 0, quantum: 0.25, iterations: 8, refresh: 2, stop,
    observe: (p, score) => { if (score.full > registered.full) [registered, pose] = [score, [...p]]; },
  }, async (p) => {
    await pause();
    const own = look(first, p);
    return { get model() { return own.score; }, residual: [...own.residual, ...calm(p)] };
  });
  const base = { stance: stanceAt(pose), offset: pose[5]! * 0.001 };
  // At an angle the shoulders widen the outline, which would be mistaken for a deep chest.
  const slanted = [45, 60, 120, 135].some((yaw) => look(first, pose, yaw).score.full > registered.full + 0.01);
  const fit: SideFit = { ...base, before: base, outline: { registered, after: registered }, used: registered.full > TRUSTED && !slanted, slanted };
  if (!fit.used || !n || stop()) return { values: start, accepted: false, fit };

  const read = (x: number[]): Values => ({ ...first, ...Object.fromEntries(knobs.map((k, i) => [k.key, Math.round((first[k.key]! + x[i]! * k.unit) * 1000) / 1000])) });
  const params: Param[] = [...knobs.map((k) => ({ lo: (k.min - first[k.key]!) / k.unit, hi: (k.max - first[k.key]!) / k.unit, probe: 4 })), ...SIDE];
  let best: { x: number[]; score: Score } | null = null;
  const settled = pose;
  await solve<{ score: Score; others: Score[] }>({
    params, initial: [...knobs.map(() => 0), ...pose], probe: 2, penalty: 0, quantum: 0.25, iterations: 6, refresh: 2, stop,
    observe: (x, { score, others }) => {
      const held = others.every((o, k) => o.full >= holding[k]!.score.full - 0.003);
      if (held && score.full > (best?.score.full ?? registered.full + 0.002)) best = { x: [...x], score };
    },
  }, async (x) => {
    await pause();
    const values = read(x), p = x.slice(n), own = look(values, p);
    const others = holding.map(({ sheet, placed }) => sheet.look(values, placed, sheet.coarse, 0.007));
    return {
      get model() { return { score: own.score, others: others.map((o) => o.score) }; },
      residual: [...own.residual, ...others.flatMap((o, k) => [...o.residual, HEAD * robust(o.head - holding[k]!.sheet.drawing.head, 0.02)]), ...calm(p), ...x.slice(0, n).map((v) => v * 0.3), ...p.map((v, i) => (v - settled[i]!) * 0.15)],
    };
  });
  const found = best as { x: number[]; score: Score } | null;
  if (!found) return { values: start, accepted: false, fit };
  return { values: read(found.x), accepted: true, fit: { ...fit, stance: stanceAt(found.x.slice(n)), offset: found.x[n + 5]! * 0.001, outline: { registered, after: found.score } } };
}
