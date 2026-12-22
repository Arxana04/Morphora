// Fits stance, proportions and body shape to a drawn figure. Adapted from Humanoit
// (https://github.com/azakhary/humanoit), src/app/auto-align/fit-drawing.js, drawing-contour.js,
// controls.js (seedPose) and contact.js. MIT License, Copyright (c) 2026 Avetis Zakharyan and
// Humanoit contributors. See THIRD_PARTY_NOTICES.md.
// Changed: works on one front view and on Morphora's own sliders. The stance is solved per
// side, because a single drawing is rarely symmetric, and is only used for the comparison.
import { estimateLens, project, straight, type Lens } from './lens';
import { improvesOutline, observe, sections, silhouette, type Drawing, type Figure, type Score } from './outline';
import { robust, solve, type Param } from './solve';
import type { Stance } from './figure';

/** One setting of the character. `unit` is how much one solver step changes it. */
export interface Knob { key: string; start: number; min: number; max: number; unit: number }
export type Values = Record<string, number>;

export type View = Figure & { head: number; eye: number };

export interface BodyModel {
  knobs: Knob[];
  /** The stance of the character before the fit. */
  rest: Stance;
  /** Applies settings and a stance, then reports the figure in eye heights. */
  build: (values: Values, stance: Stance, lens: Lens) => View;
}

export interface BodyFit {
  values: Values;
  stance: Stance;
  lens: Lens;
  /** Outline overlap: authored stance, registered stance and lens, final shape. */
  outline: { start: Score; registered: Score; after: Score };
  /** Root mean square distance between the outlines, in thousandths of the eye height. */
  gap: { registered: number; after: number };
  accepted: boolean;
}

const JOINTS = ['arm', 'elbow', 'leg', 'knee'] as const;
/** Below this overlap the pose was not really matched, and a new shape would be a guess. */
export const TRUSTED = 0.78;
const LIMITS = { arm: [-10, 140], elbow: [-75, 150], leg: [-12, 45], knee: [-20, 20] } as const;
// Pose settings: four joints on two sides, the lean, and where the middle of the drawing is.
const flat = (s: Stance, offset: number) => [...JOINTS.flatMap((j) => s[j]), s.lean, offset];
const stanceOf = (v: number[]): Stance => ({ ...(Object.fromEntries(JOINTS.map((j, k) => [j, [v[2 * k]!, v[2 * k + 1]!]])) as unknown as Omit<Stance, 'lean'>), lean: v[8]! });

/** Without evidence for more, people stand upright with straight limbs and both sides alike. */
const upright = (p: number[]) => [...[2, 3, 6, 7].map((k) => p[k]! * 0.6), ...[0, 2, 4, 6].map((k) => (p[k]! - p[k + 1]!) * 1.5), p[8]! * 12];

