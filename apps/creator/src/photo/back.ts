// Reads pictures of the same character from behind. There is no face to go by, so the
// scale comes from the front view: the width of the hair, or the height of the figure.
// The pictures arrive mirrored, which puts left and right where the front view has them.
import { chroma, distance, labAt, palette, toLab, typicalColor, type Lab, type Pixels } from './color';
import { findForeground, type Evidence, type FaceFrame } from './regions';

export const OTHER = 0, HAIR = 1, UNDERCUT = 2, SKIN = 3, COLLAR = 4;
/** One of the labels above for every pixel. */
export type Labels = Uint8Array;

/** What the front views already told about the head. */
export interface HeadColors { hair: Lab; shade: Lab | null; skin: Lab; collar: Lab | null; /** The jacket and its folds. */ cloth?: Lab[] }

export interface BackReading {
  width: number;
  height: number;
  lab: Float32Array;
  mask: Uint8Array;
  /** The head as the front view would frame it. */
  face: FaceFrame;
  labels: Labels;
  undercut: Lab | null;
  /** Below the eyes, in units of eyes to chin: where the long hair ends and where the shaved hair ends. */
  hairline: number | null;
  nape: number | null;
}

/** Skin where a face would be. From behind, hair covers that place on every head that is not bald or shaved. */
export function showsFace({ labels, mask, width, height, face: { x, y, unit } }: Pick<BackReading, 'labels' | 'mask' | 'width' | 'height' | 'face'>): boolean {
  let skin = 0, total = 0;
  for (let v = y + 0.1 * unit; v < y + 0.65 * unit; v++) for (let u = x - 0.35 * unit; u < x + 0.35 * unit; u++) {
    const px = Math.round(u), py = Math.round(v), i = py * width + px;
    if (px < 0 || py < 0 || px >= width || py >= height || !mask[i]) continue;
    total++;
    if (labels[i] === SKIN) skin++;
  }
  return total > 40 && skin > 0.7 * total;
}

export interface Box { left: number; right: number; top: number; bottom: number }
/** The hair without its single longest spikes. */
export function hairBox(mask: ArrayLike<number>, w: number, h: number, is = (v: number) => !!v): Box | null {
  const rows: { y: number; a: number; b: number; n: number }[] = [];
  for (let y = 0; y < h; y++) {
    let a = w, b = -1, n = 0;
    for (let x = 0; x < w; x++) if (is(mask[y * w + x]!)) {
      a = Math.min(a, x);
      b = x;
      n++;
    }
    if (n) rows.push({ y, a, b, n });
  }
  if (rows.length < 4) return null;
  const widest = [...rows].sort((p, q) => q.b - q.a - (p.b - p.a)).slice(0, Math.max(2, Math.round(rows.length * 0.12)));
  const middle = (v: number[]) => v.sort((p, q) => p - q)[v.length >> 1]!;
  const left = middle(widest.map((r) => r.a)), right = middle(widest.map((r) => r.b));
  const solid = rows.filter((r) => r.n > (right - left) * 0.15);
  return solid.length ? { left, right, top: solid[0]!.y, bottom: solid.at(-1)!.y } : null;
}

/** Labels hair, shaved hair, skin and collar by color. Thin ink lines go to whatever surrounds them. */
export function labelHead(lab: Float32Array, mask: Uint8Array, w: number, h: number, { hair, shade, skin, collar }: HeadColors, end = h, dark: Lab | null = null): Labels {
  const out: Labels = new Uint8Array(w * h);
  // Shaded skin and shaded hair can be close. Their lit colors are not, so both are listed.
  const darker = (c: Lab, by: number): Lab => [c[0] - by, c[1] * 1.05, c[2] * 1.05];
  const list: [number, Lab][] = [[HAIR, hair], [HAIR, shade ?? darker(hair, 18)], [SKIN, skin], [SKIN, darker(skin, 16)]];
  if (collar) list.push([COLLAR, collar], [COLLAR, darker(collar, 16)]);
  const lit = Math.min(shade?.[0] ?? hair[0] - 18, skin[0]);
  // Shaved hair is only told apart when the hair above is clearly lighter.
  const limit = dark ? (dark[0] + lit) / 2 : lit - 12;
  for (let y = 0; y < Math.min(h, end); y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!mask[i]) continue;
    const c = labAt(lab, i);
    if (c[0] < limit && chroma(c) < Math.max(14, dark ? chroma(dark) + 8 : 0)) out[i] = UNDERCUT;
    else out[i] = list.reduce((b, [k, d]) => { const e = distance(c, d, 0.5); return e < b[1] ? [k, e] as [number, number] : b; }, [OTHER, 34] as [number, number])[0];
  }
  // Majority vote. Lines are narrower than half of the window.
  const from = out.slice(), r = Math.max(2, Math.round(w / 180));
  for (let y = r; y < Math.min(h, end) - r; y++) for (let x = r; x < w - r; x++) {
    const i = y * w + x;
    if (from[i] !== UNDERCUT && from[i] !== OTHER) continue;
    if (!mask[i]) continue;
    const votes = [0, 0, 0, 0, 0];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (mask[i + dy * w + dx]) votes[from[i + dy * w + dx]!]!++;
    out[i] = votes.indexOf(Math.max(...votes));
  }
  return out;
}

