// Finds the character, the face and the hair in an image. Pure pixel maths.
import { chroma, distance, hue, labAt, palette, typicalColor, type Lab, type Pixels, type Swatch } from './color';

export interface Point {
  x: number;
  y: number;
  z?: number;
}

/** Optional output of the on-device models, already in image pixels. */
export interface Evidence {
  /** 478 MediaPipe face landmarks. */
  face?: Point[];
  /** The landmarks were measured on the drawing, because the detector did not see this face well. */
  drawn?: boolean;
  /** Likelihood 0..255 that a pixel belongs to a person. */
  person?: Uint8Array;
  /** Non-zero where the model saw hair. */
  hair?: Uint8Array;
  /** The head again at higher resolution, for eyes and skin. */
  closeUp?: { pixels: Pixels; face: Point[]; drawn?: boolean; /** Where the head lies in the original image. */ area?: { x: number; y: number; w: number; h: number } };
}

export interface Foreground {
  mask: Uint8Array;
  /** The mask without its edge, where cutouts and anti-aliasing mix in foreign colors. */
  core: Uint8Array;
  /** How far the outline can be trusted, 0..1. */
  confidence: number;
  method: 'transparency' | 'plain background' | 'person model' | 'busy background';
}

const near8 = (w: number) => [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1];

function erode(mask: Uint8Array, w: number, h: number, by: number): Uint8Array {
  let from = mask;
  for (let pass = 0; pass < by; pass++) {
    const to = new Uint8Array(from.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      // The image border cuts through the figure; it is not an edge of the figure.
      to[i] = from[i] && (x === 0 || from[i - 1]) && (x === w - 1 || from[i + 1]) && (y === 0 || from[i - w]) && (y === h - 1 || from[i + w]) ? 1 : 0;
    }
    from = to;
  }
  return from;
}

export function findForeground(image: Pixels, lab: Float32Array, person?: Uint8Array, hair?: Uint8Array): Foreground {
  const found = outline(image, lab, person);
  // The person model often drops loose hair that the hair model sees.
  if (found.method === 'person model' && hair) for (let i = 0; i < hair.length; i++) if (hair[i] && person![i]! > 25) found.mask[i] = 1;
  return { ...found, core: erode(found.mask, image.width, image.height, Math.max(image.width, image.height) > 400 ? 2 : 1) };
}

/** The person model fills the gap between two legs. It is background where its color says so, with a leg on either side. */
export function openLegs(mask: Uint8Array, w: number, h: number, behind: (i: number) => boolean): void {
  const top = Math.floor(mask.indexOf(1) / w), tall = Math.floor(mask.lastIndexOf(1) / w) - top;
  if (tall < 20) return;
  for (let y = top + Math.round(0.45 * tall); y < h; y++) for (let x = 1; x < w; x++) {
    const from = y * w + x;
    if (!mask[from] || !behind(from)) continue;
    let end = x;
    while (end < w && mask[y * w + end] && behind(y * w + end)) end++;
    if (mask[from - 1] && end < w && mask[y * w + end] && end - x < 0.12 * tall) mask.fill(0, from, y * w + end);
    x = end;
  }
}

/** White shoes on a white ground have the color of the background. There the person model decides, which is less sure of feet than of the rest. */
export function keepShoes(mask: Uint8Array, w: number, person: Uint8Array): void {
  const top = Math.floor(mask.indexOf(1) / w);
  let foot = -1;
  for (let i = person.length - 1; i >= 0 && foot < 0; i--) if (person[i]! > 110) foot = Math.floor(i / w);
  for (let i = Math.max(0, Math.round(foot - 0.08 * (foot - top))) * w; i < (foot + 1) * w; i++) if (person[i]! > 110) mask[i] = 1;
}

