// Turns the layers of a picture into a puppet: a fine mesh over each layer, a depth for every point, and the moves of
// lids, brows, lips, hair and arms. Pure numbers, no DOM.
import { checkPuppet, readPuppet, writePuppet, type LayerInput, type PuppetInput, type PuppetPart, type ShapeId } from '@character-studio/puppet';
import { clamp, smooth, type Art } from './pixels';
import type { ArmShape, EyeShape, PictureLayer, PictureSplit } from './split';

/** Metres from the eyes to the chin, as on the studio's bodies. */
const FACE = 0.1;
const roles: Record<PictureLayer['kind'], PuppetPart['role']> = { 'back hair': 'hair', body: 'body', face: 'face', 'eye white': 'eyes', iris: 'eyes', lashes: 'lashes', brow: 'face', 'lower lip': 'mouth', 'upper lip': 'mouth', hair: 'hair' };
const names: Record<PictureLayer['kind'], string> = { 'back hair': 'Hair back', body: 'Body and clothes', face: 'Face', 'eye white': 'eye white', iris: 'iris', lashes: 'lashes', brow: 'brow', 'lower lip': 'Lower lip', 'upper lip': 'Upper lip', hair: 'Hair front' };
const sideName = (side: 0 | 1) => (side ? 'Right' : 'Left');

export interface Atlas { size: number; art: Art; places: { x: number; y: number }[] }
/** Puts all layers next to each other in one square picture. */
export function packLayers(layers: { width: number; height: number; data: Uint8ClampedArray }[]): Atlas {
  const gap = 4, order = layers.map((_, i) => i).sort((a, b) => layers[b]!.height - layers[a]!.height), widest = Math.max(...layers.map((l) => l.width)) + 2 * gap;
  let size = 256; while (size < widest || size < Math.max(...layers.map((l) => l.height)) + 2 * gap) size *= 2;
  for (; ; size *= 2) {
    if (size > 8192) throw new Error('This picture is too large for a puppet.');
    const places = layers.map(() => ({ x: 0, y: 0 })); let x = gap, y = gap, row = 0, fits = true;
    for (const i of order) {
      const l = layers[i]!;
      if (x + l.width + gap > size) { x = gap; y += row + gap; row = 0; }
      if (y + l.height + gap > size) { fits = false; break; }
      places[i] = { x, y }; x += l.width + gap; row = Math.max(row, l.height);
    }
    if (!fits) continue;
    const data = new Uint8ClampedArray(4 * size * size);
    layers.forEach((l, i) => { for (let r = 0; r < l.height; r++) data.set(l.data.subarray(4 * r * l.width, 4 * (r + 1) * l.width), 4 * ((places[i]!.y + r) * size + places[i]!.x)); });
    return { size, art: { width: size, height: size, data }, places };
  }
}

/** Squares over the painted part of a layer. Neighbours share their corners. */
function mesh(l: PictureLayer, step: number): { at: Float32Array; triangles: Uint32Array } {
  // One clear pixel around the art, so soft edges are not cut.
  const x0 = l.x - 1, y0 = l.y - 1, nx = Math.max(1, Math.ceil((l.width + 2) / step)), ny = Math.max(1, Math.ceil((l.height + 2) / step)), sx = (l.width + 2) / nx, sy = (l.height + 2) / ny;
  const index = new Int32Array((nx + 1) * (ny + 1)).fill(-1), at: number[] = [], triangles: number[] = [];
  const point = (i: number, j: number) => { const k = j * (nx + 1) + i; if (index[k]! < 0) { index[k] = at.length / 2; at.push(x0 + i * sx, y0 + j * sy); } return index[k]!; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let full = false;
    for (let y = Math.max(0, Math.floor(j * sy) - 2); y < Math.min(l.height, (j + 1) * sy + 1) && !full; y++) for (let x = Math.max(0, Math.floor(i * sx) - 2); x < Math.min(l.width, (i + 1) * sx + 1); x++) if (l.data[4 * (y * l.width + x) + 3]) { full = true; break; }
    if (!full) continue;
    const a = point(i, j), b = point(i + 1, j), c = point(i, j + 1), d = point(i + 1, j + 1);
    triangles.push(a, c, b, b, c, d);
  }
  return { at: Float32Array.from(at), triangles: Uint32Array.from(triangles) };
}

