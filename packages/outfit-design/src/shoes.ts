import * as T from 'three';
import type { ShoeDesign } from '@character-studio/shared-types';
import type { BodyForm } from './body.js';
import { bootPattern, type BootPattern, type BootRegion } from './humanoit/boots.js';
import { highTopPattern } from './humanoit/highTops.js';
import { skinFrom, type Garment, type Skin } from './sheet.js';

const V = T.Vector3;
const { clamp, lerp, smoothstep } = T.MathUtils;
/** Columns around the foot, starting at the heel. The toe is half way. */
const M = 56, TOE = M / 2;

interface Last {
  /** Added length beyond the toes, in metres. */
  toe: number;
  point: number;
  width: number;
  sole: number;
  /** Height of the hollow between heel and ball. */
  arch: number;
  welt: number;
  /** How far the sole wraps up the side of the upper. */
  wrap: number;
  opening: number;
  box: number;
  /** Eyelet rows, half width of the throat in columns, and lace radius. */
  laces: { rows: number; half: number; radius: number };
}
const last: Last = {
  toe: 0.02, point: 0.62, width: 0.98, sole: 0.014, arch: 0.009, welt: 0.003, wrap: 0.0, opening: 0.09, box: 0.036, laces: { rows: 3, half: 3, radius: 0.0014 },
};
/** Skin and socks below these heights are inside the shoe. */
const TOPS: Record<ShoeDesign['kind'], number> = { dress: last.opening, boots: 0.13, sneakers: 0.116 };

export interface ShoeCut {
  /** How far the soles lower the ground, in bind-pose metres. */
  lift: number;
  /** Skin below this height is inside the shoe. */
  covered: number;
}
type Paint = (m: number) => T.Color;
interface Row { points: T.Vector3[]; paint: Paint }
type SkinAt = (p: T.Vector3) => Skin;

/** A lighter or darker step of the same hue, for painted reflections. */
export function tone(color: T.Color, step: number): T.Color {
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl, T.SRGBColorSpace);
  const l = hsl.l < 0.55 ? hsl.l + step : hsl.l - step;
  return new T.Color().setHSL(hsl.h, Math.min(1, hsl.s * 0.9), T.MathUtils.clamp(l, 0, 1), T.SRGBColorSpace);
}

interface Foot {
  name: 'Left' | 'Right';
  side: 1 | -1;
  ankle: T.Vector3;
  heelZ: number;
  length: number;
  middle: number;
  /** Outline seen from above, heel first. */
  print: T.Vector3[];
  size: number;
  skin: SkinAt;
}

function measureFoot(body: BodyForm, name: 'Left' | 'Right', { toe, point, width }: Pick<Last, 'toe' | 'point' | 'width'>): Foot {
  const side = name === 'Left' ? 1 : -1, ankle = body.joint(name + 'Foot'), ball = body.joint(name + 'Toes'), size = ankle.y / 0.086;
  const box = new T.Box3(), p = new V();
  for (let i = 0; i < body.count; i++) {
    p.fromArray(body.position, i * 3);
    if (p.y < ankle.y * 0.75 && p.x * side > 0) box.expandByPoint(p);
  }
  const heelZ = box.min.z - 0.005, length = box.max.z + toe * size - heelZ;
  const middle = (box.min.x + box.max.x) / 2, half = ((box.max.x - box.min.x) / 2 + 0.003) * width, blunt = 1 - point;
  const outside: [number, number][] = [[0, 0], [0.01, 0.3], [0.05, 0.54], [0.15, 0.65], [0.32, 0.68], [0.5, 0.85], [0.66, 0.98], [0.78, 0.93], [0.89, 0.62 + 0.18 * blunt], [0.965, 0.28 + 0.26 * blunt]];
  const inside: [number, number][] = [[1, 0.0], [0.965, -0.32 - 0.24 * blunt], [0.89, -0.66 - 0.16 * blunt], [0.78, -0.94], [0.66, -0.94], [0.5, -0.72], [0.32, -0.56], [0.15, -0.58], [0.05, -0.49], [0.01, -0.28]];
  const curve = new T.CatmullRomCurve3([...outside, ...inside].map(([z, x]) => new V(middle + x * half * side, 0, heelZ + z * length)), true, 'centripetal');
  return {
    name, side, ankle, heelZ, length, middle, size,
    print: curve.getSpacedPoints(M).slice(0, M),
    skin: (q) => footSkin(body, name, q, ankle, ball),
  };
}