function outline({ data, width: w, height: h }: Pixels, lab: Float32Array, person?: Uint8Array): Omit<Foreground, 'core'> {
  const n = w * h;
  const mask = new Uint8Array(n);
  let clear = 0;
  for (let i = 0; i < n; i++) if (data[i * 4 + 3]! < 40) clear++;
  if (clear > n * 0.02) {
    for (let i = 0; i < n; i++) mask[i] = data[i * 4 + 3]! > 127 ? 1 : 0;
    return { mask, confidence: 0.95, method: 'transparency' };
  }

  // The bottom edge usually cuts through the body, so it says nothing about the background.
  const border: number[] = [];
  for (let x = 0; x < w; x++) border.push(x);
  for (let y = 1; y < h * 0.75; y++) border.push(y * w, y * w + w - 1);
  const swatches = palette(border.map((i) => labAt(lab, i)), 6, 9, 1);
  const main = swatches[0]!;
  const matches = (c: Lab) => distance(c, main.color) < 11;
  const plain = border.filter((i) => matches(labAt(lab, i))).length / border.length;

  if (plain > 0.6) {
    const back = new Uint8Array(n);
    // Background often shows between the arms and body, reachable only from below.
    for (let x = 0; x < w; x++) border.push((h - 1) * w + x);
    const queue = border.filter((i) => matches(labAt(lab, i)) && !(person && person[i]! > 200));
    for (const i of queue) back[i] = 1;
    while (queue.length) {
      const i = queue.pop()!;
      const c = labAt(lab, i), x = i % w;
      for (const step of [1, -1, w, -w]) {
        const j = i + step;
        if (j < 0 || j >= n || back[j] || (step === 1 && x === w - 1) || (step === -1 && x === 0)) continue;
        const d = labAt(lab, j);
        // A second, stricter step test lets a soft gradient through without crossing outlines.
        if (matches(d) || (distance(c, d) < 1.6 && distance(d, main.color) < 26)) {
          back[j] = 1;
          queue.push(j);
        }
      }
    }
    for (let i = 0; i < n; i++) {
      // Background seen through a closed gap, such as a raised arm, is never reached by the flood.
      const gap = person && person[i]! < 100 && distance(labAt(lab, i), main.color) < 7;
      mask[i] = (!back[i] && !gap) || (person && person[i]! > 200) ? 1 : 0;
    }
    if (person) {
      openLegs(mask, w, h, (i) => back[i] === 1 && distance(labAt(lab, i), main.color) < 2.5);
      keepShoes(mask, w, person);
    }
    return { mask, confidence: 0.6 + 0.35 * plain, method: 'plain background' };
  }
  if (person) {
    let inside = 0;
    for (let i = 0; i < n; i++) inside += mask[i] = person[i]! > 110 ? 1 : 0;
    if (inside > n * 0.02) return { mask, confidence: 0.75, method: 'person model' };
  }
  for (let i = 0; i < n; i++) {
    const c = labAt(lab, i);
    mask[i] = swatches.some((s) => s.share > 0.06 && distance(c, s.color) < 9) ? 0 : 1;
  }
  return { mask, confidence: 0.25, method: 'busy background' };
}

/** Human skin and its anime versions: warm hue, moderate saturation, any lightness. */
export function couldBeSkin(c: Lab): boolean {
  const C = chroma(c), H = hue(c);
  return c[0] > 20 && c[0] < 98 && C > 6 && C < Math.min(58, 20 + 0.5 * c[0]) && H > 12 && H < 82;
}

export interface FaceFrame {
  method: 'face landmarks' | 'skin area';
  /** Midpoint between the eyes. */
  x: number;
  y: number;
  /** Unit of length: midpoint between the eyes to the chin. */
  unit: number;
  /** Head roll in radians, 0 when upright. */
  roll: number;
  /** 0 when the face looks at the camera, about 1 in profile. */
  turn: number;
  /** Eye centers, viewer's left first. */
  eyes: Point[];
  width: number;
  confidence: number;
}

const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const span = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function frameFromLandmarks(p: Point[]): FaceFrame {
  const left = mid(p[33]!, p[133]!), right = mid(p[263]!, p[362]!);
  const center = mid(left, right);
  const a = span(p[1]!, p[234]!), b = span(p[1]!, p[454]!);
  const turn = Math.abs(a - b) / Math.max(1e-6, a + b);
  return {
    method: 'face landmarks',
    ...center,
    unit: span(center, p[152]!),
    roll: Math.atan2(right.y - left.y, right.x - left.x),
    turn,
    eyes: [left, right],
    width: span(p[234]!, p[454]!),
    confidence: 0.9 - 0.5 * turn,
  };
}

/** Coordinates in the head's own frame: u to the viewer's right, v down, in face units. */
export function toHead(f: FaceFrame, x: number, y: number): [number, number] {
  const c = Math.cos(f.roll) / f.unit, s = Math.sin(f.roll) / f.unit;
  return [(x - f.x) * c + (y - f.y) * s, (y - f.y) * c - (x - f.x) * s];
}
export function fromHead(f: FaceFrame, u: number, v: number): Point {
  const c = Math.cos(f.roll) * f.unit, s = Math.sin(f.roll) * f.unit;
  return { x: f.x + u * c - v * s, y: f.y + u * s + v * c };
}

