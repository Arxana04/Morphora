// Browser side: decodes the photo, runs the on-device models and hands plain
// pixels to analyze.ts. Nothing here sends the image anywhere.
import { toLab, type Pixels } from './color';
import { readDrawnLandmarks } from './drawnFace';
import { faceScore, findForeground, frameFromLandmarks, type Evidence, type Point } from './regions';
import type { PhotoModels } from './models';

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_PIXELS = 64_000_000;
const MIN_SIDE = 48;
/** Enough for the iris of a full-body figure, small enough to stay under a second. */
const WORK_SIDE = 768;

function imageType(b: Uint8Array): string | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

/** Checks the file before the browser unpacks it. Returns a sentence to show, or null. */
export function photoProblem(head: Uint8Array, size: number): string | null {
  if (!size) return 'This file is empty. Choose a PNG, JPEG or WebP image.';
  if (size > MAX_BYTES) return 'This image is larger than 15 MB. Choose a smaller one.';
  const type = imageType(head);
  if (!type) return 'This is not a PNG, JPEG or WebP image.';
  if (type === 'image/png' && head.length >= 24) {
    const v = new DataView(head.buffer, head.byteOffset, head.byteLength);
    return sizeProblem(v.getUint32(16), v.getUint32(20));
  }
  return null;
}
export function sizeProblem(width: number, height: number): string | null {
  if (Math.min(width, height) < MIN_SIDE) return `This image is only ${width} × ${height} pixels. Use one at least ${MIN_SIDE} pixels on each side, ideally 500 or more.`;
  if (width * height > MAX_PIXELS) return `This image is ${width} × ${height} pixels, which is too large to read. Resize it below 64 megapixels.`;
  return null;
}

interface Area { x: number; y: number; w: number; h: number }

