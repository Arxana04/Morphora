import { eyeContours } from './eyeContours.js';
import { oceanEyes, drawOceanEyes } from './oceanEyes.js';
import { alignAshLowerLid, ashEyes, drawAshEyes } from './ashEyes.js';
import { drawPinkDoll, pinkDoll } from './pinkDoll.js';
import { drawRubyDoll } from './rubyDoll.js';
import * as T from 'three';
import type { FaceDesign, FaceMark } from '@character-studio/shared-types';

// Eyes, brows, the mouth and the nose mark are ink on one flat skin colour in a
// 1024px portrait atlas. The head mesh is too coarse under them to carry a clean
// resize, so each feature is lifted off the skin, moved as a whole and laid back.
const SIZE = 1024;
const SKIN = [255, 209, 182] as const;
export const portraitSkin = 'rgb(' + SKIN.join(',') + ')';
const { smoothstep, clamp, lerp } = T.MathUtils;

/** Maps an atlas point to the point it was drawn at: source + inverse * (point - target). */
export interface Placement {
  inverse: [number, number, number, number];
  source: [number, number];
  target: [number, number];
}
export interface FacePlan {
  eye: Placement; brow: Placement; mouth: Placement; nose: Placement;
  /** Share of the brow arch that is straightened, and its thickness factor. */
  browFlat: number; browThick: number;
  /** Upper lash thickness and outer wing, 1 as authored. */
  lash: number; wing: number;
  /** Vertical and sideways stretch of the eye opening, and the slant that keeps its corners in line. */
  open: { tall: number; wide: number; slant: number };
  mouthCurve: number;
}
/** Height of the authored brow arch over a straight line between its ends. */
export const BROW_ARCH = 37;

/** Sliders that move ink. */
export const paintKeys = [
  'eyeSize', 'eyeOpen', 'eyeSpacing', 'eyeTilt', 'eyeHeight', 'irisSize', 'lashWeight', 'browHeight', 'browAngle', 'browThickness', 'mouthWidth', 'mouthCurve', 'lipFullness', 'noseWidth',
] as const;
const movesInk = (d: FaceDesign) => !!d.browColor || paintKeys.some((k) => !!d[k]);
/** Colors that must be repainted when the skin tone under them changes. */
export const paintsColor = (d: FaceDesign | undefined) => !!d && !!(d.eyeStyle || d.irisColor || d.browColor || d.marks?.length);
export const changesPaint = (d: FaceDesign | undefined) => !!d && (paintsColor(d) || movesInk(d));

function place(source: [number, number], move: [number, number], sx: number, sy: number, angle = 0): Placement {
  const c = Math.cos(angle), s = Math.sin(angle);
  return {
    inverse: [c / sx, s / sx, -s / sy, c / sy],
    source,
    target: [source[0] + move[0], source[1] + move[1]],
  };
}
const signed = (v: number, up: number, down: number) => v * (v > 0 ? up : down);

/**
 * Opens the eye about the line between its corners. That is still an affine map,
 * so the blink shader can follow it exactly.
 */
function openEye(eye: Placement, { tall, wide, slant }: FacePlan['open'], size: number) {
  const [a, b, c, d] = eye.inverse;
  eye.inverse = [a / wide, b / wide, (c - (slant * a) / wide) / tall, (d - (slant * b) / wide) / tall];
  // The corner line passes 13 px above the source point.
  eye.target[1] += 13 * (tall - 1) * size;
}

/** Eye and brow placements describe the left half of the atlas. The right half mirrors it. */
export function planFace(d: FaceDesign): FacePlan {
  const tilt = signed(d.eyeTilt, 0.22, 0.24);
  const tall = 1 + signed(d.eyeSize, 0.32, 0.28);
  const rise = 28 * (d.eyeHeight ?? 0), lash = d.lashWeight ?? 0;
  // Larger eyes push the brow up, so ink never collides.
  const angle = d.browAngle ?? 0;
  const lift = signed(d.browHeight, 30, 20) + 62 * (tall - 1) * (d.eyeSize > 0 ? 1.1 : 0.45)
    + 10 * Math.max(0, angle) + 8 * Math.max(0, d.browThickness ?? 0) + 14 * Math.max(0, d.eyeOpen ?? 0) * tall;
  const amount = d.eyeOpen ?? 0, stretch = 1 + signed(amount, 0.5, 0.36);
  const open = { tall: stretch, wide: 1 - signed(amount, 0.12, 0.05), slant: (1 - stretch) * CORNER_SLOPE };
  // Scale the whole Ash portrait eye uniformly, including its animated aperture.
  const scale = d.eyeStyle === ashEyes.id || d.eyeStyle === oceanEyes.id ? 1.05 : 1;
  const eye = place([305, 354], [-23 * d.eyeSpacing, -rise],
    scale * (1 + signed(d.eyeSize, 0.13, 0.16)), scale * tall, tilt);
  if (amount) openEye(eye, open, scale * tall);
  return {
    eye,
    brow: place([310, 232], [-17 * d.eyeSpacing, -lift - rise], 1 + 0.06 * d.eyeSize, 1, tilt * 0.55 + signed(angle, 0.27, 0.3)),
    mouth: place([512, 684], [0, 0], 1 + signed(d.mouthWidth, d.mouthWidthGain ?? 0.8, 0.38), 1 + signed(d.lipFullness, 0.45, 0.35)),
    nose: place([512, 540], [0, 0], 1 + signed(d.noseWidth, 0.3, 0.45), 1 + 0.3 * Math.min(0, d.noseWidth)),
    browFlat: 0.8 * Math.max(0, angle),
    browThick: 1 + signed(d.browThickness ?? 0, 0.8, 0.5),
    // The stretch would thicken the lash as well.
    lash: (1 + signed(lash, 0.45, 0.62)) / Math.min(stretch, 1.5) ** (stretch > 1 ? 1 : 0.5),
    open,
    wing: 1 + 0.72 * Math.min(0, lash),
    mouthCurve: d.mouthCurve ?? 0,
  };
}

