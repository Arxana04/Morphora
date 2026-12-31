// Turns regions into numbers: hair silhouette, face ratios, eye and clothing colors.
import { chroma, distance, hue, labAt, palette, percentile, typicalColor, type Lab } from './color';
import { couldBeSkin, fromHead, toHead, type FaceFrame, type Point } from './regions';

/** Lengths are in face units: the distance from between the eyes to the chin. */
export interface HairShape {
  /** Top of the hair above the eyes. */
  crown: number;
  /** Half the hair width at the temples. */
  reach: number;
  /** Lowest hair below the eyes at the viewer's left and right. */
  drop: [number, number];
  /** Outline roughness: 0 smooth, about 0.1 strong spikes. */
  jagged: number;
  /** Lower edge of the fringe above the eyes, left to right. Null where the forehead is open to the hairline. */
  fringe: (number | null)[];
  /** Visible skin contact only, left to right, in face units. */
  skinBoundary?: (number|null)[];
  /** Share of the fringe that ends on skin. Low when a headband, hat or glasses sit there. */
  overSkin: number;
  /** Hair on each side hangs away from the head with a gap, as tails do. */
  tails: [boolean, boolean];
  /** Hair narrows into two bunches below the jaw. */
  lowTails: boolean;
  /** One tail that hangs clear of the neck, seen from the side. Height of the tie above the eyes, and how far the hair falls from there. */
  tail?: { tie: number; length: number };
  area: number;
}

const FRINGE_COLUMNS = 21;

export function measureHair(mask: Uint8Array, w: number, h: number, face: FaceFrame, lab: Float32Array): HairShape {
  const at = (u: number, v: number) => {
    const p = fromHead(face, u, v);
    const x = Math.round(p.x), y = Math.round(p.y);
    return x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x]! > 0;
  };
  const top: number[] = [], sides: [number[], number[]] = [[], []], low: [number[], number[]] = [[], []];
  let area = 0;
  for (let i = 0; i < w * h; i++) if (mask[i]) {
    area++;
    const x = i % w, y = (i / w) | 0;
    const [u, v] = toHead(face, x, y);
    if (Math.abs(u) < 0.7 && v < 0) top.push(-v);
    const side = u < 0 ? 0 : 1;
    if (v > -0.7 && v < 0.3) sides[side].push(Math.abs(u));
    // Hair hangs with gravity, not with the tilt of the head.
    if (Math.abs(u) > 0.35) low[side].push((y - face.y) / face.unit);
  }

  // Farthest hair along rays over the top half of the head.
  const rays: number[] = [];
  for (let a = -20; a <= 200; a += 2.5) {
    const c = Math.cos((a * Math.PI) / 180), s = -Math.sin((a * Math.PI) / 180);
    let far = 0;
    for (let r = 0.5; r < 3.2; r += 0.025) if (at(c * r, s * r - 0.2)) far = r;
    rays.push(far);
  }
  const bumps: number[] = [];
  for (let i = 5; i < rays.length - 5; i++) {
    const around = rays.slice(i - 5, i + 6).filter((r) => r > 0);
    if (rays[i] && around.length > 6) bumps.push(Math.abs(rays[i]! - around.reduce((s, r) => s + r, 0) / around.length));
  }

  const skinBoundary=Array.from({length:33},(_,i)=>{
    const u=(i-16)*.05;
    for(let v=.08;v<1.06;v+=.015){
      if(!at(u,-v)||!at(u,-v-.055))continue;
      const p=fromHead(face,u,-v+.085);
      const x=Math.round(p.x),y=Math.round(p.y);
      if(x<0||x>=w||y<0||y>=h||!couldBeSkin(labAt(lab,y*w+x)))return null;
      return Math.round(v*1000)/1000;
    }
    return null;
  });
  const fringe: (number | null)[] = [];
  let onSkin = 0, edges = 0;
  for (let k = 0; k < FRINGE_COLUMNS; k++) {
    const u = -0.6 + (1.2 * k) / (FRINGE_COLUMNS - 1);
    let edge: number | null = null;
    for (let v = -0.29; v > -0.95; v -= 0.02) if (at(u, v) && at(u, v - 0.04)) {
      edge = -v;
      break;
    }
    if (edge && edge > 0.36) {
      const p = fromHead(face, u, -edge + 0.12);
      const x = Math.round(p.x), y = Math.round(p.y);
      edges++;
      if (x >= 0 && y >= 0 && x < w && y < h && couldBeSkin(labAt(lab, y * w + x))) onSkin++;
    }
    fringe.push(edge);
  }

  const gap = (sign: number) => {
    // Beside the jaw: tails leave open space between the cheek and the hair.
    let open = 0, outside = 0;
    for (let v = 0.1; v < 1; v += 0.1) {
      let clear = 0, hair = 0;
      for (let u = 0.6; u < 2.6; u += 0.05) if (at(sign * u, v)) hair++;
      else if (!hair) clear++;
      if (hair > 2 && clear > 3) open++;
      if (hair > 2) outside++;
    }
    return outside >= 6 && open >= 6;
  };
  // Outer edge of the hair at a height, and how much of the way there is filled.
  const lobe = (sign: number, v: number) => {
    let outer = 0, filled = 0;
    for (let u = 0.2; u < 2.4; u += 0.05) if (at(sign * u, v)) {
      outer = u;
      filled += 0.05;
    }
    return { outer, filled };
  };
  const bunched = (sign: number) => {
    const jaw = lobe(sign, 0.45), below = lobe(sign, 1.55);
    return below.filled > 0.1 && below.filled < 0.65 && jaw.outer - below.outer > 0.18;
  };
  const drop = low.map((side) => (side.length > 6 ? percentile(side, 0.985) : 0)) as [number, number];
  return {
    crown: percentile(top, 0.97),
    reach: (percentile(sides[0], 0.95) + percentile(sides[1], 0.95)) / 2,
    drop,
    jagged: bumps.length ? bumps.reduce((s, b) => s + b, 0) / bumps.length : 0,
    ...(skinBoundary.some(v=>v!==null)?{skinBoundary}:{}),
    fringe,
    overSkin: edges > 4 ? onSkin / edges : 1,
    tails: [gap(-1), gap(1)],
    lowTails: (bunched(-1) || bunched(1)) && lobe(-1, 1.55).filled > 0.1 && lobe(1, 1.55).filled > 0.1,
    area: area / (face.unit * face.unit),
  };
}

