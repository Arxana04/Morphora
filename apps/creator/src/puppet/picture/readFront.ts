// Reads a front picture with the same on-device models the photo builder uses, at the picture's own size.
import { toLab } from '../../photo/color';
import { distance, labAt, typicalColor, type Lab } from '../../photo/color';
import { photoModels } from '../../photo/models';
import { analyzePhoto } from '../../photo/analyze';
import { readPhoto } from '../../photo/readPhoto';
import { findForeground } from '../../photo/regions';
import { distanceTo, grow, parts, type Art, type Mask } from './pixels';
import { PictureSplitError, type SplitInput } from './split';

/** Longest side that is worked on. Larger pictures are made smaller first. */
const LONGEST = 2400;

/** Without its models the reader finds no face at all, which would blame the picture for a lost connection. */
export async function faceReader(): Promise<void> {
  try { await photoModels(); } catch { throw new PictureSplitError('The face reader could not be downloaded. Check your internet connection and try again. It is only needed the first time.'); }
}

export async function readFront(blob: Blob): Promise<SplitInput> {
  await faceReader();
  const { pixels, evidence, area } = await readPhoto(blob);
  if (!evidence.face) throw new PictureSplitError('No face was found. Use a picture of one character who looks straight at you.');
  const { regions } = analyzePhoto(pixels, evidence);
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' }), scale = Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale), canvas = new OffscreenCanvas(w, h), ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bitmap, 0, 0, w, h); bitmap.close();
  const art: Art = ctx.getImageData(0, 0, w, h);
  // The masks were read on a smaller copy of part of the picture.
  const enlarge = (mask: Mask): Mask => Uint8Array.from({ length: w * h }, (_, i) => {
    const x = Math.floor((((i % w) + 0.5) / scale - area.x) / area.w * pixels.width), y = Math.floor(((Math.floor(i / w) + 0.5) / scale - area.y) / area.h * pixels.height);
    return x < 0 || y < 0 || x >= pixels.width || y >= pixels.height ? 0 : mask[y * pixels.width + x]!;
  });
  const person = evidence.person && enlarge(evidence.person), lab = toLab(art), found = findForeground(art, lab, person);
  if (found.method === 'busy background') throw new PictureSplitError('The background is too busy to cut the character out. Use a plain or transparent background.');
  const figure = found.mask, flat = found.method === 'transparency' ? null : flatGround(lab, w, h);
  if (flat) figure.set(flat);
  if (!flat && found.method === 'plain background') {
    // The person model rounds the figure off and fills gaps beside the hair. The drawing's own edge is sharper, except at white shoes.
    const drawn = findForeground(art, lab).mask, top = Math.floor(drawn.indexOf(1) / w), end = Math.floor(figure.lastIndexOf(1) / w), feet = end - 0.1 * (end - top);
    for (let i = 0; i < figure.length; i++) if (i / w < feet) figure[i] = drawn[i]!;
  }
  const hair = enlarge(regions.hair.mask), clear = found.method === 'transparency';
  if (!clear && !flat) openPockets(figure, hair, lab, w, h);
  const near = evidence.closeUp, [points, from, size] = near?.area ? [near.face, near.area, near.pixels] as const : [evidence.face, area, pixels] as const;
  const face = points.map((p) => ({ x: (from.x + (p.x * from.w) / size.width) * scale - 0.5, y: (from.y + (p.y * from.h) / size.height) * scale - 0.5, z: p.z }));
  if (flat) openTails(figure, hair, lab, w, h, face);
  return { art, figure, hair, clear, face };
}

/** Between a tail of hair, the cheek and the shoulder the ground shows, closed in on all sides. It lies beside the face, begins above the chin and borders on hair. */
export function openTails(figure: Mask, hair: Mask, lab: Float32Array, w: number, h: number, face: { x: number; y: number }[]): void {
  const ground: Lab[] = []; for (let i = 0; i < figure.length; i += 7) if (!figure[i]) ground.push(labAt(lab, i)); if (!ground.length || !face.length) return;
  const color = typicalColor(ground), xs = face.map((p) => p.x), left = Math.min(...xs), right = Math.max(...xs), wide = right - left, chin = Math.max(...face.map((p) => p.y)), beside = grow(hair, w, h, Math.max(3, 0.006 * h));
  for (const part of parts(Uint8Array.from(figure, (v, i) => Number(v && !hair[i] && distance(labAt(lab, i), color) < 2)), w)) {
    if (part.length < 0.02 * wide * wide) continue;
    let x = 0, top = h, near = 0; for (const i of part) { x += (i % w) / part.length; top = Math.min(top, Math.floor(i / w)); near += beside[i]!; }
    if (top < chin && (x < left || x > right) && near > 0.02 * part.length) for (const i of part) figure[i] = 0;
  }
}