/** Drop from the outer to the inner corner of the eye. */
const CORNER_SLOPE = 0.24;

/** Row between the brow and the lid crease in every supported portrait. */
export const browLine = (x: number) => 240 + Math.max(0, x - 320) * 0.375;

interface Layer { place: Placement; mirrored: boolean; box: [number, number, number, number]; inside(x: number, y: number): boolean; pad?: number; warp?(x: number, y: number): number }

/** Follows the middle of the painted brow, so it can thicken and straighten along its own stroke. */
function browWarp(source: Uint8ClampedArray, plan: FacePlan): Layer['warp'] {
  if (!plan.browFlat && plan.browThick === 1) return undefined;
  const middle = new Float32Array(SIZE / 2);
  let first = -1, last = -1;
  for (let x = 150; x < 490; x++) {
    let sum = 0, weight = 0;
    for (let y = 185; y < Math.min(292, browLine(x + 0.5)); y++) {
      const w = Math.max(0, SKIN[1] - 20 - source[(y * SIZE + x) * 4 + 1]!);
      sum += w * (y + 0.5); weight += w;
    }
    if (weight < 100) continue;
    middle[x] = sum / weight;
    if (first < 0) first = x;
    last = x;
  }
  if (first < 0) return undefined;
  const start = middle[first]!, end = middle[last]!;
  return (x, y) => {
    const at = clamp(x - 0.5, first, last), i = Math.min(last - 1, Math.floor(at));
    const m = lerp(middle[i]!, middle[i + 1]!, at - i);
    const chord = lerp(start, end, (at - first) / (last - first));
    return m + (y - lerp(m, chord, plan.browFlat)) / plan.browThick;
  };
}

/** Lifts or drops the corners of the mouth around its middle. The shadow under the lip stays. */
function mouthWarp(curve: number, width: number): Layer['warp'] {
  if (!curve) return undefined;
  return (x, y) => {
    const u = Math.min(1.2, Math.abs(x - 512) / 66);
    return y + 26 * curve * Math.max(1, width) * (u * u - 0.35) * (1 - smoothstep(y, 706, 716));
  };
}

function layers(plan: FacePlan, source: Uint8ClampedArray, design: FaceDesign): Layer[] {
  return [
    { place: plan.brow, mirrored: true, box: [150, 185, 490, 292], inside: (x, y) => y < browLine(x), pad: 34, warp: browWarp(source, plan) },
    { place: plan.eye, mirrored: true, box: [120, 240, 480, 524], inside: (x, y) => y >= browLine(x) },
    { place: plan.nose, mirrored: false, box: [466, 476, 558, 604], inside: () => true },
    { place: plan.mouth, mirrored: false, box: [420, 646, 604, 752], inside: () => true, pad: 34, warp: mouthWarp(design.mouthCurve ?? 0, 1 / plan.mouth.inverse[0]) },
  ];
}

/** Skin tone multiplies the whole atlas. Undo it here so the chosen color is what shows. */
function atlasColor(hex: string, tone: T.Color): [number, number, number] {
  const wanted = new T.Color(hex);
  wanted.setRGB(Math.min(1, wanted.r / Math.max(tone.r, 0.02)), Math.min(1, wanted.g / Math.max(tone.g, 0.02)),
    Math.min(1, wanted.b / Math.max(tone.b, 0.02)));
  const rgb = wanted.getRGB({ r: 0, g: 0, b: 0 }, T.SRGBColorSpace);
  return [rgb.r * 255, rgb.g * 255, rgb.b * 255];
}

