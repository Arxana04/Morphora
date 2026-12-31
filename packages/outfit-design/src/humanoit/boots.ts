// Adapted from Humanoit (night/boots.js).
// Copyright (c) 2026 Avetis Zakharyan and Humanoit contributors. MIT license, see THIRD_PARTY_NOTICES.md.
// Changes: TypeScript, lower density for real time, ankle height with laces to the top, no straps,
// stitches or shaders, plus a folded cuff and painted creases at the ankle. The caller fits, colors and skins the returned pattern.
import { CatmullRomCurve3, Vector3 } from 'three';
import { bell, mix, smooth } from './folds.js';

export type BootRegion = 'upper' | 'facing' | 'rubber' | 'cords' | 'hardware' | 'cap' | 'stripe';
export interface BootPattern {
  /** Millimetres: x outward, y up from the floor of the foot, z toward the toes from the ankle. */
  position: Vector3[];
  region: BootRegion[];
  /** Painted contact shade, 0 to 1. */
  shade: number[];
  uv: [number, number][];
  index: number[];
}

const { PI, sin, cos, abs, min, max } = Math;
const tau = 2 * PI;
const vec = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const UP = vec(0, 1, 0);

// Sections around the last from the welt to the collar.
// Height, front, back, half breadth, extra forefoot breadth, lateral shift.
const last = [
  [-7, 186, -51, 41.6, 9, 5], [7, 188, -52, 41.5, 9, 5], [18, 186, -52, 41, 9, 5],
  [28, 182, -52, 40, 7, 5], [37, 171, -51, 39, 6, 5], [42, 153, -50, 37, 5, 5],
  [45, 130, -49, 36, 4, 5], [50, 108, -48, 36, 3, 5], [62, 85, -47, 36, 2, 4],
  [79, 65, -46, 36, 0, 4], [95, 54, -46, 35, 0, 4], [112, 47, -47, 34, 0, 4],
  [130, 43, -48, 33.2, 0, 5], [155, 42, -49, 33.8, 0, 6], [185, 42, -50, 36.4, 0, 6],
  [215, 44, -54, 40.6, 0, 6], [300, 52, -65, 50, 0, 6],
] as const;
type Section = [number, number, number, number, number, number];
function section(h: number): Section {
  // A tall shaft continues the top section. The curve must not run on past the table.
  h = min(h, 185);
  const i = Math.max(0, last.findIndex((row) => h < row[0]) - 1);
  const a = last[max(0, i - 1)]!, b = last[i]!, c = last[i + 1]!, d = last[min(last.length - 1, i + 2)]!;
  const t = (h - b[0]) / (c[0] - b[0]);
  return b.map((v, j) => mix(v, c[j]!, smooth(t))
    + (c[0] - b[0]) * t * (1 - t) * ((1 - t) * (c[j]! - a[j]!) / ((c[0] - a[0]) || 1) - t * (d[j]! - v) / ((d[0] - b[0]) || 1))) as Section;
}