/** Ring around the leg at one height, `ease` outside the skin. */
function shaft(body: BodyForm, { name, side, ankle, size }: Foot, y: number, ease: number) {
  const knee = body.joint(name + 'LowerLeg');
  const c = ankle.clone().lerp(knee, Math.max(0, (y - ankle.y) / (knee.y - ankle.y))).setY(y);
  const raw = Array.from({ length: M }, (_, m) => {
    const a = (m / M) * 2 * Math.PI;
    const d = new V(Math.sin(a) * side, 0, -Math.cos(a));
    const hit = body.skin.exit(c, d, y < ankle.y + 0.012 ? 0.05 * size : 0.12);
    return { d, r: hit?.distance ?? 0.042 * size };
  });
  return raw.map(({ d, r }, m) => {
    const round = (raw[(m + 1) % M]!.r + raw[(m + M - 1) % M]!.r + r) / 3;
    return c.clone().addScaledVector(d, Math.max(r, round) + ease);
  });
}

/** Surface from the footprint up to an opening: a rounded toe box, then a rise over the instep. */
function lastSurface(foot: Foot, seat: number, collar: T.Vector3[], box: number, steps: number) {
  const { print, size } = foot;
  const lines = print.map((s, m) => {
    const a = collar[m]!, run = Math.hypot(a.x - s.x, a.z - s.z), rise = a.y - seat;
    const long = smoothstep(run, 0.02, 0.075);
    const tip = lerp(rise * 0.75, box * size, long), front = Math.min(1, (0.03 * size) / Math.max(run, 0.001));
    const fine = Array.from({ length: 41 }, (_, i) => {
      const h = i / 40, k = Math.min(1, h / front), round = Math.pow(Math.max(0, 1 - (1 - k) ** 2.3), 0.52);
      const climb = front < 1 ? Math.max(0, (h - front) / (1 - front)) : 0;
      const y = front < 1 ? tip * round + (rise - tip) * Math.pow(climb, 1.5) : rise * Math.sqrt(Math.max(0, 1 - (1 - h) ** 2));
      return new V(lerp(s.x, a.x, h), seat + y, lerp(s.z, a.z, h));
    });
    // Even spacing over the surface keeps the toe cap smooth.
    const at = [0];
    for (let i = 1; i < fine.length; i++) at.push(at[i - 1]! + fine[i]!.distanceTo(fine[i - 1]!));
    return Array.from({ length: steps + 1 }, (_, r) => {
      const want = (r / steps) * at.at(-1)!, i = Math.max(1, at.findIndex((v) => v >= want - 1e-9));
      return fine[i - 1]!.clone().lerp(fine[i]!, (want - at[i - 1]!) / Math.max(1e-9, at[i]! - at[i - 1]!));
    });
  });
  const rows = Array.from({ length: steps + 1 }, (_, r) => lines.map((line) => line[steps - r]!));
  for (let pass = 0; pass < 3; pass++) for (let r = 1; r < rows.length - 2; r++) rows[r] = rows[r]!.map((q, m) =>
    q.clone().multiplyScalar(0.5).addScaledVector(rows[r]![(m + 1) % M]!, 0.125).addScaledVector(rows[r]![(m + M - 1) % M]!, 0.125)
      .addScaledVector(rows[r - 1]![m]!, 0.125).addScaledVector(rows[r + 1]![m]!, 0.125));
  return rows;
}

const inward = (points: T.Vector3[], amount: number, drop: number) => {
  const c = points.reduce((sum, q) => sum.add(q), new V()).divideScalar(points.length);
  return points.map((q) => q.clone().addScaledVector(q.clone().sub(c).setY(0).normalize(), -amount).add(new V(0, drop, 0)));
};
const flat = (c: T.Color): Paint => () => c;

const patterns: Partial<Record<'boots' | 'sneakers', BootPattern>> = {};
/** The last tall shaft. Dragging a slider passes through many heights. */
let tallBoot: { shaft: number; pattern: BootPattern } | null = null;

