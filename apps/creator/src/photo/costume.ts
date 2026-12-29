// Reads garments that a plain top and bottom cannot describe: a long robe or coat held by a
// sash, an open chest, sleeves on arms held out sideways and a band tied around one arm.
import { chroma, distance, labAt, labToHex, palette, typicalColor, type Lab } from './color';
import type { OutfitDesign } from './outfit';
import type { Foreground } from './regions';

export interface Figure {
  lab: Float32Array;
  fg: Foreground;
  hair: Uint8Array;
  w: number;
  h: number;
  chin: { x: number; y: number };
  /** Chin to soles in pixels. */
  body: number;
  isSkin: (c: Lab) => boolean;
}
type Top = NonNullable<OutfitDesign['top']>;

const clamp = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
/** Metres per chin-to-sole height of the studio bodies. */
const METRES = 1.5;
/** Shading changes lightness more than color, so lightness counts less. */
const near = (a: Lab, b: Lab, limit = 16) => distance(a, b, 0.45) < limit;

/** One long garment tied at the waist. Null when the cloth above and below the waist differs or no sash shows. */
export function readRobe(f: Figure): { top: Partial<Top> & { color: string; accentColor: string }; hem: number; below: Lab | null } | null {
  const { lab, fg, hair, w, h, chin, body, isSkin } = f;
  const at = (part: number) => Math.round(chin.y + part * body);
  const cells = (y0: number, y1: number, half: number, keep: (c: Lab, x: number) => boolean = () => true) => {
    const out: Lab[] = [];
    for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) for (let x = Math.max(0, Math.round(chin.x - half)); x < Math.min(w, chin.x + half); x++) {
      const i = y * w + x;
      if (!fg.core[i] || hair[i]) continue;
      const c = labAt(lab, i);
      if (keep(c, x)) out.push(c);
    }
    return out;
  };
  const cloth = (c: Lab) => !isSkin(c);

  // The sash: a run of rows across the waist in one color that is not the cloth around it.
  const waist = 0.055 * body;
  let sash: { color: Lab; from: number; to: number } | null = null;
  for (const { color } of palette(cells(at(0.22), at(0.5), waist, cloth), 6, 14, 0.5).filter((s) => s.share > 0.08)) {
    let from = -1, gap = 0, last = 0;
    for (let y = at(0.18); y <= at(0.52); y++) {
      const row = cells(y, y + 1, waist);
      const share = row.length ? row.filter((c) => near(c, color)).length / row.length : 0;
      if (share > 0.6) {
        if (from < 0) from = y;
        last = y;
        gap = 0;
      } else if (from >= 0 && (++gap > 0.012 * body || y === at(0.52))) {
        const tall = (last - from) / body;
        if (tall > 0.025 && tall < 0.17 && (!sash || last - from > sash.to - sash.from)) sash = { color, from, to: last };
        from = -1;
        gap = 0;
      }
    }
  }
  if (!sash) return null;
  const { color: band, from, to } = sash;
  const plain = (c: Lab) => cloth(c) && !near(c, band);
  // A plain shirt above the hips is a band in one color as well, but it goes on up to the neck.
  const chest = cells(at(0.06), from - 3, 0.13 * body, cloth);
  if (chest.filter((c) => near(c, band)).length > 0.4 * chest.length) return null;
  const above = palette(cells(at(0.06), from - 3, 0.13 * body, plain), 5, 14, 0.5)[0]?.color;
  const under = palette(cells(to + 4, to + Math.round(0.18 * body), 0.11 * body, plain), 5, 14, 0.5)[0]?.color;
  if (!above || !under || distance(above, band, 0.45) < 18 || distance(above, under, 0.45) > 12) return null;
  const main = above;

  // The hem: the last row where the robe still covers the middle of the figure.
  let hem = to;
  for (let y = to; y < at(0.98); y++) {
    const row = cells(y, y + 1, 0.1 * body, plain);
    if (row.length > 0.03 * body && row.filter((c) => near(c, main, 13) && chroma(c) > chroma(main) * 0.45).length > row.length * 0.45) hem = y;
    else if (y - hem > 0.05 * body) break;
  }
  if ((hem - chin.y) / body < 0.5) return null;
  const width = (y: number) => {
    let a = w, b = -1;
    for (let x = 0; x < w; x++) if (fg.mask[y * w + x]) { a = Math.min(a, x); b = Math.max(b, x); }
    return Math.max(0, b - a) / body;
  };
  const wide = Math.max(width(hem - Math.round(0.02 * body)), width(hem - Math.round(0.05 * body)));

  // The tail of the sash hangs below the band.
  let low = to, tail = 0;
  for (let y = to + 2; y < hem; y++) {
    let run = 0;
    for (let x = 0; x < w; x++) if (fg.core[y * w + x] && near(labAt(lab, y * w + x), band)) run++;
    tail += run;
    if (run > 0.012 * body) low = y;
  }
  const middle = (from + to) / 2;

  // Bare skin between neck and sash.
  const gaps: number[] = [];
  let bare = 0, rows = 0;
  for (let y = at(0.05); y < from; y++) {
    rows++;
    let x0 = Math.round(chin.x), x1 = x0;
    const skin = (x: number) => x > 0 && x < w && isSkin(labAt(lab, y * w + x));
    // Ink lines of muscles and scars run through the skin.
    const reach = (x: number, step: number) => { let miss = 0, end = x; for (let k = x; miss < 0.012 * body; k += step) if (skin(k)) { end = k; miss = 0; } else miss++; return end; };
    x0 = reach(x0, -1);
    x1 = reach(x1, 1);
    if (x1 - x0 > 0.025 * body && x1 - x0 < 0.3 * body) {
      bare++;
      gaps.push(x1 - x0);
    }
  }
  const open = bare > rows * 0.4, half = (gaps.sort((a, b) => a - b)[Math.floor(gaps.length * 0.7)] ?? 0) / 2 / body * METRES;
  const tones = palette(cells(at(0.06), hem, 0.16 * body, (c) => plain(c) && near(c, main, 14)), 4, 6, 1);
  const accent = tones.find((s) => distance(s.color, main, 1) > 4 && s.color[0] < main[0])?.color ?? [Math.max(0, main[0] - 9), main[1] * 0.8, main[2] * 0.8] as Lab;
  const legs = cells(hem + Math.round(0.02 * body), hem + Math.round(0.07 * body), 0.24 * body, cloth);
  return {
    hem: (hem - chin.y) / body,
    below: legs.length > 8 ? typicalColor(legs) : null,
    top: {
      kind: 'coat', color: labToHex(main), accentColor: labToHex(accent), collar: 'stand', collarHeight: open ? 0.45 : 0.3,
      length: clamp((0.4 - (1 - (hem - chin.y) / body) * 0.864) / 0.32),
      flare: clamp(((wide / 2) * METRES - 0.25) / 0.18),
      sashColor: labToHex(band),
      ...(tail > 0.004 * body * body ? { sashTail: clamp((((low - middle) / body) * METRES - 0.3) / 0.42) } : {}),
      ...(open ? { closure: 'wrap' as const, underlayer: 'none' as const, opening: clamp((Math.asin(Math.min(0.99, half / 0.13)) * 0.1 - 0.045) / 0.05) } : { closure: 'hidden' as const }),
    },
  };
}