/** Lowest hair and lowest shaved hair above the neck, as the median of the middle columns. */
export function napeLines(labels: Labels, w: number, h: number, face: FaceFrame) {
  const hair: number[] = [], nape: number[] = [];
  for (let x = Math.round(face.x - 0.42 * face.unit); x <= face.x + 0.42 * face.unit; x++) {
    let a = -1, b = -1;
    for (let y = 0; y < Math.min(h, face.y + 1.8 * face.unit); y++) {
      const v = x < 0 || x >= w ? OTHER : labels[y * w + x];
      if (v === HAIR) a = y;
      if (v === UNDERCUT) b = y;
      // The neck starts here. A collar in the color of the hair does not count.
      if (Math.max(a, b) >= 0 && y - Math.max(a, b) > 0.15 * face.unit) break;
    }
    if (a >= 0) hair.push(a);
    if (b > a) nape.push(b);
  }
  const line = (v: number[]) => (v.length > 0.5 * 0.84 * face.unit ? (v.sort((p, q) => p - q)[v.length >> 1]! - face.y) / face.unit : null);
  return { hairline: line(hair), nape: line(nape) };
}

/** `scale` turns the hair box of this picture into a head frame. */
export function readBack(image: Pixels, evidence: Evidence, colors: HeadColors, scale: (hair: Box, soles: number) => { x: number; y: number; unit: number }): BackReading | null {
  const { width: w, height: h } = image, lab = toLab(image);
  const { mask, core } = findForeground(image, lab, evidence.person);
  let top = h, soles = 0;
  for (let i = 0; i < w * h; i++) if (mask[i]) {
    top = Math.min(top, (i / w) | 0);
    soles = (i / w) | 0;
  }
  // The hair hangs from the top of the figure. Clothes further down may share its color.
  const near = Uint8Array.from({ length: w * h }, (_, i) => +(mask[i]! && Math.min(distance(labAt(lab, i), colors.hair, 0.5), colors.shade ? distance(labAt(lab, i), colors.shade, 0.5) : 99) < 20));
  const queue: number[] = [], hair = new Uint8Array(w * h);
  for (let i = 0; i < w * Math.min(h, Math.ceil(top + 0.06 * (soles - top))); i++) if (near[i]) {
    queue.push(i);
    hair[i] = 1;
  }
  const steps = [1, 2, 3].flatMap((d) => [d, -d, d * w, -d * w]);
  while (queue.length) {
    const i = queue.pop()!;
    for (const step of steps) {
      const j = i + step;
      if (j >= 0 && j < w * h && near[j] && !hair[j]) {
        hair[j] = 1;
        queue.push(j);
      }
    }
  }
  const box = hairBox(hair, w, h);
  if (!box || box.right - box.left < 24) return null;
  const at = scale(box, soles);
  const face: FaceFrame = { method: 'face landmarks', ...at, roll: 0, turn: 0, eyes: [], width: 1.4 * at.unit, confidence: 0.6 };
  // Down to the shoulders. Dark clothes are not shaved hair.
  const end = Math.min(h, Math.round(face.y + 1.5 * face.unit));
  let labels = labelHead(lab, mask, w, h, colors, end);
  const inHead = (i: number) => Math.abs((i % w) - face.x) < face.unit && (i / w | 0) > face.y - 0.6 * face.unit && ((i / w) | 0) < face.y + 1.2 * face.unit;
  const shaved: Lab[] = [];
  let area = 0;
  for (let i = 0; i < w * end; i++) if (inHead(i)) {
    if (labels[i]) area++;
    if (labels[i] === UNDERCUT && core[i]) shaved.push(labAt(lab, i));
  }
  // Drawn shadows and lines cover less than this.
  const isCloth = (c: Lab) => !!colors.cloth?.some((d) => distance(c, d, 0.6) < 7);
  let undercut = colors.hair[0] > 38 && shaved.length > 0.07 * area ? palette(shaved, 3, 10)[0]?.color ?? typicalColor(shaved) : null;
  // A dark collar reaches up to light hair just like a shaved neck does.
  if (undercut && isCloth(undercut)) {
    undercut = null;
    for (let i = 0; i < labels.length; i++) if (labels[i] === UNDERCUT && isCloth(labAt(lab, i))) labels[i] = colors.collar ? COLLAR : OTHER;
  }
  if (undercut) labels = labelHead(lab, mask, w, h, colors, end, undercut);
  else for (let i = 0; i < labels.length; i++) if (labels[i] === UNDERCUT) labels[i] = HAIR;
  // Folds of a red collar can look like pink hair. Real hair hangs together with the top.
  for (let i = 0; i < labels.length; i++) if (labels[i] === HAIR && !hair[i] && ((i / w) | 0) > face.y + 0.9 * face.unit) labels[i] = colors.collar ? COLLAR : OTHER;
  return { width: w, height: h, lab, mask, face, labels, undercut, ...napeLines(labels, w, h, face) };
}

