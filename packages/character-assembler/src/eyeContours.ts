import { rubyDoll } from './rubyDoll.js';
import { pinkDoll } from './pinkDoll.js';
import type { resolveEyelids } from './eyelids.js';

// Evaluate the quadratic and cubic segments of our authored eyelid paths
// at matching horizontal positions. The lower path runs from inside to outside.
function contour(path: string, start: readonly number[], x: number) {
  let [px, py] = start as [number, number];
  for (const [segment] of path.matchAll(/[MLCQ][^MLCQ]+/g)) {
    const coords = segment.slice(1).trim().split(/\s+/).map(Number);
    const end = coords.at(-2)!;
    if (segment[0] !== 'M' && (x - px) * (x - end) <= 0) {
      const at = (axis: number, t: number) => {
        const values = [axis ? py : px, ...coords.filter((_, i) => i % 2 === axis)];
        for (let n = values.length - 1; n > 0; n--)
          for (let i = 0; i < n; i++) values[i] = values[i]! * (1 - t) + values[i + 1]! * t;
        return values[0]!;
      };
      let low = 0,
        high = 1;
      for (let i = 0; i < 22; i++) {
        const t = (low + high) / 2;
        if (at(0, t) < x === end > px) low = t;
        else high = t;
      }
      return at(1, (low + high) / 2);
    }
    px = end;
    py = coords.at(-1)!;
  }
  return py;
}

// Original Alex V2 aperture. Keep both corners fixed to the painted portrait
// when sampling the rest pose and the animated lids.
const alexPortrait = {
  id: 'composed',
  upper: 'M194 313 L211 322 Q345 319 450 376',
  lower: 'C411 448 222 452 194 313',
};

type Landmark = { x: number; upper: number; lower: number; seam: number };
const cache = new Map<string, readonly Landmark[]>();

/** Canonical UV0 space. FacePlan maps these local landmarks to each edited eye. */
export function eyeContours(anya: boolean, composed: boolean, styleId?: string) {
  const style = anya
    ? [rubyDoll, pinkDoll].find((s) => s.id === styleId)
    : composed ? alexPortrait : undefined;
  const key = style?.id ?? (anya ? 'anya' : 'alex');
  const cached = cache.get(key);
  if (cached) return cached;
  const coords = style ? style.upper.match(/\d+/g)!.map(Number) : undefined;
  const start = coords?.[0] ?? 216;
  const end = coords?.at(-2) ?? 446;
  const samples = Array.from({ length: 17 }, (_, i) => {
    const t = i / 16,
      arc = 4 * t * (1 - t),
      x = start + t * (end - start);
    const outer = anya ? 315 : 327;
    const chord = outer + (378 - outer) * t;
    let upper = chord - arc * (anya ? 69 : 42);
    let lower = chord + arc * (anya ? 98 : 76);
    if (style && coords) {
      upper = contour(style.upper, coords, x);
      lower = i === 0 || i === 16 ? upper : contour(style.lower, coords.slice(-2), x);
    }
    if (!Number.isFinite(upper + lower) || lower < upper) throw new Error('Invalid lid calibration: ' + key);
    return { x, upper, lower, seam: upper + 0.8 * (lower - upper) };
  });
  cache.set(key, samples);
  return samples;
}

// Portrait travel is half the native morph calibration.
const portraitTravel = 0.5;
export function resolveContour(
  base: readonly Landmark[],
  intent: ReturnType<typeof resolveEyelids>,
  out: Float32Array,
  offsetIndex = 0,
) {
  for (let i = 0; i < base.length; i++) {
    const { upper, lower } = base[i]!;
    const t = i / (base.length - 1),
      height = lower - upper;
    const offset = height * (intent.gaze * 0.045 + intent.tilt * (t - 0.5) * 0.16);
    const top = upper + height * (intent.contact * portraitTravel * 0.83 - intent.opening * 0.13) + offset;
    const bottom =
      lower -
      height * (intent.contact * portraitTravel * 0.17 + intent.cheek * 0.09 - intent.opening * 0.04) +
      offset * 0.35;
    const gap = Math.max(0, bottom - top);
    out[offsetIndex + 4 * i] = top;
    out[offsetIndex + 4 * i + 1] = top + gap;
    out[offsetIndex + 4 * i + 2] = top + gap * (0.8 - 0.58 * intent.cheek);
    out[offsetIndex + 4 * i + 3] = upper;
  }
}
