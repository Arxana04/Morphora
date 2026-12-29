// Pictures in any order to a finished, moving model. Everything runs in this browser.
import * as T from 'three';
import { toLab } from '../photo/color';
import { analyzePictures, type FoundView } from '../photo/photoCharacter';
import type { Picture } from '../photo/pictures';
import { findForeground } from '../photo/regions';
import { readPhoto } from '../photo/readPhoto';
import { faceReader, flatGround, openPockets, readFront } from '../puppet/picture/readFront';
import { splitPicture } from '../puppet/picture/split';
import { extend, grow, type Art, type Mask } from '../puppet/picture/pixels';
import { anyaPreviewClips, clonePreviewClips } from '../runtime/alexMotion';
import { lowerArms, outArms, trimmed, withoutFist, type OutArms } from './arms';
import { buildPictureModel, type OtherViews, type PictureModel, type Texture } from './build';
import { overlay, register } from './sharpen';
import { extent, place, spans } from './views';
import { assemble, writeGlb } from './toGlb';

export interface PictureModelFile { root: T.Group; clips: T.AnimationClip[]; model: PictureModel; bytes: ArrayBuffer; found: FoundView[]; notes: string[]; seconds: number }

const canvasOf = (a: Texture) => { const c = document.createElement('canvas'); c.width = a.width; c.height = a.height; c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(a.data), a.width, a.height), 0, 0); return c; };
/** A canvas forgets the colour of clear pixels, and the edges of the picture would fade to grey. So the colour runs on past
 * the edge there, just strong enough to be kept and still below the limit from which a pixel shows. */
export function keepEdges({ width: w, height: h, data }: Texture): Texture {
  const RIM = 60, REACH = 6, n = w * h, out = data.slice(), rgb = new Float32Array(3 * n), known = new Uint8Array(n);
  for (let i = 0; i < n; i++) { known[i] = Number(data[4 * i + 3]! > RIM / 2); for (let k = 0; k < 3; k++) rgb[3 * i + k] = data[4 * i + k]!; }
  const near = grow(known, w, h, REACH), need = Uint8Array.from(near, (v, i) => Number(v && !known[i])); extend(rgb, known, need, w, h);
  for (let i = 0; i < n; i++) if (near[i]) { for (let k = 0; k < 3; k++) out[4 * i + k] = rgb[3 * i + k]!; out[4 * i + 3] = Math.max(RIM, data[4 * i + 3]!); }
  return { width: w, height: h, data: out };
}
async function artOf(blob: Blob): Promise<Art> { const image = await createImageBitmap(blob), c = new OffscreenCanvas(image.width, image.height), g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(image, 0, 0); const { data } = g.getImageData(0, 0, c.width, c.height); image.close(); return { width: c.width, height: c.height, data }; }
const blobOf = (a: Art) => new Promise<Blob>((done, fail) => canvasOf(a).toBlob((b) => (b ? done(b) : fail(new Error('The picture could not be prepared.'))), 'image/png'));

/** The figure without its ground, on a plain or clear background. */
function figureOf(art: Art): { mask: Mask; clear: boolean } {
  const lab = toLab(art), clearly = art.data[3]! > 250 && flatGround(lab, art.width, art.height); if (clearly) return { mask: clearly, clear: false };
  const found = findForeground(art, lab), mask = found.mask as Mask, clear = found.method === 'transparency';
  // Without a hair reading, any closed patch of the ground colour counts as a gap.
  if (!clear) openPockets(mask, new Uint8Array(mask.length), lab, art.width, art.height);
  return { mask, clear };
}

/** Lays a close-up over the full picture when both show the same drawing. */
async function sharper(full: Art, close: Art, rough: { scale: number; x: number; y: number }): Promise<Art> {
  const start = rough.scale > 0.2 ? rough : { scale: 2, x: full.width / 4, y: 0 }, m = register(full, close, start);
  return m.scale > 1.15 && m.error < 18 ? overlay(full, close, m) : full;
}

