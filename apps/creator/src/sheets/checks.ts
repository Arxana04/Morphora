// Measures a finished picture. Limits come from docs/studio-next/IMAGE_PIPELINE.md and are never loosened to let one through.
import { couldBeSkin } from '../photo/regions';
import { distance, labAt, palette, toLab, typicalColor, type Lab, type Pixels, type Swatch } from '../photo/color';
import type { CheckId, SheetRecipe } from './recipes';

export const limits = { heightLines: 0.015, outline: 0.93, colour: 6, secondFigure: 0.02, unevenBackground: 0.05 } as const;

/** One figure, cut from a plain background and measured in shares of its own height. */
export interface Figure {
  width: number; height: number; mask: Uint8Array; lab: Float32Array;
  left: number; right: number; top: number; bottom: number;
  /** Share of the figure in pieces other than the largest. */
  loose: number;
  /** The largest of those pieces, as a share of the figure. */
  second: number; touches: boolean;
  /** Share of the border that is not the background colour. */
  uneven: number;
  colours: Swatch[];
}

export function readFigure(image: Pixels): Figure {
  const { width: w, height: h } = image, lab = toLab(image), border: number[] = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) border.push(y * w, y * w + w - 1);
  const paper = typicalColor(border.map((i) => labAt(lab, i))), close = (i: number) => distance(labAt(lab, i), paper) < 6;
  const uneven = border.filter((i) => !close(i)).length / border.length;
  // Paper is whatever joins the border. White shoes and light eyes inside the outline stay part of the figure.
  const state = new Uint8Array(w * h), stack = border.filter((i) => close(i) && !state[i] && (state[i] = 1));
  const near = (i: number, visit: (j: number) => void) => { const x = i % w; if (x) visit(i - 1); if (x < w - 1) visit(i + 1); if (i >= w) visit(i - w); if (i < w * (h - 1)) visit(i + w); };
  while (stack.length) near(stack.pop()!, (j) => { if (!state[j] && close(j)) { state[j] = 1; stack.push(j); } });
  const pieces: number[][] = [];
  for (let i = 0; i < state.length; i++) {
    if (state[i]) continue;
    const piece = [i]; state[i] = 2;
    for (let k = 0; k < piece.length; k++) near(piece[k]!, (j) => { if (!state[j]) { state[j] = 2; piece.push(j); } });
    pieces.push(piece);
  }
  pieces.sort((a, b) => b.length - a.length);
  const mask = new Uint8Array(w * h), main = pieces[0] ?? [], total = pieces.reduce((n, p) => n + p.length, 0);
  let left = w, right = -1, top = h, bottom = -1;
  for (const i of main) { mask[i] = 1; const x = i % w, y = (i - x) / w; if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y; }
  // Edge pixels mix with the paper, so colours come from inside.
  const inside = main.filter((i) => { let all = true; near(i, (j) => { if (!mask[j]) all = false; }); return all; });
  return { width: w, height: h, mask, lab, left, right, top, bottom, loose: total ? 1 - main.length / total : 0, second: main.length ? (pieces[1]?.length ?? 0) / main.length : 0, touches: left <= 1 || top <= 1 || right >= w - 2 || bottom >= h - 2, uneven, colours: palette(inside.map((i) => labAt(lab, i)), 8, 9, 1) };
}