const curve = (values: number[], x0: number, x1: number, x: number) => { const t = clamp((x - x0) / Math.max(1e-6, x1 - x0)) * (values.length - 1), k = Math.min(values.length - 2, Math.floor(t)); return values[k]! + (t - k) * (values[k + 1]! - values[k]!); };

type Move = (x: number, y: number) => [number, number];
/** Where the closed lids meet, a little above the lower one. */
const lidLine = (eye: EyeShape, x: number) => { const low = curve(eye.lower, eye.x0, eye.x1, x); return low - 0.12 * (low - Math.min(low, curve(eye.upper, eye.x0, eye.x1, x))); };
/** How far a point goes when the eye closes: all of the open eye folds into the line of the closed lid, which is a layer of its own. */
export function lidMove(eye: EyeShape): Move {
  return (x, y) => [0, 0.985 * (lidLine(eye, x) - y)];
}

/** The line of a closed eye in the colour of its lashes. It has no height until the eye closes. */
function closedLid(split: PictureSplit, side: 0 | 1): PictureLayer {
  const dark: [number, number][] = [], lashes = split.layers.filter((l) => l.kind === 'lashes' && l.side === side), color = [52, 34, 34];
  lashes.forEach((l, k) => { for (let i = 0; i < l.width * l.height; i++) if (l.data[4 * i + 3]! > 200) dark.push([l.data[4 * i]! + l.data[4 * i + 1]! + l.data[4 * i + 2]!, k * 1e8 + i]); });
  dark.sort((a, b) => a[0] - b[0]); const some = dark.slice(0, Math.ceil(0.35 * dark.length)); if (some.length) for (let c = 0; c < 3; c++) color[c] = some.reduce((s, [, i]) => s + lashes[Math.floor(i / 1e8)]!.data[4 * (i % 1e8) + c]!, 0) / some.length;
  const data = new Uint8ClampedArray(4 * 64); for (let i = 0; i < 64; i++) data.set([...color, 255], 4 * i);
  return { kind: 'lashes', side, x: 0, y: 0, width: 8, height: 8, data };
}

/** The inside of the mouth. It has no height until the mouth opens. */
function innerMouth(split: PictureSplit, wide: number): PictureLayer {
  const width = Math.max(24, Math.round(wide)), height = Math.max(14, Math.round(0.6 * wide)), data = new Uint8ClampedArray(4 * width * height), [r, g, b] = split.mouth.dark;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = (2 * (x + 0.5)) / width - 1, v = (y + 0.5) / height, tongue = (u / 0.62) ** 2 + ((v - 1.02) / 0.46) ** 2 < 1, rim = v < 0.05 || v > 0.94;
    const teeth = v > 0.05 && v < 0.2 - 0.06 * u * u && Math.abs(u) < 0.72;
    const c = rim ? [0.7 * r, 0.6 * g, 0.6 * b] : teeth ? [250, 246, 243] : tongue ? [214, 112, 112] : [112, 38, 44];
    data.set([c[0]!, c[1]!, c[2]!, 255], 4 * (y * width + x));
  }
  return { kind: 'upper lip', x: 0, y: 0, width, height, data };
}