/**
 * Finds a drawn face without a model: a compact patch of skin color with two
 * darker eyes inside, preferring patches near the top of the figure. Best first.
 */
export function findFaceByColor({ width: w, height: h }: Pixels, lab: Float32Array, fg: Uint8Array): { score: number; frame: FaceFrame }[] {
  const n = w * h;
  const seen = new Uint8Array(n);
  const all: { score: number; frame: FaceFrame }[] = [];
  for (let start = 0; start < n; start++) {
    if (seen[start] || !fg[start] || !couldBeSkin(labAt(lab, start))) continue;
    const members = [start];
    seen[start] = 1;
    for (let q = 0; q < members.length; q++) {
      const i = members[q]!, x = i % w, c = labAt(lab, i);
      for (const step of [1, -1, w, -w]) {
        const j = i + step;
        if (j < 0 || j >= n || seen[j] || !fg[j] || (step === 1 && x === w - 1) || (step === -1 && x === 0)) continue;
        const d = labAt(lab, j);
        if (couldBeSkin(d) && distance(c, d) < 12) {
          seen[j] = 1;
          members.push(j);
        }
      }
    }
    if (members.length < Math.max(40, n * 0.0008)) continue;
    const found = faceInPatch(members, w, h, lab);
    if (found) all.push(found);
  }
  return all.sort((a, b) => b.score - a.score).slice(0, 5);
}

function faceInPatch(members: number[], w: number, h: number, lab: Float32Array) {
  const rows = new Map<number, { min: number; max: number; count: number }>();
  for (const i of members) {
    const y = (i / w) | 0, x = i % w;
    const row = rows.get(y);
    if (!row) rows.set(y, { min: x, max: x, count: 1 });
    else {
      row.min = Math.min(row.min, x);
      row.max = Math.max(row.max, x);
      row.count++;
    }
  }
  const ys = [...rows.keys()].sort((a, b) => a - b);
  const widthAt = (y: number) => {
    const r = rows.get(y);
    return r ? r.max - r.min + 1 : 0;
  };
  // Walk down to the neck: the first place the patch narrows well below its widest row.
  let widest = 0, widestY = ys[0]!, chin = ys[ys.length - 1]!;
  for (const y of ys) {
    const width = widthAt(y);
    if (width > widest) {
      // Shoulders below a neck are wider than the face; the neck test has already stopped by then.
      widest = width;
      widestY = y;
    } else if (y - widestY > widest * 0.15 && width < widest * 0.62) {
      chin = y;
      break;
    }
  }
  const top = ys[0]!;
  const tall = chin - top;
  if (widest < 8 || tall < widest * 0.35 || tall > widest * 2.2) return null;
  const inside = new Set(members);
  const spans = [...rows].filter(([y]) => y >= top && y <= chin);
  const minX = Math.min(...spans.map(([, r]) => r.min)), maxX = Math.max(...spans.map(([, r]) => r.max));

  // Eyes are the holes in the middle band.
  const cx = (minX + maxX) / 2;
  const holes: Point[][] = [[], []];
  let area = 0;
  for (const [y, r] of spans) {
    area += r.count;
    if (y < chin - 1.05 * widest || y > chin - 0.28 * widest) continue;
    for (let x = r.min + 1; x < r.max; x++) {
      const c = labAt(lab, y * w + x);
      if (!inside.has(y * w + x) && (c[0] < 45 || chroma(c) > 30 || c[0] > 90)) holes[x < cx ? 0 : 1]!.push({ x, y });
    }
  }
  const enough = widest * widest * 0.004;
  const pair = holes.every((side) => side.length > enough);
  const average = (side: Point[]) => ({ x: side.reduce((s, p) => s + p.x, 0) / side.length, y: side.reduce((s, p) => s + p.y, 0) / side.length });
  const eyes = pair ? holes.map(average) : [];
  const level = pair && Math.abs(eyes[0]!.y - eyes[1]!.y) < widest * 0.22;
  const eyeY = level ? (eyes[0]!.y + eyes[1]!.y) / 2 : chin - 0.55 * widest;
  const balance = level ? Math.min(holes[0]!.length, holes[1]!.length) / Math.max(holes[0]!.length, holes[1]!.length) : 0;
  const fill = area / Math.max(1, (maxX - minX + 1) * (tall + 1));
  const score = Math.sqrt(area) * (0.3 + 0.7 * fill) * (level ? 1 + balance : 0.35) * (1 - 0.6 * (top / h));
  const frame: FaceFrame = {
    method: 'skin area',
    x: level ? (eyes[0]!.x + eyes[1]!.x) / 2 : cx,
    y: eyeY,
    unit: Math.max(4, chin - eyeY),
    roll: 0,
    turn: 0,
    eyes: level ? eyes : [],
    width: widest,
    confidence: level ? 0.35 + 0.25 * balance : 0.15,
  };
  return { score, frame };
}

