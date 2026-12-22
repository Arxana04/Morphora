import * as T from 'three';
import type { FaceDesign } from '@character-studio/shared-types';

// Eyes, brows, the mouth and the nose mark are ink on one flat skin colour in a
// 1024px portrait atlas. The head mesh is too coarse under them to carry a clean
// resize, so each feature is lifted off the skin, moved as a whole and laid back.
const SIZE = 1024;
const SKIN = [255, 209, 182] as const;
const { smoothstep, clamp, lerp } = T.MathUtils;

/** Maps an atlas point to the point it was drawn at: source + inverse * (point - target). */
export interface Placement {
  inverse: [number, number, number, number];
  source: [number, number];
  target: [number, number];
}
export interface FacePlan { eye: Placement; brow: Placement; mouth: Placement; nose: Placement }

export const paintKeys = ['eyeSize', 'eyeSpacing', 'eyeTilt', 'browHeight', 'mouthWidth', 'lipFullness', 'noseWidth'] as const;
export const changesPaint = (d: FaceDesign | undefined) =>
  !!d && (!!d.irisColor || paintKeys.some((k) => d[k] !== 0));

function place(source: [number, number], move: [number, number], sx: number, sy: number, angle = 0): Placement {
  const c = Math.cos(angle), s = Math.sin(angle);
  return {
    inverse: [c / sx, s / sx, -s / sy, c / sy],
    source,
    target: [source[0] + move[0], source[1] + move[1]],
  };
}
const signed = (v: number, up: number, down: number) => v * (v > 0 ? up : down);

/** Eye and brow placements describe the left half of the atlas. The right half mirrors it. */
export function planFace(d: FaceDesign): FacePlan {
  const tilt = signed(d.eyeTilt, 0.22, 0.24);
  const tall = 1 + signed(d.eyeSize, 0.32, 0.28);
  // Larger eyes push the brow up, so ink never collides.
  const lift = signed(d.browHeight, 30, 17) + 62 * (tall - 1) * (d.eyeSize > 0 ? 0.8 : 0.45);
  return {
    eye: place([305, 354], [-23 * d.eyeSpacing, 0], 1 + signed(d.eyeSize, 0.13, 0.16), tall, tilt),
    brow: place([310, 232], [-17 * d.eyeSpacing, -lift], 1 + 0.06 * d.eyeSize, 1, tilt * 0.55),
    mouth: place([512, 684], [0, 0], 1 + signed(d.mouthWidth, 0.45, 0.38), 1 + signed(d.lipFullness, 0.45, 0.35)),
    nose: place([512, 540], [0, 0], 1 + signed(d.noseWidth, 0.3, 0.45), 1),
  };
}

/** Row between the brow and the lid crease in every supported portrait. */
export const browLine = (x: number) => 240 + Math.max(0, x - 320) * 0.375;

interface Layer { place: Placement; mirrored: boolean; box: [number, number, number, number]; inside(x: number, y: number): boolean }

function layers(plan: FacePlan): Layer[] {
  return [
    { place: plan.brow, mirrored: true, box: [150, 185, 490, 292], inside: (x, y) => y < browLine(x) },
    { place: plan.eye, mirrored: true, box: [120, 240, 480, 524], inside: (x, y) => y >= browLine(x) },
    { place: plan.nose, mirrored: false, box: [466, 476, 558, 604], inside: () => true },
    { place: plan.mouth, mirrored: false, box: [420, 646, 604, 752], inside: () => true },
  ];
}

/** Tints the painted amber, keeping its light-to-dark ramp, pupil and catchlights. */
function tintIris(data: Uint8ClampedArray, hex: string, tone: T.Color) {
  // Skin tone multiplies the whole atlas. Undo it here so the chosen colour is what shows.
  const wanted = new T.Color(hex);
  wanted.setRGB(Math.min(1, wanted.r / Math.max(tone.r, 0.02)), Math.min(1, wanted.g / Math.max(tone.g, 0.02)),
    Math.min(1, wanted.b / Math.max(tone.b, 0.02)));
  const rgb = wanted.getRGB({ r: 0, g: 0, b: 0 }, T.SRGBColorSpace);
  const target = [rgb.r * 255, rgb.g * 255, rgb.b * 255];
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

/** Returns a repainted copy of a 1024px RGBA atlas, or null when nothing painted changes. */
export function paintFace(source: Uint8ClampedArray, design: FaceDesign | undefined, tone = new T.Color(1, 1, 1)): Uint8ClampedArray | null {
  if (!design || !changesPaint(design)) return null;
  if (source.length !== SIZE * SIZE * 4) throw new Error('Face designs need the 1024px portrait atlas.');
  const out = source.slice();
  if (design.irisColor) tintIris(out, design.irisColor, tone);
  if (!paintKeys.some((k) => design[k] !== 0)) return out;
  const ink = design.irisColor ? out.slice() : source;
  const all = layers(planFace(design));
  const each = (layer: Layer, box: [number, number, number, number], visit: (i: number, x: number, y: number, flip: boolean) => void) => {
    const [x0, y0, x1, y1] = box;
    for (const flip of layer.mirrored ? [false, true] : [false])
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++)
        visit((y * SIZE + (flip ? SIZE - 1 - x : x)) * 4, x + 0.5, y + 0.5, flip);
  };
  for (const layer of all) each(layer, layer.box, (i) => { for (let k = 0; k < 3; k++) out[i + k] = SKIN[k]!; });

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
    const limit = layer.mirrored ? SIZE / 2 : SIZE;
    const box: [number, number, number, number] = [
      Math.max(0, Math.floor(Math.min(...corners.map((q) => q[0])))), Math.max(0, Math.floor(Math.min(...corners.map((q) => q[1])))),
      Math.min(limit, Math.ceil(Math.max(...corners.map((q) => q[0])))), Math.min(SIZE, Math.ceil(Math.max(...corners.map((q) => q[1])))),
    ];
    const thin = layer.place.source[1] === 684 ? Math.max(0, -design.lipFullness) : 0;
    each(layer, box, (i, x, y, flip) => {
      const u = s[0] + a * (x - t[0]) + b * (y - t[1]) - 0.5, v = s[1] + c * (x - t[0]) + d * (y - t[1]) - 0.5;
      const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv;
      if (iu < x0 - 1 || iv < y0 - 1 || iu >= x1 || iv >= y1) return;
      sum[0] = sum[1] = sum[2] = 0;
      for (let n = 0; n < 4; n++) {
        const px = iu + (n & 1), py = iv + (n >> 1);
        const w = (n & 1 ? fu : 1 - fu) * (n >> 1 ? fv : 1 - fv);
        const own = px >= x0 && px < x1 && py >= y0 && py < y1 && layer.inside(px + 0.5, py + 0.5);
        const j = (py * SIZE + (flip ? SIZE - 1 - px : px)) * 4;
        // Thin lips lose the shadow under the lower lip.
        const keep = own ? (thin && py > 712 ? 1 - thin : 1) : 0;
        for (let k = 0; k < 3; k++) sum[k]! += w * lerp(1, own ? ink[j + k]! / SKIN[k]! : 1, keep);
      }
      for (let k = 0; k < 3; k++) out[i + k] = Math.round(out[i + k]! * sum[k]!);
    });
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
  return out;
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