/** Shaft height in pattern millimetres. Absent height: the plain ankle boot. */
function shaftOf(design: ShoeDesign, body: BodyForm): number | null {
  if (design.kind !== 'boots' || design.height === undefined) return null;
  const scale = 0.001 * (body.joint('LeftFoot').y / 0.086), knee = (body.joint('LeftLowerLeg').y - body.footBottom) / scale;
  return Math.round(lerp(150, Math.max(170, knee - 45), design.height));
}
/** Height of a tall boot's opening, where trousers tuck in. */
export function bootTop(design: ShoeDesign, body: BodyForm): number | undefined {
  const shaft = shaftOf(design, body);
  return shaft === null ? undefined : body.footBottom + shaft * 0.001 * (body.joint('LeftFoot').y / 0.086);
}

/** Fits a ported pattern to both feet. */
function cutPattern(kind: 'boots' | 'sneakers', design: ShoeDesign, body: BodyForm, out: Garment): ShoeCut {
  const tall = shaftOf(design, body);
  if (tall && tallBoot?.shaft !== tall) tallBoot = { shaft: tall, pattern: bootPattern(tall) };
  const boot = tall ? tallBoot!.pattern : (patterns[kind] ??= kind === 'boots' ? bootPattern() : highTopPattern());
  const color = new T.Color(design.color), sole = new T.Color(design.soleColor);
  const shades: Record<BootRegion, T.Color> = kind === 'boots'
    ? { upper: color, facing: design.laces === false ? color : tone(color, 0.035), rubber: sole, cords: sole.clone().multiplyScalar(0.7), hardware: tone(sole, 0.3), cap: color, stripe: sole }
    : { upper: color, facing: tone(color, 0.04), rubber: sole, cords: sole, hardware: tone(sole, 0.12), cap: tone(sole, 0.03), stripe: color.clone().multiplyScalar(0.7) };
  const shine = tone(color, 0.13), floor = body.footBottom, size = body.joint('LeftFoot').y / 0.086, k = 0.001 * size;
  let ground = floor, covered = floor;
  for (const name of ['Left', 'Right'] as const) {
    const side = name === 'Left' ? 1 : -1, ankle = body.joint(name + 'Foot'), ball = body.joint(name + 'Toes');
    const axis = ball.clone().sub(ankle).setY(0).normalize(), knee = body.joint(name + 'LowerLeg');
    let toe = 0, heel = 0, outside = 0, inside = 0, calf = 0;
    const p = new V();
    for (let i = 0; i < body.count; i++) {
      p.fromArray(body.position, i * 3);
      if (p.x * side < 0 || p.y > floor + 0.165 * size) continue;
      const height = p.y - floor;
      p.sub(ankle);
      const x = side * (axis.z * p.x - axis.x * p.z), z = axis.z * p.z + axis.x * p.x;
      if (height > 0.1 * size) calf = Math.max(calf, x - 0.006 * size, 0.006 * size - x, Math.abs(z) * 0.82);
      if (height > 0.075 * size) continue;
      toe = Math.max(toe, z);
      heel = Math.max(heel, -z);
      outside = Math.max(outside, x);
      inside = Math.max(inside, -x);
    }
    const width = Math.max(0.8 * k, (outside + inside) / 91), length = [toe / 176, heel / 45] as const;
    const shin = Math.max(width, (calf + 0.004) / 33);
    const fitted = boot.position.map(({ x, y, z }) => {
      const across = side * x * lerp(width, shin, smoothstep(y, 100, 160)), up = smoothstep(y, 100, 185);
      const along = z * lerp(z > 0 ? length[0] : length[1], shin, smoothstep(y, 100, 160));
      const p = new V(ankle.x + across * axis.z + along * axis.x, floor + y * lerp((ankle.y - floor) / 77, k, up), ankle.z + along * axis.z - across * axis.x);
      if (!tall || y < 105) return p;
      // Above the ankle a tall shaft follows the leg. What stands off the pattern's plain wall stands off the leg.
      const c = ankle.clone().lerp(knee, clamp((p.y - ankle.y) / (knee.y - ankle.y), 0, 1)).setY(p.y);
      const turn = Math.atan2(x, z + 4), wall = 1 / Math.hypot(Math.sin(turn) / 36.4, Math.cos(turn) / 46), off = Math.hypot(x, z + 4) - wall;
      const way = new V(side * Math.sin(turn) * axis.z + Math.cos(turn) * axis.x, 0, Math.cos(turn) * axis.z - side * Math.sin(turn) * axis.x).normalize();
      const leg = body.skin.exit(c, way, 0.14)?.distance ?? 0.05 * size;
      return p.lerp(c.addScaledVector(way, leg + 0.0085 + Math.max(-4, off) * k), smoothstep(y, 105, 160));
    });
    // Seams meet at the same place, so they share one normal.
    const key = (i: number) => boot.region[i] + boot.position[i]!.toArray().map((v) => Math.round(v * 50)).join();
    const normals = new Map<string, T.Vector3>(), keys = fitted.map((_, i) => key(i)), u = new V(), v = new V();
    const { index } = boot;
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i]!, index[i + 1]!, index[i + 2]!];
      u.subVectors(fitted[b]!, fitted[a]!);
      v.subVectors(fitted[c]!, fitted[a]!);
      u.cross(v).multiplyScalar(side);
      for (const q of [a, b, c]) normals.set(keys[q]!, (normals.get(keys[q]!) ?? new V()).add(u));
    }
    for (const n of normals.values()) n.normalize();
    const paint = new T.Color();
    const ids = fitted.map((q, i) => {
      const at = boot.position[i]!, region = boot.region[i]!;
      paint.copy(shades[region]);
      // A lacquered patch on the toe and one on the counter.
      if (kind === 'boots' && region === 'upper' && at.y > 0 && Math.hypot((at.z - 150) / 17, (at.x - 15) / 11) < 1) paint.copy(shine);
      paint.multiplyScalar(1 - 0.5 * boot.shade[i]!);
      const n = normals.get(keys[i]!) ?? new V(0, 1, 0);
      ground = Math.min(ground, q.y);
      return out.vertex(q, n, paint, boot.uv[i]!, footSkin(body, name, q, ankle, ball));
    });
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [ids[index[i]!]!, ids[index[i + 1]!]!, ids[index[i + 2]!]!];
      if (fitted[index[i]!]!.distanceToSquared(fitted[index[i + 1]!]!) < 1e-14) continue;
      if (design.laces === false && /cords|hardware/.test(boot.region[index[i]!]!)) continue;
      if (side > 0) out.face(a, b, c);
      else out.face(a, c, b);
    }
    covered = floor + (tall ? tall * 0.001 - 0.03 : TOPS[kind]) * size;
  }
  return { lift: floor - ground, covered };
}

