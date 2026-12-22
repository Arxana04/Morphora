// Small derivative-free search: try one setting at a time, keep only what lowers the error.
export interface Knob {
  key: string;
  min: number;
  max: number;
  /** First step. It halves until `finest`. */
  step: number;
  finest: number;
}
export interface Budget {
  /** True when time is up or the user changed something. */
  stop: () => boolean;
}

export async function descend<T extends Record<string, number>>(start: T, knobs: Knob[], error: (values: T) => number | Promise<number>, { stop }: Budget, least = 1e-4) {
  let best = { ...start }, low = await error(best), tries = 1;
  const before = low;
  const scale = new Map(knobs.map((k) => [k.key, k.step]));
  for (;;) {
    let moved = false;
    for (const { key, min, max } of knobs) {
      const step = scale.get(key)!;
      for (const sign of [1, -1]) {
        let reach = step, better = false;
        // Keep going the same way for as long as it helps.
        while (!stop()) {
          const value = Math.min(max, Math.max(min, Math.round((best[key]! + sign * reach) * 1000) / 1000));
          if (value === best[key]) break;
          const next = { ...best, [key]: value }, e = await error(next);
          tries++;
          if (!(e < low - least)) break;
          [best, low, better, moved] = [next, e, true, true];
          reach *= 1.5;
        }
        if (better) break;
      }
      if (stop()) return { values: best, before, after: low, tries };
    }
    if (!moved) {
      if (knobs.every((k) => scale.get(k.key)! <= k.finest)) return { values: best, before, after: low, tries };
      for (const k of knobs) scale.set(k.key, Math.max(k.finest, scale.get(k.key)! / 2));
    }
  }
}
