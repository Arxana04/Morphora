// Pictures with arms held straight out, as modelling programs show them. Turning such an arm down about the line of sight
// changes nothing else in a picture from the front or back, so the arms are lowered there first and everything after that
// reads the pictures as usual.
import { couldBeSkin } from '../photo/regions';
import { distance, labAt, toLab, typicalColor, type Lab } from '../photo/color';
import { grow, parts, spread, type Art, type Mask } from '../puppet/picture/pixels';
import { sampleArt } from './sharpen';

/** An arm held out to one side. Lengths in pixels. */
export interface OutArm { side: 1 | -1; /** Where it leaves the body, on its middle line. */ x: number; y: number; /** Rise of the middle line per pixel outwards; down is positive. */ slope: number; half: number; long: number }
export interface OutArms { left: OutArm; right: OutArm; /** Rows of the head and the soles. */ top: number; bottom: number; width: number }

/** How far below level a lowered arm points. */
const DOWN = (60 * Math.PI) / 180;
const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1] ?? 0;

/** The piece of a column nearest to `near`. */
function piece(mask: Mask, w: number, h: number, x: number, near: number): [number, number] | null {
  let best: [number, number] | null = null, least = Infinity;
  for (let y = 0, a = -1; y <= h; y++) { const on = y < h && !!mask[y * w + x]; if (on && a < 0) a = y; if (!on && a >= 0) { const d = near < a ? a - near : near >= y ? near - y + 1 : 0; if (d < least) { least = d; best = [a, y]; } a = -1; } }
  return best;
}

