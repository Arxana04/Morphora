// Small drawn features: brows, mouth line, marks under the eyes and shaved sides.
import { chroma, distance, labAt, palette, typicalColor, type Lab } from './color';
import { couldBeSkin, fromHead, toHead, type FaceFrame, type Point } from './regions';

export const strokeNames = ['browAngle', 'browThickness', 'mouthCurve'] as const;
/** Raw measurements. Positive angle: outer ends higher. Positive curve: corners higher. */
export type Strokes = Record<(typeof strokeNames)[number], number | null>;
export interface FaceDetails {
  strokes: Strokes;
  browColor: Lab | null;
  /** Only reported when both sides show it. A single stroke is usually a shadow. */
  underEye: { side: 'both'; color: Lab } | null;
}

const BROWS = [[70, 63, 105, 66, 107, 46, 53, 52, 65, 55], [300, 293, 334, 296, 336, 276, 283, 282, 295, 285]];
const LIDS = [[33, 160, 159, 158, 133], [263, 387, 386, 385, 362]];
const LOWER = [[33, 144, 145, 153, 133], [263, 373, 374, 380, 362]];
const average = (v: number[]) => v.reduce((s, x) => s + x, 0) / Math.max(1, v.length);

export function measureDetails(lab: Float32Array, w: number, h: number, face: FaceFrame, landmarks: Point[], skin: Lab, hair: Uint8Array): FaceDetails {
  const at = (u: number, v: number) => {
    const p = fromHead(face, u, v);
    const x = Math.round(p.x), y = Math.round(p.y);
    return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x;
  };
  const head = (k: number) => toHead(face, landmarks[k]!.x, landmarks[k]!.y);
  const dark = (i: number) => i >= 0 && !hair[i] && labAt(lab, i)[0] < skin[0] - 30;
  const step = Math.max(0.008, 0.8 / face.unit);

  // Brows: one dark run per column, the one nearest the detected brow.
  const angles: number[] = [], widths: number[] = [], pigment: Lab[] = [];
  BROWS.forEach((ids, side) => {
    const points = ids.map(head), lids = LIDS[side]!.map(head), sign = side ? 1 : -1;
    const from = Math.min(...points.map((p) => p[0])) - 0.04, to = Math.max(...points.map((p) => p[0])) + 0.04;
    const run: { u: number; v: number; size: number }[] = [];
    let columns = 0;
    for (let u = from; u <= to; u += step) {
      columns++;
      const guide = average([...points].sort((a, b) => Math.abs(a[0] - u) - Math.abs(b[0] - u)).slice(0, 3).map((p) => p[1]));
      const lid = Math.min(...[...lids].sort((a, b) => Math.abs(a[0] - u) - Math.abs(b[0] - u)).slice(0, 2).map((p) => p[1]));
      let best: { v: number; size: number; cells: number[] } | null = null, cells: number[] = [], top = 0;
      for (let v = guide - 0.2; v < lid - 0.05; v += step) {
        const i = at(u, v);
        if (dark(i)) {
          if (!cells.length) top = v;
          cells.push(i);
          continue;
        }
        if (cells.length) {
          const middle = (top + v) / 2;
          if (v - top < 0.2 && (!best || Math.abs(middle - guide) < Math.abs(best.v - guide))) best = { v: middle, size: v - top, cells };
          cells = [];
        }
      }
      if (best) {
        run.push({ u: u * sign, v: best.v, size: best.size });
        pigment.push(...best.cells.map((i) => labAt(lab, i)));
      }
    }
    if (run.length < 6 || run.length < columns * 0.5) return;
    const mu = average(run.map((r) => r.u)), mv = average(run.map((r) => r.v));
    const slope = run.reduce((s, r) => s + (r.u - mu) * (r.v - mv), 0) / run.reduce((s, r) => s + (r.u - mu) ** 2, 1e-9);
    angles.push(-Math.atan(slope));
    widths.push(average(run.map((r) => r.size)));
  });

  // Mouth: the darkest line between the corners.
  const [l, r] = [head(61), head(291)], span = r[0] - l[0];
  const line: [number, number][] = [];
  for (let t = 0.08; t <= 0.92; t += 0.04) {
    const u = l[0] + t * span, middle = (l[1] + r[1]) / 2;
    let v0 = 0, least = skin[0] - 14;
    for (let v = middle - 0.12; v < middle + 0.12; v += step) {
      const i = at(u, v);
      if (i < 0) continue;
      const L = labAt(lab, i)[0];
      // The mouth is the first ink line from above. Further down follows the shadow of the lower lip.
      if (least < skin[0] - 45 && L > skin[0] - 20) break;
      if (L < least) [v0, least] = [v, L];
    }
    if (least < skin[0] - 14) line.push([t, v0]);
  }
  const ends = line.filter(([t]) => t < 0.25 || t > 0.75).map((p) => p[1]), centre = line.filter(([t]) => t > 0.38 && t < 0.62).map((p) => p[1]);
  const mouthCurve = line.length > 14 && ends.length > 4 && span > 0.1 ? (average(centre) - average(ends)) / span : null;

  // Marks: dark strokes on skin below the lower lid, not touching it.
  const marks = LOWER.map((ids, side) => {
    const points = ids.map(head), sign = side ? 1 : -1;
    const from = Math.min(...points.map((p) => p[0])) - 0.12, to = Math.max(...points.map((p) => p[0])) + 0.12;
    const found: Lab[] = [];
    for (let u = from; u <= to; u += step) {
      const inside = [...points].sort((a, b) => Math.abs(a[0] - u) - Math.abs(b[0] - u));
      const lid = Math.max(inside[0]![1], inside[1]![1]);
      let clear = false;
      for (let v = lid + 0.02; v < lid + 0.24; v += step) {
        const i = at(u, v);
        if (i < 0 || hair[i] || Math.abs(u) > 0.66 || u * sign < 0.08) continue;
        const c = labAt(lab, i);
        if (couldBeSkin(c) && distance(c, skin, 0.5) < 12) clear = true;
        else if (clear && c[0] < skin[0] - 24) found.push(c);
      }
    }
    return found.length * step * step > 0.0016 && found.length * step * step < 0.04 ? found : [];
  });
  const inks = marks.every((m) => m.length) ? marks.flat() : [];
  return {
    strokes: { browAngle: angles.length ? average(angles) : null, browThickness: widths.length ? average(widths) : null, mouthCurve },
    browColor: angles.length ? typicalColor(pigment, 0.1, 0.6) : null,
    underEye: inks.length ? { side: 'both', color: typicalColor(inks, 0.1, 0.6) } : null,
  };
}