export interface HairRegion {
  mask: Uint8Array;
  colors: Swatch[];
  /** Fraction of the area above the face that is hair-colored. */
  coverage: number;
  /** Hair joined clothing or background of the same color and was cut off at the neck. */
  leaked: boolean;
}

/** Grows the hair outward from the area above the forehead. */
export function findHair({ width: w, height: h }: Pixels, lab: Float32Array, fg: Uint8Array, face: FaceFrame, skin: Lab, model?: Uint8Array): HairRegion {
  const n = w * h;
  // Pink and light brown hair can pass for skin, so the model's opinion wins outside the face.
  const isSkin = (c: Lab, i: number) => !model?.[i] && distance(c, skin, 0.3) < 9 && c[0] > skin[0] - 38;
  const seeds: number[] = [], sample: Lab[] = [];
  let total = 0;
  const each = (u0: number, u1: number, v0: number, v1: number, visit: (i: number, u: number, v: number) => void) => {
    const corners = [fromHead(face, u0, v0), fromHead(face, u1, v0), fromHead(face, u0, v1), fromHead(face, u1, v1)];
    const x0 = Math.max(0, Math.floor(Math.min(...corners.map((p) => p.x)))), x1 = Math.min(w - 1, Math.ceil(Math.max(...corners.map((p) => p.x))));
    const y0 = Math.max(0, Math.floor(Math.min(...corners.map((p) => p.y)))), y1 = Math.min(h - 1, Math.ceil(Math.max(...corners.map((p) => p.y))));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const [u, v] = toHead(face, x, y);
      if (u >= u0 && u <= u1 && v >= v0 && v <= v1) visit(y * w + x, u, v);
    }
  };
  each(-0.85, 0.85, -1.75, -0.5, (i, u, v) => {
    // Follow the skull so the corners of the box do not pick up scenery.
    if (Math.hypot(u, (v + 0.3) * 0.75) > 1) return;
    total++;
    const c = labAt(lab, i);
    if (!fg[i] || isSkin(c, i)) return;
    seeds.push(i);
    sample.push(c);
    if (model?.[i]) sample.push(c, c);
  });
  // Hair beside the face counts more: hats, hoods and headbands cover the top but not the sides.
  for (const side of [-1, 1]) each(side < 0 ? -1.15 : 0.72, side < 0 ? -0.72 : 1.15, -0.5, 0.35, (i) => {
    const c = labAt(lab, i);
    if (fg[i] && !isSkin(c, i)) sample.push(c, c);
  });
  const empty = { mask: new Uint8Array(n), colors: [], coverage: 0, leaked: false };
  if (seeds.length < Math.max(12, total * 0.06)) return empty;

  const found = palette(sample, 5, 14, 0.45);
  const lead = found[0]!;
  // Shades of the leading color belong to it. An unrelated color is a hat, band or background.
  const modelled = seeds.filter((i) => model?.[i]).length > seeds.length * 0.2;
  const backed = (color: Lab) => {
    if (!modelled) return true;
    const same = seeds.filter((i) => distance(labAt(lab, i), color, 0.45) < 10);
    return same.length < 8 || same.filter((i) => model![i]).length > same.length * 0.2;
  };
  const own = found.filter((s) => s === lead || (s.share > 0.04 && distance(s.color, lead.color, 0.3) < 26 && backed(s.color)));
  const match = (i: number) => {
    const c = labAt(lab, i);
    return !isSkin(c, i) && (!!model?.[i] || own.some((s) => distance(c, s.color, 0.4) < 13));
  };

  const mask = new Uint8Array(n);
  const queue = seeds.filter((i) => match(i));
  const matched = queue.length;
  for (const i of queue) mask[i] = 1;
  const steps = [...near8(w), 2, -2, 2 * w, -2 * w];
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!, x = i % w;
    for (const step of steps) {
      const j = i + step;
      if (j < 0 || j >= n || mask[j] || !fg[j] || Math.abs((j % w) - x) > 2) continue;
      const [u, v] = toHead(face, j % w, (j / w) | 0);
      if (Math.abs(u) > 4.5 || v > 11 || v < -4) continue;
      // Eyes, brows and mouth share the hair color in many drawings.
      if (v > -0.28 && v < 0.98 && Math.abs(u) < 0.62 * (v > 0.5 ? 1.35 - 0.7 * v : 1)) continue;
      if (match(j)) {
        mask[j] = 1;
        queue.push(j);
      }
    }
  }

  // Dark hair above a dark shirt: a solid block across the neck is not hair.
  let across = 0, rows = 0;
  for (let v = 1.25; v < 3.2; v += 0.15) {
    let filled = 0;
    for (let u = -0.6; u <= 0.6; u += 0.1) {
      const p = fromHead(face, u, v);
      const x = Math.round(p.x), y = Math.round(p.y);
      if (x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x]) filled++;
    }
    rows++;
    if (filled >= 9) across++;
  }
  const leaked = across / rows > 0.35;
  if (leaked) for (let i = 0; i < n; i++) if (mask[i] && toHead(face, i % w, (i / w) | 0)[1] > 1.15) mask[i] = 0;
  return { mask, colors: found.filter((s) => own.includes(s)), coverage: matched / Math.max(1, total), leaked };
}