const tall = (f: Figure) => f.bottom - f.top + 1;
/** Filled width of a row, in shares of the height. `at` runs from 0 at the hair to 1 at the soles. */
function runs(f: Figure, at: number): [number, number][] {
  const y = Math.round(f.top + at * (tall(f) - 1)), out: [number, number][] = [];
  for (let x = f.left, start = -1; x <= f.right + 1; x++) {
    const on = x <= f.right && f.mask[y * f.width + x] === 1;
    if (on && start < 0) start = x;
    if (!on && start >= 0) { if (x - start > 0.004 * tall(f)) out.push([start, x]); start = -1; }
  }
  return out;
}
/** Where the legs become one, going up from the ankles. Only front and back views show it. */
export function crotch(f: Figure): number | undefined {
  const middle = (f.left + f.right) / 2;
  let gap = false;
  for (let at = 0.9; at > 0.35; at -= 0.0025) {
    if (!runs(f, at).some(([a, b]) => a < middle && b > middle)) gap = true; else if (gap) return at;
  }
  return undefined;
}
/** Heights where one main colour gives way to another, such as a hem or a cuff. Every view of the same clothes shares them. */
export function colourEdges(f: Figure, colours: readonly Lab[]): { from: number; to: number; at: number }[] {
  const steps = 400, band = 0.05 * steps, rows: number[] = [];
  for (let k = 0; k < steps; k++) {
    const y = Math.round(f.top + ((k + 0.5) / steps) * (tall(f) - 1)), votes = colours.map(() => 0);
    for (let x = f.left; x <= f.right; x++) {
      const i = y * f.width + x;
      if (!f.mask[i]) continue;
      const off = colours.map((c) => distance(labAt(f.lab, i), c, 0.5)), best = off.indexOf(Math.min(...off));
      if (off[best]! < 25) votes[best]!++;
    }
    rows.push(Math.max(...votes) ? votes.indexOf(Math.max(...votes)) : -1);
  }
  const out: { from: number; to: number; at: number }[] = [];
  // Only bands at least a twentieth of the height count, so folds and hands do not.
  let from = -1, start = 0;
  for (let k = 1; k <= steps; k++) {
    if (k < steps && rows[k] === rows[start]) continue;
    if (k - start >= band && rows[start]! >= 0) { if (from >= 0 && from !== rows[start]) out.push({ from, to: rows[start]!, at: start / steps }); from = rows[start]!; }
    start = k;
  }
  return out;
}

/** Best overlap of two outlines at the same height, sliding one sideways. 1 is the same shape. */
export function overlap(a: Figure, b: Figure, mirror: boolean): number {
  const rows = 400, cells = 400, draw = (f: Figure, flip: boolean) => {
    const grid = new Uint8Array(rows * cells), scale = tall(f) / rows, middle = (f.left + f.right + 1) / 2;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cells; x++) {
      const sx = Math.floor(middle + (flip ? -1 : 1) * (x + 0.5 - cells / 2) * scale), sy = Math.floor(f.top + (y + 0.5) * scale);
      if (sx >= 0 && sx < f.width && f.mask[sy * f.width + sx]) grid[y * cells + x] = 1;
    }
    return grid;
  };
  const p = draw(a, false), q = draw(b, mirror);
  let best = 0;
  for (let slide = -40; slide <= 40; slide++) {
    let both = 0, either = 0;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cells; x++) { const s = x + slide, u = p[y * cells + x]!, v = s >= 0 && s < cells ? q[y * cells + s]! : 0; both += u & v; either += u | v; }
    best = Math.max(best, both / either);
  }
  return best;
}

/** Where skin shows in the head: its share, and how far to the right of the middle it lies, -1 to 1. */
export function headSkin(f: Figure): { share: number; side: number } {
  const end = f.top + 0.13 * tall(f);
  let left = f.width, right = 0, skin = 0, all = 0, sum = 0;
  for (let y = f.top; y < end; y++) for (let x = f.left; x <= f.right; x++) {
    const i = y * f.width + x;
    if (!f.mask[i]) continue;
    left = Math.min(left, x); right = Math.max(right, x); all++;
    if (couldBeSkin(labAt(f.lab, i)) && f.lab[3 * i]! > 55) { skin++; sum += x; }
  }
  return { share: all ? skin / all : 0, side: skin ? (2 * (sum / skin - left)) / Math.max(1, right - left) - 1 : 0 };
}

export interface CheckResult { id: CheckId; label: string; ok: boolean; /** Not measured: something needed is not there yet. */ skipped?: boolean; detail: string }
const names: Record<CheckId, string> = { 'one-figure': 'One whole figure', background: 'Plain background', 'height-lines': 'Heights match the front', 'outline-back': 'Outline matches the front', 'outline-sides': 'Both sides match', colours: 'Same colours', 'facing-left': 'Faces left', 'facing-right': 'Faces right', 'facing-away': 'Seen from behind' };
const percent = (v: number) => (100 * v).toFixed(1) + '%';