export function rigPicture(split: PictureSplit, name: string): { input: Omit<PuppetInput, 'pictures'>; atlas: Atlas } {
  const { frame, half, hairHalf, chin, neck, bottom, mouth, arms } = split, u = frame.unit, m = FACE / u;
  const X = (x: number) => (x - frame.x) * m, Y = (y: number) => (bottom - y) * m, eyeY = Y(frame.y), wide = half * m, hairWide = hairHalf * m, chinY = Y(chin), neckY = Y(neck.y);
  // A figure cut off above the hips still leans and turns about hips below the picture.
  const tall = (bottom - neck.y) / u, hipsY = tall > 7 ? neckY - 0.4 * tall * FACE : neckY - 4.4 * FACE, headY = eyeY - 0.07;
  const deep = 0.85 * wide, faceZ = (x: number, y: number) => { const s = clamp((x / wide) ** 2, 0, 1.5), v = (eyeY - y) / FACE; return deep * (1 - 0.8 * s) * (1 - 0.3 * ((v - 0.25) / 1.1) ** 2) + 0.017 * Math.exp(-((x / 0.014) ** 2) - ((v - 0.5) / 0.17) ** 2); };
  const hairZ = (x: number, y: number) => { const s = clamp((x / Math.max(hairWide, wide * 1.05)) ** 2, 0, 1.4), low = smooth(chinY + 0.2 * FACE, neckY - 0.6 * FACE, y); return (deep + 0.014) * (1 - 0.95 * s) * (1 - low) + 0.045 * low; };
  const bodyZ = (x: number, y: number) => (y > neckY ? 0.3 * deep : 0.05) * (1 - clamp((x / 0.2) ** 2));
  const weigh = (x: number, y: number, kind: PictureLayer['kind']): [number, number, number] => {
    if (kind !== 'body') {
      if (kind !== 'hair' && kind !== 'back hair') return [0, 0, 1];
      const low = (kind === 'hair' ? 0.85 : 0.6) * smooth(chinY - 0.2 * FACE, neckY - 1.4 * FACE, y); return [low, 0, 1 - low];
    }
    // The neck goes from the shoulders to the head without a kink. Shoulders stay on the body.
    const beside = smooth(2.2 * neck.half * m, 1.2 * neck.half * m, Math.abs(x)), up = smooth(neckY - 0.1 * FACE, chinY + 0.05 * FACE, y) * beside, trunk = smooth(hipsY, neckY, y) * (1 - up);
    const toHead = up * up; return [trunk, up - toHead, toHead];
  };
  const layers = [...split.layers], inside = innerMouth(split, 1.6 * (mouth.x1 - mouth.x0)), insideAt = layers.findIndex((l) => l.kind === 'lower lip');
  layers.splice(insideAt < 0 ? layers.length : insideAt, 0, inside);
  const lids = ([0, 1] as const).filter((side) => layers.some((l) => l.kind === 'eye white' && l.side === side)).map((side) => closedLid(split, side)), lashesEnd = layers.reduce((e, l, i) => (l.kind === 'lashes' ? i + 1 : e), layers.length); layers.splice(lashesEnd, 0, ...lids);
  const atlas = packLayers(layers), middle = (mouth.x0 + mouth.x1) / 2, mouthHalf = (mouth.x1 - mouth.x0) / 2;
  const meetY = (x: number) => curve(mouth.line, mouth.x0, mouth.x1, x);
  // All parts of the mouth share these moves, so lips and mouth never come apart. Pixels, y down.
  const opening = clamp(1.05 * mouthHalf, 0.16 * u, Math.max(0.17 * u, 0.42 * (chin - meetY(middle))));
  const arch = (x: number) => Math.sqrt(Math.max(0, 1 - ((x - middle) / (mouthHalf * 1.02)) ** 2));
  const lipMove: Partial<Record<ShapeId, Move>> = {
    'mouth.smile': (x, y) => { const t = clamp((x - middle) / mouthHalf, -1.25, 1.25); return [0.09 * mouthHalf * t, (-0.24 * t * t + 0.05) * Math.min(mouthHalf, 0.24 * u) * smooth(0.5 * u, 0.05 * u, Math.abs(y - meetY(x)))]; },
    'mouth.frown': (x, y) => { const t = clamp((x - middle) / mouthHalf, -1.25, 1.25); return [0, (0.22 * t * t - 0.05) * Math.min(mouthHalf, 0.24 * u) * smooth(0.5 * u, 0.05 * u, Math.abs(y - meetY(x)))]; },
    'mouth.o': (x) => [-0.34 * (x - middle), 0],
    'mouth.press': (x, y) => [0, -0.35 * (y - meetY(x))],
  };
  const lower: Move = (x) => [0, 0.8 * opening * arch(x)], upper: Move = (x) => [0, -0.2 * opening * arch(x)];
  const made: LayerInput[] = layers.map((l, k) => {
    const isInside = l === inside, isLid = lids.includes(l), step = isInside ? 0 : l.kind === 'body' ? u / 6 : l.kind === 'hair' || l.kind === 'back hair' ? u / 11 : l.kind === 'face' ? u / 14 : Math.max(1.2, u / 34);
    let at: Float32Array, triangles: Uint32Array; const uv: [number, number][] = [], drop: number[] = [];
    if (isInside) {
      // Columns along the lips, rows from the upper to the lower lip.
      const nx = 20, ny = 6, points: number[] = [], faces: number[] = [];
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = middle + mouthHalf * 1.02 * ((2 * i) / nx - 1); points.push(x, meetY(x)); drop.push(j / ny); uv.push([(i / nx) * (l.width - 1) + 0.5, (j / ny) * (l.height - 1) + 0.5]); }
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, c = a + nx + 1; faces.push(a, c, a + 1, a + 1, c, c + 1); }
      at = Float32Array.from(points); triangles = Uint32Array.from(faces);
    } else if (isLid) {
      const eye = split.eyes[l.side!], wide = eye.x1 - eye.x0, nx = 24, points: number[] = [], faces: number[] = [];
      for (let j = 0; j <= 2; j++) for (let i = 0; i <= nx; i++) { const t = (2 * i) / nx - 1, x = eye.x0 + wide * (0.5 + 0.52 * t); points.push(x, lidLine(eye, x)); drop.push((j - 1.2) * 0.055 * Math.max(wide, 0.4 * u) * Math.sqrt(Math.max(0, 1 - t * t))); uv.push([4, 4]); }
      for (let j = 0; j < 2; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, c = a + nx + 1; faces.push(a, c, a + 1, a + 1, c, c + 1); }
      at = Float32Array.from(points); triangles = Uint32Array.from(faces);
    } else { ({ at, triangles } = mesh(l, step)); for (let i = 0; i < at.length; i += 2) uv.push([at[i]! - l.x, at[i + 1]! - l.y]); }
    const n = at.length / 2, points = new Float32Array(3 * n), normals = new Int8Array(3 * n), uvs = new Float32Array(2 * n), weights = new Uint8Array(3 * n), place = atlas.places[k]!, hair = l.kind === 'hair' || l.kind === 'back hair', sway = hair ? new Uint8Array(n) : undefined;
    const iris = l.kind === 'iris' ? split.eyes[l.side!].iris : null;
    for (let i = 0; i < n; i++) {
      const px = at[2 * i]!, py = at[2 * i + 1]!, x = X(px), y = Y(py);
      const z = l.kind === 'back hair' ? -0.035 : l.kind === 'hair' ? hairZ(x, y) : l.kind === 'body' ? bodyZ(x, y) : iris ? faceZ(X(iris.x), Y(iris.y)) : faceZ(x, y);
      points.set([x, y, z], 3 * i); normals[3 * i + 2] = 127;
      uvs[2 * i] = (place.x + uv[i]![0]) / atlas.size; uvs[2 * i + 1] = (place.y + uv[i]![1]) / atlas.size;
      weigh(x, y, l.kind).forEach((w, j) => { weights[3 * i + j] = Math.round(255 * w); });
      if (sway) sway[i] = Math.round(255 * 0.9 * smooth(0.95 * FACE, 3.4 * FACE, Math.hypot(x, y - eyeY - 0.03)) * (l.kind === 'hair' ? 1 : 0.6));
    }
    const shapes: LayerInput['shapes'] = [], shape = (id: ShapeId, move: (x: number, y: number, i: number) => [number, number]) => {
      const index: number[] = [], by: number[] = [];
      for (let i = 0; i < n; i++) { const [dx, dy] = move(at[2 * i]!, at[2 * i + 1]!, i); if (Math.hypot(dx, dy) > 0.02) { index.push(i); by.push(dx * m, -dy * m, 0); } }
      if (index.length) shapes.push({ id, points: Uint32Array.from(index), offsets: Float32Array.from(by) });
    };
    if (isLid) shape(l.side ? 'eye.right' : 'eye.left', (_x, _y, i) => [0, drop[i]!]);
    else if (l.kind === 'eye white' || l.kind === 'lashes') shape(l.side ? 'eye.right' : 'eye.left', lidMove(split.eyes[l.side!]));
    if (l.kind === 'brow') {
      const inner = l.side ? l.x : l.x + l.width;
      shape('brow.up', () => [0, -0.13 * u]);
      shape('brow.down', (x) => { const t = 1 - clamp(Math.abs(x - inner) / l.width); return [(l.side ? -1 : 1) * 0.03 * u, (0.1 * t - 0.03 * (1 - t)) * u]; });
    }
    if (isInside || l.kind === 'lower lip' || l.kind === 'upper lip') {
      const open: (x: number, y: number, i: number) => [number, number] = isInside ? (x, y, i) => { const a = upper(x, y), b = lower(x, y), t = drop[i]!; return [0, a[1] + t * (b[1] - a[1])]; } : l.kind === 'lower lip' ? lower : upper;
      shape('mouth.open', open);
      for (const [id, move] of Object.entries(lipMove) as [ShapeId, Move][]) shape(id, move);
    }
    if (l.kind === 'face') shape('mouth.open', (x, y) => [0, 0.3 * opening * smooth(meetY(middle), chin, y) * smooth(0.95 * half, 0.3 * half, Math.abs(x - frame.x))]);
    if (l.kind === 'body') shape('body.breath', (x, y) => { const t = smooth(Y(neck.y) - 3 * FACE, Y(neck.y) - 0.6 * FACE, Y(y)) * smooth(Y(neck.y) + 0.3 * FACE, Y(neck.y) - 0.4 * FACE, Y(y)); return [0.012 * (x - frame.x) * t, -0.035 * u * t]; });
    const limb = l.kind === 'body' && arms.some(Boolean) ? armShares(at, arms) : undefined;
    const id = isInside ? 'Mouth inside' : isLid ? `${sideName(l.side!)} closed lid` : l.side === undefined ? names[l.kind] : `${sideName(l.side)} ${names[l.kind]}`;
    return { id, role: isInside ? 'mouth' : roles[l.kind], texture: 0, points, normals, uvs, triangles, weights, shapes, ...(iris && { eye: l.side!, clip: `${sideName(l.side!)} ${names['eye white']}` }), ...(sway && { sway }), ...(limb && { limb }) };
  });
  const eyeJoint = (e: EyeShape): [number, number, number] => { const x = X(e.iris.x), y = Y(e.iris.y); return [x, y, faceZ(x, y) - (0.24 * (e.x1 - e.x0) * m) / Math.sin((16 * Math.PI) / 180)]; };
  const spot = (p: { x: number; y: number }): [number, number, number] => [X(p.x), Y(p.y), 0], joint = (a: ArmShape | null) => a && ([spot(a.shoulder), spot(a.elbow)] as [[number, number, number], [number, number, number]]);
  // Raised arms and a turned head need some room around the picture.
  const reach = Math.max(0.1, ...arms.map((a) => (a ? 0.35 * Math.hypot(a.end.x - a.shoulder.x, a.end.y - a.shoulder.y) * m : 0)));
  const xs = split.layers.flatMap((l) => [X(l.x), X(l.x + l.width)]), ys = split.layers.flatMap((l) => [Y(l.y), Y(l.y + l.height)]);
  return {
    atlas,
    input: {
      name: name.trim().slice(0, 64) || 'Puppet', drawing: 'painted',
      canvas: { left: Math.min(...xs) - reach, right: Math.max(...xs) + reach, bottom: Math.min(...ys) - 0.02, top: Math.max(...ys) + reach },
      joints: [[X(neck.x), hipsY, 0], [X(neck.x), neckY, 0], [0, headY, 0]], eyes: [eyeJoint(split.eyes[0]), eyeJoint(split.eyes[1])],
      ...(arms.some(Boolean) && { arms: [joint(arms[0]), joint(arms[1])] }),
      limits: { yaw: 26, pitch: 18 }, layers: made,
    },
  };
}