/** Lasted shoe: a closed upper on a separate closed sole, with a tongue and laces. */
export function cutShoes(design: ShoeDesign, body: BodyForm, out: Garment): ShoeCut {
  if (design.kind !== 'dress') return cutPattern(design.kind, design, body, out);
  const color = new T.Color(design.color), sole = new T.Color(design.soleColor);
  const shine = tone(color, 0.14), edge = tone(sole, 0.07), dark = color.clone().multiplyScalar(0.45), tongue = color.clone().multiplyScalar(0.72);
  const floor = body.footBottom, size = body.joint('LeftFoot').y / 0.086;
  const dip = 0.008;
  for (const name of ['Left', 'Right'] as const) {
    const foot = measureFoot(body, name, last), { side, print, heelZ, length, middle, skin } = foot;
    const seat = floor + 0.002, ground = floor - last.sole * size;
    const collar = shaft(body, foot, floor + last.opening * size, 0.004);
    collar.forEach((q, m) => { q.y -= dip * size * Math.sin((m / M) * 2 * Math.PI) ** 2; });
    const outer = lastSurface(foot, seat, collar, last.box, 16);
    // The throat sits a leather's thickness below the lacing edges.
    const lacing = last.laces;
    const vamp = 5;
    const throat = (r: number, m: number) => r < vamp && Math.abs(m - TOE) < lacing.half * lerp(1, 0.75, r / vamp);
    const normals = rowNormals(outer, side);
    const cut = outer.map((row, r) => row.map((p, m) => (throat(r, m) ? p.clone().addScaledVector(normals[r]![m]!, -0.0028) : p)));
    const rim = cut[0]!;

    // Upper, lined at the opening and closed under the foot.
    const lipColor = flat(shine);
    strip(out, [{ points: inward(rim, 0.012, -0.03 * size), paint: flat(dark) }, { points: inward(rim, 0.0045, -0.004), paint: flat(dark) }, { points: inward(rim, 0.0026, 0.0004), paint: flat(dark) }], skin, side);
    strip(out, [{ points: inward(rim, 0.0026, 0.0004), paint: lipColor }, { points: rim, paint: lipColor }], skin, side);
    const gloss = (r: number): Paint => (m) => {
      if (throat(r, m)) return tongue;
      const a = (m / M) * 2 * Math.PI, f = r / outer.length;
      const cap = Math.exp(-(((f - 0.76) / 0.075) ** 2)) * (1 - smoothstep(Math.abs(a - Math.PI * 0.87), 0.2, 0.36));
      const counter = Math.exp(-(((f - 0.55) / 0.16) ** 2)) * (1 - smoothstep(Math.abs(a - 0.7), 0.1, 0.2));
      return Math.max(cap, counter) > 0.4 ? shine : color;
    };
    strip(out, cut.map((points, r) => ({ points, paint: gloss(r) })), skin, side);
    fan(out, inward(rim, 0.012, -0.03 * size), new V(0, 1, 0), dark, skin, side);
    fan(out, cut.at(-1)!, new V(0, -1, 0), dark, skin, -side);

    // Sole: its own block with a welt, a side wall and a hollow under the arch.
    const grow = (amount: number, y: number) => print.map((q, m) => {
      const before = print[(m + M - 1) % M]!, after = print[(m + 1) % M]!;
      const normal = new V(after.z - before.z, 0, before.x - after.x).normalize();
      if (normal.dot(q.clone().sub(new V(middle, 0, heelZ + length * 0.5))) < 0) normal.negate();
      return new V(q.x + normal.x * amount, y, q.z + normal.z * amount);
    });
    const tread = (amount: number) => grow(amount, ground).map((q) => {
      const f = (q.z - heelZ) / length;
      q.y += 0.004 * size * smoothstep(f, 0.82, 1);
      q.y += last.arch * size * smoothstep(f, 0.285, 0.3) * (1 - smoothstep(f, 0.4, 0.55));
      return q;
    });
    const top = seat + last.wrap * size, wide = last.welt;
    strip(out, [{ points: grow(-0.006, top + 0.0005), paint: flat(edge) }, { points: grow(wide, top + 0.0005), paint: flat(edge) }], skin, side);
    const mid = lerp(top, ground, 0.5);
    strip(out, [
      { points: grow(wide, top + 0.0005), paint: flat(sole) }, { points: grow(wide + 0.0006, mid), paint: flat(sole) },
    ], skin, side);
    strip(out, [
      { points: grow(wide + 0.0006, mid), paint: flat(edge) }, { points: grow(wide - 0.0012, mid - 0.0022), paint: flat(edge) },
    ], skin, side);
    strip(out, [{ points: grow(wide - 0.0012, mid - 0.0022), paint: flat(sole) }, { points: tread(wide * 0.55), paint: flat(sole) }], skin, side);
    strip(out, [{ points: tread(wide * 0.55), paint: flat(sole) }, { points: tread(-0.014), paint: flat(sole) }], skin, side);
    fan(out, grow(-0.006, top + 0.0005), new V(0, 1, 0), sole, skin, side);
    fan(out, tread(-0.014), new V(0, -1, 0), sole, skin, -side);

    lace(out, outer, normals, lacing, vamp, shine, skin);
  }
  return { lift: last.sole * size, covered: floor + (last.opening - dip) * size - 0.006 };
}

