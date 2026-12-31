// What sets one drawn face apart from another: a shut eye, a scar across it, a pinpoint pupil,
// slanted brow lines and earrings. Every reading needs clear evidence, else it stays out.
import { chroma, distance, hue, labAt, labToHex, typicalColor, type Lab } from './color';
import { fromHead, toHead, type FaceFrame, type Point } from './regions';

type Side = 'left' | 'right';
export interface FaceMarks {
  /** Only when the other eye is clearly open. */
  closed: Side | null;
  scar: { side: Side; color: string } | null;
  /** Width of a dark, colorless pupil over the width of the eye. Null when the iris has a color. */
  pupil: number | null;
  /** Slope of the brow line towards the nose in radians. Positive: inner end low. */
  frown: number | null;
  earrings: { side: Side | 'both'; color: string; count: number; style: 'drop' | 'stud' } | null;
  /** Bare neck over the width of the face. Hair or a collar beside it makes it a lower limit. */
  neck: number | null;
  /** How far hair runs down in front of the ears, 0 to 1 at the earlobe. */
  sideburns: number;
}

/**
 * Arched brows end lower at the nose than at their top, on every face. This much is read from the neutral brows of our
 * own characters, so only more than that is a frown.
 */
export const NEUTRAL_BROW = 0.33;
/** How stern the brow lines are, from 0 to 1. */
export const sternness = (frown: number | null | undefined): number => (frown ? Math.min(1, Math.max(0, (frown - NEUTRAL_BROW) / 0.12)) : 0);

const RINGS = [[33, 160, 159, 158, 133, 153, 145, 144], [263, 387, 386, 385, 362, 380, 374, 373]];
/** The picture's left is the character's right. */
const SIDES: readonly Side[] = ['right', 'left'];
const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / Math.max(1, v.length);