/**
 * The figure on a ground of one single colour. Everything of another colour belongs to it, however pale the shade.
 * Null when the ground is not that even.
 */
export function flatGround(lab: Float32Array, w: number, h: number): Mask | null {
  const n = w * h, rim: Lab[] = [];
  for (let x = 0; x < w; x += 3) rim.push(labAt(lab, x), labAt(lab, (h - 1) * w + x)); for (let y = 0; y < h; y += 3) rim.push(labAt(lab, y * w), labAt(lab, y * w + w - 1));
  const color = typicalColor(rim); if (rim.filter((c) => distance(c, color) < 2.5).length < 0.72 * rim.length) return null;
  // On a clean ground even a white sock is a shade apart from it. A noisy ground needs more room.
  const off = rim.map((c) => distance(c, color)).filter((d) => d < 2.5).sort((a, b) => a - b), limit = Math.min(4.5, 0.9 + 2.5 * (off[Math.floor(0.97 * off.length)] ?? 0));
  const figure = new Uint8Array(n), ground = new Uint8Array(n); for (let i = 0; i < n; i++) ground[i] = Number(distance(labAt(lab, i), color) < limit);
  // The soft rim of the drawing still belongs to the ground, but only right beside it.
  const near = grow(ground, w, h, 2); for (let i = 0; i < n; i++) if (near[i] && distance(labAt(lab, i), color) < 4.5) ground[i] = 1;
  castShadow(ground, lab, color, w, h);
  // A white ground looks like a white shirt, a tinted one like nothing on the figure. Only then gaps inside are open.
  const telling = Math.hypot(color[1], color[2]) > 6;
  if (!telling) keepWhiteCloth(ground, w, h);
  figure.fill(1);
  for (const part of parts(ground, w)) { const outside = part.some((i) => { const x = i % w, y = Math.floor(i / w); return x < 2 || y < 2 || x > w - 3 || y > h - 3; }); if (outside || (telling && part.length > 0.00003 * n)) for (const i of part) figure[i] = 0; }
  if (!telling) openGaps(figure, ground, w, h);
  // Specks on the ground are not part of the figure.
  const pieces = parts(figure, w), main = pieces[0]?.length ?? 0; for (const part of pieces.slice(1)) if (part.length < 0.004 * main) for (const i of part) figure[i] = 0;
  return main > 0.02 * n ? figure : null;
}

/** The soft shadow at the feet is the ground, only darker. It fades into it without an edge, and that tells it from a shoe. */
function castShadow(ground: Mask, lab: Float32Array, color: Lab, w: number, h: number): void {
  let y0 = h, y1 = 0; for (let i = 0; i < ground.length; i++) if (!ground[i]) { const y = Math.floor(i / w); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const from = Math.round(y1 - 0.12 * (y1 - y0)), alike = (i: number) => { const L = lab[3 * i]!, k = Math.max(0.2, L / Math.max(1, color[0])); return L < color[0] + 1 && L > 0.3 * color[0] && Math.hypot(lab[3 * i + 1]! - k * color[1], lab[3 * i + 2]! - k * color[2]) < 3.5; };
  const queue: number[] = []; for (let i = from * w; i < ground.length; i++) if (ground[i]) queue.push(i);
  for (let q = 0; q < queue.length; q++) { const i = queue[q]!, x = i % w; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= from * w && j < ground.length && !ground[j] && alike(j) && Math.abs(lab[3 * j]! - lab[3 * i]!) < 2.5) { ground[j] = 1; queue.push(j); } }
}

/**
 * Where white cloth has lost its outline, the white of the ground runs into it. What lies behind such a narrow opening,
 * at the middle of the upper body and long enough for a shirt, is cloth. The way between the legs opens below, and an arm's gap lies to one side.
 */