/** Null unless both arms are held out, about level and about equally long. */
export function outArms(mask: Mask, w: number, h: number): OutArms | null {
  let x0 = w, x1 = -1, top = h, bottom = -1;
  for (let i = 0; i < mask.length; i++) if (mask[i]) { const x = i % w, y = Math.floor(i / w); x0 = Math.min(x0, x); x1 = Math.max(x1, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
  const tall = bottom - top + 1, width = x1 - x0 + 1; if (tall < 60 || width < 0.6 * tall) return null;
  const find = (side: 1 | -1): OutArm | null => {
    const tip = side > 0 ? x1 : x0, columns: { x: number; c: number; t: number }[] = []; let near = -1;
    for (let d = 0; d < width / 2; d++) {
      const x = tip - side * d; let p: [number, number] | null;
      if (near < 0) { p = null; for (let y = top; y <= bottom && !p; y++) if (mask[y * w + x]) p = piece(mask, w, h, x, y); } else p = piece(mask, w, h, x, near);
      if (!p) return null;
      near = (p[0] + p[1]) / 2; columns.push({ x, c: near, t: p[1] - p[0] });
    }
    // The sleeve gives the usual thickness. Where the piece becomes much taller, the body begins.
    const usual = median(columns.slice(Math.round(0.08 * tall), Math.round(0.2 * tall)).map((v) => v.t)), k = columns.findIndex((v, i) => i > 0.15 * tall && columns.slice(i, i + 4).every((q) => q.t > 1.7 * usual));
    if (k < 0 || !usual || usual > 0.12 * tall) return null;
    const arm = columns.slice(Math.round(0.02 * tall), k - Math.round(0.4 * usual)), n = arm.length; if (n < 0.12 * tall) return null;
    const mx = arm.reduce((s, v) => s + v.x, 0) / n, my = arm.reduce((s, v) => s + v.c, 0) / n, m = arm.reduce((s, v) => s + (v.x - mx) * (v.c - my), 0) / arm.reduce((s, v) => s + (v.x - mx) ** 2, 0);
    const x = columns[k]!.x, y = my + m * (x - mx), slope = side * m; if (Math.abs(slope) > 0.45 || y > top + 0.42 * tall) return null;
    return { side, x, y, slope, half: median(arm.slice(-Math.max(3, Math.round(0.5 * usual))).map((v) => v.t)) / 2, long: k };
  };
  const left = find(1), right = find(-1); if (!left || !right || Math.min(left.long, right.long) < 0.6 * Math.max(left.long, right.long)) return null;
  return { left, right, top, bottom, width };
}

/** The same picture with both arms hanging away from the body. */
export function lowerArms(art: Art, mask: Mask, arms: OutArms): Art {
  const { width: w, height: h } = art, data = art.data.slice(), away = new Uint8Array(w * h), whose = [arms.left, arms.right].map((a) => {
    const own = new Uint8Array(w * h);
    for (let d = 1; ; d++) { const x = a.x + a.side * d; if (x < 0 || x >= w) break; const p = piece(mask, w, h, x, a.y + a.slope * d); if (!p) break; const c = a.y + a.slope * d; for (let y = Math.max(p[0], Math.floor(c - 2.2 * a.half)); y < Math.min(p[1], c + 2.2 * a.half); y++) own[y * w + x] = away[y * w + x] = 1; }
    return own;
  });
  const gone = grow(away, w, h, 2), corner = art.data.slice(0, 4), bare = (i: number) => !mask[i] || !!away[i];
  for (let i = 0; i < w * h; i++) if (gone[i] && bare(i)) data.set(corner, 4 * i);
  [arms.left, arms.right].forEach((a, k) => {
    // Along the arm and across it, down positive. The bend is an arc whose centre lies just below the armpit, so nothing folds.
    const own = whose[k]!, soft = grow(own, w, h, 2), tilt = Math.atan(a.slope), turn = DOWN - tilt, R = 1.3 * a.half, bend = R * turn, c = Math.cos(tilt), s = Math.sin(tilt), px = [0, 0, 0, 0];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = a.side * (x - a.x), dy = y - a.y, u = c * dx + s * dy, v = c * dy - s * dx, r = Math.hypot(u, v - R), phi = Math.atan2(u, R - v); let along: number, across: number;
      if (u < 0 || phi < 0) continue;
      if (phi <= turn) { along = R * phi; across = R - r; } else { const e = Math.sin(turn), f = Math.cos(turn), qx = u - R * e, qy = v - R * (1 - f); along = bend + f * qx + e * qy; across = f * qy - e * qx; if (along < bend) continue; }
      const sx = a.x + a.side * (c * along - s * across), sy = a.y + s * along + c * across; if (sx < 0 || sy < 0 || sx > w - 1 || sy > h - 1) continue;
      const from = Math.round(sy) * w + Math.round(sx), i = y * w + x; if (!(bare(i) ? soft[from] : own[from])) continue;
      sampleArt(art, sx, sy, px); data.set(px, 4 * i);
    }
  });
  return { width: w, height: h, data };
}

/** From the side such an arm is seen end on, a hand in front of the chest. There the clothes around it go on. */
export function withoutFist(art: Art, mask: Mask, arms: OutArms): Art {
  const { width: w, height: h } = art, n = w * h, lab = toLab(art); let top = h, bottom = -1; for (let i = 0; i < n; i++) if (mask[i]) { top = Math.min(top, Math.floor(i / w)); bottom = Math.floor(i / w); }
  const scale = (bottom - top) / (arms.bottom - arms.top), half = scale * Math.max(arms.left.half, arms.right.half), y0 = top + scale * ((arms.left.y + arms.right.y) / 2 - arms.top), inside = grow(mask, w, h, -0.25 * half);
  // Skin and a pale cuff at the height of the arm, with everything between them.
  const pale = new Uint8Array(n); for (let y = Math.max(0, Math.round(y0 - 1.1 * half)); y < Math.min(h, y0 + 2.2 * half); y++) for (let x = 0; x < w; x++) { const i = y * w + x, c = labAt(lab, i); if (inside[i] && (couldBeSkin(c) || c[0] > 60)) pale[i] = 1; }
  const seed = parts(grow(pale, w, h, 0.12 * half), w)[0]; if (!seed || seed.length < 0.4 * half * half) return art;
  let x0 = w, x1 = 0, a = h, b = 0; for (const i of seed) { const x = i % w, y = Math.floor(i / w); x0 = Math.min(x0, x); x1 = Math.max(x1, x); a = Math.min(a, y); b = Math.max(b, y); }
  const cx = (x0 + x1) / 2, cy = (a + b) / 2, rx = (x1 - x0) / 2 + 0.3 * half, ry = (b - a) / 2 + 0.35 * half, need = new Uint8Array(n), known = new Uint8Array(n), rgb = new Float32Array(3 * n);
  // Only the cloth right around it is carried on, not a strand of hair or a collar that ends there.
  const around: Lab[] = []; for (let i = 0; i < n; i += 3) { const hit = Math.abs((i % w) - cx) / rx, up = Math.abs(Math.floor(i / w) - cy) / ry, d = hit ** 3 + up ** 3; if (inside[i] && d >= 1 && d < 2.6) around.push(labAt(lab, i)); }
  const cloth = typicalColor(around); if (!around.length) return art;
  for (let i = 0; i < n; i++) { const hit = Math.abs((i % w) - cx) / rx, up = Math.abs(Math.floor(i / w) - cy) / ry; if (mask[i] && hit ** 3 + up ** 3 < 1) need[i] = 1; else if (inside[i] && distance(labAt(lab, i), cloth, 0.7) < 16) known[i] = 1; for (let k = 0; k < 3; k++) rgb[3 * i + k] = art.data[4 * i + k]!; }
  spread(rgb, known, need, w, h); const data = art.data.slice(); for (let i = 0; i < n; i++) if (need[i]) for (let k = 0; k < 3; k++) data[4 * i + k] = rgb[3 * i + k]!;
  return { width: w, height: h, data };
}

/** Cuts the ground away around the figure, except for a narrow border. */
export function trimmed(art: Art, mask: Mask): Art {
  const { width: w, height: h } = art; let x0 = w, x1 = 0; for (let i = 0; i < mask.length; i++) if (mask[i]) { x0 = Math.min(x0, i % w); x1 = Math.max(x1, i % w); }
  const rim = Math.round(0.03 * h); x0 = Math.max(0, x0 - rim); x1 = Math.min(w - 1, x1 + rim); const width = x1 - x0 + 1; if (width > 0.9 * w || width < 8) return art;
  const data = new Uint8ClampedArray(4 * width * h); for (let y = 0; y < h; y++) data.set(art.data.subarray(4 * (y * w + x0), 4 * (y * w + x0 + width)), 4 * y * width); return { width, height: h, data };
}
