// Adapted from Humanoit (night/highTops.js).
// Copyright (c) 2026 Avetis Zakharyan and Humanoit contributors. MIT license, see THIRD_PARTY_NOTICES.md.
// Changes: TypeScript, lower density for real time, no topstitching or shaders. Toe guard and foxing share one color.
// The caller fits, colors and skins the returned pattern.
import { Vector3 } from 'three';
import type { BootPattern, BootRegion } from './boots.js';
import { bell, smooth } from './folds.js';

// Each station describes the center (then collar), eye stay, side and insole, from toe to heel.
const last = [
  [0, 33, 193, 0, 32, 196, 0, 31, 198, 0, 29, 199],
  [0, 36, 187, 12, 35, 189, 21, 32, 192, 24, 27, 194],
  [0, 37, 169, 21, 35, 169, 31, 29, 172, 38, 20, 177],
  [0, 40, 149, 25, 37, 149, 39, 27, 149, 45, 12, 151],
  [0, 43, 130, 27, 39, 126, 47, 28, 127, 49, 8, 128],
  [0, 49, 113, 29, 43, 107, 47, 30, 109, 50, 7, 107],
  [0, 58, 94, 29, 50, 88, 46, 31, 89, 49, 7, 87],
  [0, 69, 77, 29, 59, 71, 44, 35, 70, 47, 8, 66],
  [0, 82, 63, 29, 71, 57, 42, 40, 52, 43, 10, 45],
  [0, 99, 53, 29, 85, 45, 39, 47, 38, 41, 11, 26],
  [0, 116, 50, 28, 101, 36, 37, 57, 24, 39, 12, 7],
  [0, 140, 51, 27, 128, 31, 37, 72, 15, 38, 12, -9],
  [22, 148, 36, 31, 134, 26, 37, 80, 5, 36, 13, -23],
  [35, 138, 15, 37, 123, 10, 37, 84, -7, 30, 14, -38],
  [37, 130, -9, 36, 116, -9, 35, 77, -22, 22, 15, -46],
  [26, 132, -35, 26, 115, -35, 22, 72, -35, 12, 16, -51],
  [0, 134, -44, 0, 116, -46, 0, 70, -42, 0, 17, -53],
] as const;
const { PI, abs, min, max, sin, cos } = Math;
const tau = 2 * PI;
const vec = (x: number, y: number, z: number) => new Vector3(x, y, z);

function curve(points: Vector3[], t: number, roundStart = false): Vector3 {
  const i = min(Math.floor(t), points.length - 2), f = t - i, k = f * f;
  const b = points[i]!, c = points[i + 1]!, d = points[i + 2] ?? c, a = (points[i - 1] ?? b).clone();
  // Mirror the first tangent where left and right panels meet, so the toe cap has no crease along its crown.
  if (i === 0 && roundStart) a.set(-c.x, c.y, c.z);
  return b.clone().lerp(c, k * (3 - 2 * f))
    .addScaledVector(c.clone().sub(a), 0.5 * f * (1 - f) ** 2)
    .addScaledVector(d.clone().sub(b), -0.5 * k * (1 - f));
}