/** Tints the painted amber, keeping its light-to-dark ramp, pupil and catchlights. */
function tintIris(data: Uint8ClampedArray, hex: string, tone: T.Color) {
  const target = atlasColor(hex, tone);
  for (let y = 254; y < 456; y++) for (let x = 0; x < SIZE; x++) {
    const m = Math.min(x + 0.5, SIZE - x - 0.5);
    if (((m - 316) / 82) ** 2 + ((y - 354) / 100) ** 2 > 1) continue;
    const i = (y * SIZE + x) * 4, r = data[i]!, g = data[i + 1]!, b = data[i + 2]!;
    if (r <= b || g <= b) continue;
    const weight = smoothstep((r - b) / r, 0.36, 0.62) * smoothstep((g - b) / (r - b), 0.3, 0.42);
    if (!weight) continue;
    const light = (0.3 * r + 0.59 * g + 0.11 * b) / 200;
    for (let k = 0; k < 3; k++) {
      const shade = light < 1 ? target[k]! * (0.12 + 0.88 * light) : lerp(target[k]!, 255, clamp((light - 1) * 1.2, 0, 0.35));
      data[i + k] = lerp(data[i + k]!, shade, weight);
    }
  }
}

const LID = [97, 57, 57] as const, LASH = [36, 28, 48] as const;
/** Points along a quadratic or cubic curve, left to right. */
function curve(...p: [number, number][]): [number, number][] {
  return Array.from({ length: 25 }, (_, n): [number, number] => {
    let q = p;
    while (q.length > 1) q = q.slice(1).map((b, i): [number, number] => [lerp(q[i]![0], b[0], n / 24), lerp(q[i]![1], b[1], n / 24)]);
    return q[0]!;
  });
}
function along(line: readonly (readonly number[])[], x: number) {
  let i = 1;
  while (i < line.length - 1 && line[i]![0]! < x) i++;
  const [x0, y0] = line[i - 1] as [number, number], [x1, y1] = line[i] as [number, number];
  return lerp(y0, y1, clamp((x - x0) / (x1 - x0), 0, 1));
}

interface IrisArt {
  cx: number; cy: number; rx: number; ry: number; prx: number; pry: number; pcy: number;
  glint: [number, number, number]; shade: number[][]; lash: number[][]; lower?: number[][];
}
/** Measured from the authored portraits: iris and pupil ellipses, lower lash edge, lid shade and lower lid. */
const irisArt = {
  alex: {
    cx: 316, cy: 355, rx: 64.5, ry: 73, prx: 38, pry: 48.5, pcy: 350, shade: [[250, 348], [382, 364]], glint: [344, 336, 14.5],
    lash: [[226, 323], [244, 321], [268, 318], [280, 318], [316, 320.5], [340, 324], [364, 330], [388, 340], [400, 346]],
  },
  anya: {
    cx: 316, cy: 352, rx: 77.5, ry: 93, prx: 42, pry: 60, pcy: 348, shade: [[238, 336], [394, 348]], glint: [324, 296, 6],
    lash: [[226, 305], [250, 296], [268, 292], [286, 290], [304, 289.5], [322, 291], [346, 296], [370, 306], [388, 317], [400, 327]],
  },
  // The curves of composedPortrait() in alexEyes.ts.
  composed: {
    cx: 316, cy: 356, rx: 68, ry: 76, prx: 41, pry: 52, pcy: 349.6, glint: [283, 359, 9],
    shade: curve([175, 348], [303, 330], [460, 388]),
    lash: eyeContours(false,true).map(p => [p.x,p.upper]),
    lower: eyeContours(false,true).map(p => [p.x,p.lower]),
  },
} satisfies Record<string, IrisArt>;
function portrait(source: Uint8ClampedArray): IrisArt {
  const ink = (x: number, y: number) => source[(y * SIZE + x) * 4 + 1]! < 60;
  // Composed brows sit lower than Alex's own, and only Anya's iris reaches this far down.
  if (ink(316, 228)) return irisArt.composed;
  return source[(434 * SIZE + 316) * 4 + 2]! < 120 ? irisArt.anya : irisArt.alex;
}

/**
 * Redraws the iris at another size inside the same eye opening. `source` is the
 * authored atlas; `data` may already carry another iris color.
 */