export function checkSheet(r: SheetRecipe, image: Pixels, others: { master?: Pixels; opposite?: Pixels }): CheckResult[] {
  const f = readFigure(image), master = others.master && readFigure(others.master);
  const run = (id: CheckId): Omit<CheckResult, 'id' | 'label'> => {
    if (f.bottom < 0) return { ok: false, detail: 'No figure was found on the background.' };
    const share = tall(f) / f.height, wait = (what: string) => ({ ok: true, skipped: true, detail: `Waits for ${what}.` });
    switch (id) {
      case 'one-figure':
        if (f.touches) return { ok: false, detail: 'The figure touches the edge of the picture. Leave space on every side.' };
        if (f.loose > limits.secondFigure) return { ok: false, detail: f.second > limits.secondFigure ? `Something as large as ${percent(f.second)} of the figure stands apart from it. Show one figure only.` : `Shadows or marks on the background add up to ${percent(f.loose)} of the drawing. Keep the background one flat colour with no shadow on the floor.` };
        return share < 0.6 ? { ok: false, detail: `The figure fills only ${percent(share)} of the height. Make it larger.` } : { ok: true, detail: `Fills ${percent(share)} of the height.` };
      case 'background': return f.uneven > (r.shape === 'square' ? 0.4 : limits.unevenBackground) ? { ok: false, detail: `${percent(f.uneven)} of the border is not the background colour. Use one flat colour.` } : { ok: true, detail: 'One flat colour.' };
      case 'height-lines': {
        if (!master) return wait('the master');
        const main = master.colours.filter((c) => c.share >= 0.1).map((c) => c.color), seen = colourEdges(f, main);
        const lines = colourEdges(master, main).flatMap((e) => { const same = seen.filter((o) => o.from === e.from && o.to === e.to); return same.length ? [{ what: 'A clothing edge sits', off: same.map((o) => o.at - e.at).sort((m, n) => Math.abs(m) - Math.abs(n))[0]! }] : []; });
        const p = crotch(master), q = r.checks.includes('facing-away') ? crotch(f) : undefined;
        if (p !== undefined && q !== undefined) lines.push({ what: 'The legs divide', off: q - p });
        if (!lines.length) return { ok: true, skipped: true, detail: 'This view shows no line that can be compared.' };
        const worst = lines.reduce((m, l) => (Math.abs(l.off) > Math.abs(m.off) ? l : m));
        return { ok: Math.abs(worst.off) <= limits.heightLines, detail: `${worst.what} ${percent(Math.abs(worst.off))} of the height ${worst.off > 0 ? 'lower' : 'higher'} than in the front view. Limit ${percent(limits.heightLines)}.` };
      }
      case 'outline-back': case 'outline-sides': {
        const other = id === 'outline-back' ? master : others.opposite && readFigure(others.opposite);
        if (!other) return wait(id === 'outline-back' ? 'the master' : 'the other side');
        const same = overlap(other, f, true);
        return { ok: same >= limits.outline, detail: `${percent(same)} overlap with the mirrored ${id === 'outline-back' ? 'front' : 'other side'}. At least ${percent(limits.outline)}.` };
      }
      case 'colours': {
        if (!master) return wait('the master');
        const main = master.colours.filter((c) => c.share >= 0.1), off = main.map((c) => Math.min(...f.colours.filter((o) => o.share > 0.02).map((o) => distance(o.color, c.color)))), worst = Math.max(...off);
        return { ok: worst <= limits.colour, detail: `Largest difference ${worst.toFixed(1)} over ${main.length} main colours. Limit ${limits.colour}.` };
      }
      case 'facing-left': case 'facing-right': {
        const { share: skin, side } = headSkin(f), want = id === 'facing-left' ? -1 : 1;
        return { ok: skin > 0.05 && side * want > 0.05, detail: skin <= 0.05 ? 'No face is visible.' : `The face is on the ${side < 0 ? 'left' : 'right'} of the head.` };
      }
      case 'facing-away': {
        const now = headSkin(f).share, front = master ? headSkin(master).share : 0.4;
        return { ok: now < 0.35 * front, detail: `Skin covers ${percent(now)} of the head${master ? `, and ${percent(front)} from the front` : ''}.` };
      }
    }
  };
  return r.checks.map((id) => ({ id, label: names[id], ...run(id) }));
}
export const passed = (checks: readonly CheckResult[]) => checks.every((c) => c.ok);
export type { Lab };