/**
 * How much of the arm shows below the sleeve, 0 at the fingertips and 1 at the shoulder, for arms that hang or
 * stand off the body. Follows the outer edge of the figure down each side: sleeve, then skin, then the legs.
 * Null when neither arm shows a hand.
 */
export function readHangingArms({ lab, fg, hair, w, h, chin, body, isSkin }: Figure): number | null {
  const wide = Math.max(3, Math.round(0.03 * body)), y0 = Math.round(chin.y + 0.05 * body), y1 = Math.min(h, Math.round(chin.y + 0.68 * body));
  const bare: number[] = [];
  for (const side of [-1, 1]) {
    type Run = { x0: number; y0: number; x1: number; y1: number };
    let best = null as Run | null, run = null as Run | null;
    for (let y = y0; y < y1; y++) {
      let x = side > 0 ? w - 1 : 0;
      while (x !== Math.round(chin.x) && !fg.core[y * w + x]) x -= side;
      let skin = 0, all = 0;
      for (let k = 0; k < wide; k++) {
        const i = y * w + x - side * k;
        if (!fg.core[i]) break;
        if (hair[i]) continue;
        all++;
        if (isSkin(labAt(lab, i))) skin++;
      }
      const far = side * (x - chin.x) > 0.06 * body;
      if (far && all > 1 && skin > 0.6 * all) {
        run ??= { x0: x, y0: y, x1: x, y1: y };
        // Past the fingertips the edge jumps to the legs, and a thigh is no hand.
        if (Math.abs(x - run.x1) > 0.04 * body) run = { x0: x, y0: y, x1: x, y1: y };
        run.x1 = x;
        run.y1 = y;
        if (!best || run.y1 - run.y0 > best.y1 - best.y0) best = run;
      } else if (run && y - run.y1 > 0.012 * body) run = null;
    }
    // Fingers end between the hip and the middle of the thigh.
    if (!best || best.y1 < chin.y + 0.2 * body || best.y1 > chin.y + 0.62 * body || best.y1 - best.y0 < 0.03 * body) continue;
    const joint = { x: chin.x + side * 0.1 * body, y: chin.y + 0.078 * body };
    bare.push(Math.hypot(best.x1 - best.x0, best.y1 - best.y0) / Math.hypot(best.x1 - joint.x, best.y1 - joint.y));
  }
  // A hand behind the back or on the hip shows less, so the arm that shows more is right.
  return bare.length ? Math.min(1, Math.max(...bare)) : null;
}