function resizeIris(source: Uint8ClampedArray, data: Uint8ClampedArray, amount: number, { tall, wide, slant }: FacePlan['open']) {
  const scale = 1 + signed(amount, 0.22, 0.58);
  // The opened eye is stretched afterwards. Draw the iris so it comes out round.
  const from = data.slice();
  const art = portrait(source), { cx, cy, rx, ry, prx, pry, pcy } = art;
  const lash = (x: number) => along(art.lash, x);
  /** Where the old iris met the lower lid. */
  const floor = (x: number) => Math.min(cy + ry * Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2)), art.lower ? along(art.lower, x) : Infinity);
  const white = [255, 250, 247], shade = [197, 191, 197], ink = [31, 21, 44];

  const color = [0, 0, 0];
  for (const flip of [false, true]) {
    const index = (x: number, y: number) => (y * SIZE + (flip ? SIZE - 1 - x : x)) * 4;
    const beside = Math.round(cx - prx - 6), dark = [0, 1, 2].map((k) => from[index(beside, Math.round(lash(beside)) + 5) + k]!);
    const reach = Math.ceil(rx * Math.max(1, scale / wide)) + 3;
    for (let y = Math.floor(lash(280) - 2); y < cy + ry + 3; y++) for (let x = cx - reach; x < cx + reach; x++) {
      const px = x + 0.5, py = y + 0.5, edge = lash(px);
      if (py < edge - 0.5) continue;
      const i = index(x, y);
      const old = clamp((1 - Math.hypot((px - cx) / rx, (py - cy) / ry)) * rx + 1.5, 0, 1) * clamp(floor(px) - py + 1, 0, 1);
      // Outside the old iris only the white of the eye may change.
      const r = source[i]!, b = source[i + 2]!;
      const open = Math.max(old, b > 140 ? 1 - smoothstep(r - b, 14, 40) : 0);
      if (!open) continue;
      const shaded = 1 - clamp(py - along(art.shade, px) + 0.5, 0, 1);
      for (let k = 0; k < 3; k++) color[k] = lerp(white[k]!, shade[k]!, shaded);
      // Keep a thin lower lid where the old iris rested on it.
      const lid = 3 * smoothstep(py, cy + ry * 0.87, cy + ry * 0.98);
      if (old && lid) {
        const inset = floor(px) - py;
        for (let k = 0; k < 3; k++) color[k] = lerp(color[k]!, LID[k]!, clamp(lid - inset, 0, 1));
      }
      const u = cx + ((px - cx) * wide) / scale, w = cy + ((py - cy) * tall + (px - cx) * slant) / scale;
      const inset = (1 - Math.hypot((u - cx) / rx, (w - cy) / ry)) * rx;
      const cover = clamp(inset * scale + 0.5, 0, 1);
      if (cover) {
        const hidden = w < lash(u) + 4;
        const pupil = clamp((1 - Math.hypot((u - cx) / prx, (w - pcy) / pry)) * prx + 0.5, 0, 1);
        const rim = Math.max(pupil, 1 - clamp(inset - 5, 0, 1));
        const glintX = flip && art === irisArt.composed ? 2 * cx - art.glint[0] : art.glint[0];
        const glint = clamp(art.glint[2] - Math.hypot(u - glintX, w - art.glint[1]) + 0.5, 0, 1);
        // The composed eye crops the iris at the lower lid. Continue its last row downward.
        const last = floor(u) - 3, cropped = art.lower !== undefined && w > last, row = cropped ? last : w;
        const iu = Math.floor(u - 0.5), iw = Math.floor(row - 0.5), fu = u - 0.5 - iu, fw = row - 0.5 - iw;
        for (let k = 0; k < 3; k++) {
          let drawn = hidden
            ? lerp(lerp(dark[k]!, ink[k]!, rim), 255, glint)
            : inset < 2 ? ink[k]!
            : lerp(lerp(from[index(iu, iw) + k]!, from[index(iu + 1, iw) + k]!, fu), lerp(from[index(iu, iw + 1) + k]!, from[index(iu + 1, iw + 1) + k]!, fu), fw);
          if (cropped) drawn = lerp(drawn, ink[k]!, rim);
          color[k] = lerp(color[k]!, drawn, cover);
        }
      }
      const under = clamp(py - edge + 0.5, 0, 1);
      for (let k = 0; k < 3; k++) data[i + k] = lerp(from[i + k]!, lerp(LASH[k]!, color[k]!, under), open);
    }
  }
}

/** Outer corner of every portrait: the white ends here and the lash wing begins. */
const CORNER = [200, 316] as const;
/**
 * Trims or builds up the upper lash from its top edge. A light lash also draws in
 * its outer wing and the spike that dips into the white. The lower edge stays, so
 * the eye opening keeps its shape.
 */
