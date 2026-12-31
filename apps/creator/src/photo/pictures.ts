// Any number of pictures of one character, in any order. Works out what each one shows,
// which is the clearest for each job, and what the remaining ones can add.
import type { PhotoAnalysis } from './analyze';
import { distance, hexToLab } from './color';
import { SKIN, type BackReading } from './back';

export const PICTURE_VIEWS = {
  body: 'Whole figure', face: 'Face', headBack: 'Back of the head', bodyBack: 'Back of the body', side: 'Side', detail: 'Clothing or detail', skip: 'Do not use',
} as const;
export type PictureView = keyof typeof PICTURE_VIEWS;

export interface Picture {
  name: string;
  blob: Blob;
  /** Set by the user. Otherwise it is worked out from the picture. */
  view?: PictureView;
}

/** Rows and columns the figure covers. */
export function figureSize(mask: ArrayLike<number>, w: number, h: number) {
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  const rows = new Uint32Array(h);
  for (let i = 0; i < w * h; i++) if (mask[i]) {
    const x = i % w, y = (i / w) | 0;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = y;
    rows[y]!++;
  }
  // Arms held out sideways widen a few rows only.
  const filled = rows.filter((n) => n).sort();
  return { width: Math.max(0, x1 - x0 + 1), height: Math.max(0, y1 - y0 + 1), usual: filled[filled.length >> 1] ?? 0, cropped: y1 >= h - 2 };
}

/** A figure to the knees is about nine times as tall as the distance from eyes to chin. */
export const frontView = (height: number, faceUnit: number): 'body' | 'face' => (height > 9 * faceUnit ? 'body' : 'face');

/**
 * From behind there is no face to measure by. A head with shoulders is about as wide as it is tall. Arms held out hide
 * that, so the usual row counts too. Cut off at the chest, a head on its neck is already well over twice as tall as that.
 */
export const backView = ({ width, height, usual = width, cropped = false }: { width: number; height: number; usual?: number; cropped?: boolean }): 'bodyBack' | 'headBack' => (height > 1.45 * width || height > (cropped ? 3.3 : 2.4) * usual ? 'bodyBack' : 'headBack');

/** From behind, skin shows at both sides of the neck or not at all. In profile the face is on one side. */
export function isProfile({ labels, width: w, height: h, face }: Pick<BackReading, 'labels' | 'width' | 'height' | 'face'>): boolean {
  let left = 0, right = 0;
  const u = face.unit;
  for (let y = Math.max(0, Math.round(face.y - 0.3 * u)); y < Math.min(h, face.y + 0.8 * u); y++) {
    for (let x = Math.max(0, Math.round(face.x - 1.3 * u)); x < Math.min(w, face.x + 1.3 * u); x++) {
      if (labels[y * w + x] === SKIN) if (x < face.x) left++; else right++;
    }
  }
  const all = left + right, uneven = Math.abs(left - right);
  // A whole cheek and ear are far more skin than any neck shows, even when they reach past the middle.
  return (all > 0.25 * u * u && uneven > 0.7 * all) || (all > u * u && uneven > 0.2 * all);
}

/** How wide a whole figure is at its shoulders, as a part of its height. The chin tells where they are on figures with large heads. */
export function shoulderWidth(mask: Uint8Array, w: number, h: number, chin?: number): number {
  const rows = Array.from({ length: h }, (_, y) => mask.subarray(y * w, (y + 1) * w).reduce((n, v) => n + (v ? 1 : 0), 0));
  const filled = rows.flatMap((n, y) => (n > 2 ? [y] : [])), top = filled[0] ?? 0, tall = (filled.at(-1) ?? 0) - top;
  const from = chin === undefined ? top + 0.19 * tall : Math.max(top + 0.19 * tall, chin + 0.05 * tall);
  const band = rows.slice(Math.round(from), Math.round(from + 0.07 * tall) + 1).sort((a, b) => a - b);
  return tall < 20 ? 0 : band[band.length >> 1]! / tall;
}
/** From its side a figure is about half as wide as from the front, from behind just as wide. */
export const isNarrow = (width: number, front: number): boolean => width > 0 && width < 0.65 * front;

