// Shading relief for the shared portrait atlas. The atlas is a frontal projection
// (x runs to the character's left, y runs down), so a height field drawn in atlas
// pixels turns directly into bind-space slopes. Only light and pigment change:
// geometry, UVs and the painted eyes stay as authored.
import type { DetailImage } from './detail.js';

export type PortraitProfile = 'alex' | 'anya';

/** Atlas pixels, measured on the 1024px originals. x is mirrored around 512. */
export const portraitLayout = {
  alex: { mouthY: 690, corner: 10, halfMouth: 64, crease: 283, lipUp: 17, lipLow: 25, lidTop: 42, lidBottom: 76, lidCorner: 327, iris: [316, 352, 62, 74], brow: [184, 278], blush: false },
  anya: { mouthY: 690, corner: -22, halfMouth: 69, crease: 253, lipUp: 19, lipLow: 28, lidTop: 69, lidBottom: 98, lidCorner: 315, iris: [316, 356, 74, 86], brow: [178, 262], blush: true },
} as const;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const bump = (x: number, y: number, w: number, h: number) => Math.exp(-((x / w) ** 2) - (y / h) ** 2);
const dome = (x: number, y: number, w: number, h: number) => {
  const d = 1 - (x / w) ** 2 - (y / h) ** 2;
  return d > 0 ? d * Math.sqrt(d) : 0;
};

/** Lip thickness above and below the seam at horizontal distance a from the centre. */
function lips(profile: PortraitProfile, a: number, y: number) {
  const p = portraitLayout[profile];
  const t = a / (p.halfMouth + 4);
  const seam = p.mouthY + p.corner * Math.min(1.2, t * t);
  if (t >= 1) return { up: 0, low: 0, seam, up01: 0, low01: 0 };
  const taper = Math.pow(1 - t * t, 0.75);
  // A shallow dip at the centre keeps the upper lip from reading as a tube.
  const cupid = 1 - 0.2 * Math.exp(-((a / 9) ** 2)) + 0.05 * Math.exp(-(((a - 17) / 10) ** 2));
  const up01 = (seam - y) / Math.max(1, p.lipUp * taper * cupid);
  const low01 = (y - seam) / Math.max(1, p.lipLow * Math.pow(1 - t * t, 0.9));
  return { up: up01 >= 0 && up01 < 1 ? 1 : 0, low: low01 >= 0 && low01 < 1 ? 1 : 0, seam, up01, low01 };
}

/** The painted lid crease, followed from the outer to the inner corner. */
const creaseLine = (profile: PortraitProfile, ex: number) =>
  portraitLayout[profile].crease + 0.0016 * (ex + 22) ** 2 + Math.max(0, ex - 20) * (profile === 'alex' ? 0.22 : 0.3);

/** Height in atlas pixels toward the viewer. */
function height(profile: PortraitProfile, x: number, y: number) {
  const p = portraitLayout[profile];
  const a = Math.abs(x - 512);
  let h = 0;
  // Nose: a narrow bridge that widens into the tip, with soft wings.
  const down = clamp((y - 300) / 245);
  const bridge = Math.exp(-((a / (17 + 11 * down)) ** 2)) * smooth(285, 390, y) * (1 - smooth(540, 582, y));
  h += (3.5 + 11 * down * down) * bridge;
  h += 9 * dome(a, y - 544, 34, 36);
  h += 5.5 * dome(a - 27, y - 556, 19, 19);
  h -= 5 * bump(a - 14, y - 573, 9, 5);
  // Philtrum and the hollow under the nose.
  h -= 1 * bump(a, y - 628, 10, 32) - 0.6 * bump(a - 15, y - 630, 8, 30);
  const l = lips(profile, a, y);
  const fall = 1 - smooth(0.55, 1.05, a / p.halfMouth);
  h += 6.2 * fall * Math.exp(-(((y - l.seam + 9) / 13) ** 2));
  h += 8.2 * fall * Math.exp(-(((y - l.seam - 14) / 14) ** 2));
  h -= 6 * (1 - smooth(0.8, 1.15, a / p.halfMouth)) * Math.exp(-(((y - l.seam) / 4) ** 2));
  h -= 2.4 * bump(a - p.halfMouth - 3, y - p.mouthY - p.corner, 11, 9);
  h -= 6 * bump(a, y - 752, 52, 15);
  h += 9 * bump(a, y - 812, 62, 40);
  // Brow bone, inner socket, cheekbone.
  h += 7 * bump(a - 200, y - (p.brow[0] + p.brow[1]) / 2, 150, 34);
  h -= 9 * bump(a - 88, y - 318, 42, 44);
  h += 9 * bump(a - 235, y - 478, 120, 58);
  h -= 6 * bump(a - 205, y - 640, 90, 85);
  // Lids wrap a sphere; the crease folds above it.
  const ex = 512 - a - 316;
  h += 9 * dome(ex, y - 352, 165, 125);
  const lid = creaseLine(profile, ex);
  h -= 3.6 * Math.exp(-(((y - lid) / 5) ** 2)) * (1 - smooth(70, 118, Math.abs(ex)));
  h -= 1.1 * Math.exp(-(((y - 462 - 0.0012 * ex * ex * -1) / 11) ** 2)) * (1 - smooth(60, 125, Math.abs(ex)));
  return h;
}