export async function fitBody(drawing: Drawing, model: BodyModel, { stop = () => false, pause = async () => {} }: { stop?: () => boolean; pause?: () => Promise<void> } = {}): Promise<BodyFit> {
  const { knobs } = model;
  const starting = Object.fromEntries(knobs.map((k) => [k.key, k.start]));
  let lens: Lens = straight;
  const top = Math.max(0.8, 1 - 1.15 * drawing.head);
  const coarse = observe(drawing, 0.0125, top), dense = observe(drawing, 0.004, top);
  const first = model.build(starting, model.rest, lens);
  // Everything below the chin. Hair and face are compared separately.
  const overlap = silhouette(drawing, { top });

  /** Differences in thousandths of the eye height. */
  const measure = (figure: View, stations: typeof coarse, soft: number) => {
    const got = sections(figure, stations);
    const out = stations.list.map((o, k) => {
      // Where one side has no such edge, the reach of the arm takes over.
      const d = got[k]! - o.value;
      return Number.isFinite(d) ? 1000 * o.weight * robust(d, soft) : 0;
    });
    return out;
  };
  const reach = (figure: Figure) => {
    let left = 0, right = 0, low = [Infinity, Infinity];
    for (let i = 0; i < figure.arm.length; i++) if (figure.arm[i]! > 0.5) {
      const x = figure.points[2 * i]!, y = figure.points[2 * i + 1]!;
      left = Math.min(left, x);
      right = Math.max(right, x);
      low[+(x > 0)] = Math.min(low[+(x > 0)]!, y);
    }
    return { left, right, low };
  };
  const wide = coarse.list.filter((o) => o.field === 'over');
  const hanging = [0, 1].map((side) => {
    const rows = coarse.list.filter((o) => o.side === side && o.field === 'armOut').map((o) => o.i * coarse.pitch);
    return rows.length > 11 ? Math.min(...rows) : null;
  });
  const ends = (figure: View) => {
    const tip = reach(figure);
    return [900 * robust(figure.eye - drawing.eye, 0.03), ...([0, 1] as const).map((side) => {
      const edge = side ? drawing.right : -drawing.left, mine = side ? tip.right : -tip.left;
      if (wide.filter((o) => o.side === side).length > 6) return 1350 * robust(mine - edge, 0.05);
      return hanging[side] == null ? 0 : 1350 * robust(tip.low[side]! - hanging[side]!, 0.05);
    })];
  };
  const rms = (figure: Figure) => {
    const d = sections(figure, dense).map((v, k) => (Number.isFinite(v) ? Math.min(0.06, Math.abs(v - dense.list[k]!.value)) : 0.06) * 1000);
    const w = dense.list.map((o) => o.weight);
    return Math.sqrt(d.reduce((s, v, k) => s + w[k]! * v * v, 0) / w.reduce((s, v) => s + v, 0));
  };

  // Start from the closest standard stance. Straight arms also say where their tips are.
  const shoulder = 0.86;
  const straightArm = ([0, 1] as const).map((side) => {
    const x = side ? drawing.right : -drawing.left;
    const runs = drawing.columns((side ? 1 : -1) * (x - 0.01));
    const y = runs.length ? (runs.at(-1)![0] + runs.at(-1)![1]) / 2 : 0.5;
    return (Math.atan2(x - 0.11, shoulder - y) * 180) / Math.PI;
  }) as [number, number];
  const cost = (figure: View) => [...measure(figure, coarse, 0.018), ...ends(figure)].reduce((s, v) => s + v * v, 0);
  let stance = model.rest, low = cost(first);
  const consider = (seed: Stance) => {
    const c = cost(model.build(starting, seed, lens));
    if (c < low * 0.95) [stance, low] = [seed, c];
  };
  for (const side of [0, 1] as const) for (const [arm, elbow] of [[20, 0], [45, 0], [90, 0], [straightArm[side], 0], [15, 135], [45, 60], [15, 45]] as const) {
    const put = (v: [number, number], x: number) => (side ? [v[0], x] : [x, v[1]]) as [number, number];
    consider({ ...stance, arm: put(stance.arm, arm), elbow: put(stance.elbow, elbow) });
  }
  for (const legs of [[8, 8], [12, 2], [2, 12]] as [number, number][]) consider({ ...stance, leg: legs, knee: [0, 0] });
  const outlineStart = overlap(first);

  const joints: Param[] = [...JOINTS.flatMap((j) => [0, 1].map(() => ({ lo: LIMITS[j][0], hi: LIMITS[j][1], probe: 2 }))), { lo: -20, hi: 20, probe: 2 }, { lo: -80, hi: 80, probe: 2 }];
  const moved = (figure: View, by: number) => {
    // The guessed middle of the drawing can be off by a few millimetres.
    if (by) for (let i = 0; i < figure.points.length; i += 2) figure.points[i]! += by * 0.001;
    figure.eye += by * 0.001;
    return figure;
  };

  // 1. Registration: stance only, with the character's own shape. This is the baseline a new shape has to beat.
  let offset = 0;
  let best = overlap(moved(model.build(starting, stance, lens), 0));
  const register = async (iterations: number) => solve<Score>({
    params: joints, initial: flat(stance, offset), probe: 2, penalty: 0.02, quantum: 0.25, iterations, refresh: 2, stop,
    observe: (x, score) => {
      if (score.full > best.full) [best, stance, offset] = [score, stanceOf(x), x[9]!];
    },
  }, async (x) => {
    await pause();
    const figure = moved(model.build(starting, stanceOf(x), lens), x[9]!);
    return { model: overlap(figure), residual: [...measure(figure, coarse, 0.018), ...ends(figure), ...upright(x)] };
  });
  await register(8);
  let registered = best;
  // 2. Shape and stance together. 3. The same on every row, with the stance nearly settled.
  const params: Param[] = knobs.map((k) => ({ lo: (k.min - k.start) / k.unit, hi: (k.max - k.start) / k.unit, probe: 4 }));
  const read = (x: number[]) => Object.fromEntries(knobs.map((k, i) => [k.key, Math.round((k.start + x[i]! * k.unit) * 1000) / 1000]));
  const n = knobs.length;
  let x: number[] = [...knobs.map(() => 0), ...flat(stance, offset)], score = registered;
  for (const pass of [{ stations: coarse, soft: 0.018, penalty: 0.075, iterations: 6 }, { stations: dense, soft: 0.007, penalty: 0.15, iterations: 5 }]) {
    if (stop()) break;
    if (pass.stations === dense && score.full > 0.72) {
      // The lens comes after a first shape, with everything else locked. The starting shape is then scored
      // again through it, so that a better projection does not count as a better body.
      const [values, posed, by] = [read(x), stanceOf(x.slice(n)), x[n + 9]!];
      const found = estimateLens((l) => overlap(moved(model.build(values, posed, l), by)).full);
      if (found) {
        const start = overlap(moved(model.build(starting, stance, found.lens), offset));
        if (start.full > registered.full) registered = start;
        lens = found.lens;
        score = overlap(moved(model.build(values, posed, lens), by));
      }
    }
    const settled = [...x];
    const root = Math.sqrt(coarse.list.length / pass.stations.list.length);
    await solve<{ score: Score }>({
      params: [...params, ...joints], initial: [...x], probe: 2, penalty: 0, quantum: 0.25, iterations: pass.iterations, refresh: 2, stop,
      observe: (next, { score: now }) => {
        // Compare with the baseline, so the passes can trade gains between regions.
        if (now.full > score.full && improvesOutline(registered, now)) [x, score] = [[...next], now];
      },
    }, async (v) => {
      await pause();
      const figure = moved(model.build(read(v), stanceOf(v.slice(n)), lens), v[n + 9]!);
      const weight = Math.sqrt(pass.penalty);
      return {
        model: { score: overlap(figure) },
        residual: [
          ...measure(figure, pass.stations, pass.soft).map((r) => r * root), ...ends(figure),
          // Head size against height. The outline below the chin cannot see it.
          2500 * robust(figure.head - drawing.head, 0.02),
          ...v.slice(0, n).map((p) => p * weight), ...v.slice(n).map((p, i) => (p - settled[n + i]!) * 0.15), ...upright(v.slice(n)),
        ],
      };
    });
  }
  const base = moved(model.build(starting, stance, lens), offset), headBase = base.head, gapBefore = rms(base);
  const values = read(x), final = moved(model.build(values, stanceOf(x.slice(n)), lens), x[n + 9]!);
  const headCloser = Math.abs(final.head - drawing.head) <= Math.abs(headBase - drawing.head) + 0.002;
  const accepted = x.slice(0, n).some(Boolean) && headCloser && score.full > TRUSTED && improvesOutline(registered, score);
  return {
    values: accepted ? values : starting, stance: stanceOf(x.slice(n)), lens,
    outline: { start: outlineStart, registered, after: accepted ? score : registered },
    gap: { registered: gapBefore, after: accepted ? rms(final) : gapBefore }, accepted,
  };
}