export interface HairColors {
  base: Lab;
  tip: Lab;
  /** How much of the length carries the tip color, 0 when the hair is one color. */
  tipShare: number;
  accent: Lab | null;
  accentShare: number;
  /** The painted shadow inside the hair, and how much darker it is. */
  shade: Lab | null;
  shadeDepth: number;
}

export function measureHairColors(lab: Float32Array, mask: Uint8Array, w: number, h: number, face: FaceFrame, shape: HairShape): HairColors | null {
  const near: Lab[] = [], far: Lab[] = [], all: Lab[] = [];
  const bottom = Math.max(...shape.drop, 0.4);
  for (let i = 0; i < w * h; i++) if (mask[i]) {
    const c = labAt(lab, i);
    const v = ((i / w | 0) - face.y) / face.unit;
    all.push(c);
    if (v < -0.4) near.push(c);
    else if (v > bottom - 0.35 * (bottom + 0.4)) far.push(c);
  }
  if (all.length < 12) return null;
  // Drop ink outlines and highlights, then lean to the lit side, as with skin.
  const base = typicalColor(near.length > 12 ? near : all, 0.35, 0.9);
  const tip = far.length > 12 ? typicalColor(far, 0.35, 0.9) : base;
  const differs = distance(base, tip, 0.35) > 16 && chroma(tip) > 10 && far.length > all.length * 0.015;
  const groups = palette(all, 5, 16, 0.3);
  const accent = groups.find((s) => s.share > 0.03 && s.share < 0.4 && chroma(s.color) > 18 && distance(s.color, base, 0.2) > 28 && (!differs || distance(s.color, tip, 0.2) > 20));
  // Drawn shadows are a second tone of the same hue, between the lit color and the ink lines.
  const dark = all.filter((c) => c[0] < base[0] - 10 && c[0] > base[0] - 42 && c[0] > 22 && Math.hypot(c[1] - base[1], c[2] - base[2]) < 24);
  const shade = dark.length > all.length * 0.06 ? typicalColor(dark, 0.1, 0.6) : null;
  return { shade, shadeDepth: shade ? base[0] - shade[0] : 0, base, tip, tipShare: differs ? 0.55 : 0, accent: accent?.color ?? null, accentShare: accent?.share ?? 0 };
}

export const faceRatioNames = ['jawWidth', 'chinLength', 'cheekWidth', 'eyeSize', 'eyeSpacing', 'eyeTilt', 'noseLength', 'noseWidth', 'mouthWidth', 'lipFullness', 'browHeight'] as const;
export type FaceRatios = Record<(typeof faceRatioNames)[number], number>;

/** Scale-free face measurements from landmarks, using depth to undo a turned head. */
export function measureFace(p: Point[]): FaceRatios {
  const d = (a: number, b: number) => Math.hypot(p[a]!.x - p[b]!.x, p[a]!.y - p[b]!.y, (p[a]!.z ?? 0) - (p[b]!.z ?? 0));
  const center = { x: (p[33]!.x + p[263]!.x) / 2, y: (p[33]!.y + p[263]!.y) / 2, z: ((p[33]!.z ?? 0) + (p[263]!.z ?? 0)) / 2 };
  const tall = Math.hypot(center.x - p[152]!.x, center.y - p[152]!.y, center.z - (p[152]!.z ?? 0));
  const wide = d(234, 454);
  const roll = Math.atan2(p[263]!.y - p[33]!.y, p[263]!.x - p[33]!.x);
  const tilt = (outer: number, inner: number, sign: number) => {
    const dx = p[inner]!.x - p[outer]!.x, dy = p[inner]!.y - p[outer]!.y;
    return Math.atan2((dy * Math.cos(roll) - dx * Math.sin(roll)), Math.max(1e-6, sign * (dx * Math.cos(roll) + dy * Math.sin(roll))));
  };
  return {
    jawWidth: d(172, 397) / wide,
    chinLength: d(17, 152) / tall,
    cheekWidth: wide / tall,
    eyeSize: (d(33, 133) + d(263, 362) + 1.5 * (d(159, 145) + d(386, 374))) / (2 * wide),
    eyeSpacing: d(133, 362) / wide,
    eyeTilt: (tilt(33, 133, 1) + tilt(263, 362, -1)) / 2,
    noseLength: d(168, 2) / tall,
    noseWidth: d(129, 358) / wide,
    mouthWidth: d(61, 291) / wide,
    lipFullness: (d(0, 13) + d(14, 17)) / tall,
    browHeight: (d(105, 159) + d(334, 386)) / (2 * tall),
  };
}

