import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three';

// Generators ported from Humanoit, https://github.com/azakhary/humanoit
// Copyright (c) 2026 Avetis Zakharyan and Humanoit contributors. MIT License,
// see THIRD_PARTY_NOTICES.md. Only code was ported: no maps, models or presets.
// Changes: TypeScript, synchronous, and packed into Morphora's detail layout.

export interface Tile {
  data: Uint8Array;
  width: number;
  height: number;
}
const TAU = Math.PI * 2;
const sat = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, v: number) => {
  const t = sat((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const bell = (x: number) => Math.exp(-x * x);

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Periodic low-frequency noise from integer-frequency waves, roughly in [-1, 1]. */
function lowNoise(r: () => number, n: number, waves: number, maxK: number) {
  const out = new Float32Array(n * n),
    cs = new Float32Array(n),
    sn = new Float32Array(n);
  let norm = 0;
  for (let w = 0; w < waves; w++) {
    const kx = Math.round((r() * 2 - 1) * maxK),
      ky = Math.round((r() * 2 - 1) * maxK) || 1;
    const ph = r() * TAU,
      amp = 1 / (1 + Math.hypot(kx, ky));
    norm += amp;
    for (let x = 0; x < n; x++) {
      const a = (TAU * kx * x) / n;
      cs[x] = Math.cos(a);
      sn[x] = Math.sin(a);
    }
    for (let y = 0, i = 0; y < n; y++) {
      const b = (TAU * ky * y) / n + ph,
        cb = Math.cos(b) * amp,
        sb = Math.sin(b) * amp;
      for (let x = 0; x < n; x++, i++) out[i]! += cs[x]! * cb - sn[x]! * sb;
    }
  }
  for (let i = 0; i < out.length; i++) out[i]! /= norm;
  return out;
}

/** Width of the skin tile in millimetres. Depths below are millimetres too. */
export const RELIEF_MM = 55;

/** Skin microrelief: a cellular furrow network plus pores of varied size. RG = dh/dx, dh/dy as v = 128 + 254 * slope, B = cavity depth. */
export function reliefTile(variation = 2, n = 512): Tile {
  const r = rng(Math.imul((variation % 9) + 1, 0x9e3779b9));
  const px = RELIEF_MM / n;
  const gx = 30 + Math.floor(r() * 16);
  const gy = Math.max(8, Math.round(gx * (0.75 + r() * 0.5)));
  const furrowW = 0.2 + r() * 0.14,
    furrowD = 0.018 + r() * 0.02;
  const poreCount = 120 + Math.floor(r() * 300);
  const lowAmp = 0.006 + r() * 0.008;
  const low = lowNoise(r, n, 6, 4),
    mod = lowNoise(r, n, 5, 6);
  const pts = new Float32Array(gx * gy * 2);
  for (let i = 0; i < pts.length; i++) pts[i] = r();

  // Furrow depth from the distance between the two nearest cells.
  const dep = new Float32Array(n * n);
  const sx = RELIEF_MM / gx,
    sy = RELIEF_MM / gy;
  for (let y = 0, i = 0; y < n; y++) {
    const cv = (y / n) * gy,
      cy = Math.floor(cv);
    for (let x = 0; x < n; x++, i++) {
      const cu = (x / n) * gx,
        cx = Math.floor(cu);
      let f1 = 1e9,
        f2 = 1e9;
      for (let oy = -1; oy <= 1; oy++) {
        const row = ((cy + oy + gy) % gy) * gx;
        for (let ox = -1; ox <= 1; ox++) {
          const k = (row + ((cx + ox + gx) % gx)) * 2;
          const dx = (cx + ox + pts[k]! - cu) * sx,
            dy = (cy + oy + pts[k + 1]! - cv) * sy;
          const d = dx * dx + dy * dy;
          if (d < f1) {
            f2 = f1;
            f1 = d;
          } else if (d < f2) f2 = d;
        }
      }
      const t = (Math.sqrt(f2) - Math.sqrt(f1)) / furrowW;
      if (t < 1) dep[i] = furrowD * (0.65 + 0.35 * mod[i]!) * (1 - t) * (1 - t);
    }
  }
  // Pore pits, splatted with wraparound.
  for (let p = 0; p < poreCount; p++) {
    const cx = r() * n,
      cy = r() * n;
    const rad = (0.1 + r() * r() * 0.22) / px,
      d0 = 0.015 + r() * 0.045;
    const span = Math.ceil(rad * 2.6),
      inv = 1 / (rad * rad);
    const x0 = Math.floor(cx),
      y0 = Math.floor(cy);
    for (let oy = -span; oy <= span; oy++) {
      const yy = y0 + oy,
        dy = yy - cy,
        row = (((yy % n) + n) % n) * n;
      for (let ox = -span; ox <= span; ox++) {
        const xx = x0 + ox,
          dx = xx - cx;
        dep[row + (((xx % n) + n) % n)]! += d0 * Math.exp(-(dx * dx + dy * dy) * inv);
      }
    }
  }
  const h = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) h[i] = low[i]! * lowAmp - dep[i]!;
  const out = new Uint8Array(n * n * 4);
  const k = 254 / (2 * px),
    cav = 255 / 0.06;
  const byte = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.floor(v + 0.5));
  for (let y = 0, i = 0, o = 0; y < n; y++) {
    const yu = ((y + n - 1) % n) * n,
      yd = ((y + 1) % n) * n,
      yr = y * n;
    for (let x = 0; x < n; x++, i++, o += 4) {
      out[o] = byte(128 + (h[yr + ((x + 1) % n)]! - h[yr + ((x + n - 1) % n)]!) * k);
      out[o + 1] = byte(128 + (h[yd + x]! - h[yu + x]!) * k);
      out[o + 2] = byte(dep[i]! * cav);
      out[o + 3] = 255;
    }
  }
  return { data: out, width: n, height: n };
}

/** Layered value noise on a torus, so dye stays continuous across tile edges. */
export function textileDye(size: number, first: number, noise: () => number) {
  const dye = new Float32Array(size * size);
  for (let n = first; n <= size; n *= 2) {
    const grid = Float32Array.from({ length: n * n }, noise);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const a = (x * n) / size,
          b = (y * n) / size,
          i = Math.floor(a),
          j = Math.floor(b);
        const u = a - i,
          v = b - j,
          r = (i + 1) % n,
          t = (j + 1) % n;
        dye[y * size + x]! +=
          (1 - v) * ((1 - u) * grid[j * n + i]! + u * grid[j * n + r]!) + v * ((1 - u) * grid[t * n + i]! + u * grid[t * n + r]!);
      }
  }
  return dye;
}
/** The LCG used by the textile generators, centred on zero. */
export function textileNoise(seed = 0x3fc44) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5;
}

