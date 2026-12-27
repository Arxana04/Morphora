// A close-up of the same drawing holds more detail than the full figure. This finds where the close-up lies on the
// full figure and lays it over an enlarged copy, so that one picture has both.
import type { Art } from '../puppet/picture/pixels';

export interface Placement { /** Pixels of the close-up per pixel of the figure. */ scale: number; x: number; y: number; /** Mean colour difference where they overlap, 0 to 255. */ error: number }

/** Half-size copies, sharpest first. */
function pyramid(a: Art): Art[] {
  const out = [a];
  while (Math.min(out.at(-1)!.width, out.at(-1)!.height) > 90 && out.length < 6) {
    const s = out.at(-1)!, w = s.width >> 1, h = s.height >> 1, data = new Uint8ClampedArray(4 * w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) { const i = 4 * (2 * y * s.width + 2 * x) + k; data[4 * (y * w + x) + k] = (s.data[i]! + s.data[i + 4]! + s.data[i + 4 * s.width]! + s.data[i + 4 * s.width + 4]!) / 4; }
    out.push({ width: w, height: h, data });
  }
  return out;
}

export function sampleArt({ width: w, height: h, data }: Art, x: number, y: number, out: number[] | Float32Array, at = 0): void {
  const cx = Math.min(w - 1.001, Math.max(0, x)), cy = Math.min(h - 1.001, Math.max(0, y)), i = Math.floor(cx), j = Math.floor(cy), u = cx - i, v = cy - j, p = 4 * (j * w + i), q = p + 4 * w;
  for (let k = 0; k < 4; k++) out[at + k] = (1 - v) * ((1 - u) * data[p + k]! + u * data[p + 4 + k]!) + v * ((1 - u) * data[q + k]! + u * data[q + 4 + k]!);
}

/** Difference of the overlap for one placement. Coordinates are those of the full-size pictures. */
function differ(figure: Art, close: Art, fs: number, cs: number, scale: number, x: number, y: number, step: number): number {
  let sum = 0, n = 0; const a = [0, 0, 0, 0], b = [0, 0, 0, 0];
  for (let j = 2; j < close.height - 2; j += step) for (let i = 2; i < close.width - 2; i += step) {
    const fx = (x + (i * cs) / scale) / fs, fy = (y + (j * cs) / scale) / fs;
    if (fx < 0 || fy < 0 || fx > figure.width - 1 || fy > figure.height - 1) { sum += 60; n++; continue; }
    sampleArt(figure, fx, fy, a); sampleArt(close, i, j, b);
    sum += Math.min(120, (Math.abs(a[0]! - b[0]!) + Math.abs(a[1]! - b[1]!) + Math.abs(a[2]! - b[2]!)) / 3); n++;
  }
  return sum / Math.max(1, n);
}

/** Starts from a rough placement and refines it from coarse to fine. */
export function register(figure: Art, close: Art, start: { scale: number; x: number; y: number }): Placement {
  const f = pyramid(figure), c = pyramid(close); let best: Placement = { ...start, error: Infinity };
  for (let level = Math.min(f.length, c.length) - 1; level >= 0; level--) {
    const fig = f[level]!, near = c[level]!, size = 2 ** level, step = Math.max(1, Math.round(Math.sqrt((near.width * near.height) / 5000)));
    const test = (scale: number, x: number, y: number) => { const error = differ(fig, near, size, size, scale, x, y, step); if (error < best.error) { best = { scale, x, y, error }; return true; } return false; };
    best.error = Infinity; test(best.scale, best.x, best.y);
    let move = 3 * size, zoom = level > 1 ? 0.06 : (1.5 * size) / near.width;
    for (let k = 0; k < 60 && move > 0.12; k++) {
      const { scale, x, y } = best, wide = (near.width * size) / 2, tall = (near.height * size) / 2; let better = false;
      for (const [dx, dy] of [[move, 0], [-move, 0], [0, move], [0, -move], [move, move], [-move, -move], [move, -move], [-move, move]] as const) better = test(scale, x + dx, y + dy) || better;
      // A change of scale keeps the middle of the close-up in place.
      for (const z of [1 + zoom, 1 / (1 + zoom)]) { const b = best, s = b.scale * z; better = test(s, b.x + wide / b.scale - wide / s, b.y + tall / b.scale - tall / s) || better; }
      if (!better) { move /= 2; zoom /= 2; }
    }
  }
  return best;
}

/** The figure enlarged by `scale`, with the close-up laid over it. The rim of the close-up blends in. */
export function overlay(figure: Art, close: Art, { scale, x, y }: Placement, limit = 2400): Art {
  const k = Math.min(scale, limit / Math.max(figure.width, figure.height)), width = Math.round(figure.width * k), height = Math.round(figure.height * k), data = new Uint8ClampedArray(4 * width * height), a = [0, 0, 0, 0], b = [0, 0, 0, 0];
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const fx = (i + 0.5) / k - 0.5, fy = (j + 0.5) / k - 0.5, cx = (fx - x) * scale, cy = (fy - y) * scale;
    sampleArt(figure, fx, fy, a);
    const inside = Math.min(cx - 4, cy - 4, close.width - 5 - cx, close.height - 5 - cy), t = Math.min(1, Math.max(0, inside / 14));
    if (t > 0) { sampleArt(close, cx, cy, b); for (let q = 0; q < 4; q++) a[q] = (1 - t) * a[q]! + t * b[q]!; }
    data.set(a.map(Math.round), 4 * (j * width + i));
  }
  return { width, height, data };
}