export interface PortraitMaps {
  /** RG = slope, B = cavity, A = how much painted line art to replace with skin. */
  relief: DetailImage;
  /** R = lips, G = blood flush, B = oil, A = brow hair. */
  pigment: DetailImage;
}
const cache = new Map<PortraitProfile, PortraitMaps>();

export function portraitMaps(profile: PortraitProfile): PortraitMaps {
  const found = cache.get(profile);
  if (found) return found;
  const size = 512,
    step = 1024 / size;
  const p = portraitLayout[profile];
  const relief = new Uint8Array(size * size * 4),
    pigment = new Uint8Array(size * size * 4);
  const field = new Float32Array(size * size);
  // Both halves are mirror images, so evaluate one.
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size / 2; i++)
      field[j * size + i] = field[j * size + size - 1 - i] = height(profile, (i + 0.5) * step, (j + 0.5) * step);
  const at = (i: number, j: number) => field[Math.min(size - 1, Math.max(0, j)) * size + Math.min(size - 1, Math.max(0, i))]!;
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size / 2; i++) {
      const x = (i + 0.5) * step,
        y = (j + 0.5) * step,
        a = Math.abs(x - 512);
      const k = 4 * (j * size + i);
      const dx = (at(i + 1, j) - at(i - 1, j)) / (2 * step),
        dy = (at(i, j + 1) - at(i, j - 1)) / (2 * step);
      const mean = (at(i + 5, j) + at(i - 5, j) + at(i, j + 5) + at(i, j - 5)) / 4;
      const nostril = 0.75 * bump(a - 13, y - 571, 8.5, 5);
      const l = lips(profile, a, y);
      const seam = 0.45 * (1 - smooth(0.85, 1.1, a / p.halfMouth)) * Math.exp(-(((y - l.seam) / 5) ** 2));
      const cavity = clamp(1 - 0.17 * Math.max(0, mean - at(i, j)) - nostril - seam);
      // Painted nose, cheek ticks, lid crease and chin line are replaced by relief.
      const nose = smooth(470, 484, y) * (1 - smooth(582, 596, y)) * (1 - smooth(34, 46, a));
      const chin = smooth(714, 720, y) * (1 - smooth(742, 750, y)) * (1 - smooth(34, 44, a));
      const cheek = smooth(p.blush ? 450 : 424, p.blush ? 458 : 430, y) * (1 - smooth(530, 540, y)) * smooth(190, 226, a) * (1 - smooth(380, 400, a));
      const fold = 0.9 * (1 - smooth(7, 12, Math.abs(y - creaseLine(profile, 196 - a)))) * (1 - smooth(86, 96, Math.abs(196 - a)));
      relief[k] = Math.round(255 * clamp(0.5 - 0.5 * dx));
      relief[k + 1] = Math.round(255 * clamp(0.5 - 0.5 * dy));
      relief[k + 2] = Math.round(255 * cavity);
      relief[k + 3] = Math.round(255 * Math.max(nose, chin, cheek, fold));
      const lip = Math.max(l.up ? 1 - smooth(0.7, 1, l.up01) : 0, l.low ? 1 - smooth(0.62, 1, l.low01) : 0);
      const flush = clamp(
        (p.blush ? 0.8 * bump(a - 255, y - 482, 96, 46) : 0) + 0.42 * bump(a - 240, y - 490, 110, 70) + 0.5 * bump(a, y - 548, 44, 34) + 0.2 * bump(a, y - 815, 70, 40) + 0.3 * bump(a - 196, y - 440, 110, 26),
      );
      const oil = clamp(0.55 * bump(a, y - 500, 40, 90) + 0.35 * bump(a, y - 150, 190, 80) + 0.25 * bump(a, y - 810, 60, 40) + 0.25 * bump(a - 245, y - 440, 80, 36));
      const brow = smooth(p.brow[0] - 8, p.brow[0], y) * (1 - smooth(p.brow[1], p.brow[1] + 6, y)) * smooth(46, 54, a) * (1 - smooth(330, 340, a));
      pigment[k] = Math.round(255 * lip);
      pigment[k + 1] = Math.round(255 * flush);
      pigment[k + 2] = Math.round(255 * oil);
      pigment[k + 3] = Math.round(255 * brow);
      const mirror = 4 * (j * size + size - 1 - i);
      for (let c = 0; c < 4; c++) {
        relief[mirror + c] = relief[k + c]!;
        pigment[mirror + c] = pigment[k + c]!;
      }
      relief[mirror] = Math.round(255 * clamp(0.5 + 0.5 * dx));
    }
  const maps = { relief: { data: relief, width: size, height: size }, pigment: { data: pigment, width: size, height: size } };
  cache.set(profile, maps);
  return maps;
}