/** A lowered hood or deep folded collar: cloth in the collar color that hangs in a curve below the neck. */
export interface Hood { color: Lab; /** Neck to the lowest fold, and how much lower the middle is than the sides, in eye heights. */ depth: number; hang: number; width: number }
export function readHood({ width: w, height: h, lab, mask, labels, face }: BackReading, soles: number, jacket: Lab, known: Lab | null, folds: Lab | null = null): Hood | null {
  const unit = soles - face.y, x0 = Math.round(face.x - 0.13 * unit), x1 = Math.round(face.x + 0.13 * unit);
  const from = Math.round(face.y + 0.6 * face.unit), to = Math.min(h, Math.round(face.y + 0.3 * unit));
  let color = known;
  if (!color) {
    const cloth: Lab[] = [];
    for (let y = Math.round(face.y + 1.05 * face.unit); y < face.y + 2 * face.unit && y < h; y++) for (let x = Math.round(face.x - 0.4 * face.unit); x < face.x + 0.4 * face.unit; x++) if (mask[y * w + x]) cloth.push(labAt(lab, y * w + x));
    color = palette(cloth, 4, 16, 0.4).find((s) => s.share > 0.3 && distance(s.color, jacket, 0.6) > 16 && !(folds && distance(s.color, folds, 0.6) < 14))?.color ?? null;
  }
  if (!color || distance(color, jacket, 0.5) < 16) return null;
  // The ends of a bob lie on the shoulders like a hood. Only their color gives them away.
  const strands: Lab[] = [];
  for (let i = 0; i < labels.length; i += 3) if (labels[i] === HAIR) strands.push(labAt(lab, i));
  if (strands.length > face.unit && distance(color, typicalColor(strands), 0.15) < 11) return null;
  const columns: { x: number; top: number; low: number }[] = [];
  for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) {
    let top = -1, low = -1, count = 0;
    for (let y = from; y < to; y++) {
      const c = labAt(lab, y * w + x);
      // Folds are darker but keep the hue.
      if (!mask[y * w + x] || Math.min(distance(c, color, 0.35), distance(c, [color[0] - 15, color[1] * 0.8, color[2] * 0.8], 0.5)) > 20) continue;
      if (top < 0) top = y;
      low = y;
      count++;
    }
    if (count > 0.6 * (low - top) && count > 0.012 * unit) columns.push({ x, top, low });
  }
  if (columns.length < 0.06 * unit) return null;
  const middle = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1]!;
  const inner = columns.filter((c) => Math.abs(c.x - face.x) < 0.02 * unit), edge = Math.max(3, columns.length * 0.1);
  if (!inner.length) return null;
  const low = middle(inner.map((c) => c.low)), sides = middle([...columns.slice(0, edge), ...columns.slice(-edge)].map((c) => c.low));
  return { color, depth: (low - middle(inner.map((c) => c.top))) / unit, hang: (low - sides) / unit, width: columns.length / unit };
}
