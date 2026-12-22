// Adapted from Humanoit (https://github.com/azakhary/humanoit), src/app/auto-align/projection.js
// (estimateCamera), drawing-camera.js and geometry.js (register). MIT License,
// Copyright (c) 2026 Avetis Zakharyan and Humanoit contributors. See THIRD_PARTY_NOTICES.md.
// Changed: TypeScript, one projection without the reference board, registration in 2D points.

/** A camera that looks at a pivot. `inverse` is one over its distance in metres, 0 for no perspective. */
export interface Lens { inverse: number; pitch: number; yaw: number }
export const straight: Lens = { inverse: 0, pitch: 0, yaw: 0 };

/** Keeps the scale at the pivot, so only depth and the viewing angle change the picture. */
export function project({ inverse, pitch, yaw }: Lens, pivot: number) {
  const a = (yaw * Math.PI) / 180, b = (pitch * Math.PI) / 180;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  return (x: number, y: number, z: number, out: [number, number]) => {
    const u = x * ca + z * sa, d = z * ca - x * sa, v = y - pivot;
    const up = v * cb - d * sb, near = d * cb + v * sb;
    const scale = 1 / Math.max(0.2, 1 - near * inverse);
    out[0] = u * scale;
    out[1] = pivot + up * scale;
  };
}

/**
 * Searches in inverse distance and pitch with the body locked, so a lens change
 * is not explained by other limb lengths. Needs evidence beyond pixel noise.
 */
export function estimateLens(score: (lens: Lens) => number): { lens: Lens; before: number; after: number } | null {
  const before = score(straight);
  let best = before, lens: Lens | undefined;
  const seen = new Set<string>();
  const trial = (inverse: number, pitch: number) => {
    // Nearer than about 4 m the search explains wide clothes instead of a camera.
    if (inverse <= 0 || inverse > 0.25 || Math.abs(pitch) > 16) return;
    const next = { inverse: Math.round(inverse * 1e4) / 1e4, pitch, yaw: 0 }, id = `${next.inverse}:${pitch}`;
    if (seen.has(id)) return;
    seen.add(id);
    const value = score(next);
    if (value > best) [best, lens] = [value, next];
  };
  for (const d of [16, 8, 5, 4]) for (const pitch of [0, -8, 8]) trial(1 / d, pitch);
  if (!lens || best < before + 0.005) return null;
  for (const size of [0.05, 0.025, 0.0125]) {
    const { inverse, pitch }: Lens = lens;
    for (const sign of [-1, 1]) {
      trial(inverse + sign * size, pitch);
      trial(inverse, pitch + sign * size * 80);
    }
  }
  // At the edge of the range it stands in for something else, such as loose clothes.
  if (best <= before + 0.012 || lens.inverse > 0.24 || Math.abs(lens.pitch) > 15) return null;
  const level = lens;
  for (const yaw of [-6, -3, 3, 6]) {
    const candidate = { ...level, yaw }, value = score(candidate) - 0.0005 * Math.abs(yaw);
    if (value > best) [best, lens] = [value, candidate];
  }
  return { lens, before, after: best };
}

export interface Pair { photo: { x: number; y: number }; model: { x: number; y: number }; weight: number }
export interface Placement { height: number; angle: number; at: (p: { x: number; y: number }) => { x: number; y: number } }

/** Weighted similarity: moves, scales and, with `roll`, turns the photo onto the model. */
export function register(rows: Pair[], roll: boolean): Placement {
  let sx = 0, sy = 0, tx = 0, ty = 0, sum = 0;
  for (const { photo: p, model: q, weight: w } of rows) {
    sx += w * p.x; sy += w * p.y; tx += w * q.x; ty += w * q.y; sum += w;
  }
  sx /= sum; sy /= sum; tx /= sum; ty /= sum;
  let dot = 0, cross = 0, energy = 0;
  for (const { photo: p, model: q, weight: w } of rows) {
    const x = p.x - sx, y = p.y - sy, u = q.x - tx, v = q.y - ty;
    dot += w * (x * u + y * v);
    cross += w * (x * v - y * u);
    energy += w * (x * x + y * y);
  }
  const angle = roll ? Math.atan2(cross, dot) : 0, c = Math.cos(angle), s = Math.sin(angle);
  const height = (c * dot + s * cross) / energy;
  if (!(height > 0) || !Number.isFinite(height)) throw new Error('Could not register this view.');
  const x = tx - height * (c * sx - s * sy), y = ty - height * (s * sx + c * sy);
  return { height, angle, at: (p) => ({ x: x + height * (c * p.x - s * p.y), y: y + height * (s * p.x + c * p.y) }) };
}
