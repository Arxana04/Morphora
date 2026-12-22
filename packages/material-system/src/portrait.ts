// Shading relief for the shared portrait atlas. The atlas is a frontal projection
// (x runs to the character's left, y runs down), so a height field drawn in atlas
// pixels turns directly into bind-space slopes. Only light and pigment change:
// geometry, UVs and the painted eyes stay as authored.
import { detailImage, type DetailImage } from './detail.js';
import { EYE_SPAN } from './humanoit.js';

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
      const nostril = 0.5 * bump(a - 13, y - 571, 8.5, 5);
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
        (p.blush ? 0.8 * bump(a - 255, y - 482, 96, 46) : 0) + 0.42 * bump(a - 240, y - 490, 110, 70) + 0.2 * bump(a, y - 548, 44, 34) + 0.2 * bump(a, y - 815, 70, 40) + 0.3 * bump(a - 196, y - 440, 110, 26),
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
  return [r, g, b].map((c) => (luma + (c - luma) * 0.94) * lift) as [number, number, number];
}
/** The atlas colour of bare skin before the character's tone is applied. */
export const PORTRAIT_SKIN = [1, 0.638, 0.468] as const;

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Lid curves in atlas pixels, the same ones that drive the blink. Undefined outside the eye. */
function eyeLids(profile: PortraitProfile, composed: boolean, px: number) {
  const p = portraitLayout[profile];
  const calm = composed && profile === 'alex';
  const x = Math.min(px, 1024 - px);
  const u = clamp(calm ? (x - 199) / 251 : (x - 216) / 230),
    arch = 4 * u * (1 - u);
  const corner = mix(calm ? 317 : p.lidCorner, 378, u);
  const reach = (profile === 'anya' ? 6 : 14) - (profile === 'anya' ? 4 : 9) * smooth(0.45, 1.7, Math.abs((x - p.iris[0]) / p.iris[2]));
  return { x, u, top: corner - arch * (calm ? 19 : p.lidTop), bottom: corner + arch * (calm ? 78 : p.lidBottom) + reach };
}