/** Hair above the ears that is much darker than the rest: shaved sides or an undercut. */
export function measureUndercut(lab: Float32Array, core: Uint8Array, w: number, h: number, face: FaceFrame, skin: Lab, base: Lab): Lab | null {
  if (base[0] < 38) return null;
  // Lines get thicker with the picture.
  const r = Math.max(2, Math.round(face.unit * 0.055));
  const sides = [-1, 1].map((sign) => {
    const colors: Lab[] = [];
    let total = 0;
    for (let v = -0.35; v < 0.3; v += 0.012) for (let u = 0.6; u < 1.05; u += 0.012) {
      const p = fromHead(face, sign * u, v);
      const x = Math.round(p.x), y = Math.round(p.y);
      if (x < r || y < r || x >= w - r || y >= h - r || !core[y * w + x]) continue;
      total++;
      const c = labAt(lab, y * w + x);
      if (c[0] > Math.min(base[0], skin[0]) - 25 || c[0] > 40 || chroma(c) > 14) continue;
      // Ink lines are thin. Solid patches have dark neighbors on both sides.
      const solid = [r, -r, r * w, -r * w].filter((d) => (lab[(y * w + x + d) * 3] ?? 100) < 40).length;
      if (solid >= 3) colors.push(c);
    }
    return { colors, share: total ? colors.length / total : 0 };
  });
  const both = sides.flatMap((s) => s.colors);
  if (both.length < 24 || Math.max(...sides.map((s) => s.share)) < 0.05) return null;
  return palette(both, 3, 10)[0]?.color ?? null;
}