/** The front picture, with a close-up of the face laid over it when there is one. */
export async function sharpFront(pictures: Picture[], progress: (step: string) => void = () => {}): Promise<{ front: Art; plain: number; found: FoundView[]; /** Set when the arms were held out and have been lowered. */ arms: OutArms | null }> {
  progress('Looking at the pictures'); await faceReader(); const { found } = await analyzePictures(pictures);
  const of = (view: FoundView['view']) => pictures.filter((_, i) => found[i]!.view === view), body = of('body')[0] ?? of('face')[0];
  if (!body) throw new Error('Add a picture of the whole character from the front.');
  progress('Joining close-ups with full pictures'); let front = await artOf(body.blob), plain = front.width; const face = of('face').find((p) => p !== body);
  if (face) {
    const close = await artOf(face.blob), [ra, rb] = [await readPhoto(body.blob), await readPhoto(face.blob)], [a, b] = [ra.evidence.face, rb.evidence.face];
    if (a && b) {
      const ka = front.width / ra.pixels.width, kb = close.width / rb.pixels.width, wide = (p: typeof a) => Math.hypot(p[263]!.x - p[33]!.x, p[263]!.y - p[33]!.y), scale = (wide(b) * kb) / (wide(a) * ka);
      front = await sharper(front, close, { scale, x: a[168]!.x * ka - (b[168]!.x * kb) / scale, y: a[168]!.y * ka - (b[168]!.y * kb) / scale });
    }
  }
  const { mask } = figureOf(front), arms = outArms(mask, front.width, front.height);
  if (arms) {
    front = lowerArms(front, mask, arms); const cut = trimmed(front, figureOf(front).mask); plain *= cut.width / front.width; front = cut;
    // Arms held out make a figure wide from the front and from behind. Seen from its side it stays narrow.
    for (const [i, p] of pictures.entries()) if (!p.view && p !== body && /^body/.test(found[i]!.view)) { const art = await artOf(p.blob), f = figureOf(art), e = extent(f.mask, art.width, art.height), s = spans(f.mask, art.width, art.height); let a = art.width, b = 0; for (const v of s) if (v) { a = Math.min(a, v[0]); b = Math.max(b, v[1]); } if (b - a < 0.5 * (e.bottom - e.top) * (arms.width / (arms.bottom - arms.top))) found[i] = { view: 'side', use: 'extra' }; }
  }
  return { front, plain, found, arms };
}
export const pictureOf = blobOf;

export async function modelFromPictures(pictures: Picture[], progress: (step: string) => void = () => {}): Promise<PictureModelFile> {
  const began = performance.now(), pause = () => new Promise((r) => setTimeout(r)), { front, plain, found, arms } = await sharpFront(pictures, progress);
  const of = (view: FoundView['view']) => pictures.filter((_, i) => found[i]!.view === view);
  progress('Cutting out hair, face, clothes and limbs'); await pause(); const split = splitPicture({ ...(await readFront(await blobOf(front))), soft: 1 + front.width / plain }), { width: w, height: h } = split, own = new Uint8Array(w * h); for (let i = 0; i < own.length; i++) own[i] = Number(split.cutout.data[4 * i + 3]! > 127);
  const target = extent(own, w, h), others: OtherViews = { openSides: !!arms }, backs = of('bodyBack')[0];
  if (backs) {
    let art = await artOf(backs.blob); const close = of('headBack')[0];
    if (close) {
      // The widest row of the head gives a first guess of scale and place.
      const near = await artOf(close.blob), fa = figureOf(art), fb = figureOf(near), ea = extent(fa.mask, art.width, art.height), eb = extent(fb.mask, near.width, near.height), sa = spans(fa.mask, art.width, art.height), sb = spans(fb.mask, near.width, near.height);
      let best = { scale: 0, x: 0, y: 0, error: Infinity };
      for (let k = 1.3; k < 3.6; k *= 1.09) { let miss = 0, c = 0, dx = 0; for (let y = 4; y < 0.6 * (eb.bottom - eb.top); y += 6) { const q = sb[eb.top + y], p = sa[Math.round(ea.top + y / k)]; if (p && q) { miss += Math.abs((p[1] - p[0]) * k - (q[1] - q[0])); dx += (p[0] + p[1]) / 2 - (q[0] + q[1]) / 2 / k; c++; } } if (c > 8 && miss / c < best.error) best = { scale: k, x: dx / c, y: ea.top - eb.top / k, error: miss / c }; }
      if (best.scale) art = await sharper(art, near, best);
    }
    let f = figureOf(art); const out = arms && outArms(f.mask, art.width, art.height); if (out) { art = lowerArms(art, f.mask, out); f = figureOf(art); }
    others.back = place(art, f.mask, f.clear, target, w, h, true);
  }
  for (const p of of('side')) {
    let art = await artOf(p.blob); const f = figureOf(art); if (arms) art = withoutFist(art, f.mask, arms);
    const e = extent(f.mask, art.width, art.height), s = spans(f.mask, art.width, art.height), mid = (a: number, b: number) => { let sum = 0, c = 0; for (let y = Math.round(e.bottom - b * (e.bottom - e.top)); y <= e.bottom - a * (e.bottom - e.top); y++) if (s[y]) { sum += (s[y]![0] + s[y]![1]) / 2; c++; } return sum / Math.max(1, c); };
    // Toes point to the front.
    const facesLeft = mid(0, 0.025) < mid(0.08, 0.16), key = facesLeft ? 'left' : 'right'; others[key] ??= place(art, f.mask, f.clear, target, w, h, facesLeft);
  }
  progress('Building the solid model'); await pause(); const model = buildPictureModel(split, others);
  progress('Adding the skeleton and movements'); const source = anyaPreviewClips(await clonePreviewClips()), made = assemble(model, source, (t) => { const map = new T.CanvasTexture(canvasOf(keepEdges(t))); map.anisotropy = 8; return map; });
  progress('Writing the file'); const bytes = await writeGlb(made.root, made.clips);
  return { root: made.root, clips: made.clips, model, bytes, found, notes: model.notes, seconds: (performance.now() - began) / 1000 };
}