/** Seamless 2/2 twill with crowned, twisted yarns that each take the dye differently. RG = slope, B = yarn brightness, A = dye. */
export function twillTile(size = 512, threads = 64): Tile {
  const step = size / threads;
  const noise = textileNoise();
  const heights = new Float32Array(size * size);
  const data = new Uint8ClampedArray(4 * size * size);
  const index = (x: number, y: number) => ((y + size) % size) * size + ((x + size) % size);
  const dye = textileDye(size, 8, noise);
  const warp = Float32Array.from({ length: threads }, noise);
  const weft = Float32Array.from({ length: threads }, noise);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const k = index(x, y),
        i = Math.floor(x / step),
        j = Math.floor(y / step);
      const u = (x + 0.5) / step - i - 0.5,
        v = (y + 0.5) / step - j - 0.5;
      const over = (i - j + threads) % 4 < 2;
      const a = over ? u : v,
        b = over ? v : u;
      const thread = over ? warp[i]! : weft[j]!;
      const twist = Math.sin(16 * a + 6.283 * b + thread * 5);
      const crown = Math.sqrt(Math.max(0, 1 - 4 * a * a));
      const bend = Math.sin((i - j + u - v + 0.5) * Math.PI * 0.5);
      const h = 0.61 * crown + 0.39 * Math.abs(bend);
      heights[k] = h + 0.045 * twist + 0.13 * noise();
      data[4 * k + 2] = 127 + 203 * (h - 0.73) + 24 * twist + 48 * thread + 62 * noise() + (over ? 17 : -17);
      data[4 * k + 3] = 127 + 78 * dye[k]!;
    }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const k = index(x, y);
      data[4 * k] = 127.5 + 202 * (heights[index(x - 1, y)]! - heights[index(x + 1, y)]!);
      data[4 * k + 1] = 127.5 + 202 * (heights[index(x, y - 1)]! - heights[index(x, y + 1)]!);
    }
  return { data: new Uint8Array(data.buffer), width: size, height: size };
}