function weighLash(source: Uint8ClampedArray, data: Uint8ClampedArray, plan: FacePlan) {
  const art = portrait(source), first = art.lash[0]![0]!, wing = plan.wing;
  const base = (x: number) => (x < first ? lerp(CORNER[1], art.lash[0]![1]!, (x - CORNER[0]) / (first - CORNER[0])) : along(art.lash, x));
  // Red separates ink best: skin and the white of the eye share it. The shade over the white stays under a quarter.
  const at = (x: number, y: number) => (y < browLine(x) + 2 || y > 365 ? 0 : clamp((190 - source[(y * SIZE + x) * 4]!) / (190 - LASH[0]), 0, 1));
  const ink = (x: number, y: number) => {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    return lerp(lerp(at(x0, y0), at(x0 + 1, y0), x - x0), lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), x - x0), y - y0);
  };
  const paint = (x: number, y: number, ground: readonly number[], cover: number) => {
    for (const flip of [false, true]) {
      const i = (y * SIZE + (flip ? SIZE - 1 - x : x)) * 4;
      for (let k = 0; k < 3; k++) data[i + k] = lerp(ground[k]!, LASH[k]!, cover);
    }
  };
  const drawn = (x: number, y: number) => at(x, y) || at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1);
  if (wing < 1) {
    for (let x = 150; x < CORNER[0]; x++) for (let y = Math.ceil(browLine(x)) + 2; y < 324; y++) {
      const cover = ink(CORNER[0] + (x - CORNER[0]) / wing, CORNER[1] + (y - CORNER[1]) / wing);
      if (cover || drawn(x, y)) paint(x, y, SKIN, cover);
    }
    for (let y = CORNER[1] - 14; y < 366; y++) {
      // Shade or white, as drawn on the inner side of the spike.
      const g = (Math.max(y, Math.ceil(along(art.lash, first + 10)) + 3) * SIZE + Math.ceil(first) + 10) * 4;
      const ground = [source[g]!, source[g + 1]!, source[g + 2]!];
      for (let x = CORNER[0]; x < first + 8; x++) {
        const floor = base(x);
        if (y < floor || !drawn(x, y)) continue;
        paint(x, y, ground, ink(x, floor + (y - floor) / wing));
      }
    }
  }
  for (let x = CORNER[0]; x < 462; x++) {
    const bottom = base(x);
    let y = Math.ceil(browLine(x)) + 2;
    // The crease is lighter than half ink.
    while (y < bottom && at(x, y) < 0.8) y++;
    if (y >= bottom) continue;
    const top = y - at(x, y - 1);
    const grow = lerp(wing, plan.lash, smoothstep(x, CORNER[0], CORNER[0] + 70));
    const edge = bottom - (bottom - top) * grow;
    for (let v = Math.floor(Math.min(top, edge)) - 2; v <= Math.max(top, edge); v++) if (v + 1 < bottom) paint(x, v, SKIN, clamp(v + 1 - edge, 0, 1));
  }
}

/** Marks are drawn for the left half of the atlas as tapered strokes: x0,y0, bend, x1,y1, half width. */
const strokes: Record<FaceMark['kind'], [number, number, number, number, number, number, number][]> = {
  // Below the lids' reach, so a blink never wipes it.
  underEye: [[168, 402, 180, 452, 270, 462, 8]],
  scar: [[208, 528, 262, 552, 330, 606, 5], [252, 574, 260, 562, 276, 540, 3.5], [288, 594, 296, 582, 310, 562, 3.5]],
  // Above and below the eye. The closed lid draws the part between them.
  eyeScar: [[324, 206, 321, 252, 318, 302, 6.5], [313, 446, 309, 484, 305, 522, 6.5]],
  nostrils: [[470, 577, 478, 559, 494, 571, 2.6]],
  mole: [[342, 494, 342, 494, 342, 494, 7]],
};

/** An under-eye line takes the place of the short painted cheek dashes. */
function clearDashes(data: Uint8ClampedArray, side: FaceMark['side'], top: number) {
  for (const flip of side === 'both' ? [false, true] : [side === 'left']) for (let y = top; y < 494; y++) {
    const at = (x: number) => (y * SIZE + (flip ? SIZE - 1 - x : x)) * 4;
    const green = (x: number) => data[at(x) + 1]!;
    const dash = (x: number) => green(x) < Math.max(green(x - 9), green(x + 9)) - 6;
    for (let x = 206; x < 290; x++) {
      if (!dash(x)) continue;
      let end = x;
      while (end < 290 && (dash(end) || dash(end + 1) || dash(end + 2))) end++;
      const from = at(x - 4), to = at(end + 4), left = [0, 1, 2].map((k) => data[from + k]!), right = [0, 1, 2].map((k) => data[to + k]!);
      for (let u = x - 3; u < end + 4; u++) for (let k = 0; k < 3; k++) data[at(u) + k] = lerp(left[k]!, right[k]!, (u - x + 4) / (end - x + 8));
      x = end + 4;
    }
  }
}