/** The reading the others agree with most. The first one counts double. */
export function agreed(readings: { value: string | null; confidence: number }[]): number {
  const known = readings.map(({ value, confidence }, i) => ({ i, lab: value ? hexToLab(value) : null, weight: (i ? 1 : 2) * confidence })).filter((r) => r.lab && r.weight > 0);
  let best = 0, low = Infinity;
  for (const a of known) {
    const cost = known.reduce((sum, b) => sum + b.weight * Math.min(40, distance(a.lab!, b.lab!)), 0);
    if (cost < low) [best, low] = [a.i, cost];
  }
  return best;
}

const PARTS = ['top', 'bottom', 'shoes'] as const;
const PART_COLORS = { top: 'topColors', bottom: 'bottomColors', shoes: 'shoeColors' } as const;

/** Settles colors between all front pictures and takes clothing from others where the main one shows none. */
export function mergeReadings(main: PhotoAnalysis, others: { name: string; analysis: PhotoAnalysis }[]): PhotoAnalysis {
  const out = structuredClone(main);
  if (!others.length) return out;
  const all = [main, ...others.map((o) => o.analysis)];
  out.skin = structuredClone(all[agreed(all.map((a) => a.skin))]!.skin);
  out.iris = structuredClone(all[agreed(all.map((a) => a.iris))]!.iris);
  // The tones of one haircut belong together. Its shape stays with the main picture.
  const hair = agreed(all.map((a) => ({ value: a.hair.found ? a.hair.base.value : null, confidence: a.hair.base.confidence })));
  if (hair) {
    const { base, tip, accent, accentShare, shade, found } = structuredClone(all[hair]!.hair);
    Object.assign(out.hair, { base, tip, accent, accentShare, shade, found });
  }
  for (const part of PARTS) {
    if (part === 'shoes' && out.outfit.barefoot) continue;
    const current=out.outfit.design[part];
    if(current){
      const evidence=all.map(a=>a.outfit).filter(o=>o.design[part]);
      const support=(kind:string)=>evidence.reduce((n,o)=>n+(o.design[part]!.kind===kind?o.confidence[part]:0),0);
      const best=evidence.slice().sort((a,b)=>support(b.design[part]!.kind)-support(a.design[part]!.kind)||
        b.confidence[part]-a.confidence[part])[0]!;
      const proposed=best.design[part]!;
      if(proposed.kind!==current.kind && support(proposed.kind)>support(current.kind)+.2 &&
          best.confidence[part]>=.6 && (evidence.filter(o=>o.design[part]!.kind===proposed.kind).length>=2||main.outfit.confidence[part]<.3)){
        Object.assign(out.outfit.design,{[part]:structuredClone(proposed)});
        out.outfit.confidence[part]=best.confidence[part];
        out.outfit[PART_COLORS[part]]=structuredClone(best[PART_COLORS[part]]);
        out.outfit.measured=out.outfit.measured.filter(k=>!k.startsWith(part+'.')).concat(best.measured.filter(k=>k.startsWith(part+'.')));
      }
      continue;
    }
    const from = others.map((o) => o.analysis.outfit).filter((o) => o.design[part]).sort((a, b) => (b.confidence[part] ?? 0) - (a.confidence[part] ?? 0))[0];
    if (!from) continue;
    Object.assign(out.outfit.design, { [part]: structuredClone(from.design[part]) });
    out.outfit.confidence[part] = from.confidence[part];
    out.outfit[PART_COLORS[part]] = structuredClone(from[PART_COLORS[part]]);
    out.outfit.measured.push(...from.measured.filter((name) => name.startsWith(`${part}.`)));
    if (part === 'bottom') out.notes = out.notes.filter((n) => !/legs are not visible/.test(n));
  }
  const base = hexToLab(out.hair.base.value);
  for (const { name, analysis } of others) {
    if (analysis.hair.found && analysis.hair.base.confidence > 0.4 && distance(hexToLab(analysis.hair.base.value), base) > 20) {
      out.notes.push(`${name}: the hair has a very different color. Check that it shows the same character.`);
    }
  }
  return out;
}