/** A function from atlas pixels to the colour of a lit-from-anywhere eye: fibres, pupil, limbus, vessels and lid shadow. Matches the viewport. */
function eyePainter(profile: PortraitProfile, sample: (x: number, y: number) => number[]) {
  const p = portraitLayout[profile];
  const [cx, cy, rx, ry] = p.iris;
  const { data, width } = detailImage('eye');
  const wide = profile === 'anya';
  const dyes = [cx, 1024 - cx].map((centre) => {
    const sum = [0, 0, 0];
    let weight = 0;
    for (let i = 0; i < 6; i++) {
      const a = -0.1 + i * 0.67;
      const one = sample(centre + rx * 0.66 * Math.cos(a), cy + ry * 0.66 * Math.sin(a));
      const strong = Math.max(...one),
        w = strong * (strong - Math.min(...one)) + 0.002;
      weight += w;
      one.forEach((c, k) => (sum[k]! += c * w));
    }
    const dye = sum.map((c) => c / weight);
    const level = Math.max(0.02, 0.2126 * dye[0]! + 0.7152 * dye[1]! + 0.0722 * dye[2]!);
    const gain = Math.min(1.9, Math.max(0.55, 0.16 / level));
    return dye.map((c) => Math.max(0.004, mix(level, c, 1.12)) * gain);
  });
  const tile = (x: number, y: number) => {
    const at = (v: number) => Math.min(width - 1, Math.max(0, Math.floor((v * (0.5 / EYE_SPAN) + 0.5) * width)));
    return 4 * (at(y) * width + at(x));
  };
  return (px: number, y: number, lids: ReturnType<typeof eyeLids>): number[] => {
    const side = px > 512 ? 1 : 0,
      dye = dyes[side]!;
    const qx = (px - (side ? 1024 - cx : cx)) / rx,
      qy = (cy - y) / ry,
      r = Math.hypot(qx, qy),
      k = tile(qx, qy);
    const inner = mix(1, 0.16, smooth(0.7, 0.98, r)),
      open = wide ? smooth(0.43, 0.49, r) : smooth(0.36, 0.42, r);
    const structure = (0.28 + (1.5 * data[k]!) / 255) * mix(0.45, 1, data[k + 1]! / 255) * inner;
    const collar = smooth(0.22, 0.62, data[k + 2]! / 255);
    const vein = r > 1.04 ? data[k]! / 255 : 0,
      rim = smooth(0.45, 1, Math.abs(lids.u * 2 - 1));
    const ball = 1 - smooth(0.93, 1.05, r);
    const above = (y - lids.top) * 0.171 - (wide ? 1.2 : 2.4),
      below = (lids.bottom - y) * 0.171;
    const lid = (0.2 + 0.8 * smooth(-0.6, 5.4, above)) * (0.45 + 0.55 * smooth(-0.13, 1.87, below));
    return [0, 1, 2].map((c) => {
      const iris = mix([0.0035, 0.003, 0.003][c]!, mix(dye[c]! * 2.1 + [0.035, 0.022, 0.01][c]!, dye[c]! * 1.15, collar) * structure, open);
      const white = mix([0.56, 0.535, 0.52][c]!, [0.52, 0.36, 0.33][c]!, rim * 0.62) * (1 - vein * [0.06, 0.3, 0.28][c]! * (0.35 + 0.65 * rim));
      return mix(white, iris, ball) * lid;
    });
  };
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
  // Averaged over a few texels, like the mip the shader reads.
  const paint = eyePainter(profile, (x, y) => {
    const sum = [0, 0, 0];
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const at = 4 * (Math.floor(((y + 2 * j) / size) * pixels.height) * pixels.width + Math.floor(((x + 2 * i) / size) * pixels.width));
        for (let k = 0; k < 3; k++) sum[k]! += toLinear(pixels.data[at + k]! / 255) / 9;
      }
    return sum;
  });
  const { data: creases, width: across, height: along } = detailImage('lips');
  const p = portraitLayout[profile];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = 4 * (y * size + x),
        half = 4 * ((y >> 1) * 512 + (x >> 1));
      const from = 4 * (Math.floor(((y + 0.5) / size) * pixels.height) * pixels.width + Math.floor(((x + 0.5) / size) * pixels.width));
      const lids = eyeLids(profile, composed, x + 0.5);
      const eye = smooth(-2, 2, Math.min(y - lids.top, lids.bottom - y)) * smooth(196, 207, lids.x) * (1 - smooth(440, 450, lids.x));
      const erase = relief.data[half + 3]! / 255,
        lip = pigment.data[half]! / 255,
        flush = pigment.data[half + 1]! / 255;
      let raw = [0, 1, 2].map((k) => toLinear(pixels.data[from + k]! / 255));
      // Painted white and iris ring just outside the lids belong to the drawing, not to the eye.
      const stray = smooth(0.5, 0.62, raw[2]!) * smooth(176, 184, lids.x) * (1 - smooth(462, 470, lids.x)) * smooth(280, 290, y) * (1 - smooth(466, 476, y));
      const ring = (1 - smooth(1.14, 1.26, Math.hypot((lids.x - p.iris[0]) / p.iris[2], (y - p.iris[1]) / p.iris[3]))) * smooth(-2, 2, y - lids.bottom);
      raw = raw.map((c, k) => mix(c, PORTRAIT_SKIN[k]!, Math.max(stray, ring)));
      const ball = eye > 0 ? paint(x + 0.5, y + 0.5, lids) : raw;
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
      for (let k = 0; k < 3; k++) color[i + k] = byte(toSrgb(mix(albedo[k]!, ball[k]!, eye)));
      // About 0.175 m across the atlas and 0.055 m per pore tile.
      const pore = 4 * (Math.floor(((y * 3.18) / size) * pores.height) % pores.height * pores.width + (Math.floor(((x * 3.18) / size) * pores.width) % pores.width));
      const flat = (1 - eye) * (1 - 0.8 * dark);
      let nx = (relief.data[half]! / 255 - 0.5) * 2.2 * (1 - eye) + (pores.data[pore]! / 255 - 0.5) * 0.8 * flat,
        ny = (0.5 - relief.data[half + 1]! / 255) * 2.2 * (1 - eye) - (pores.data[pore + 1]! / 255 - 0.5) * 0.8 * flat;
      if (lip > 0) {
        const u = (x - 512) / (p.halfMouth + 4),
          t2 = Math.min(1, u * u),
          off = y - p.mouthY - p.corner * t2;
        const v = Math.min(1, Math.max(-1, off / (off < 0 ? p.lipUp * (1 - t2) ** 0.75 + 1 : p.lipLow * (1 - t2) ** 0.9 + 1)));
        const at = 4 * (Math.min(along - 1, Math.floor((0.5 + 0.5 * v) * along)) * across + Math.min(across - 1, Math.max(0, Math.floor((0.5 + 0.5 * u) * across))));
        nx += (creases[at]! / 255 - 0.5) * 1.5 * lip;
        ny += (0.5 - creases[at + 1]! / 255) * 0.6 * lip;
      }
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
