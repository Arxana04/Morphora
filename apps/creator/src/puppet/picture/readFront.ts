// Reads a front picture with the same on-device models the photo builder uses, at the picture's own size.
import { toLab } from '../../photo/color';
import { distance, labAt, typicalColor, type Lab } from '../../photo/color';
import { photoModels } from '../../photo/models';
import { analyzePhoto } from '../../photo/analyze';
import { readPhoto } from '../../photo/readPhoto';
import { findForeground } from '../../photo/regions';
import { grow, parts, type Art, type Mask } from './pixels';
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
  return {
    art, figure, hair, clear,
    face: points.map((p) => ({ x: (from.x + (p.x * from.w) / size.width) * scale - 0.5, y: (from.y + (p.y * from.h) / size.height) * scale - 0.5, z: p.z })),
  };
}

/**
 * The figure on a ground of one single colour. Everything of another colour belongs to it, however pale the shade.
 * Null when the ground is not that even.
 */
export function flatGround(lab: Float32Array, w: number, h: number): Mask | null {
  const n = w * h, rim: Lab[] = [];
  for (let x = 0; x < w; x += 3) rim.push(labAt(lab, x), labAt(lab, (h - 1) * w + x)); for (let y = 0; y < h; y += 3) rim.push(labAt(lab, y * w), labAt(lab, y * w + w - 1));
  const color = typicalColor(rim); if (rim.filter((c) => distance(c, color) < 2.5).length < 0.72 * rim.length) return null;
  const figure = new Uint8Array(n), ground = new Uint8Array(n); for (let i = 0; i < n; i++) ground[i] = Number(distance(labAt(lab, i), color) < 4.5);
  // A white ground looks like a white shirt, a tinted one like nothing on the figure. Only then gaps inside are open.
  const telling = Math.hypot(color[1], color[2]) > 6;
  figure.fill(1);
  for (const part of parts(ground, w)) { const outside = part.some((i) => { const x = i % w, y = Math.floor(i / w); return x < 2 || y < 2 || x > w - 3 || y > h - 3; }); if (outside || (telling && part.length > 0.00003 * n)) for (const i of part) figure[i] = 0; }
  // Specks on the ground are not part of the figure.
  const pieces = parts(figure, w), main = pieces[0]?.length ?? 0; for (const part of pieces.slice(1)) if (part.length < 0.004 * main) for (const i of part) figure[i] = 0;
  return main > 0.02 * n ? figure : null;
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