/** Outline of each eye opening, and where MediaPipe puts the iris inside it. */
const EYES = [
  [33, 160, 159, 158, 133, 153, 145, 144],
  [362, 385, 386, 387, 263, 373, 374, 380],
];

/**
 * Iris color: the strongest color inside the eye opening that is not white, lash or skin.
 * Drawn irises are larger than real ones, so the whole opening is searched.
 */
export function measureIris(lab: Float32Array, w: number, h: number, face: FaceFrame, skin: Lab, landmarks?: Point[]): { color: Lab; confidence: number } | null {
  const openings = landmarks
    ? EYES.map((ring) => {
      const points = ring.map((k) => landmarks[k]!);
      const x = points.reduce((s, p) => s + p.x, 0) / points.length, y = points.reduce((s, p) => s + p.y, 0) / points.length;
      const wide = Math.hypot(points[0]!.x - points[4]!.x, points[0]!.y - points[4]!.y) / 2;
      const tall = Math.hypot(points[2]!.x - points[6]!.x, points[2]!.y - points[6]!.y) / 2;
      return { x, y, rx: wide * 0.8, ry: Math.max(tall, wide * 0.35) };
    })
    : face.eyes.map((e) => ({ ...e, rx: face.unit * 0.2, ry: face.unit * 0.2 }));
  const usable: Lab[] = [];
  for (const { x: cx, y: cy, rx, ry } of openings) for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
    if (x < 0 || y < 0 || x >= w || y >= h || Math.hypot((x - cx) / rx, (y - cy) / ry) > 1) continue;
    const c = labAt(lab, y * w + x);
    if (c[0] < 12 || (c[0] > 70 && chroma(c) < 14) || distance(c, skin, 0.45) < 18) continue;
    usable.push(c);
  }
  if (usable.length < 5) return null;
  // Lashes and the pupil outnumber the colored ring, so rank by saturation instead of area.
  const vivid = (colors: Lab[]) => {
    const least = 0.8 * percentile(colors.map(chroma), 0.95);
    return colors.filter((c) => chroma(c) >= least && c[0] > 22);
  };
  const skinHue = hue(skin);
  const unlike = vivid(usable.filter((c) => Math.abs(((hue(c) - skinHue + 540) % 360) - 180) > 22 && chroma(c) > 12));
  // Strands and shadows crossing the eye have other hues, so keep only the strongest one.
  const apart = (c: Lab, h0: number) => Math.abs(((hue(c) - h0 + 540) % 360) - 180);
  let main = 0, most = -1;
  for (let h0 = 0; h0 < 360; h0 += 10) {
    const weight = unlike.reduce((s, c) => s + (apart(c, h0) < 25 ? chroma(c) : 0), 0);
    if (weight > most) { most = weight; main = h0; }
  }
  const same = unlike.filter((c) => apart(c, main) < 25);
  const ring = same.length > usable.length * 0.12 ? same : vivid(usable);
  if (ring.length < 4) return { color: typicalColor(usable, 0.3, 0.9), confidence: 0.25 };
  const color = typicalColor(ring, 0.6, 1);
  const clear = Math.min(1, chroma(color) / 25), size = Math.min(1, ring.length / 40);
  return { color, confidence: (landmarks ? 0.85 : 0.5) * (0.35 + 0.35 * clear + 0.3 * size) };
}

/**
 * How evenly the face is shaded: 1 for flat cel color, near 0 for a photograph,
 * whose skin changes a little from every pixel to the next.
 */
export function measureFlatness(lab: Float32Array, w: number, h: number, face: FaceFrame): number {
  let flat = 0, count = 0;
  const step = Math.max(1, Math.round(face.unit * 0.03));
  for (let v = 0.15; v < 0.85; v += 0.02) for (let u = -0.45; u <= 0.45; u += 0.02) {
    const p = fromHead(face, u, v);
    const x = Math.round(p.x), y = Math.round(p.y);
    if (x < step || y < step || x >= w - step || y >= h - step) continue;
    const c = labAt(lab, y * w + x);
    if (!couldBeSkin(c)) continue;
    count++;
    if (distance(c, labAt(lab, y * w + x + step)) < 0.7 && distance(c, labAt(lab, (y + step) * w + x)) < 0.7) flat++;
  }
  return count > 30 ? flat / count : 0.5;
}