function keepWhiteCloth(ground: Mask, w: number, h: number): void {
  let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let i = 0; i < ground.length; i++) if (!ground[i]) { const x = i % w, y = Math.floor(i / w); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const tall = y1 - y0, middle = (x0 + x1) / 2; if (tall < 40) return;
  const drawn = Uint8Array.from(ground, (v) => Number(!v)), far = distanceTo(drawn, w, h), edge = (i: number) => { const x = i % w, y = Math.floor(i / w); return x < 2 || y < 2 || x > w - 3 || y > h - 3; };
  /** Ground that is reached from the rim through openings of more than twice this width. */
  const reach = (r: number) => { const open = new Uint8Array(ground.length); for (const part of parts(Uint8Array.from(ground, (v, i) => Number(v && far[i]! > r)), w)) if (part.some(edge)) for (const i of part) open[i] = 1; return grow(open, w, h, r + 1.5); };
  const free = reach(0.045 * tall), fine = reach(0.006 * tall);
  for (const part of parts(Uint8Array.from(ground, (v, i) => Number(v && !free[i])), w)) {
    if (part.length < 0.003 * tall * tall) continue;
    let near = Infinity, top = h, end = 0; for (const i of part) { near = Math.min(near, Math.abs((i % w) - middle)); const y = Math.floor(i / w); top = Math.min(top, y); end = Math.max(end, y); }
    if (near > 0.03 * tall || end - top < 0.13 * tall || top < y0 + 0.08 * tall || end > y0 + 0.62 * tall) continue;
    // Beside the neck the ground itself is caught behind the opening. The other shoulder shows where it ends.
    for (const i of part) { const y = Math.floor(i / w), x = Math.round(2 * middle - (i % w)); if (y > top + 0.5 * (end - top) || x < 0 || x >= w || !ground[y * w + x] || !fine[y * w + x]) ground[i] = 0; }
  }
}

/**
 * White inside a figure on white can be cloth or a gap. A gap beside the body is long and upright, away from the middle,
 * and has a whole arm on one side and the body on the other. A white sleeve or sock has only its outline there.
 */
function openGaps(figure: Mask, ground: Mask, w: number, h: number): void {
  let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let i = 0; i < figure.length; i++) if (figure[i]) { const x = i % w, y = Math.floor(i / w); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const tall = y1 - y0, middle = (x0 + x1) / 2, thick = 0.018 * tall;
  /** Whether the white that begins here goes on past the middle. */
  const opposite = (y: number, from: number, way: number) => { for (let x = from; way * (middle - x) > -0.01 * tall; x += way) if (!ground[y * w + x]) return false; return true; };
  for (const part of parts(Uint8Array.from(ground, (v, i) => Number(v && figure[i])), w)) {
    if (part.length < 0.0004 * tall * tall) continue;
    let a = w, b = 0, t = h, e = 0; for (const i of part) { const x = i % w, y = Math.floor(i / w); a = Math.min(a, x); b = Math.max(b, x); t = Math.min(t, y); e = Math.max(e, y); }
    // An arm hangs beside the body, never as low as the shins.
    if ((t + e) / 2 > y0 + 0.62 * tall) continue;
    if ((a - middle) * (b - middle) <= 0 || e - t < 1.8 * (part.length / (e - t + 1))) continue;
    const way = a > middle ? 1 : -1, own = new Set(part); let held = 0, rows = 0;
    for (let y = t; y <= e; y += 2) {
      let x = way > 0 ? b : a; while (x >= a && x <= b && !own.has(y * w + x)) x -= way; if (x < a || x > b) continue;
      rows++; let solid = 0; for (let k = 1; k < 4 * thick; k++) { const j = y * w + x + way * k; if (x + way * k < 0 || x + way * k >= w || !figure[j] || ground[j]) break; solid++; } 
      // Towards the middle stands the body itself. The half of a white shirt has only its row of buttons there.
      let z = way > 0 ? a : b; while (z >= a && z <= b && !own.has(y * w + z)) z += way; let body = 0; for (let k = 1; k < 0.1 * tall; k++) { const j = y * w + z - way * k; if (!figure[j] || ground[j]) break; body++; }
      // An open jacket ends at a white shirt, which lies across the middle.
      const beyond = z - way * (body + 1), whole = body >= 0.1 * tall - 2 || (body > 2 * thick && way * (beyond - middle) > 0 && opposite(y, beyond, -way));
      if (solid > thick && whole) held++;
    }
    if (rows && held > 0.75 * rows) for (const i of part) figure[i] = 0;
  }
}

/** Ground seen through a closed gap between hair and shoulder is not part of the figure. */
export function openPockets(figure: Mask, hair: Mask, lab: Float32Array, w: number, h: number): void {
  const ground: Lab[] = [];
  for (let i = 0; i < figure.length; i += 7) if (!figure[i]) ground.push(labAt(lab, i));
  if (!ground.length) return;
  const color = typicalColor(ground), beside = grow(hair, w, h, Math.max(3, 0.006 * h));
  const same = Uint8Array.from(figure, (v, i) => Number(v && distance(labAt(lab, i), color) < 4));
  // Bright spots inside the hair are small. A gap has some size.
  for (const part of parts(same, w)) if (part.length > 12 && part.filter((i) => beside[i]).length > 0.25 * part.length && part.filter((i) => hair[i]).length < 0.6 * part.length) for (const i of part) figure[i] = 0;
}