/**
 * Brushed cotton loopback: knit loops under slubs, nap, lint and flecks. The
 * original evaluates this per pixel in garment space; Morphora's garments lack
 * those coordinates, so the same frequencies are baked into one wrapped tile.
 */
export function loopbackTile(size = 512, tile = 0.045): Tile {
  const noise = textileNoise(0x51a7);
  // Cells per tile for the original per-metre frequencies.
  const field = (perMetre: number) => {
    const n = Math.max(2, Math.round((perMetre * tile * 14) / 7.5));
    const grid = Float32Array.from({ length: n * n }, noise);
    return (x: number, y: number) => {
      const a = x * n,
        b = y * n,
        i = Math.floor(a),
        j = Math.floor(b);
      const u = smooth(0, 1, a - i),
        v = smooth(0, 1, b - j),
        r = (i + 1) % n,
        t = (j + 1) % n;
      return lerp(lerp(grid[(j % n) * n + (i % n)]!, grid[(j % n) * n + r]!, u), lerp(grid[t * n + (i % n)]!, grid[t * n + r]!, u), v);
    };
  };
  const [fade, cloud, nap, lint, flake, fleck] = [45, 105, 190, 485, 1010, 1850].map(field) as ReturnType<typeof field>[];
  const loopsX = Math.round(757 * tile),
    loopsY = Math.round(938 * tile);
  const out = new Uint8Array(size * size * 4);
  const byte = (v: number) => Math.round(255 * sat(v));
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size,
        v = (y + 0.5) / size,
        k = 4 * (y * size + x);
      const lx = u * loopsX * TAU,
        ly = v * loopsY * TAU;
      const leg = lx + 0.87 * Math.sin(ly) * Math.sin(lx);
      const l = lint!(u, v),
        f = flake!(u, v),
        n = nap!(u, v),
        c = cloud!(u, v);
      const pad = 0.24 * Math.cos(leg);
      const grain = 0.079 * fade!(u, v) + 0.086 * c + 0.197 * n + 0.25 * l + 0.73 * f + 0.36 * fleck!(u, v);
      out[k] = byte(0.5 + 0.5 * (0.3 * Math.sin(leg) + 0.32 * l) * 0.8);
      out[k + 1] = byte(0.5 + 0.5 * (0.3 * Math.cos(ly) * Math.sin(lx) + 0.32 * f) * 0.8);
      out[k + 2] = byte(0.72 + 0.62 * (grain + 0.5 * pad));
      out[k + 3] = byte(0.5 + 0.9 * (0.5 * n + 0.32 * l + 0.4 * c));
    }
  return { data: out, width: size, height: size };
}

/** Radii covered by the eye tile, measured from its centre in iris radii. */
export const EYE_SPAN = 2.1;

/**
 * Tortuous vessels that split as they approach the limbus, as a field in [0, 1].
 * Lengths are millimetres on a globe whose iris radius is 6 mm.
 */