/** Sleeve length and a tied band, readable when both arms are held out sideways. */
export function readSpreadArms({ lab, fg, w, h, chin, body, isSkin }: Figure, main: Lab): { sleeve: number; armband?: { side: 'left' | 'right'; color: string } } | null {
  const y0 = Math.max(0, Math.round(chin.y - 0.03 * body)), y1 = Math.min(h, Math.round(chin.y + 0.17 * body));
  const arms = [-1, 1].map((side) => {
    const columns: { far: number; cloth: number; skin: number; odd: Lab[] }[] = [];
    let tip = 0;
    for (let far = Math.round(0.14 * body); ; far++) {
      const x = Math.round(chin.x + side * far);
      if (x < 0 || x >= w) break;
      const c = { far, cloth: 0, skin: 0, odd: [] as Lab[] };
      for (let y = y0; y < y1; y++) if (fg.core[y * w + x]) {
        const p = labAt(lab, y * w + x);
        if (isSkin(p)) c.skin++;
        else {
          c.cloth++;
          if (distance(p, main, 0.8) > 13 && Math.abs(chroma(p) - chroma(main)) > 5) c.odd.push(p);
        }
      }
      if (c.cloth + c.skin > 0.008 * body) tip = far;
      columns.push(c);
    }
    let end = 0;
    for (const c of columns) if (c.cloth > c.skin) end = c.far; else if (c.far > end + 0.05 * body) break;
    // A band covers the whole height of the sleeve in another color.
    type Run = { from: number; to: number; colors: Lab[] };
    let band = null as Run | null, run = null as Run | null;
    for (const c of columns) {
      if (c.far < end && c.odd.length > 0.62 * c.cloth && c.cloth > 0.04 * body) {
        run ??= { from: c.far, to: c.far, colors: [] };
        run.to = c.far;
        run.colors.push(...c.odd);
        if (!band || run.to - run.from > band.to - band.from) band = run;
      } else if (run && c.far - run.to > 0.008 * body) run = null;
    }
    const size = band ? (band.to - band.from) / body : 0;
    return { tip: tip / body, end: end / body, band: size > 0.012 && size < 0.11 ? band!.colors : null };
  });
  if (Math.min(arms[0]!.tip, arms[1]!.tip) < 0.38) return null;
  const sleeve = arms.reduce((s, { tip, end }) => s + (end - 0.12) / (0.87 * tip - 0.12), 0) / 2;
  const tied = arms.findIndex((a) => a.band), alone = arms.filter((a) => a.band).length === 1;
  // The picture's left is the character's right.
  return { sleeve: clamp(sleeve), ...(alone ? { armband: { side: tied ? 'left' as const : 'right' as const, color: labToHex(typicalColor(arms[tied]!.band!)) } } : {}) };
}