export function readFaceMarks(lab: Float32Array, w: number, h: number, face: FaceFrame, landmarks: Point[], skin: Lab, hair: Uint8Array, inside: (x: number, y: number) => boolean): FaceMarks {
  const at = (u: number, v: number) => {
    const p = fromHead(face, u, v), x = Math.round(p.x), y = Math.round(p.y);
    return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x;
  };
  const step = Math.max(0.006, 0.9 / face.unit);
  const eyes = RINGS.map((ring) => {
    const p = ring.map((k) => toHead(face, landmarks[k]!.x, landmarks[k]!.y));
    const u = mean(p.map((q) => q[0])), v = mean(p.map((q) => q[1])), wide = Math.abs(p[0]![0] - p[4]![0]) / 2;
    let white = 0, total = 0, brown = 0;
    const colored: Lab[] = [];
    const runs: number[] = [];
    for (let dv = -0.45 * wide; dv <= 0.45 * wide; dv += step) {
      let run = 0, most = 0, pale = 0;
      for (let du = -wide; du <= wide; du += step) {
        const i = at(u + du, v + dv);
        if (i < 0) continue;
        const c = labAt(lab, i);
        total++;
        if (c[0] > 74 && chroma(c) < 12) { white++; pale++; }
        if (c[0] > 14 && chroma(c) > 20 && Math.abs(hue(c) - hue(skin)) > 24) colored.push(c);
        // A brown iris has the hue of skin, but it is deeper.
        else if (c[0] > 14 && chroma(c) > 16 && c[0] < skin[0] - 22) brown++;
        run = c[0] < 26 && chroma(c) < 16 ? run + step : 0;
        most = Math.max(most, run);
      }
      // Rows through the white of the eye show the pupil. Rows on a lid are dark all along.
      if (pale * step > 0.5 * wide && most > 0.05 * wide) runs.push(most / (2 * wide));
    }
    return { u, v, wide, white: white / Math.max(1, total), colored: (colored.length + (brown > 0.12 * total ? brown : 0)) / Math.max(1, total), pupil: runs.length > 2 ? runs.sort((a, b) => a - b)[Math.floor(runs.length * 0.8)]! : null };
  });
  const shut = eyes.findIndex((e, k) => e.white < 0.03 && eyes[1 - k]!.white > 0.14);
  const open = eyes.filter((_, k) => k !== shut);
  const pupils = open.map((e) => e.pupil).filter((p) => p !== null);

  // A scar is one thin line that runs from the forehead over the eye to the cheek, on one side only.
  const scars = eyes.map(({ u, v }) => {
    let best = 0, cells: number[] = [];
    for (let shift = -0.13; shift <= 0.13; shift += 0.01) for (let slope = -0.24; slope <= 0.24; slope += 0.04) {
      const hits: number[] = [];
      let rows = 0;
      for (let dv = -0.42; dv <= 0.3; dv += 0.012) {
        if (Math.abs(dv) < 0.05) continue;
        rows++;
        const x = u + shift + slope * dv;
        const middle = [-0.012, -0.006, 0, 0.006, 0.012].map((d) => at(x + d, v + dv)).filter((i) => i >= 0 && !hair[i]);
        const beside = [at(x - 0.05, v + dv), at(x + 0.05, v + dv)];
        if (!middle.length || beside.some((i) => i < 0)) continue;
        const i = middle.reduce((a, b) => (lab[a * 3]! < lab[b * 3]! ? a : b));
        if (beside.every((j) => lab[j * 3]! > lab[i * 3]! + 9 && distance(labAt(lab, j), skin, 0.4) < 16)) hits.push(i);
      }
      if (rows && hits.length / rows > best) [best, cells] = [hits.length / rows, hits];
    }
    return { best, cells };
  });
  const cut = scars.findIndex((s, k) => s.best > 0.6 && scars[1 - k]!.best < s.best - 0.2);
  const tinted = cut < 0 ? [] : scars[cut]!.cells.map((i) => labAt(lab, i)).filter((c) => chroma(c) > 12);

  // Brows drawn as one line: follow it column by column from its highest point to the nose.
  const slopes = eyes.map(({ u, v, wide }, k) => {
    const out = k ? 1 : -1;
    let longest: [number, number][] = [];
    for (let v0 = v - 0.5; v0 < v - 0.06; v0 += step * 2) {
      const line: [number, number][] = [];
      let y = v0, lost = 0;
      for (let du = 0.4 * wide; du > -1.9 * wide && lost < 4; du -= step) {
        const x = u + out * du;
        if (x * out < 0.04) break;
        let found = NaN;
        const reach = line.length ? 0.03 : step * 2;
        for (let d = 0; d <= reach && Number.isNaN(found); d += step) for (const y1 of [y + d, y - d]) {
          const i = at(x, y1);
          if (i >= 0 && !hair[i] && lab[i * 3]! < skin[0] - 38) { found = y1; break; }
        }
        if (Number.isNaN(found)) { lost++; continue; }
        lost = 0;
        // The middle of the stroke, so the trace does not climb along its edge.
        let a = found, b = found;
        const ink = (q: number) => { const i = at(x, q); return i >= 0 && lab[i * 3]! < skin[0] - 38; };
        while (found - a < 0.06 && ink(a - step)) a -= step;
        while (b - found < 0.06 && ink(b + step)) b += step;
        y = (a + b) / 2;
        line.push([x * out, y]);
      }
      if (line.length > longest.length) longest = line;
    }
    if (longest.length * step < 0.22) return null;
    const high = longest.reduce((a, b) => (b[1] < a[1] ? b : a)), end = longest.at(-1)!;
    return high[0] - end[0] > 0.15 ? Math.atan2(end[1] - high[1], high[0] - end[0]) : 0;
  });
  const both = slopes.filter((s) => s !== null);

  // Gold hangs beside the jaw, below the ears.
  const rings = [-1, 1].map((sign) => {
    const gold: Lab[] = [], counts: number[] = [];
    let top = Infinity, low = -Infinity;
    for (let v = 0.12; v < 1; v += step) {
      let n = 0, on = 0, off = 9;
      for (let u = 0.55; u < 1.15; u += step) {
        const i = at(sign * u, v);
        if (i < 0 || hair[i] || !inside(i % w, (i / w) | 0)) { off++; on = 0; continue; }
        const c = labAt(lab, i), angle = hue(c);
        if (chroma(c) > 34 && angle > 70 && angle < 104 && hue(skin) < angle - 8) {
          gold.push(c);
          on++;
          if (off * step > 0.012 && on === 1) n++;
          off = 0;
          top = Math.min(top, v);
          low = Math.max(low, v);
        } else { off++; on = 0; }
      }
      if (n) counts.push(n);
    }
    const area = gold.length * step * step;
    return { gold, area, count: counts.sort((a, b) => a - b)[Math.floor(counts.length * 0.75)] ?? 1, tall: low - top };
  });
  // The neck beside and below the chin. Shade on it is still skin, and the line of the jaw lies across it.
  const edges = [234, 454].map((k) => Math.abs(toHead(face, landmarks[k]!.x, landmarks[k]!.y)[0])), across = edges[0]! + edges[1]!;
  const halves = [-1, 1].map((sign) => {
    const found: number[] = [];
    for (let v = 0.78; v < 1; v += step * 2) {
      let far = 0;
      for (let u = 0, ink = 0; u < 1.4 && ink < 0.4; u += step) {
        const i = at(sign * u, v);
        if (i < 0 || hair[i] || !inside(i % w, (i / w) | 0)) break;
        const c = labAt(lab, i);
        if (chroma(c) > 14 && Math.abs(hue(c) - hue(skin)) < 22) { far = u; ink = 0; } else ink += step;
      }
      found.push(far);
    }
    // Close-ups are often cut round below the chin, so the wider rows count.
    return found.sort((a, b) => a - b)[Math.floor(found.length * 0.8)] ?? 0;
  });
  const neck = Math.min(halves[0]!, halves[1]!) > 0.1 ? (halves[0]! + halves[1]!) / across : null;

  // Sideburns: hair in a narrow strip along the edge of the face, unbroken from the eyes down.
  const strands: Lab[] = [];
  for (let i = 0; i < hair.length; i += 37) if (hair[i]) strands.push(labAt(lab, i));
  const strand = strands.length > 30 ? typicalColor(strands, 0.4, 0.9) : null;
  const burns = strand && distance(strand, skin) > 25 ? [-1, 1].map((sign, k) => {
    let low = 0, miss = 0;
    for (let v = 0; v < 0.7 && miss < 0.06; v += step) {
      let n = 0;
      for (let u = edges[k]! - 0.16; u < edges[k]! + 0.12; u += step) {
        const i = at(sign * u, v);
        if (i >= 0 && inside(i % w, (i / w) | 0) && distance(labAt(lab, i), strand, 0.4) < 16) n++;
      }
      if (n * step > 0.015) { low = v; miss = 0; } else miss += step;
    }
    return low;
  }) : [0, 0];
  const worn = rings.map((r) => r.area > 0.004 && r.area < 0.12);
  const shown = rings.filter((_, k) => worn[k]);
  return {
    closed: shut < 0 ? null : SIDES[shut]!,
    scar: tinted.length > 8 ? { side: SIDES[cut]!, color: labToHex(typicalColor(tinted, 0.1, 0.7)) } : null,
    pupil: pupils.length && open.every((e) => e.white > 0.14 && e.colored < 0.06) ? mean(pupils) : null,
    frown: both.length ? mean(both) : null,
    earrings: shown.length ? {
      side: worn[0] && worn[1] ? 'both' : SIDES[worn[0] ? 0 : 1]!, color: labToHex(typicalColor(shown.flatMap((r) => r.gold), 0.3, 0.9)),
      count: Math.min(3, Math.max(1, ...shown.map((r) => r.count))), style: Math.max(...shown.map((r) => r.tall)) > 0.12 ? 'drop' : 'stud',
    } : null,
    neck,
    sideburns: Math.min(1, Math.max(0, (Math.min(...burns) - 0.08) / 0.42)),
  };
}