function tributaries(size: number, rand: () => number) {
  const mm = size / (2 * EYE_SPAN * 6);
  const field = new Float32Array(size * size);
  function grow(x: number, y: number, a: number, r: number, length: number, depth: number) {
    let next = 0.32 + rand() * 0.95,
      bearing = a,
      turn = 0;
    const phase = rand() * TAU;
    for (let d = 0; d < length; d += 0.045) {
      const d2 = x * x + y * y;
      if (d2 < 40 || d2 > 18 * 18) break;
      const taper = smooth(0, 0.55, 1 - d / length);
      const u = x * mm + size / 2,
        v = y * mm + size / 2;
      const radius = 0.7 + mm * r * (0.24 + 0.58 * taper);
      const gain = taper * Math.min(1, r * 25) * (depth === 2 ? smooth(0, 2.5, d) : 1);
      const span = Math.ceil(radius * 1.65);
      for (let j = Math.max(0, Math.floor(v) - span); j <= Math.min(size - 1, v + span); j++)
        for (let i = Math.max(0, Math.floor(u) - span); i <= Math.min(size - 1, u + span); i++) {
          const q = ((i - u) ** 2 + (j - v) ** 2) / (radius * radius);
          field[i + j * size] = Math.max(field[i + j * size]!, gain / (1 + q * (1 + 0.6 * q)));
        }
      turn = 0.72 * turn + (rand() - 0.5) * 0.28;
      bearing += turn + 0.063 * (a - bearing) + 0.048 * Math.sin(9 * d + phase);
      x += 0.045 * Math.cos(bearing);
      y += 0.045 * Math.sin(bearing);
      if (depth && d > next && length - d > 1) {
        grow(x, y, bearing + (rand() < 0.5 ? 1 : -1) * (0.4 + rand() * 0.9), r * 0.67, (length - d) * (0.4 + rand() * 0.55), depth - 1);
        next = d + 0.46 + rand() * 1.45;
      }
    }
  }
  const count = 40;
  for (let j = 0; j < count; j++) {
    const a = (TAU * (j + rand())) / count,
      d = 10.1 + 3 * rand();
    grow(d * Math.cos(a), d * Math.sin(a), a + Math.PI + (rand() - 0.5) * 0.75, 0.013 + 0.042 * rand(), 3.4 + 3 * rand(), 2);
  }
  return field;
}

/**
 * Anterior iris: radial fibre bundles that fork at the collarette, crypts and
 * contraction furrows. R = structure, G = occlusion, B = pigment blend from
 * collarette to limbus, A = layer height. Outside the limbus R holds the vessels of the
 * sclera instead. The fibre parameters are Morphora's own, not one of the saved choices.
 */
export function eyeTile(size = 512): Tile {
  const [seed, bundles, collar, depth, furrows, curl, contrast] = [2203, 96, 0.55, 0.62, 0.8, 0.45, 1.25] as const;
  const next = rng(seed),
    table = Float32Array.from({ length: 32768 }, () => 2 * next() - 1);
  // Wrap the azimuth before interpolation; radial phases stay independent.
  function noise(a: number, n: number, y: number) {
    const x = (a + 2) * n,
      ix = Math.floor(x),
      iy = Math.floor(y);
    const t = x - ix,
      r = y - iy,
      u = t * t * (3 - 2 * t),
      v = r * r * (3 - 2 * r);
    const row = iy * 641,
      left = ix % n,
      right = left + 1 === n ? 0 : left + 1;
    return lerp(
      lerp(table[(row + left) & 32767]!, table[(row + right) & 32767]!, u),
      lerp(table[(row + 641 + left) & 32767]!, table[(row + 641 + right) & 32767]!, u),
      v,
    );
  }
  const out = new Uint8Array(size * size * 4);
  const veins = tributaries(size, rng(627491));
  const byte = (v: number) => Math.round(255 * sat(v));
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = EYE_SPAN * ((2 * x + 1) / size - 1),
        w = EYE_SPAN * ((2 * y + 1) / size - 1);
      const r = Math.hypot(u, w),
        a = Math.atan2(w, u) / TAU;
      if (r > 1.03) {
        out[4 * (y * size + x)] = byte(veins[y * size + x]!);
        out[4 * (y * size + x) + 1] = out[4 * (y * size + x) + 2] = 255;
        continue;
      }
      const drift = noise(a, 18, 4 * r);
      const phase = a + curl * (0.009 * drift + 0.003 * noise(a, 43, 7 * r) + 0.0011 * noise(a, 135, 11 * r));
      const ridge = collar + 0.067 * noise(phase, 17, 9) + 0.044 * noise(phase, 57, 8) + 0.022 * noise(phase, 122, 9);
      const d = r - ridge - 0.016 * noise(phase, 210, 4 * r);
      const beam = noise(phase, bundles, 5 * r + 11);
      const stretch = r + 0.089 * beam;
      const thread = noise(phase, 233, 8 * r + 20) + 0.55 * noise(phase, 376, r * 11 + 33);
      const grain = noise(a, 479, r * 75 + 18);
      const opening = noise(phase, 45, r * 7 + 21) + 0.28 * beam + 0.1 * thread;
      const pit = smooth(0.06, 0.78, opening) * bell((d - 0.052) / 0.173);
      const lip = bell((d + 0.016 * beam + 0.007 * thread) / 0.022);
      const gate = bell((stretch - 0.64) / 0.42);
      const rim = smooth(0.78, 1, r);
      const fold = 58 * r + 1.7 * noise(a, 13, 29) + 0.5 * beam;
      const groove = smooth(0.54, 0.73, r) * bell((Math.cos(fold) - 1) / 0.26) * furrows;
      const pigment = noise(phase, 23, r * 2 + 18);
      const border = smooth(-0.058, 0.105, d + 0.043 * thread + 0.026 * beam);
      const weave = noise(phase + 0.008 * r, 143, 15 * r + 17);
      const twist = noise(phase - 0.022 * r, 197, 12 * r + 6);
      const lace = bell((d + 0.046 * beam + 0.018 * weave) / 0.022);
      const filament = beam * 0.103 + (thread * 0.17 + grain * 0.105 + weave * 0.113 + twist * 0.105) * (0.41 + 0.59 * gate) * depth;
      const body = filament + (0.25 * lip + 0.18 * lace - 0.28 * pit) * depth - 0.098 * groove + 0.075 * gate - 0.14;
      const k = 4 * (y * size + x);
      out[k] = byte(0.461 + contrast * (0.74 * body + 0.054 * pigment) - 0.076 * rim + 0.055 * border);
      out[k + 1] = byte(0.69 + body * 1.08 - 0.32 * rim + 0.062 * border - 0.15 * bell((r - 0.25) / 0.065));
      out[k + 2] = byte(smooth(0.2, 1.03, r) + 0.065 * pigment + 0.085 * body);
      out[k + 3] = byte(0.5 + body * 1.42 - 0.1 * rim);
    }
  return { data: out, width: size, height: size };
}

