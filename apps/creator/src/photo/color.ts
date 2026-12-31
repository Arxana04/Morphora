// Color maths for reading a character image. No DOM, no randomness.

/** RGBA pixels, as in ImageData. */
export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}
export type Lab = readonly [number, number, number];

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

export function rgbToLab(r: number, g: number, b: number): Lab {
  const R = LINEAR[r]!, G = LINEAR[g]!, B = LINEAR[b]!;
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function labToHex([L, a, b]: Lab): string {
  const y = (L + 16) / 116, x = y + a / 500, z = y - b / 200;
  const g = (t: number) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  const X = g(x) * 0.95047, Y = g(y), Z = g(z) * 1.08883;
  return toHex([
    3.2406 * X - 1.5372 * Y - 0.4986 * Z,
    -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
    0.0557 * X - 0.204 * Y + 1.057 * Z,
  ].map((c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(c, 0) ** (1 / 2.4) - 0.055)));
}

export function toHex(rgb: readonly number[]): string {
  return '#' + rgb.slice(0, 3).map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function hexToLab(hex: string): Lab {
  const n = parseInt(hex.slice(1), 16);
  return rgbToLab((n >> 16) & 255, (n >> 8) & 255, n & 255);
}

/** Color difference. `light` below 1 forgives shading, which mostly changes lightness. */
export function distance(p: Lab, q: Lab, light = 1): number {
  return Math.hypot((p[0] - q[0]) * light, p[1] - q[1], p[2] - q[2]);
}

export const chroma = (c: Lab) => Math.hypot(c[1], c[2]);
export const hue = (c: Lab) => (Math.atan2(c[2], c[1]) * 180) / Math.PI;

/** Interleaved L, a, b for every pixel. */
export function toLab({ data, width, height }: Pixels): Float32Array {
  const out = new Float32Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    out.set(rgbToLab(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!), i * 3);
  }
  return out;
}

export const labAt = (lab: Float32Array, i: number): Lab => [lab[i * 3]!, lab[i * 3 + 1]!, lab[i * 3 + 2]!];

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))]!;
}

/** Per-channel median of the pixels between two lightness percentiles. */
export function typicalColor(colors: Lab[], from = 0, to = 1): Lab {
  const sorted = [...colors].sort((p, q) => p[0] - q[0]);
  const part = sorted.slice(Math.floor(from * sorted.length), Math.max(Math.floor(from * sorted.length) + 1, Math.ceil(to * sorted.length)));
  return [0, 1, 2].map((k) => percentile(part.map((c) => c[k]!), 0.5)) as unknown as Lab;
}

export interface Swatch {
  color: Lab;
  /** Fraction of the sampled pixels. */
  share: number;
}

/** Deterministic k-means: farthest-point start, then merge clusters closer than `merge`. */
export function palette(colors: Lab[], k = 5, merge = 12, light = 0.7): Swatch[] {
  if (!colors.length) return [];
  const step = Math.max(1, Math.floor(colors.length / 4000));
  const points = colors.filter((_, i) => i % step === 0);
  const centers: Lab[] = [typicalColor(points)];
  while (centers.length < k) {
    let best = -1, far = merge;
    points.forEach((p, i) => {
      const d = Math.min(...centers.map((c) => distance(p, c, light)));
      if (d > far) [best, far] = [i, d];
    });
    if (best < 0) break;
    centers.push(points[best]!);
  }
  let count: number[] = [];
  for (let round = 0; round < 10; round++) {
    const sum = centers.map(() => [0, 0, 0]);
    count = centers.map(() => 0);
    for (const p of points) {
      let c = 0;
      for (let j = 1; j < centers.length; j++) if (distance(p, centers[j]!, light) < distance(p, centers[c]!, light)) c = j;
      count[c]!++;
      for (let j = 0; j < 3; j++) sum[c]![j]! += p[j]!;
    }
    sum.forEach((s, j) => count[j] && (centers[j] = s.map((v) => v / count[j]!) as unknown as Lab));
  }
  const found = centers.map((color, j) => ({ color, share: count[j]! / points.length })).filter((s) => s.share > 0).sort((p, q) => q.share - p.share);
  const out: Swatch[] = [];
  for (const s of found) {
    const near = out.find((o) => distance(o.color, s.color, light) < merge);
    if (!near) out.push(s);
    else {
      const total = near.share + s.share;
      near.color = near.color.map((v, j) => (v * near.share + s.color[j]! * s.share) / total) as unknown as Lab;
      near.share = total;
    }
  }
  return out.sort((p, q) => q.share - p.share);
}
