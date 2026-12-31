// The outline of a drawn face from its pixels: cheeks, jaw and chin end at a dark line or at
// another color. The detector's own oval keeps the proportions of a person and may take in the ears.
import { distance, rgbToLab, type Lab, type Pixels } from '../color';
import { frameFromLandmarks, fromHead, type FaceFrame, type Point } from '../regions';

/** Heights of the profile between the eyes and the chin. */
const LEVELS = [0.56, 0.64, 0.72, 0.8, 0.86, 0.92, 0.96];
export interface JawProfile {
  /** Between the eyes, but in the middle of the cheeks. `unit` is the width of the face below the eyes. */
  frame: FaceFrame;
  /** Eyes to chin, in face widths. */
  chin: number;
  /** Width at each level, in face widths. Null where no edge was found. */
  widths: (number | null)[];
}
/** Whether the face ends between a pixel and the one before it. Outside the picture it always does. */
type Edge = (at: number, before: number) => boolean;

/** Edges of a picture. Drawn shadows on skin are darker too, but lines and cloth much more so. */
export function inkEdge({ data }: Pixels, skin: Lab): Edge {
  return (i) => {
    const c = rgbToLab(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
    return c[0] < skin[0] - 30 || distance(c, skin, 0.4) > 24;
  };
}
/** What a chin without a line of its own can be told by. */
export interface ChinHints {
  /** The shadow of the chin on the neck: still skin, but a step darker. */
  shade: Edge;
  /** Whether a line, or skin again, follows an edge. Otherwise it may just be the collar in front of the neck. */
  line(at: number, below: number[]): boolean;
}
export function chinHints({ data }: Pixels, skin: Lab): ChinHints {
  const color = (i: number) => rgbToLab(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
  return {
    shade(at, before) {
      const c = color(at), b = color(before);
      return c[0] < b[0] - 5 && c[0] > skin[0] - 34 && distance(b, skin, 0.4) < 14;
    },
    line(at, below) {
      const after = below.map(color), last = after.at(-1)!;
      return after.some((c) => distance(c, skin, 0.4) < 16) || Math.min(color(at)[0], ...after.map((c) => c[0])) < last[0] - 8;
    },
  };
}
/** Edges of the character, from its depth in millimetres. The chin has no line of its own in front of the neck. */
export const depthEdge = (depth: Uint8Array): Edge => (at, before) => !depth[at] || depth[before]! - depth[at]! > 9;

export function readJaw({ width, height }: { width: number; height: number }, points: Point[], ends: Edge, hints?: ChinHints): JawProfile | null {
  const rough = frameFromLandmarks(points);
  const pixel = (u: number, v: number) => {
    const p = fromHead(rough, u, v), x = Math.round(p.x), y = Math.round(p.y);
    return x < 0 || y < 0 || x >= width || y >= height ? -1 : y * width + x;
  };
  const back = 2 / rough.unit;
  /** `du` and `dv` say which way the scan goes. */
  const edge = (u: number, v: number, du: number, dv: number) => {
    const at = pixel(u, v), before = pixel(u - du * back, v - dv * back);
    return at < 0 || before < 0 || ends(at, before);
  };
  const step = 0.5 / rough.unit, median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1]!;
  /** First edge from the middle outwards. */
  const out = (v: number, side: 1 | -1, from: number, to: number) => {
    for (let u = from; u < to; u += step) if (edge(side * u, v, side, 0)) return u;
    return null;
  };
  const drops = [-0.05, -0.025, 0, 0.025, 0.05].flatMap((u) => {
    for (let v = 0.82; v < 1.3; v += step) if (edge(u, v, 0, 1)) return [v];
    return [];
  });
  if (drops.length < 3) return null;
  let chin = median(drops);
  if (hints) {
    const { shade, line } = hints;
    // Without a line the scan runs down the neck to the collar. A shadow that starts at the same height all along ends the face earlier.
    const shades = [-0.08, -0.04, 0, 0.04, 0.08].flatMap((u) => {
      for (let v = 0.86; v < chin - 0.03; v += step) {
        const before = pixel(u, v - back), at = pixel(u, v), below = pixel(u, v + 2 * back);
        if (before >= 0 && at >= 0 && below >= 0 && shade(at, before) && shade(below, before)) return [v];
      }
      return [];
    });
    if (shades.length > 3 && Math.max(...shades) - Math.min(...shades) < 0.06) chin = median(shades);
    else if ([-0.05, 0, 0.05].filter((u) => {
      const at = pixel(u, chin), below = [1, 2, 3, 4, 6].map((k) => pixel(u, chin + (k * 0.02))).filter((i) => i >= 0);
      return at >= 0 && below.length > 2 && line(at, below);
    }).length < 2) return null;
  }
  const left: number[] = [], right: number[] = [];
  for (let v = 0.42; v <= 0.54; v += 0.02) {
    const l = out(v * chin, -1, 0.42, 1.1), r = out(v * chin, 1, 0.42, 1.1);
    if (l && r) {
      left.push(l);
      right.push(r);
    }
  }
  if (left.length < 4) return null;
  const l = median(left), r = median(right), across = l + r;
  // Far from what the detector says, one of the two saw something else.
  if (across * rough.unit < 0.68 * rough.width || across * rough.unit > 1.25 * rough.width) return null;
  let last = Infinity;
  const widths = LEVELS.map((level) => {
    // The mouth lies between, so the scan starts beside it.
    const from = level < 0.84 ? 0.3 : 0.04, a = out(level * chin, -1, from, 1.1), b = out(level * chin, 1, from, 1.1);
    const width = a && b && a + b < 1.15 * across ? (a + b) / across : null;
    if (width === null || level < 0.7) return width;
    // A jaw narrows all the way down. As wide as higher up, this is the neck or a collar.
    if (width > last - 0.03) return null;
    return (last = width);
  });
  return { frame: { ...rough, ...fromHead(rough, (r - l) / 2, 0), unit: across * rough.unit, width: across * rough.unit }, chin: chin / across, widths };
}

/** Mean distance of the outlines, in face widths. Null when too little was seen on either side. */
export function jawDifference(goal: JawProfile, got: JawProfile): number | null {
  const pairs = goal.widths.flatMap((w, i) => (w !== null && got.widths[i] !== null ? [Math.abs(w - got.widths[i]!) / 2] : []));
  return pairs.length < 4 ? null : pairs.reduce((s, d) => s + d, 0) / pairs.length + Math.abs(goal.chin - got.chin) * 0.7;
}
