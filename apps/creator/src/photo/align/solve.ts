// Adapted from Humanoit (https://github.com/azakhary/humanoit), src/app/auto-align/solve.js
// and src/precision/solve/step.js. MIT License, Copyright (c) 2026 Avetis Zakharyan and
// Humanoit contributors. See THIRD_PARTY_NOTICES.md.
// Changed: TypeScript, asynchronous measurements, a time budget, one probe size per setting,
// and Broyden updates of the derivatives for slow measurements.

export interface Param {
  lo: number;
  hi: number;
  /** How far to move for the numerical derivative. */
  probe?: number;
}
export interface Controls<M> {
  params: Param[];
  initial?: number[];
  probe: number;
  penalty: number;
  /** Settings are rounded to this step, so a result can be typed in by hand. */
  quantum: number;
  iterations: number;
  /** Measure the derivatives again after this many steps. */
  refresh?: number;
  /** Correct the derivatives after every trial instead. For measurements that are slow. */
  secant?: boolean;
  valid?: (x: number[], model: M) => boolean;
  /** Sees every accepted step. The caller decides which one is best by its own measure. */
  observe?: (x: number[], model: M, error: number) => void;
  stop?: () => boolean;
}
/** `model` may be a getter: it is read for accepted steps only. */
export interface Measured<M> { readonly model: M; residual: number[] }

const clamp = (v: number, l: number, h: number) => Math.min(h, Math.max(l, v));
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let v = 0;
  for (let i = 0; i < a.length; i++) v += a[i]! * b[i]!;
  return v;
};
export const sumOfSquares = (v: number[]) => dot(v, v);

/** Limits how much a single bad observation can pull. */
export const robust = (d: number, k: number) => d * Math.sqrt(2 / (1 + Math.hypot(1, d / k)));

/**
 * Box-constrained damped least squares. Gauss-Seidel in the small normal
 * system lets the other settings compensate when one hits a limit.
 */
export function step(cols: number[][], rhs: number[], x: number[], params: Param[], penalty: number): number[] {
  const n = x.length, d = new Array<number>(n).fill(0), g = new Float64Array(n);
  const H = x.map(() => new Float64Array(n));
  for (let i = 0; i < n; i++) {
    g[i] = dot(cols[i]!, rhs) - penalty * x[i]!;
    for (let j = 0; j <= i; j++) H[i]![j] = H[j]![i] = dot(cols[i]!, cols[j]!);
    H[i]![i]! += penalty + 0.003;
  }
  for (let k = 0; k < 56; k++) for (let i = 0; i < n; i++) {
    const { lo, hi } = params[i]!;
    d[i] = clamp(d[i]! + (g[i]! - dot(H[i]!, d)) / H[i]![i]!, Math.max(-24, lo - x[i]!), Math.min(24, hi - x[i]!));
  }
  return d;
}

/**
 * Numerical derivatives go through the real, posed character. Reusing columns
 * between steps is cheap where the response is nearly linear.
 */
export async function solve<M>(controls: Controls<M>, evaluate: (x: number[]) => Measured<M> | Promise<Measured<M>>) {
  const { params, valid, penalty, quantum, iterations, refresh = Infinity, secant = false, stop = () => false } = controls;
  let x = [...(controls.initial ?? params.map(() => 0))];
  let current = (await evaluate(x)).residual;
  const start = sumOfSquares(current);
  if (!Number.isFinite(start)) throw new Error('Invalid measurements.');
  let cost = start + penalty * sumOfSquares(x), cols: number[][] | undefined, steps = 0, fresh = false;
  for (let iteration = 0; iteration < iterations && params.length && cost > 1e-4 && !stop(); iteration++) {
    if (!cols || iteration % refresh === 0) {
      cols = [];
      fresh = true;
      for (const [i, p] of params.entries()) {
        const probe = p.probe ?? controls.probe, y = [...x];
        y[i] = clamp(y[i]! + (p.hi - y[i]! >= probe ? probe : -probe), p.lo, p.hi);
        const d = y[i]! - x[i]!;
        if (!d) cols.push(current.map(() => 0));
        else {
          const { residual } = await evaluate(y);
          cols.push(residual.map((r, k) => (r - current[k]!) / d));
        }
        if (stop()) return { x, start, end: sumOfSquares(current), steps };
      }
    }
    const delta = step(cols, current.map((v) => -v), x, params, penalty);
    let accepted = false;
    for (const scale of [1, 0.5, 0.25, 0.125, 0.0625]) {
      const y = x.map((v, i) => clamp(Math.round((v + scale * delta[i]!) / quantum) * quantum, params[i]!.lo, params[i]!.hi));
      if (y.every((v, i) => v === x[i])) continue;
      const trial = await evaluate(y), { residual } = trial;
      const loss = sumOfSquares(residual) + penalty * sumOfSquares(y);
      if (secant && residual.length === current.length) {
        // Every step also shows how the residual really moved. Broyden's update keeps the slopes usable for longer.
        const d = y.map((v, i) => v - x[i]!), size = sumOfSquares(d), off = residual.map((r, k) => r - current[k]! - cols!.reduce((s, c, i) => s + c[k]! * d[i]!, 0));
        cols = cols.map((c, i) => (d[i] ? c.map((v, k) => v + (off[k]! * d[i]!) / size) : c));
      }
      if (!(loss < cost - 1e-5) || (valid && !valid(y, trial.model))) continue;
      [x, current, cost, accepted] = [y, residual, loss, true];
      steps++;
      controls.observe?.(x, trial.model, sumOfSquares(current));
      break;
    }
    // Measure again before giving up on corrected derivatives.
    if (!accepted) {
      if (!secant || fresh) break;
      cols = undefined;
    }
    fresh = false;
  }
  return { x, start, end: sumOfSquares(current), steps };
}