/** Upper arm and forearm shares, for the left and then the right arm. Nothing across the gap to the body. */
export function armShares(at: Float32Array, arms: [ArmShape | null, ArmShape | null]): Uint8Array {
  const out = new Uint8Array(2 * at.length);
  arms.forEach((arm, side) => {
    if (!arm) return;
    const { shoulder, elbow, pit, width } = arm, sign = side ? 1 : -1, ux = elbow.x - shoulder.x, uy = elbow.y - shoulder.y, ul = Math.hypot(ux, uy), fx = arm.end.x - elbow.x, fy = arm.end.y - elbow.y, fl = Math.hypot(fx, fy), long = Math.hypot(arm.end.x - shoulder.x, arm.end.y - shoulder.y);
    for (let i = 0; i < at.length / 2; i++) {
      const x = at[2 * i]!, y = at[2 * i + 1]!, along = ((x - shoulder.x) * ux + (y - shoulder.y) * uy) / ul;
      // Below the armpit the gap divides arm and body. It leans as the arm does.
      // The net reaches a little past the drawing. Under an arm held out to the side that rim belongs to the arm, up to half way to the body.
      const gap = y > pit.y ? inner(arm, y) : pit.x, rim = Math.max(0.06 * width, Math.min((0.9 * width * long) / Math.max(1, arm.end.y - shoulder.y), 0.5 * sign * (gap - pit.x))), outside = sign * (x - gap) > -rim;
      if (!outside || y > arm.end.y + 0.6 * width) continue;
      out[4 * i + 2 * side] = Math.round(255 * smooth(-0.35 * width, 0.85 * width, along));
      const bend = ((x - elbow.x) * fx + (y - elbow.y) * fy) / fl;
      out[4 * i + 2 * side + 1] = Math.round(255 * smooth(-0.55 * width, 0.55 * width, bend) * Number(along > 0.5 * ul));
    }
  });
  return out;
}
const inner = (arm: ArmShape, y: number) => curve(arm.inner, arm.pit.y, arm.end.y, y);

/** Makes the file. Head turns are cut back step by step until every test pose holds. */
export function finishPuppet(input: Omit<PuppetInput, 'pictures'>, picture: PuppetInput['pictures'][number]): Uint8Array<ArrayBuffer> {
  let { limits } = input, file = writePuppet({ ...input, pictures: [picture] });
  for (let k = 0; k < 6; k++) {
    const broken = checkPuppet(readPuppet(file)).some((f) => /head|left|right|up|down|look|everything|shut/.test(f.pose) && !/arm/.test(f.pose));
    if (!broken) break;
    limits = { yaw: limits.yaw - 3, pitch: limits.pitch - 2 }; file = writePuppet({ ...input, limits, pictures: [picture] });
  }
  return file;
}