/** Cuts the boot for the left foot. `top` is the shaft height in millimetres. */
export function bootPattern(top = 142): BootPattern {
  const out: BootPattern = { position: [], region: [], shade: [], uv: [], index: [] };
  type Sample = (u: number, v: number, i: number, j: number) => Vector3;
  type Shade = (u: number, v: number, p: Vector3, i: number, j: number) => number;

  function grid(region: BootRegion, n: number, m: number, point: Sample, reverse = false, shade?: Shade) {
    const start = out.position.length;
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
      const p = point(i / n, j / m, i, j), id = out.position.length;
      out.position.push(p);
      out.region.push(region);
      out.shade.push(shade ? max(0, min(1, shade(i / n, j / m, p, i, j))) : 0);
      out.uv.push([i / n, j / m]);
      if (!i || !j) continue;
      const a = start + (j - 1) * (n + 1) + i - 1, b = a + 1, d = id - 1;
      out.index.push(...(reverse ? [a, d, id, a, id, b] : [a, b, id, a, id, d]));
    }
  }
  // A swept round section, with a transported frame for the lace loops.
  function pipe(region: BootRegion, path: (u: number) => Vector3, radius: number, count: number, steps = 6) {
    let previous: Vector3 | undefined;
    const points = Array.from({ length: count + 1 }, (_, i) => path(i / count));
    const rings = points.map((p, i) => {
      const tangent = points[min(count, i + 1)]!.clone().sub(points[max(0, i - 1)]!).normalize();
      const y = vec().crossVectors(tangent, previous ?? (abs(tangent.y) < 0.95 ? UP : vec(1, 0, 0))).normalize();
      const x = (previous = vec().crossVectors(y, tangent));
      return { p, x, y };
    });
    grid(region, steps, count, (u, _v, _i, j) => {
      const { p, x, y } = rings[j]!;
      return p.clone().addScaledVector(x, radius * cos(u * tau)).addScaledVector(y, radius * sin(u * tau));
    });
  }
  function surface(t: number, h: number, lift = 0): Vector3 {
    const [, front, back, width, ball, shift] = section(h);
    const x = sin(t), z = cos(t), foot = 1 - smooth((h - 25) / 55);
    const angle = abs(Math.atan2(x, z));
    const fold = (a: number, w: number) => bell(a / w);
    // Compressed grain fans out from either side of the flex point. The
    // loose upper piles above the ankle and breaks under the instep.
    const outer = x > 0 ? 1 : -1;
    const ankle = h + 17 * z + 8 * z * z + outer * 4;
    const ripples = x * x * ((2.6 * fold(ankle - 90, 7) - 1.75 * fold(ankle - 81, 5)
      + 1.65 * fold(ankle - 74, 6)) * fold(angle - 1.45, 0.74)
      + (1.8 * fold(h - 102 - 25 * z, 6) - 1.45 * fold(h - 108 - 24 * z, 4)) * fold(angle - 2, 0.79)
      + 1.25 * fold(h - 64 - 11 * z, 5) * fold(angle - 2.25, 0.54)
      - 1.6 * fold(ankle - 116, 16) + 1.24 * fold(h - 93 + 23 * z, 4) * fold(angle - 2.25, 0.62));
    const total = lift + ripples;
    const heel = 4.8 * smooth((0.18 - z) / 0.56) * (1 - smooth((h - 2) / 41));
    const toe = 11.6 * smooth((z - 0.45) / 0.5);
    // Narrow the medial waist while retaining the full outside joint.
    const waist = smooth((z + 0.14) / 0.3) * (1 - smooth((z - 0.35) / 0.4)) * (1 - smooth((h - 18) / 26));
    const instep = x < 0 ? 4.4 - 1.8 * smooth((h + 4) / 13) : 0.48;
    const breadth = width + ball * smooth((z + 0.28) / 0.74) + foot * (19 * z * z - 1.2 * z - toe - heel) - 0.62 * waist * (instep + 0.22 * max(0, lift));
    const side = shift - 8 * foot * smooth((z - 0.44) / 0.56);
    const reach = (1 - smooth((h - 16) / 28)) * 9 * smooth((z - 0.5) / 0.5);
    // The Achilles narrows above the stiff heel counter.
    const hollow = smooth((-z - 0.24) / 0.66) * (4.2 * fold(h - 117, 23) - 2.95 * fold(h - 77, 14));
    const rolled = -(0.8 * fold(h - 15, 8) + 3 * fold(h - 28, 10)) * smooth((z - 0.67) / 0.33);
    const depth = mix(back, front, (z + 1) / 2) + z * total + reach + hollow + rolled
      - 2.4 * smooth((z - 0.27) / 0.7) * fold(h - 126, 18);
    const strike = (1 - smooth((h - 12) / 41)) * smooth((depth - 116) / 73);
    // Toe spring and the paired compression lines behind the cap.
    const line = depth + 6 * x * x - 3 * x;
    const pinch = (0.76 * fold(line - 125, 2.7) - 0.63 * fold(line - 120, 3.3) + 0.55 * fold(line - 114, 3.3)) * z * smooth((h - 19) / 21);
    // A separate toe puff holds the rounded crown over the forefoot.
    const puff = 8.5 * smooth((depth - 79) / 64) * smooth((h + 6) / 23);
    return vec(side + x * (breadth + total), h + strike * 10.2 + puff - pinch, depth);
  }
  // Lay the fittings on the sloping instep using the actual surface normal.
  function seat(t: number, h: number, lift: number): Vector3 {
    const across = surface(t + 0.003, h).sub(surface(t - 0.003, h));
    const along = surface(t, h + 0.08).sub(surface(t, h - 0.08));
    return surface(t, h).addScaledVector(across.cross(along).normalize(), lift);
  }

  // Leather breaks in two dark lines around the back of the ankle.
  const crumple = (p: Vector3) => {
    const h = p.y + 0.42 * p.z + 3 * sin(p.x / 9), behind = smooth((30 - p.z) / 34);
    return behind * (0.9 * bell((h - 78) / 2.4) * smooth((p.x + 34) / 30) + 0.85 * bell((h - 62 + 0.2 * p.x) / 2) * smooth((26 - p.x) / 34));
  };
  const rim = (t: number) => top - 3 * sin(t) ** 2 - 5 * bell(t / 0.3);
  const spring = (z: number) => 13.4 * max(0, (z - 109) / 86) ** 2 + 2.7 * smooth((z - 171) / 27);
  const welt = (z: number) => 3.4 + 11.9 * max(0, (z - 109) / 86) ** 1.48 + 19.6 * (1 - smooth((z + 48) / 153));

  grid('upper', 60, 44, (u, v) => surface((2 * u - 1) * PI, mix(-5, rim((2 * u - 1) * PI), v ** 1.46)), false,
    (_u, _v, p) => 0.87 * (1 - smooth((p.y - welt(p.z)) / 5)) + 0.42 * bell((p.z - 132) / 3));
  // The inside of the collar returns into the boot.
  grid('upper', 48, 5, (u, _v, _i, j) => {
    const t = (2 * u - 1) * PI;
    return surface(t, rim(t) + [0, 0.9, 0.7, -1, -16, -46][j]!, [0, -1, -2, -3, -3, -3][j]!);
  }, false, (_u, _v, _p, _i, j) => [0, 0, 0.2, 0.7, 1, 1][j]!);

  const heights = [53, 63, 77, 96, 119, 143, 167, 188];
  const stations = heights.map((h) => mix(53, top - 18, (h - 53) / 135)).filter((_, i) => i !== 6);
  const radius = (h: number) => 0.65 - 0.05 * bell((h - 75) / 24) + 0.043 * smooth((h - 150) / 55);
  const rows = stations.length;

  // A cupsole rises around the heel counter. The toe curves up in front
  // of the ball, with a flat strike surface at the ball and heel.
  {
    // Outward distance, drop from the welt, shade in the moulded grooves.
    const lip = [[0, 0, 0.6], [1, 0, 0.5], [3, -0.6, 0.2], [4.3, -0.9, 0], [4.7, -1.7, 0], [4.6, -3, 0.1],
      [3.8, -3.6, 0.75], [3.8, -4.2, 0.85], [5, -4.8, 0.22], [5.4, -5.7, 0], [5.5, -8, 0]] as const;
    const point = (t: number, d: number, y: (z: number) => number) => {
      const p = surface(t, -4, d);
      p.y = y(p.z);
      p.z += 3.45 * smooth((p.z - 138) / 56) * smooth((6 - p.y) / 27);
      return p;
    };
    const base = (z: number) => -25 + spring(z) + 24 * (1 - smooth((z + 2) / 73));
    const body = (t: number, j: number) => {
      const step = lip[j];
      if (step) return point(t, step[0], (z) => welt(z) + step[1]);
      const k = j - lip.length;
      return point(t, [5.3, 5.1, 4.4, 0][k]!, (z) => base(z) + [1.3, 0.4, 0, 0][k]!);
    };
    const end = lip.length + 3;
    grid('rubber', 72, end, (u, _v, _i, j) => body(u * tau, j), true, (_u, _v, _p, _i, j) => lip[j]?.[2] ?? (j === end ? 0.65 : 0.05));
    grid('rubber', 36, 2, (u, v) => body(PI * u, end).lerp(body(-PI * u, end), v), true, () => 0.7);

    // Distribute the recesses by walked distance along the sole, keeping
    // the treads the same width where the toe and heel turn the corner.
    for (const heel of [false, true]) {
      const stop = Math.acos(((heel ? 0 : 65) - 67) / 119);
      const a = heel ? stop : -stop, z = heel ? tau - stop : stop, n = heel ? 9 : 17;
      const length = [0];
      let before = body(a, lip.length);
      for (let j = 1; j <= 200; j++) {
        const p = body(mix(a, z, j / 200), lip.length);
        length[j] = length[j - 1]! + p.distanceTo(before);
        before = p;
      }
      const angle = (u: number) => {
        const dist = length[200]! * u, found = length.findIndex((x) => x >= dist), j = max(1, found < 0 ? 200 : found);
        return mix(a, z, (j - 1 + (dist - length[j - 1]!) / (length[j]! - length[j - 1]!)) / 200);
      };
      const floor = (q: number) => -33 + spring(q) + 0.9 * bell((q + 4) / 9) + 4.2 * smooth((-q - 26) / 32) + 1.85 * bell((q - 64) / 8);
      const tread = (t: number, inset: number, h: number) => {
        const p = point(t, 5.15 - inset, (q) => floor(q) + h);
        if (heel) {
          p.z += 2.6 * smooth((-p.z - 34) / 23) * (1 - smooth(h / 11));
          p.z += 3.25 * smooth((p.z + 17) / 14) * smooth((h - 20) / 15);
        }
        return p;
      };
      if (heel) {
        const block = [[5.35, 38], [5.24, 16], [5.1, 8], [4.5, 8]] as const;
        grid('rubber', 30, 3, (u, _v, _i, j) => tread(mix(a, z, u), 5.15 - block[j]![0], block[j]![1]), true);
        // Close the leading face from the waist of the sole to the strike plane.
        const bevel = [[5.35, 38], [5.12, 23], [5.08, 11], [5, 2], [4.8, 1], [3.6, 0.42]] as const;
        grid('rubber', 12, 5, (u, _v, _i, j) => {
          const [d, h] = bevel[j]!;
          const p = tread(z, 5.15 - d, h).lerp(tread(a, 5.15 - d, h), u);
          p.z += 1.7 * sin(PI * u) - 1.37 * smooth((j - 3) / 2);
          return p;
        }, true, () => 0.34);
        grid('rubber', 16, 1, (u, v) => tread(mix(a, PI, u), 0.62, 8).lerp(tread(mix(z, PI, u), 0.62, 8), v), true, () => 0.7);
      }
      // Raised lateral bars join a central footbed.
      const mid = heel ? PI : 0;
      const trim = (p: Vector3) => { p.z = heel ? min(-2.68, p.z) : max(64, p.z); return p; };
      const inset = (t: number, h: number) => {
        const p = trim(tread(t, 9.5, h));
        if (heel) p.z = min(-4, p.z);
        return p;
      };
      grid('rubber', 28, 1, (u, v) => inset(mix(a, z, u), mix(9, 0.85, v)), true, () => 0.94);
      grid('rubber', 1, 1, (u, v) => inset(u ? a : z, mix(9, 0.85, v)), true, () => 0.94);
      grid('rubber', 14, 1, (u, v) => inset(mix(a, mid, u), 0.85).lerp(inset(mix(z, mid, u), 0.85), v), true, () => 0.35);
      const relief = [[0.119, 0, 9], [0.138, 0, 1.25], [0.153, 0.7, 0.23], [0.179, 1.35, 0]] as const;
      for (let i = 0; i < n; i++) {
        const corner = (u: number, v: number, j: number) => {
          const [gap, by, h] = relief[j]!;
          const t = angle((i + mix(i ? gap : 0, i === n - 1 ? 1 : 1 - gap, u)) / n);
          const p = tread(t, by, h), outside = p.z;
          p.x -= v * 11.6 * sin(t);
          p.z -= v * 11.6 * cos(t);
          p.y += floor(p.z) - floor(outside) - (heel ? 0 : v * 3.3 * smooth((p.z - 155) / 30));
          return trim(p);
        };
        grid('rubber', 6, 3, (_u, _v, k, j) => corner(k <= 2 ? k / 2 : k === 3 ? 1 : k <= 5 ? (5 - k) / 2 : 0, k >= 3 && k <= 5 ? 1 : 0, j), true,
          (_u, _v, _p, k) => (k > 2 ? 0.94 : k === 0 || k === 2 ? 0.27 : 0));
        grid('rubber', 2, 1, (u, v) => corner(u, v, 3), true, () => 0.08);
      }
    }
  }

  // The cap seam curves down behind the toe crown.
  pipe('upper', (u) => {
    const a = 2 * u - 1, h = mix(46, -4, a * a), [, front, rear] = section(h);
    const z = section(46)[1] - 5 * a * a + 2 * a;
    return seat(Math.sign(a) * Math.acos(min(1, (2 * z - front - rear) / (front - rear))), h, 0.12);
  }, 0.7, 36, 5);
  // The padded tongue rolls toward the leg behind both facings.
  const tongue = (u: number, v: number) => {
    const x = 2 * u - 1, h = mix(51, top + 13 - 6 * x ** 4, v);
    const folds = 0.74 * bell((h - 71 + 3 * x) / 3) + 1.2 * bell((h - 91 + 2 * x) / 5) - 0.72 * bell((h - 98 - 5 * x) / 4) + 0.87 * bell((h - 105 + 6 * x) / 4);
    const trim = (1.55 + folds) * smooth((abs(x) - 0.56) / 0.34);
    return seat(x * 0.5, h, -0.5 + (2.55 + folds + 2.13 * (1 - x * x) - trim) * smooth(v * 21));
  };
  grid('upper', 12, 28, tongue, false, (u, v) => {
    const x = abs(2 * u - 1);
    return max(0.96 * smooth((x - 0.16) / 0.44), 0.5 * smooth((0.86 - v) / 0.1));
  });
  grid('upper', 12, 4, (u, v) => {
    // The tongue has a back, so its top edge reads as padded from above.
    const p = tongue(u, 1);
    return p.add(vec(0, 1.2 * sin(v * PI) - 20 * smooth((v - 0.4) / 0.6), -5 * smooth(v * 2)));
  }, false, (_u, v) => v);
  for (const side of [-1, 1]) {
    // Cut the seam in profile, then solve its position on the turning last.
    const curve = new CatmullRomCurve3(([
      [100, 52], [101, 48], [100, 44], [98, 39], [95, 34], [92, 30], [87, 29], [71, 31],
      [56, 32], [44, 30], [35, 27], [26, 22], [17, 15], [9, 9], [-13, 8], [-34, 9], [-52, 9],
    ] as const).map(([z, h]) => vec(z, h, 0)));
    const edge = (u: number, v: number, d = 2.55) => {
      const base = curve.getPoint(u), [, front, back] = section(base.y);
      const root = Math.acos(min(1, max(-1, (2 * base.x - front - back) / (front - back))));
      const h = mix(base.y, top, v);
      const open = 0.33 + 0.1 * smooth((h - top + 21) / 16) + 0.036 * bell((h - 73) / 15);
      const t = side * (mix(root, mix(0.34, PI, u), smooth((h - 52) / 58)) + (open - 0.34) * (1 - smooth(u * 4)));
      const lip = bell((u - 0.012) / 0.026) * 0.72 + bell((v - 0.983) / 0.012) * 0.68;
      const y = h - smooth(v * 2) * (6 * bell(u / 0.081) + 4 * sin(t) ** 2 + 2.6 * smooth(u * 2));
      return seat(t, y, (d + lip) * smooth((h - 7) / 15));
    };
    grid('facing', 34, 28, (u, v) => edge(u, v), side < 0,
      (u, v, p) => 0.6 * bell(v / 0.025) + 0.52 * bell((u - 0.07) / 0.042) + 0.6 * (1 - smooth((p.y - welt(p.z)) / 6)) + crumple(p));
    pipe('facing', (u) => edge(u, 0), 1.45, 40);
    pipe('facing', (v) => edge(0, v), 1.21, 30);
    pipe('facing', (u) => edge(u, 1), 1.9, 34);
    // A doubled eyestay runs up each side of the throat.
    const stay = (u: number, v: number) => {
      const bottom = 53 - 16 * (1 - (1 - u) ** 1.8), [, toe, heel] = section(bottom);
      const z = 98 - 13 * u + 2 * sin(PI * u);
      const low = Math.acos(min(1, (2 * z - toe - heel) / (toe - heel)));
      const y = mix(bottom, top - 6 + 2 * sin(PI * u), v);
      const high = mix(0.32 + 0.095 * smooth((y - top + 27) / 16), 0.925, u);
      return seat(side * mix(low, high, smooth((y - bottom) / 43)), y, 3.74 + 0.9 * sin(PI * u) * (0.57 + 0.65 * bell((y - 64) / 24)));
    };
    grid('facing', 8, 28, stay, side < 0, (u, v) => 0.8 * bell(u / 0.265) + 0.5 * bell((u - 0.99) / 0.094) + 0.47 * bell(v / 0.021));
    pipe('facing', (v) => stay(1, v), 0.8, 28, 5);
    pipe('facing', (u) => stay(u, 0), 0.8, 10, 5);
    pipe('facing', (u) => stay(u, 1), 0.8, 10, 5);
    // The counter turns up toward the backstay from the hollow of the arch.
    const heel = (u: number, v: number) => surface(side * (mix(2.11, PI, u) - 0.23 * bell((u - 0.35) / 0.32)),
      mix(9, 17 + 53 * smooth((u + 0.09) * 1.12), v), 4.45 * smooth((mix(9, 17 + 53 * smooth((u + 0.09) * 1.12), v) - 11) / 19));
    grid('facing', 16, 10, heel, side < 0, (_u, _v, p) => 0.8 * (1 - smooth((p.y - welt(p.z)) / 6)));
    pipe('facing', (u) => heel(u, 1), 0.95, 20, 5);
  }
  grid('facing', 4, 12, (u, v) => surface(PI + (u - 0.5) * 0.38, mix(66, top - 2, v), 3.7), false, (_u, _v, p) => crumple(p));
  // The shaft folds over at the top into a soft cuff, open at the laces.
  const cuff = [[-9, 0.5, 0.8], [1, 1.5, 0.3], [4, 4.6, 0], [2.6, 8.2, 0], [-5, 10, 0], [-17, 10.6, 0], [-25, 10.4, 0], [-27, 9, 0.5], [-24, 6, 0.9]] as const;
  grid('upper', 40, cuff.length - 1, (u, _v, _i, j) => {
    const t = mix(0.98, tau - 0.98, u), [h, lift] = cuff[j]!, end = smooth(min(u, 1 - u) * 14);
    return surface(t, rim(t) + h * mix(0.72, 1, end) + 1.6 * sin(5 * t), mix(min(lift, 6.4), lift, end));
  }, true, (_u, _v, _p, _i, j) => cuff[j]![2]);

  // Laces follow the bend of the vamp.
  for (const h of stations) for (const s of [-1, 1]) {
    const t = s * radius(h), origin = seat(t, h, 4.72);
    const normal = origin.clone().sub(surface(t, h)).normalize();
    const x = surface(t + 0.01, h).sub(surface(t - 0.01, h)).normalize(), y = normal.clone().cross(x);
    const ring = (u: number, r: number, d: number) => origin.clone().addScaledVector(x, r * cos(u * tau)).addScaledVector(y, r * sin(u * tau)).addScaledVector(normal, d);
    grid('cords', 10, 2, (u, v) => ring(u, 3.5 * v, 0.71 * v), false, () => 1);
    pipe('hardware', (u) => ring(u, 3.94, 0.68), 1.04, 10, 5);
  }
  const first = stations[0]!;
  pipe('cords', (u) => seat(radius(first) * (2 * u - 1), first, 5.3 + 1.45 * sin(u * PI)), 2.3, 12);
  for (let i = 1; i < rows; i++) for (const s of [-1, 1]) {
    // Bow the crossing slightly away from the tongue. Alternate which
    // strand lies above the other, separating the cords at the crossing.
    const above = (i % 2 === 0) === s > 0, from = stations[i - 1]!, to = stations[i]!;
    pipe('cords', (u) => {
      const h = mix(from, to, u) - 1.4 * sin(PI * u), t = s * mix(radius(from), -radius(to), u);
      return seat(t, h, 5.1 + smooth(min(u, 1 - u) * 7) * (1.79 + (above ? 3.8 : 0) * sin(u * PI) ** 2));
    }, 2.25, 12);
  }
  const knot = seat(0, top - 22, 12);
  for (const s of [-1, 1]) {
    const anchor = seat(s * radius(stations[rows - 1]!), stations[rows - 1]!, 5.25);
    const offset = (x: number, y: number, z: number) => vec(x * s, y, z).multiplyScalar(0.8).add(knot);
    const tie = new CatmullRomCurve3([anchor, anchor.clone().add(vec(0, 1, 5.5)), offset(1, 0.5, 0),
      offset(-6, -1, 2), offset(-3, -4, 5), offset(15, -2, 2), offset(30 + 4 * s, -16, -4 + s * 3),
      offset(37 + s * 2, -36 - 6 * s, 3), offset(26, -35 - 5 * s, 6), offset(17, -17, 4), offset(5, -3, 5),
      offset(0, 2, 7), offset(-3, 5, 4), offset(-9, -2, 5), offset(-23, -34 + 9 * s, 8 + s * 4), offset(-34, -62 + 9 * s, 14)]);
    pipe('cords', (u) => tie.getPoint(u), 2.1, 56);
    pipe('cords', (u) => tie.getPoint(0.978 + 0.022 * u), 2.5, 3);
  }
  return out;
}