/** Lip creases in lip coordinates: the upper half runs from the rim to the opening, the lower half from the opening to the rim. RG = slope. */
export function lipTile(width = 512, height = 128): Tile {
  const rand = rng(73459);
  const field = new Float32Array(width * height),
    half = height / 2;
  // The original draws at 512 x 256; lengths below are scaled from there.
  const sx = width / 512,
    sy = half / 128;
  // A furrow from the seam outwards. The tissue it displaces forms two low shoulders that catch the light.
  function crease(upper: boolean, x: number, begin: number, end: number, bend: number, span: number, depth: number) {
    const phase = rand() * TAU,
      rate = 4 + rand() * 6;
    for (let y = Math.ceil(begin); y < end; y++) {
      const t = (y - begin) / (end - begin);
      const envelope = smooth(0, 0.24, t) * smooth(1, 0.58, t);
      const drift = Math.sin(phase + t * rate);
      const centre = x + bend * t + 0.85 * sx * drift + 0.22 * sx * Math.sin(phase + 15 * t);
      const radius = span * (0.71 + 0.29 * envelope + 0.11 * drift);
      const strength = envelope * depth * (1 + 0.17 * Math.cos(phase + 19 * t));
      const row = (upper ? half - 1 - y : half + y) * width;
      for (let i = Math.max(0, Math.ceil(centre - 5 * radius)); i < width && i <= centre + 5 * radius; i++) {
        const d = (i - centre) / radius;
        field[row + i]! += strength * (0.5 * bell(0.5 * d) - bell(d));
      }
    }
  }
  for (const upper of [true, false]) {
    // Diverging folds below the peaks of the bow, straighter ones on the lower lip, with shorter forks.
    for (let x = 12 * sx; x < width - 12 * sx; x += (6 + rand() * 8) * sx) {
      const side = (x - width / 2) / (width / 2);
      const start = rand() * 18 * sy,
        end = half * (0.68 + rand() * 0.32);
      const bend = (side * (upper ? 39 : -12) + (rand() - 0.5) * 7) * sx;
      const depth = (0.16 + rand() * 0.43) * (upper ? 1.12 : 1);
      crease(upper, x, start, end, bend, (2.1 + rand() * 2.6) * sx, depth);
      if (rand() < 0.63) {
        const split = 0.18 + rand() * 0.36;
        const fork = bend * (1 - split) + (rand() < 0.5 ? -1 : 1) * (4 + rand() * 10) * sx;
        crease(upper, x + split * bend, start + (end - start) * split, end, fork, (1.4 + rand()) * sx, depth * 0.34);
      }
    }
  }
  const data = new Uint8Array(width * height * 4);
  const at = (x: number, y: number) => field[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))]!;
  for (let y = 0; y < height; y++) {
    // Keep the rim, the seam and the corners flat through mip filtering.
    const edge = smooth(0, 12 * sy, Math.min(y % half, half - 1 - (y % half)));
    for (let x = 0; x < width; x++) {
      const fade = edge * smooth(0, 52 * sx, Math.min(x, width - 1 - x)),
        i = 4 * (y * width + x);
      data[i] = Math.round(255 * sat(0.5 + 0.5 * fade * (at(x + 1, y) - at(x - 1, y))));
      data[i + 1] = Math.round(255 * sat(0.5 + 0.5 * fade * (at(x, y + 1) - at(x, y - 1))));
      data[i + 2] = Math.round(255 * sat(0.5 + fade * at(x, y)));
      data[i + 3] = 255;
    }
  }
  return { data, width, height };
}