function drawMarks(data: Uint8ClampedArray, marks: FaceMark[], eye: Placement, tone: T.Color) {
  for (const { kind, side, color } of marks) {
    const rgb = atlasColor(color, tone);
    // The atlas shows the character from the front: its left is on the right.
    for (const flip of side === 'both' ? [false, true] : [side === 'left'])
      for (const [ax, ay, bx, by, cx, cy, half] of strokes[kind]) {
        const [a, b, c, d] = eye.inverse, det = a * d - b * c;
        const put = (x: number, y: number) => {
          if (kind !== 'underEye' && kind !== 'eyeScar') return [x, y] as const;
          const u = x - eye.source[0], v = y - eye.source[1];
          return [eye.target[0] + (d * u - b * v) / det, eye.target[1] + (a * v - c * u) / det] as const;
        };
        const p = put(ax, ay), q = put(bx, by), r = put(cx, cy);
        const points = Array.from({ length: 161 }, (_, n) => {
          const t = n / 160, s = 1 - t;
          return [s * s * p[0] + 2 * s * t * q[0] + t * t * r[0], s * s * p[1] + 2 * s * t * q[1] + t * t * r[1],
            kind === 'mole' ? half : half * Math.sin(Math.PI * t ** 0.8) ** 0.8] as const;
        });
        const xs = points.map((o) => o[0]), ys = points.map((o) => o[1]), pad = half + 2;
        for (let y = Math.floor(Math.min(...ys) - pad); y < Math.max(...ys) + pad; y++)
          for (let x = Math.max(0, Math.floor(Math.min(...xs) - pad)); x < Math.min(SIZE / 2, Math.max(...xs) + pad); x++) {
            let depth = -Infinity;
            for (const [u, v, w] of points) depth = Math.max(depth, w - Math.hypot(x + 0.5 - u, y + 0.5 - v));
            const weight = clamp(depth + 0.5, 0, 1);
            if (!weight) continue;
            const i = (y * SIZE + (flip ? SIZE - 1 - x : x)) * 4;
            for (let k = 0; k < 3; k++) data[i + k] = lerp(data[i + k]!, rgb[k]!, weight);
          }
      }
  }
}

/** Returns a repainted copy of a 1024px RGBA atlas, or null when nothing painted changes. */
export function paintFace(source: Uint8ClampedArray, design: FaceDesign | undefined, tone = new T.Color(1, 1, 1)): Uint8ClampedArray | null {
  if (!design || !changesPaint(design)) return null;
  if (source.length !== SIZE * SIZE * 4) throw new Error('Face designs need the 1024px portrait atlas.');
  const out = source.slice();
  const ocean = design.eyeStyle === oceanEyes.id;
  const male = ocean || design.eyeStyle === ashEyes.id;
  const angular = design.eyeStyle === 'angular_portrait';
  const customEyes = angular || male || (design.eyeStyle && portrait(source) === irisArt.anya);
  if (angular) {
    // Use the same source coordinates as the blink shader. Compensate the
    // iris for aperture scaling before clipping it against the two lids.
    const {inverse:[a,b,c,d]} = planFace(design).eye;
    const det = a*d-b*c;
    const iris = atlasColor(design.irisColor ?? '#201918',tone);
    const radius = 40 + 26*(design.irisSize ?? 0);
    const stroke = 9 + 3*(design.lashWeight ?? 0);
    for (let x=121;x<478;x++) for (let y=Math.ceil(browLine(x));y<502;y++) {
      const t=(x-194)/252, u=x-322, v=y-344;
      const upper=325+23*t-4*Math.sin(Math.PI*t);
      const lower=upper+81*Math.max(0,1-(2*t-1)**2)**.64;
      const r=Math.hypot(d*u-b*v,a*v-c*u)/det;
      const rgb=t<0||t>1||y<upper-stroke||y>lower+2 ? SKIN :
        y<upper || y>lower ? [48,31,32] : r<radius ? iris :
        y<upper+14 ? [184,170,164] : [250,246,239];
      for (const col of [x,SIZE-1-x]) out.set(rgb,4*(y*SIZE+col));
    }
  } else if (customEyes) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext('2d')!;
    ctx.putImageData(new ImageData(out, SIZE, SIZE), 0, 0);
    const skin = portraitSkin;
    if (male) {
      ctx.fillStyle = skin;
      for (let x = 150; x < 480; x++) {
        const split = Math.ceil(browLine(x + 0.5) - 0.5);
        for (const u of [x, 1023 - x]) ctx.fillRect(u, split, 1, 470 - split);
      }
      if (ocean) drawOceanEyes(ctx, design);
      else drawAshEyes(ctx, design);
    } else {
      const draw = design.eyeStyle === pinkDoll.id ? drawPinkDoll : drawRubyDoll;
      draw(ctx, design, skin);
    }
    out.set(ctx.getImageData(0, 0, SIZE, SIZE).data);
    if (male && !ocean) alignAshLowerLid(out);
  } else if (design.irisColor) tintIris(out, design.irisColor, tone);
  for (const { kind, side } of design.marks ?? []) if (kind === 'underEye') clearDashes(out, side, portrait(source) === irisArt.anya ? 458 : 420);
  const plan = planFace(design);
  if (!customEyes && (design.irisSize || design.eyeOpen)) resizeIris(source, out, design.irisSize ?? 0, plan.open);
  if (!customEyes && (design.lashWeight || design.eyeOpen)) weighLash(source, out, plan);
  if (male || movesInk(design)) moveInk(out, source, design, plan, tone);
  if (design.marks) drawMarks(out, design.marks, plan.eye, tone);
  return out;
}

const RING = Array.from({ length: 12 }, (_, n) => [Math.round(3 * Math.cos((n * Math.PI) / 6)), Math.round(3 * Math.sin((n * Math.PI) / 6))] as const);