/** Screen tones are brighter and more saturated than measured skin. Linear RGB in and out; the viewport shader matches. */
export function skinAlbedo(r: number, g: number, b: number): [number, number, number] {
  r *= 0.9;
  g *= 0.82;
  b *= 0.79;
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const lift = 1 + 0.55 * (1 - Math.min(1, luma)) ** 6;
  return [r, g, b].map((c) => (luma + (c - luma) * 0.84) * lift) as [number, number, number];
}
/** The atlas colour of bare skin before the character's tone is applied. */
export const PORTRAIT_SKIN = [1, 0.638, 0.468] as const;

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Open eye area in atlas pixels, the same curves that drive the blink. */
function eyeOpen(profile: PortraitProfile, composed: boolean, px: number, y: number) {
  const p = portraitLayout[profile];
  const calm = composed && profile === 'alex';
  const x = Math.min(px, 1024 - px);
  const u = clamp(calm ? (x - 199) / 251 : (x - 216) / 230),
    arch = 4 * u * (1 - u);
  const corner = mix(calm ? 317 : p.lidCorner, 378, u);
  const top = corner - arch * (calm ? 19 : p.lidTop),
    bottom = corner + arch * (calm ? 78 : p.lidBottom);
  return smooth(-2, 2, Math.min(y - top, bottom - y)) * smooth(196, 207, x) * (1 - smooth(440, 450, x));
}

/**
 * Bakes what the viewport shader does to the face into plain glTF textures.
 * `pixels` is the authored atlas as sRGB RGBA; `tone` is the linear skin colour.
 */
export function bakePortrait(profile: PortraitProfile, pixels: DetailImage, tone: readonly number[], pores: DetailImage, composed = false) {
  const { relief, pigment } = portraitMaps(profile);
  const size = 1024;
  const color = new Uint8Array(size * size * 4),
    normal = new Uint8Array(size * size * 4),
    surface = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = 4 * (y * size + x),
        half = 4 * ((y >> 1) * 512 + (x >> 1));
      const from = 4 * (Math.floor(((y + 0.5) / size) * pixels.height) * pixels.width + Math.floor(((x + 0.5) / size) * pixels.width));
      const eye = eyeOpen(profile, composed, x + 0.5, y + 0.5);
      const erase = relief.data[half + 3]! / 255,
        lip = pigment.data[half]! / 255,
        flush = pigment.data[half + 1]! / 255;
      const raw = [0, 1, 2].map((k) => toLinear(pixels.data[from + k]! / 255));
      const dark = 1 - smooth(0.03, 0.22, 0.3 * raw[0]! + 0.59 * raw[1]! + 0.11 * raw[2]!);
      const mouth = smooth(650, 660, y) * (1 - smooth(712, 722, y)) * dark;
      const cavity = relief.data[half + 2]! / 255;
      const skin = raw.map((c, k) => {
        c = mix(c, PORTRAIT_SKIN[k]!, erase);
        c = mix(c, [0.13, 0.028, 0.03][k]!, 0.85 * mouth);
        c *= mix(1, [0.78, 0.4, 0.42][k]!, lip * (1 - mouth));
        c *= mix(1, [1.02, 0.76, 0.74][k]!, flush * (1 - dark));
        return c * tone[k]! * mix(1, cavity, 0.35);
      });
      const albedo = skinAlbedo(skin[0]!, skin[1]!, skin[2]!);
      for (let k = 0; k < 3; k++) color[i + k] = byte(toSrgb(mix(albedo[k]!, raw[k]! * [0.88, 0.86, 0.85][k]!, eye)));
      // About 0.175 m across the atlas and 0.062 m per pore tile.
      const pore = 4 * (Math.floor(((y * 2.82) / size) * pores.height) % pores.height * pores.width + (Math.floor(((x * 2.82) / size) * pores.width) % pores.width));
      const flat = (1 - eye) * (1 - 0.8 * dark);
      const nx = ((relief.data[half]! / 255 - 0.5) * 1.9 * (1 - eye) + (pores.data[pore]! / 255 - 0.5) * 0.24 * flat),
        ny = ((0.5 - relief.data[half + 1]! / 255) * 1.9 * (1 - eye) - (pores.data[pore + 1]! / 255 - 0.5) * 0.24 * flat);
      const l = 1 / Math.hypot(nx, ny, 1);
      normal[i] = byte(0.5 + 0.5 * nx * l);
      normal[i + 1] = byte(0.5 + 0.5 * ny * l);
      normal[i + 2] = byte(0.5 + 0.5 * l);
      // R = clearcoat (wet eye, a trace on the lips), G = roughness, B = metalness.
      surface[i] = byte(Math.max(eye, 0.2 * lip));
      surface[i + 1] = byte(mix(mix(0.6 - 0.1 * (pigment.data[half + 2]! / 255), 0.44, lip), 0.4, eye));
      surface[i + 2] = 0;
      color[i + 3] = normal[i + 3] = surface[i + 3] = 255;
    }
  const image = (data: Uint8Array): DetailImage => ({ data, width: size, height: size });
  return { color: image(color), normal: image(normal), surface: image(surface) };
}
const byte = (v: number) => Math.round(255 * clamp(v));