/** Socks reach the calf, or up to the hip as tights. Without shoes they cover the foot too. Returns the height they hide skin below. */
export function addSocks(hex: string, body: BodyForm, out: Garment, shoes: ShoeDesign['kind'] | null, height = 0): number {
  const color = new T.Color(hex), dark = color.clone().multiplyScalar(0.6), rib = tone(color, 0.05);
  const floor = body.footBottom;
  let top = 0;
  for (const name of ['Left', 'Right'] as const) {
    const foot = measureFoot(body, name, { toe: 0.004, point: 0.4, width: 1.02 }), { size, side, skin } = foot;
    const calf = floor + 0.27 * size, hip = body.joint(name + 'UpperLeg'), knee = body.joint(name + 'LowerLeg');
    // Tights end where the legs still have a gap between them.
    const fork = body.skin.exit(new V(0, body.joint('Hips').y, 0), new V(0, -1, 0))?.point.y ?? hip.y - 0.08;
    const high = lerp(calf, fork - 0.02 * size, height), tall = high > knee.y - 0.03;
    top = high;
    const ring = (y: number, ease: number) => {
      if (y <= knee.y) return shaft(body, foot, y, ease);
      const c = knee.clone().lerp(hip, (y - knee.y) / (hip.y - knee.y)).setY(y);
      return Array.from({ length: M }, (_, m) => {
        const a = (m / M) * 2 * Math.PI, d = new V(Math.sin(a) * side, 0, -Math.cos(a));
        return c.clone().addScaledVector(d, (body.skin.exit(c, d, 0.2)?.distance ?? 0.07 * size) + ease);
      });
    };
    // Above the calf the cloth bends exactly like the leg under it.
    const wear: SkinAt = (p) => {
      if (!tall || p.y < calf) return skin(p);
      const { v, w } = body.skin.nearest(p).anchor, width = body.bones.length, row = new Float32Array(width), deltas = new Float32Array(body.morphs.length * 3);
      v.forEach((i, k) => {
        for (let b = 0; b < width; b++) row[b]! += w[k]! * body.weights[i * width + b]!;
        body.morphs.forEach(({ delta }, q) => { for (let a = 0; a < 3; a++) deltas[q * 3 + a]! += w[k]! * delta[i * 3 + a]!; });
      });
      return skinFrom(row, deltas);
    };
    // A little looser at the knee, or the bent joint would poke through.
    const low = floor + (shoes ? TOPS[shoes] - 0.028 : 0.105) * size;
    const n = Math.max(12, Math.round((top - low) / (0.018 * size)));
    const rows: Row[] = Array.from({ length: n + 1 }, (_, r) => {
      const y = lerp(top, low, r / n);
      return { points: ring(y, 0.0022 + 0.0008 * Math.sin(r * 2.1) + (tall ? 0.003 * Math.exp(-(((y - knee.y) / 0.07) ** 2)) : 0)), paint: flat(r < 2 ? rib : color) };
    });
    if (!shoes) for (const points of lastSurface(foot, floor + 0.0008, rows.at(-1)!.points, 0.034, 14).slice(1)) rows.push({ points, paint: flat(color) });
    const rim = rows[0]!.points, end = rows.at(-1)!.points;
    // Turned over at the top, so the tube has thickness.
    strip(out, [{ points: inward(rim, 0.0045, -0.012), paint: flat(dark) }, { points: inward(rim, 0.0016, 0), paint: flat(dark) }, ...rows], wear, side);
    fan(out, inward(rim, 0.0045, -0.012), new V(0, 1, 0), dark, wear, side);
    fan(out, end, new V(0, -1, 0), color, skin, -side);
  }
  return top - 0.008;
}