function raster(source: CanvasImageSource, area: Area, side: number, background?: string, mirror = false) {
  const scale = Math.min(1, side / Math.max(area.w, area.h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(area.w * scale));
  canvas.height = Math.max(1, Math.round(area.h * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('This browser cannot read image pixels.');
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.imageSmoothingQuality = 'high';
  if (mirror) ctx.setTransform(-1, 0, 0, 1, canvas.width, 0);
  ctx.drawImage(source, area.x, area.y, area.w, area.h, 0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

function resample(source: Uint8Array | Float32Array, sw: number, sh: number, w: number, h: number, read: (v: number) => number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    out[y * w + x] = read(source[Math.min(sh - 1, Math.floor(((y + 0.5) * sh) / h)) * sw + Math.min(sw - 1, Math.floor(((x + 0.5) * sw) / w))]!);
  }
  return out;
}

function personMask(models: PhotoModels, canvas: HTMLCanvasElement, w: number, h: number): Uint8Array | undefined {
  const result = models.person.segment(canvas);
  try {
    const masks = result.confidenceMasks;
    const mask = masks?.[masks.length - 1];
    return mask && resample(mask.getAsFloat32Array(), mask.width, mask.height, w, h, (v) => Math.round(255 * v));
  } finally {
    result.close();
  }
}
function hairMask(models: PhotoModels, canvas: HTMLCanvasElement, w: number, h: number): Uint8Array | undefined {
  const result = models.hair.segment(canvas);
  try {
    const mask = result.categoryMask;
    return mask && resample(mask.getAsUint8Array(), mask.width, mask.height, w, h, (v) => (v ? 1 : 0));
  } finally {
    result.close();
  }
}

/** The part of the image the figure covers, with room for loose hair. */
function figureArea(mask: Uint8Array, w: number, h: number, full: Area): Area {
  const columns = new Uint32Array(w), rows = new Uint32Array(h);
  for (let i = 0; i < w * h; i++) if (mask[i]! > 110) {
    columns[i % w]!++;
    rows[(i / w) | 0]!++;
  }
  const ends = (counts: Uint32Array, least: number) => {
    let last = counts.length - 1;
    while (last >= 0 && counts[last]! <= least) last--;
    return [counts.findIndex((c) => c > least), last] as const;
  };
  const [x0, x1] = ends(columns, h * 0.01), [y0, y1] = ends(rows, w * 0.01);
  if (x0 < 0 || y0 < 0) return full;
  const sx = full.w / w, sy = full.h / h, pad = 0.12 * Math.max((x1 - x0) * sx, (y1 - y0) * sy);
  const x = Math.max(0, x0 * sx - pad), y = Math.max(0, y0 * sy - pad);
  return { x, y, w: Math.min(full.w, (x1 + 1) * sx + pad) - x, h: Math.min(full.h, (y1 + 1) * sy + pad) - y };
}

/** Full frame first, then ever smaller windows: the detector misses faces that are small in the frame. */
function findLandmarks(models: PhotoModels, canvas: HTMLCanvasElement, pixels: Pixels, inside?: Uint8Array): Point[] | undefined {
  const { width: w, height: h } = canvas;
  const lab = toLab(pixels);
  const read = (source: HTMLCanvasElement, a: Area): Point[] | undefined =>
    models.face.detect(source).faceLandmarks[0]?.map((p) => ({ x: a.x + p.x * a.w, y: a.y + p.y * a.h, z: p.z * a.w }));
  const whole = read(canvas, { x: 0, y: 0, w, h });
  if (whole && faceScore(whole, pixels, lab, inside) > 0) return whole;
  let best: Point[] | undefined, high = 0;
  for (const part of [0.6, 0.4, 0.25]) {
    const size = Math.max(w, h) * part;
    for (let y = 0; y < Math.max(1, h - size * 0.5); y += size / 2) for (let x = 0; x < Math.max(1, w - size * 0.5); x += size / 2) {
      const area = { x, y, w: size, h: size };
      const window = document.createElement('canvas');
      window.width = window.height = 320;
      const ctx = window.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 320, 320);
      ctx.drawImage(canvas, x, y, size, size, 0, 0, 320, 320);
      const found = read(window, area);
      // A larger face wins over a face imagined inside an ear or a cheek.
      const score = found ? faceScore(found, pixels, lab, inside) * frameFromLandmarks(found).unit : 0;
      if (score > high) [best, high] = [found, score];
    }
  }
  return best;
}

/** Below this the detector saw a face in hair or cloth. */
const BELIEVABLE = 0.25, CERTAIN = 0.6;
/**
 * The detector's landmarks, unless it is unsure and the drawing itself says that the eyes are elsewhere. `mask` is the figure.
 */
function settle(found: Point[] | undefined, pixels: Pixels, mask: Uint8Array, inside?: Uint8Array): { face: Point[]; drawn: boolean } | undefined {
  const lab = toLab(pixels), score = found ? faceScore(found, pixels, lab, inside) : 0, model = found && score >= BELIEVABLE ? { face: found, drawn: false } : undefined;
  if (score >= CERTAIN) return model;
  const own = readDrawnLandmarks(pixels, lab, mask), drawn = own && { face: own, drawn: true };
  if (!model || !drawn) return model ?? drawn;
  const a = frameFromLandmarks(model.face), b = frameFromLandmarks(drawn.face), span = Math.hypot(b.eyes[1]!.x - b.eyes[0]!.x, b.eyes[1]!.y - b.eyes[0]!.y);
  return Math.max(...a.eyes.map((eye, i) => Math.hypot(eye.x - b.eyes[i]!.x, eye.y - b.eyes[i]!.y))) > 0.2 * span ? drawn : model;
}

/** Reads the head again from the original when the working copy had to shrink it. */
function closeUp(models: PhotoModels, bitmap: ImageBitmap, area: Area, scale: number, face: Point[]): Evidence['closeUp'] {
  if (scale < 1.25) return undefined;
  const f = frameFromLandmarks(face);
  const half = 2.6 * f.unit * scale;
  const x = Math.max(0, area.x + f.x * scale - half), y = Math.max(0, area.y + f.y * scale - half);
  const head: Area = { x, y, w: Math.min(bitmap.width - x, 2 * half), h: Math.min(bitmap.height - y, 2 * half) };
  const { canvas, ctx } = raster(bitmap, head, WORK_SIDE, '#fff');
  const found = models.face.detect(canvas).faceLandmarks[0];
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const read = settle(found?.map((p) => ({ x: p.x * canvas.width, y: p.y * canvas.height, z: p.z * canvas.width })), pixels, findForeground(pixels, toLab(pixels)).mask);
  return read && { pixels, ...read, area: head };
}

export interface PhotoInput {
  pixels: Pixels;
  evidence: Evidence;
  /** The part of the original image that `pixels` shows. */
  area: { x: number; y: number; w: number; h: number };
  /** Set when the models could not be used and only pixels were read. */
  modelNote?: string;
}

/** `behind` reads a picture from the back: no face to look for, and mirrored so that left and right match the front. */
export async function readPhoto(blob: Blob, { useModels = true, behind = false } = {}): Promise<PhotoInput> {
  const problem = photoProblem(new Uint8Array(await blob.slice(0, 32).arrayBuffer()), blob.size);
  if (problem) throw new Error(problem);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This image is damaged or cannot be decoded. Try saving it again as PNG or JPEG.');
  }
  try {
    const wrong = sizeProblem(bitmap.width, bitmap.height);
    if (wrong) throw new Error(wrong);
    const full: Area = { x: 0, y: 0, w: bitmap.width, h: bitmap.height };
    let models: PhotoModels | null = null, modelNote: string | undefined;
    if (useModels) {
      try {
        // Loaded on demand: most visits never read a photo.
        models = await (await import('./models')).photoModels();
      } catch (error) {
        modelNote = `${error instanceof Error ? error.message : 'The face models failed to load.'} Colors and shapes were read from the pixels alone, which is less accurate.`;
      }
    }

    const small = raster(bitmap, full, 384);
    const sw = small.canvas.width, sh = small.canvas.height;
    const preview = small.ctx.getImageData(0, 0, sw, sh);
    const alpha = Uint8Array.from({ length: sw * sh }, (_, i) => preview.data[i * 4 + 3]!);
    const transparent = alpha.reduce((n, a) => n + (a < 40 ? 1 : 0), 0) > alpha.length * 0.02;
    const rough = transparent ? alpha : models ? personMask(models, small.canvas, sw, sh) : undefined;
    // On a plain background everything else is the figure. The person model can miss half of a large drawn head.
    const plain = rough && !transparent ? findForeground(preview, toLab(preview), rough) : null;
    const seen = rough && plain?.method === 'plain background' ? rough.map((v, i) => (plain.mask[i] ? 255 : v)) : rough;
    const area = seen ? figureArea(seen, sw, sh, full) : full;

    const { canvas, ctx } = raster(bitmap, area, WORK_SIDE, undefined, behind);
    const w = canvas.width, h = canvas.height;
    const pixels = ctx.getImageData(0, 0, w, h);
    const evidence: Evidence = {};
    if (models) {
      try {
        const flat = raster(bitmap, area, WORK_SIDE, '#fff', behind).canvas;
        const person = personMask(models, flat, w, h);
        const inside = transparent ? Uint8Array.from({ length: w * h }, (_, i) => pixels.data[i * 4 + 3]!) : person;
        evidence.person = person;
        if (behind) return { pixels, evidence, area, modelNote };
        evidence.hair = hairMask(models, flat, w, h);
        Object.assign(evidence, settle(findLandmarks(models, flat, pixels, inside), pixels, findForeground(pixels, toLab(pixels), person, evidence.hair).mask, inside));
        if (evidence.face) evidence.closeUp = closeUp(models, bitmap, area, area.w / w, evidence.face);
      } catch {
        modelNote = 'The face models could not run in this browser. Colors and shapes were read from the pixels alone, which is less accurate.';
      }
    }
    return { pixels, evidence, area, modelNote };
  } finally {
    bitmap.close();
  }
}