function moveInk(out: Uint8ClampedArray, source: Uint8ClampedArray, design: FaceDesign, plan: FacePlan, tone: T.Color) {
  const ink = out.slice();
  const all = layers(plan, source, design);
  const brow = design.browColor ? atlasColor(design.browColor, tone).map((c, k) => c / SKIN[k]!) : null;
  // Pale brows vanish on light skin. Drawn hair of that color carries a fine darker outline.
  const outline = brow && 0.3 * brow[0]! * SKIN[0] + 0.59 * brow[1]! * SKIN[1] + 0.11 * brow[2]! * SKIN[2] > 165 ? new Float32Array(SIZE * 400) : null;
  let deepest = SKIN[1] - 1;
  if (brow) for (let y = 185; y < 240; y++) for (let x = 250; x < 400; x++) deepest = Math.min(deepest, source[(y * SIZE + x) * 4 + 1]!);
  const each = (layer: Layer, box: [number, number, number, number], visit: (i: number, x: number, y: number, flip: boolean) => void) => {
    const [x0, y0, x1, y1] = box;
    for (const flip of layer.mirrored ? [false, true] : [false])
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++)
        visit((y * SIZE + (flip ? SIZE - 1 - x : x)) * 4, x + 0.5, y + 0.5, flip);
  };
  for (const layer of all) each(layer, layer.box, (i) => { for (let k = 0; k < 3; k++) out[i + k] = SKIN[k]!; });

  // Alex's forehead is folded on one side only: around the inner end of that brow the
  // skin sits up to 2 mm higher than across the nose. Paint a moved brow lower there.
  const level = portrait(source) === irisArt.anya ? 0
    : 9 * clamp(2 * Math.max(Math.abs(design.browAngle ?? 0), Math.abs(design.browThickness ?? 0), Math.abs(design.browHeight)), 0, 1);
  const fold = (x: number, y: number) => level * smoothstep(x, 392, 422) * (1 - 0.6 * smoothstep(x, 440, 510)) * smoothstep(y, 232, 262) * (1 - smoothstep(y, 285, 335));

  // A wide open lid folds its crease away, before it would run into the brow.
  const crease = 1 - smoothstep(design.eyeOpen ?? 0, 0, 0.7), lashLine = portrait(source).lash;
  const folds = (x: number, y: number, red: number) => crease < 1 && y < along(lashLine, x) - 5 && red > 110;

  // Work in ratios to skin: laying down plain skin changes nothing, so layers
  // may overlap without erasing each other.
  const sum = [0, 0, 0];
  for (const layer of all) {
    const { inverse: [a, b, c, d], source: s, target: t } = layer.place;
    const det = a * d - b * c;
    const [x0, y0, x1, y1] = layer.box;
    const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => {
      const u = x! - s[0], v = y! - s[1];
      return [t[0] + (d * u - b * v) / det, t[1] + (a * v - c * u) / det] as const;
    });
    const pad = layer.warp ? layer.pad! : 0;
    const limit = layer.mirrored ? SIZE / 2 : SIZE;
    const box: [number, number, number, number] = [
      Math.max(0, Math.floor(Math.min(...corners.map((q) => q[0])))), Math.max(0, Math.floor(Math.min(...corners.map((q) => q[1]))) - pad),
      Math.min(limit, Math.ceil(Math.max(...corners.map((q) => q[0])))), Math.min(SIZE, Math.ceil(Math.max(...corners.map((q) => q[1]))) + pad),
    ];
    const thin = layer.place.source[1] === 684 ? Math.max(0, -design.lipFullness) : 0;
    each(layer, box, (i, x, row, flip) => {
      const y = layer === all[0] && !flip && level ? row - fold(x, row) : row;
      const u = s[0] + a * (x - t[0]) + b * (y - t[1]) - 0.5;
      let v = s[1] + c * (x - t[0]) + d * (y - t[1]) - 0.5;
      if (layer.warp) v = layer.warp(u + 0.5, v + 0.5) - 0.5;
      const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv;
      if (iu < x0 - 1 || iv < y0 - 1 || iu >= x1 || iv >= y1) return;
      sum[0] = sum[1] = sum[2] = 0;
      for (let n = 0; n < 4; n++) {
        const px = iu + (n & 1), py = iv + (n >> 1);
        const w = (n & 1 ? fu : 1 - fu) * (n >> 1 ? fv : 1 - fv);
        const own = px >= x0 && px < x1 && py >= y0 && py < y1 && layer.inside(px + 0.5, py + 0.5);
        const j = (py * SIZE + (flip ? SIZE - 1 - px : px)) * 4;
        // Thin lips lose the shadow under the lower lip.
        const keep = !own ? 0 : thin && py > 712 ? 1 - thin : layer === all[1] && folds(px, py, ink[j]!) ? crease : 1;
        for (let k = 0; k < 3; k++) sum[k]! += w * lerp(1, own ? ink[j + k]! / SKIN[k]! : 1, keep);
      }
      if (brow && layer === all[0]) {
        const cover = clamp((1 - sum[1]!) / (1 - deepest / SKIN[1]), 0, 1);
        for (let k = 0; k < 3; k++) sum[k] = lerp(1, brow[k]!, cover);
        if (outline && y < 400) outline[i / 4] = cover;
      }
      for (let k = 0; k < 3; k++) out[i + k] = Math.round(out[i + k]! * sum[k]!);
    });
  }

  if (outline && brow) for (let y = 60; y < 396; y++) for (let x = 100; x < SIZE - 100; x++) {
    const own = outline[y * SIZE + x]!;
    let near = own;
    for (const [dx, dy] of RING) near = Math.max(near, outline[(y + dy) * SIZE + x + dx]!);
    if (near - own < 0.02) continue;
    const i = (y * SIZE + x) * 4;
    for (let k = 0; k < 3; k++) out[i + k] = lerp(out[i + k]!, SKIN[k]! * brow[k]! * [0.56, 0.5, 0.62][k]!, near - own);
  }

  if (design.noseWidth > 0) {
    // The authored nose is one side shadow, which cannot read as wide. Add the wings.
    const crease = [172, 105, 89];
    for (let y = 520; y < 575; y++) for (let x = 460; x < 564; x++) {
      const m = Math.abs(x + 0.5 - 512) - (20 + 10 * design.noseWidth), v = (y + 0.5 - 548) / 15;
      if (Math.abs(v) >= 1) continue;
      const edge = 5 * (1 - v * v), half = 2.6 * (1 - v * v);
      const weight = 0.75 * design.noseWidth * (1 - smoothstep(Math.abs(m - edge), half * 0.5, half + 0.8));
      if (!weight) continue;
      const i = (y * SIZE + x) * 4;
      for (let k = 0; k < 3; k++) out[i + k] = Math.round(out[i + k]! * lerp(1, crease[k]! / SKIN[k]!, weight));
    }
  }

  if (design.lipFullness > 0) {
    const [sx, sy] = [1 / all[3]!.place.inverse[0], 1 / all[3]!.place.inverse[3]];
    const rose = [226, 138, 128];
    for (let y = 660; y < 770; y++) for (let x = 420; x < 604; x++) {
      const u = (x + 0.5 - 512) / (47 * sx), v = (y + 0.5 - 684) / sy;
      // A full lower lip under the line and a slim upper one above it.
      const lower = 1 - smoothstep(Math.hypot(u, (v - 13) / 14), 0.8, 1.02);
      const upper = 1 - smoothstep(Math.hypot(u / 0.9, (v + 2) / 8), 0.7, 1.02);
      const weight = 0.5 * design.lipFullness * Math.max(lower, 0.8 * upper);
      if (!weight) continue;
      const i = (y * SIZE + x) * 4;
      for (let k = 0; k < 3; k++) out[i + k] = Math.round(out[i + k]! * lerp(1, rose[k]! / SKIN[k]!, weight));
    }
  }
}