function rowNormals(rows: T.Vector3[][], twist: number): T.Vector3[][] {
  const normals = rows.map((row) => row.map(() => new V())), u = new V(), v = new V();
  for (let r = 0; r + 1 < rows.length; r++) for (let m = 0; m < M; m++) {
    const d = (m + 1) % M, a = rows[r]!, b = rows[r + 1]!;
    u.subVectors(b[d]!, a[m]!);
    v.subVectors(b[m]!, a[d]!);
    u.cross(v).multiplyScalar(twist);
    for (const n of [normals[r]![m]!, normals[r]![d]!, normals[r + 1]![m]!, normals[r + 1]![d]!]) n.add(u);
  }
  for (const row of normals) for (const n of row) n.normalize();
  return normals;
}

function strip(out: Garment, rows: Row[], skin: SkinAt, twist: number) {
  const normals = rowNormals(rows.map((r) => r.points), twist);
  const ids = rows.map((row, r) => row.points.map((p, m) => out.vertex(p, normals[r]![m]!, row.paint(m), [m / M, r / rows.length], skin(p))));
  for (let r = 0; r + 1 < ids.length; r++) for (let m = 0; m < M; m++) {
    const d = (m + 1) % M, a = ids[r]!, b = ids[r + 1]!;
    if (twist > 0) { out.face(a[m]!, b[d]!, b[m]!); out.face(a[m]!, a[d]!, b[d]!); }
    else { out.face(a[m]!, b[m]!, b[d]!); out.face(a[m]!, b[d]!, a[d]!); }
  }
}

function fan(out: Garment, points: T.Vector3[], n: T.Vector3, color: T.Color, skin: SkinAt, twist: number) {
  const c = points.reduce((sum, p) => sum.add(p), new V()).divideScalar(points.length);
  const middle = out.vertex(c, n, color, [0.5, 0.5], skin(c));
  const ids = points.map((p, m) => out.vertex(p, n, color, [m / points.length, 1], skin(p)));
  ids.forEach((a, m) => {
    const b = ids[(m + 1) % ids.length]!;
    if (twist < 0) out.face(middle, a, b);
    else out.face(middle, b, a);
  });
}