/** The lit skin color of the face. Cheeks first, then anything skin-like in the frame. */
export function skinColor(lab: Float32Array, w: number, h: number, face: FaceFrame, landmarks?: Point[]): { color: Lab; confidence: number } {
  const spots = landmarks ? [50, 280, 205, 425, 117, 346, 5].map((k) => landmarks[k]!) : [fromHead(face, -0.42, 0.42), fromHead(face, 0.42, 0.42), fromHead(face, 0, 0.35), fromHead(face, 0, -0.1), fromHead(face, 0, 0.85)];
  const all: Lab[] = [];
  const r = Math.max(1, face.unit * 0.13);
  for (const p of spots) for (let y = Math.ceil(p.y - r); y <= p.y + r; y++) for (let x = Math.ceil(p.x - r); x <= p.x + r; x++) {
    if (x >= 0 && y >= 0 && x < w && y < h) all.push(labAt(lab, y * w + x));
  }
  const skin = all.filter(couldBeSkin);
  const share = skin.length / Math.max(1, all.length);
  const use = share > 0.25 ? skin : all;
  if (!use.length) return { color: [84, 12, 20], confidence: 0 };
  return { color: typicalColor(use, 0.45, 0.95), confidence: share > 0.25 ? 0.4 + 0.5 * share : 0.2 };
}

/**
 * How believable a detected face is, 0 to 1. Models see faces in shoes, clouds and
 * patterns, so the cheeks must be skin-colored and the face must sit on the figure.
 */
export function faceScore(landmarks: Point[], { width: w, height: h }: Pixels, lab: Float32Array, inside?: Uint8Array): number {
  let skin = 0, on = 0, count = 0;
  for (const k of [50, 280, 205, 425, 117, 346, 5, 1, 199, 151]) {
    const x = Math.round(landmarks[k]!.x), y = Math.round(landmarks[k]!.y);
    count++;
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    if (couldBeSkin(labAt(lab, y * w + x))) skin++;
    if (!inside || inside[y * w + x]! > 110) on++;
  }
  const face = frameFromLandmarks(landmarks);
  if (skin / count < 0.5 || on / count < 0.6 || face.unit < 5) return 0;
  // A real face has the unit well below its width; collapsed detections do not.
  const shape = face.width / face.unit;
  if (shape < 0.7 || shape > 3) return 0;
  // Pale, rosy or tan hair passes for skin, and very large eyes reach the cheeks. Eyes are what hair does not have.
  const seen = face.eyes.map((eye) => {
    const r = Math.max(1, 0.2 * face.unit), light: number[] = [];
    for (let y = Math.max(0, Math.round(eye.y - r)); y <= Math.min(h - 1, eye.y + r); y++) for (let x = Math.max(0, Math.round(eye.x - r)); x <= Math.min(w - 1, eye.x + r); x++) light.push(lab[3 * (y * w + x)]!);
    light.sort((a, b) => a - b);
    return light.length ? Math.min(1, (light[Math.floor(0.9 * light.length)]! - light[Math.floor(0.1 * light.length)]!) / 35) : 0;
  });
  const eyes = 0.65 * Math.max(...seen) + 0.35 * Math.min(...seen);
  return (0.5 + (0.5 * skin) / count) * (on / count) * (1 - 0.6 * (face.y / h)) * eyes * Math.max(0.1, Math.cos(face.roll)) * (1 - 0.5 * Math.min(1, face.turn));
}