/** Cuts a canvas high top for the left foot, in the same frame as the boot pattern. */
export function highTopPattern(): BootPattern {
  const out: BootPattern = { position: [], region: [], shade: [], uv: [], index: [] };
  type Sample = (u: number, v: number, i: number, j: number) => Vector3;
  type Shade = (p: Vector3, i: number, j: number, u: number, v: number) => number;
  const grid = (region: BootRegion, n: number, m: number, point: Sample, reverse = false, shade?: Shade) => {
    const start = out.position.length;
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
      const p = point(i / n, j / m, i, j), id = out.position.length;
      out.position.push(p);
      out.region.push(region);
      out.shade.push(shade ? max(0, min(1, shade(p, i, j, i / n, j / m))) : 0);
      out.uv.push([i / n, j / m]);
      if (!i || !j) continue;
      const a = start + (j - 1) * (n + 1) + i - 1, b = a + 1, d = id - 1;
      out.index.push(...(reverse ? [a, d, id, a, id, b] : [a, b, id, a, id, d]));
    }
  };
  // A flat tape through the eyelets, round cord on the turned edges.
  const cord = (region: BootRegion, n: number, path: (u: number) => Vector3, r: number, depth = r, up = vec(0, 1, 0), sides = 6, crossing = 0) => {
    let axis = up;
    const rings = Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n, p = path(t), forward = path(min(1, t + 0.001)).sub(path(max(0, t - 0.001))).normalize();
      // A flat lace follows the changing plane of the tongue.
      if (crossing) axis = axis.clone().lerp(up, 0.135);
      const across = axis.clone().cross(forward).normalize();
      axis = forward.clone().cross(across).normalize();
      return { p, axis, across };
    });
    grid(region, n, sides, (u, v, i) => {
      const { p, axis: a, across } = rings[i]!, width = crossing ? r * (0.78 + 0.22 * smooth(min(u, 1 - u) * 7)) : r;
      return p.clone().addScaledVector(a, depth * cos(tau * v)).addScaledVector(across, width * sin(tau * v));
    }, false, crossing ? (_p, _i, _j, u) => (crossing < 0 ? 0.56 * bell((u - 0.5) / 0.14) : 0) + 0.49 * bell(min(u, 1 - u) / 0.088) : undefined);
  };

  for (const side of [-1, 1]) {
    const flip = side > 0;
    const controls = [0, 3, 6, 9].map((i) => last.map((row) => vec(row[i]! * side, row[i + 1]!, row[i + 2]!)));
    const upper = (t: number, h: number): Vector3 => {
      const row = controls.map((points) => curve(points, t, true)), p = curve(row, h, t <= 11);
      // The heel cups the Achilles. Creases spread from the lower eyelets toward that counter.
      const pinch = p.y + 0.23 * p.z - 61 - 3 * side - 0.004 * p.z * p.z;
      const fold = 4.16 * bell((pinch - 9) / 6.7) - 1.8 * bell(pinch / 4.6) + 3.12 * bell((pinch + 8) / 5.7) - 1.24 * bell((pinch + 15 + 0.26 * p.z) / 4);
      const counter = p.y + 1.12 * p.z - 24, ridge = 1.32 * bell((counter + 3) / 4.5) + 0.88 * smooth(-counter / 9);
      p.x += side * (fold * bell((p.z - 4) / 31) + ridge * smooth((p.y - 16) / 36)) * smooth((t - 8) / 2) * smooth(15.8 - t) * smooth(h) * smooth(3 - h);
      p.z += 1.65 * bell((p.y - 92) / 25) * smooth((t - 13) / 2.1);
      p.z -= 1.88 * bell((p.y - 53) / 15) * smooth((t - 13) / 2.1);
      p.z -= 1.9 * bell((h - 0.24) / 0.24) * smooth((t - 14) / 1.5);
      if (h < 1 && t < 11) p.x += (row[1]!.x * h - p.x) * smooth(11 - t);
      // Round the toe crown across the center seam and tuck its flanks into the canvas.
      const crown = 33 + 0.51 * (193 - p.z) - 0.0027 * p.x * p.x;
      p.y += (crown - p.y) * smooth((p.z - 182) / 8) * smooth((2.7 - h) / 1.45);
      p.x *= 1 - 0.137 * bell((t - 2.71) / 0.72) * smooth(h / 1.25) * smooth((3 - h) / 0.72);
      p.x *= 1 - 0.087 * bell((t - 4.46) / 1.26) * bell((h - 1.13) / 0.48);
      p.z += 1.6 * (bell((p.y - 83) / 6) - 0.76 * bell((p.y - 74) / 5)) * smooth((t - 12.5) / 2.3);
      return p;
    };
    const normal = (t: number, h: number) => {
      const tangent = upper(min(16, t + 0.003), h).sub(upper(max(0, t - 0.003), h));
      return tangent.cross(upper(t, min(3, h + 0.003)).sub(upper(t, max(0, h - 0.003)))).normalize().multiplyScalar(-side);
    };
    const surface = (t: number, h: number, offset = 0) => {
      const p = upper(t, h), n = normal(t, h);
      if (t <= 11) n.x *= smooth(h * 3);
      if (t === 16) n.x = 0;
      return p.addScaledVector(n, offset);
    };
    const step = 6.45 / 6, eye = (k: number) => 4.22 + step * k;
    const bore = (t: number) => 1.108 + 0.063 * bell((t - 4.04) / 1.32) + 0.041 * bell((t - 6.18) / 1.65);
    const capEdge = (h: number) => 2.79 + 0.03 * smooth(h / 2.65);
    grid('cap', 10, 14, (u, v) => upper(u * capEdge(v * 3), v * 3), flip, (_p, i, j) => 0.28 * bell((14 - j) / 0.9) + 0.3 * bell((10 - i) / 0.7));
    const panelT = (u: number, h: number) => 16 - (16 - capEdge(h)) * (1 - u);
    grid('upper', 40, 16, (u, v) => upper(panelT(u, v * 3), v * 3), flip, (p, i, j) => {
      const h = (j * 3) / 16, t = panelT(i / 40, h);
      const crease = bell((p.y + 0.23 * p.z - 61 - 3 * side - 0.004 * p.z * p.z) / 4.8) * bell((p.z - 4) / 31) * smooth((t - 8) / 2);
      return min(0.87, 0.53 * bell((h - 3) / 0.24) + 0.46 * bell((t - capEdge(h)) / 0.17) + 0.77 * crease + 0.4 * bell((p.y - 83) / 6) * smooth((t - 12.5) / 2.3));
    });
    cord('stripe', 14, (u) => surface(capEdge(u * 3), u * 3, 0.25), 0.8, 0.8, vec(0, 0, 1), 5);

    // Turned piping along the edge of the facing and into the rolled collar, over a padded tongue.
    const tongue = (u: number, v: number) => {
      const h = 0.9 * v;
      if (u < 1) return surface(3.25 + 7.75 * u, h, 1.15);
      const p = surface(11, h, 1.15).lerp(vec(side * 25 * v, 163 - 9 * v * v, 49 - 9 * v * v), u - 1);
      p.z += 4.25 * v * v * sin(PI * (u - 1));
      return p;
    };
    for (const top of [false, true]) grid('upper', top ? 5 : 26, 6, (u, v) => tongue(top ? u + 1 : u, v), flip, (_p, i, j) => {
      const crossing = abs((((i / 26) * 7.75 + 3.25 - eye(0)) / step + 0.5) % 1 - 0.5);
      return min(0.96, 0.43 * bell((j / 0.6 - 9) / 1.7) + (top ? 0 : 0.19 + 0.56 * bell((crossing - 0.5 * (1 - j / 7)) / 0.21)));
    });
    cord('facing', 10, (u) => tongue(2, u), 1.25, 1.25, undefined, 5);
    const edge = (t: number) => (0.67 - 0.1 * bell((t - 4.8) / 1.5)) * smooth((12.29 - t) / 0.9);
    const outerEdge = (t: number) => 1.93 - 1.53 * smooth((t - 11.02) / 2.52);
    const start = (v: number) => 3.06 + 0.51 * bell((v - 1) / 0.44) + 0.21 * bell(v / 0.24);
    const facing = (t: number, v: number) => {
      const h = edge(t) + (outerEdge(t) - edge(t)) * v;
      const rise = 1.9 + 0.42 * bell((v - 0.035) / 0.08) + 0.48 * bell((v - 0.96) / 0.095) - 2.3 * bell(v / 0.024) - 2.2 * bell((1 - v) / 0.026);
      return surface(t, h, rise * smooth((12.26 + v * 1.28 - t) * 2.5));
    };
    const sockets = Array.from({ length: 7 }, (_, k) => surface(eye(k), bore(eye(k)), 2.35));
    const bands = [0, 0.04, 0.12, 0.3, 0.5, 0.7, 0.88, 0.96, 1];
    grid('facing', 34, bands.length - 1, (u, _v, _i, j) => facing(start(bands[j]!) + (12.26 + bands[j]! * 1.28 - start(bands[j]!)) * u, bands[j]!), flip,
      (p, _i, j) => min(0.9, sockets.reduce((sum, s) => sum + 0.6 * bell(p.distanceTo(s) / 6), 0.2 * Number(j === 6))));
    cord('facing', 50, (u) => {
      const t = start(0) + (16 - start(0)) * u;
      return surface(t, edge(t), 1.25);
    }, 1.48, 1.48, vec(1, 0, 0), 5);
    grid('facing', 20, 3, (u, v) => {
      const t = 11.7 + 4.3 * u;
      return surface(t, edge(t) + 0.52 * v, -2.15 * smooth(v * 3));
    }, side < 0, () => 0.6);
    grid('facing', 3, 14, (u, v) => surface(16 - u * 0.7, 3 * v, 0.59 + 1.01 * smooth((1 - u) * 8)), side < 0);

    // The sprung toe rises, and the heel bevel and arch leave two flat contact patches.
    const edgeCache = new Map<number, { p: Vector3; out: Vector3 }>();
    const edgeAt = (t: number) => {
      let known = edgeCache.get(t);
      if (!known) {
        const p = upper(t, 3);
        if (t === 0 || t === 16) known = { p, out: vec(0, 0, t === 0 ? 1 : -1) };
        else {
          const d = upper(min(t + 0.01, 16), 3).sub(upper(max(0, t - 0.01), 3));
          known = { p, out: vec(-d.z, 0, d.x).normalize().multiplyScalar(side) };
        }
        edgeCache.set(t, known);
      }
      return known;
    };
    const roll = (p: Vector3) => 4.36 * smooth((abs(p.x) - 2) / 38) * smooth((p.z - 56) / 82);
    const edgePoint = (t: number, drop: number, r: number) => {
      const { p: rim, out: away } = edgeAt(t), p = rim.clone();
      const lift = 18.45 * max(0, (p.z - 99) / 100) ** 1.88 + 6 * max(0, (-p.z - 25) / 28) ** 2 + 3.46 * smooth((88 - p.z) / 88) + roll(p);
      p.y = 7 + lift + (p.y - 7 - lift) * (1 - drop / 31) - drop;
      p.z -= max(0, (p.z - 111) / 87) ** 2 * (0.047 * drop + 0.005 * drop * drop);
      p.x *= 1 - 0.122 * smooth((drop - 23) / 8) * smooth((p.z - 36) / 58);
      return p.addScaledVector(away, r);
    };
    const around = 44;
    // Drop from the insole, distance outward, contact shade.
    const profile = [[0, -0.9, 0.76], [-0.4, 0.3, 0.23], [1, 1.1, 0.1], [2.45, 1.7, 0.16], [3.3, 2.25, 0], [6.4, 2.05, 0.1], [7, 2.54, 0], [17.9, 2.7, 0],
      [18.8, 2.56, 0.1], [21.3, 2.49, 0.1], [21.8, 2.66, 0], [27.3, 2.3, 0.1], [29.5, 1.3, 0.29], [31, -0.4, 0.29]] as const;
    for (const [a, c, region] of [[0, 2, 'stripe'], [2, 7, 'rubber'], [7, 9, 'stripe'], [9, 13, 'rubber']] as const)
      grid(region, around, c - a, (u, _v, _i, j) => edgePoint(u * 16, profile[a + j]![0], profile[a + j]![1]), flip, (_p, _i, j) => profile[a + j]![2]);
    // Toe guard, and the narrow tape over the joint at the heel.
    const guard = [[6, 2.2], [6.2, 3.4], [7.3, 4], [10, 3.88], [11.4, 4.3], [21, 4.31], [22.1, 3.9], [26.8, 3.7], [28.8, 3.1], [29.1, 1.1]] as const;
    for (const heel of [false, true]) {
      const n = heel ? 4 : 18;
      grid('cap', n, guard.length - 1, (u, _v, i, j) => {
        const [drop, r] = guard[j]!, bevel = smooth(i - n + 1);
        return edgePoint(heel ? 16 - u * 0.89 : 4.62 * u, drop, heel ? 2.2 + (r - 2.2) * 0.68 - 0.85 * bevel : r - 1.32 * bevel);
      }, heel ? side < 0 : side > 0, (_p, i, j) => 0.3 * Number(j === 3 || j === 6) + 0.26 * bell((i - n) / 0.65));
    }
    // Underside, blended into a shallow arc across the foot.
    grid('stripe', around, 4, (u, v) => {
      const p = edgePoint(u * 16, 31, -0.4), rim = roll(edgeAt(u * 16).p);
      p.x *= 1 - v;
      p.y -= 3.46 * smooth((53 - p.z) / 53) * smooth((p.z + 53) / 25) * smooth(v * 2.5) + rim * (1 - (1 - v) ** 2);
      return p;
    }, flip);

    // Rolled metal eyelets. The two diagonal runs cross at different heights.
    for (const [k, center] of sockets.entries()) {
      const t = eye(k), n = normal(t, bore(t));
      const along = surface(t + 0.01, bore(t)).sub(surface(t - 0.01, bore(t))).normalize(), right = along.clone().cross(n);
      const rim = [[5.49, -1, 0.5], [5.07, 0.96, 0], [3.53, 1.08, 0], [2.78, -1.23, 0.9]] as const;
      grid('hardware', 10, rim.length - 1, (u, _v, _i, j) => center.clone().addScaledVector(n, rim[j]![1])
        .addScaledVector(along, rim[j]![0] * cos(tau * u)).addScaledVector(right, rim[j]![0] * sin(tau * u)), false, (_p, _i, j) => rim[j]![2]);
      if (k === 6) continue;
      const over = side > 0, up = n.clone().add(normal(t + step, bore(t + step))).setX(0).normalize();
      const face = up.clone().lerp(vec(0, 0, 1), 0.17 * smooth((9 - t) / 5)).normalize();
      cord('cords', 12, (u) => {
        const h = abs(1 - 2 * u), sag = 1 - h * h, rise = (over ? 4.44 : 2.12) * sin(PI * u) ** 0.7;
        const lead = 0.096 * smooth((10 - t) / 4) - 0.18 * bell((t - 6.66) / 1.46) + 0.024 * (over ? 1 : -1);
        const p = surface(t + step * u - lead * sag, bore(t + step * u) * h, 2.23);
        if (u > 0.5) p.x *= -1;
        return p.addScaledVector(up, rise);
      }, 2.82, 1.05, face, 6, over ? 1 : -1);
    }
    cord('cords', 10, (u) => surface(eye(0) - 0.105 * (1 - u * u), bore(eye(0)) * u, 2.1 + 1.33 * (1 - u)), 2.75, 1, vec(0, 0.8, 0.64));
    // Tie at the top pair. Each eyelet, loop and tail has a continuous path back to the knot.
    const run = [vec(0, 128, 62), vec(13 * side, 127, 56), vec(23 * side, 125, 45), sockets[6]!];
    cord('cords', 12, (u) => curve(run, 3 * u), 3, 0.98, vec(0, 0, 1));
    const loop = [vec(0, 128, 62), vec(17, 116, 68), vec(38, 92 + 4 * side, 81), vec(33, 79 + 3 * side, 77), vec(18, 93 + 5 * side, 71), vec(0, 127, 63)];
    const tail = [vec(0, 128, 65), vec(13, 116, 72), vec(26, 103, 79), vec(31, 88 + 6 * side, 83), vec(32, 78 + 10 * side, 92 - 7 * side)];
    for (const points of [loop, tail]) {
      for (const p of points) p.x *= side;
      cord('cords', 20, (u) => curve(points, u * (points.length - 1)), points === loop ? 2.13 : 1.79, 0.99, vec(0, 0, 1));
    }
  }
  cord('cords', 12, (u) => vec(1.5 * sin(tau * u), 128 + 4 * sin(tau * u), 63 + 4 * cos(tau * u)), 3.27, 1.6, vec(0, 0, 1));
  // Keep the higher inner instep, turn the outer lace row toward the little toe, and curve the last inward.
  for (const p of out.position) {
    const vamp = smooth((p.y - 14) / 22) * smooth((90 - p.y) / 25) * smooth((150 - p.z) / 30) * smooth((p.z - 34) / 38);
    p.x -= 3.3 * vamp;
    p.y -= 7.8 * vamp * (0.18 + 0.82 * smooth((p.x + 7) / 37));
    p.x += 5 + 2 * bell((p.z - 40) / 50) - 12 * smooth((p.z - 120) / 80) - 3 * bell((p.z - 10) / 45) * bell((p.y - 84) / 50);
  }
  return out;
}