/** A closed cord along a path. */
function cord(out: Garment, points: T.Vector3[], radius: number, color: T.Color, skin: SkinAt, segments = points.length * 3) {
  const path = new T.CatmullRomCurve3(points, false, 'centripetal').getSpacedPoints(segments), sides = 6;
  const across = new V(0, 1, 0);
  const rings = path.map((p, i) => {
    const t = path[Math.min(segments, i + 1)]!.clone().sub(path[Math.max(0, i - 1)]!).normalize();
    across.addScaledVector(t, -across.dot(t));
    if (across.lengthSq() < 1e-6) across.set(1, 0, 0).addScaledVector(t, -t.x);
    const u = across.normalize().clone(), w = new V().crossVectors(t, u);
    return Array.from({ length: sides }, (_, s) => {
      const a = (s / sides) * 2 * Math.PI, n = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a));
      return out.vertex(p.clone().addScaledVector(n, radius), n, color, [i / segments, s / sides], skin(p));
    });
  });
  for (let i = 0; i < segments; i++) for (let s = 0; s < sides; s++) {
    const a = rings[i]![s]!, b = rings[i]![(s + 1) % sides]!, c = rings[i + 1]![s]!, d = rings[i + 1]![(s + 1) % sides]!;
    out.face(a, b, c);
    out.face(c, b, d);
  }
  const first = rings[0]!, end = rings.at(-1)!;
  for (let s = 1; s < sides - 1; s++) {
    out.face(first[0]!, first[s + 1]!, first[s]!);
    out.face(end[0]!, end[s]!, end[s + 1]!);
  }
}

function lace(out: Garment, outer: T.Vector3[][], normals: T.Vector3[][], { rows, half, radius }: Last['laces'], vamp: number, color: T.Color, skin: SkinAt) {
  const eye = (k: number, s: number, up = 1) => {
    const r = lerp(vamp - 1.2, 0.7, k / Math.max(1, rows - 1)), i = Math.min(outer.length - 2, Math.floor(r)), f = r - i;
    const spread = half * lerp(1, 0.75, r / vamp) + 0.35, m = TOE + s * spread, c = Math.floor(m), g = m - c;
    const at = (rows: T.Vector3[][]) => rows[i]![c]!.clone().lerp(rows[i]![c + 1]!, g).lerp(rows[i + 1]![c]!.clone().lerp(rows[i + 1]![c + 1]!, g), f);
    return at(outer).addScaledVector(at(normals).normalize(), radius * up);
  };
  const crown = (k: number, lift: number) => eye(k, -1).lerp(eye(k, 1), 0.5).addScaledVector(normalAt(k), lift);
  const normalAt = (k: number) => normals[Math.round(lerp(vamp - 1, 1, k / Math.max(1, rows - 1)))]![TOE]!;
  for (let k = 0; k < rows; k++) cord(out, [eye(k, -1, 0.2), crown(k, radius), eye(k, 1, 0.2)], radius, color, skin, 6);
}

/** Shoes bend at the ball of the foot and at the ankle, nowhere else. */
function footSkin(body: BodyForm, name: string, p: T.Vector3, ankle: T.Vector3, ball: T.Vector3): Skin {
  const row = new Float32Array(body.bones.length);
  const toes = smoothstep(p.z, ball.z - 0.022, ball.z + 0.022) * (1 - smoothstep(p.y, ankle.y * 0.8, ankle.y));
  const leg = smoothstep(p.y, ankle.y + 0.005, ankle.y + 0.06);
  row[body.bones.indexOf(name + 'Toes')] = toes;
  row[body.bones.indexOf(name + 'LowerLeg')] = leg * (1 - toes);
  row[body.bones.indexOf(name + 'Foot')] = (1 - leg) * (1 - toes);
  const deltas = new Float32Array(body.morphs.length * 3);
  // Boot shafts and socks grow with the calf.
  if (leg > 0) {
    const { v, w } = body.skin.nearest(p).anchor;
    body.morphs.forEach(({ delta }, m) => {
      for (let k = 0; k < v.length; k++) for (let a = 0; a < 3; a++) deltas[m * 3 + a]! += leg * w[k]! * delta[v[k]! * 3 + a]!;
    });
  }
  return skinFrom(row, deltas);
}