// d'Eon and Luebke, GPU Gems 3 ch. 14: skin reflectance as six radial Gaussians
// (sigma in mm, then red, green and blue weight). Projected onto a cylinder each
// lobe's marginal is a 1D Gaussian with that sigma.
const PROFILE = [
  [0.08, 0.233, 0.455, 0.649],
  [0.22, 0.1, 0.336, 0.344],
  [0.432, 0.118, 0.198, 0],
  [0.753, 0.113, 0.007, 0.007],
  [1.411, 0.358, 0.004, 0],
  [2.722, 0.078, 0, 0],
] as const;
export const DIFFUSION_SIZE = [129, 65] as const;
/** Curvature of the last row, in 1/mm. Rows are spaced by its square root. */
export const DIFFUSION_CURVATURE = 1.5;

/** Signed change from Lambert over cosine (columns) and curvature (rows), so flat patches stay exact. */
export function diffusionProfile(): Float32Array {
  const [width, height] = DIFFUSION_SIZE;
  const data = new Float32Array(width * height * 4);
  for (let j = 0; j < height; j++) {
    const curvature = DIFFUSION_CURVATURE * (j / (height - 1)) ** 2;
    const samples: number[][] = [];
    for (const [sigma, r, g, b] of PROFILE)
      for (let i = -32; i <= 32; i++) {
        const t = i / 8,
          angle = curvature * sigma * t;
        if (Math.abs(angle) <= Math.PI) samples.push([Math.cos(angle), Math.sin(angle), Math.exp(-0.5 * t * t), r, g, b]);
      }
    for (let i = 0; i < width; i++) {
      const cosine = (i * 2) / (width - 1) - 1,
        sine = Math.sqrt(1 - cosine * cosine);
      const sum = [0, 0, 0],
        weight = [0, 0, 0];
      for (const [x, y, w, ...lobe] of samples as [number, number, number, ...number[]][]) {
        const irradiance = w * (Math.max(0, x * cosine + y * sine) - Math.max(0, cosine));
        for (let c = 0; c < 3; c++) {
          sum[c]! += irradiance * lobe[c]!;
          weight[c]! += w * lobe[c]!;
        }
      }
      for (let c = 0; c < 3; c++) data[(j * width + i) * 4 + c] = sum[c]! / weight[c]!;
      data[(j * width + i) * 4 + 3] = 1;
    }
  }
  return data;
}
let profile: Uint16Array | undefined;
/** The caller owns the returned texture and must dispose it. */
export function diffusionTexture() {
  profile ??= Uint16Array.from(diffusionProfile(), (v) => DataUtils.toHalfFloat(v));
  const texture = new DataTexture(profile as Uint16Array<ArrayBuffer>, ...DIFFUSION_SIZE, RGBAFormat, HalfFloatType);
  texture.name = 'skin_diffusion';
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