/** Owns the repainted copy of each portrait and swaps it onto the skin material. */
export class FacePainter {
  private readonly items: { mat: T.MeshStandardMaterial; original: T.Texture; source: Uint8ClampedArray; canvas: HTMLCanvasElement; map: T.Texture }[] = [];

  constructor(root: T.Object3D) {
    const seen = new Set<T.Material>();
    root.traverse((node) => {
      if (!(node instanceof T.Mesh)) return;
      for (const mat of (Array.isArray(node.material) ? node.material : [node.material]) as T.MeshStandardMaterial[]) {
        if (seen.has(mat) || mat.name !== 'mat_body_skin' || !mat.map?.image || typeof document === 'undefined') continue;
        seen.add(mat);
        const image = mat.map.image as CanvasImageSource & { width: number; height: number };
        if (image.width !== SIZE || image.height !== SIZE) continue;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = SIZE;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) continue;
        ctx.drawImage(image, 0, 0);
        const map = mat.map.clone();
        // Texture.clone shares Source. Isolate the edit from cached bodies.
        map.source = new T.Source(canvas);
        map.name = 'FaceDesignPortrait';
        this.items.push({ mat, original: mat.map, source: ctx.getImageData(0, 0, SIZE, SIZE).data, canvas, map });
      }
    });
  }

  apply(design: FaceDesign | undefined) {
    for (const item of this.items) {
      const pixels = paintFace(item.source, design, item.mat.color);
      if (pixels) {
        item.canvas.getContext('2d')!.putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, SIZE, SIZE), 0, 0);
        item.map.needsUpdate = true;
      }
      item.mat.map = pixels ? item.map : item.original;
    }
  }

  dispose() {
    for (const { mat, original, map } of this.items) {
      mat.map = original;
      map.dispose();
    }
    this.items.length = 0;
  }
}
