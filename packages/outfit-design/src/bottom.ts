import * as T from 'three';
import type { BottomDesign } from '@character-studio/shared-types';
import type { Anchor, BodyForm, Surface } from './body.js';
import { trouserFolds } from './humanoit/folds.js';
import { pressFolds, Sheet, sweep, type Fold } from './sheet.js';
import { LINE } from './top.js';
import { drapeOutline } from './top.js';

/** Palette entry of the band along a skirt's hem. */
export const HEM = 2;
const V = T.Vector3;
const { lerp, smoothstep } = T.MathUtils;

export interface BottomCut {
  sheet: Sheet;
  folds: Fold[];
  hem: number;
  waist: number;
  crotch: number;
  /** Legs stay visible under a skirt. */
  free: boolean;
}

export function cutBottom(design: BottomDesign, body: BodyForm, shoes: Surface | null, tuck?: number): BottomCut {
  const sheet = new Sheet();
  const { skin, trunk } = body;
  const hips = body.joint('Hips'), knee = body.joint('LeftLowerLeg'), foot = body.joint('LeftFoot'), spine = body.joint('Spine');
  const size = hips.y / 0.871;
  const skirt = design.kind === 'skirt';
  const o = new V(), d = new V();
  const fork = skin.exit(o.set(0, hips.y, 0), new V(0, -1, 0))?.point.y ?? hips.y - 0.07;
  const waist = lerp(hips.y, spine.y, 1.06);
  const crotch = fork - lerp(0.005, 0.03, design.fit) * size;
  const ankle = foot.y * 0.74;
  // Long trousers end inside a tall boot.
  const tucked = tuck !== undefined && design.kind === 'trousers' ? tuck : null;
  const cutHem = skirt ? lerp(fork - 0.05, ankle + 0.03, design.length)
    : design.kind === 'shorts' ? lerp(lerp(fork, knee.y, 0.32), knee.y - 0.05, design.length)
      : lerp(lerp(knee.y, foot.y, 0.42), ankle, design.length);
  const hem = tucked === null ? cutHem : Math.max(cutHem, tucked - 0.045 * size);
  const ease = lerp(0.0065, 0.026, design.fit);

  const HALF = 38, N = HALF * 2;
  const angle = (c: number) => { const k = c <= HALF ? c : c - N; const a = (k / HALF) * Math.PI; return Math.atan2(Math.sin(a) * 1.3, Math.cos(a)); };
  const base = skirt ? hem : crotch;
  const count = Math.max(5, Math.round((waist - base) / (0.0105 * size)));
  const levels = Array.from({ length: count + 1 }, (_, r) => lerp(waist, base, r / count));
  levels.splice(1, 0, waist - 0.004);
  if (skirt) levels.splice(-1, 0, hem + 0.0045);
  const angles = Array.from({ length: N }, (_, c) => angle(c));
  const outline: number[][] = [];
  const held: (Anchor | null)[][] = [];
  for (const y of levels) {
    const free = y < fork + 0.015;
    const hits = angles.map((a) => {
      o.set(0, y, 0);
      d.set(Math.sin(a), 0, Math.cos(a));
      return free ? trunk.reach(o, d, 0.3) : trunk.exit(o, d, 0.4);
    });
    held.push(hits.map((h) => (free ? null : h?.anchor ?? null)));
    outline.push(drapeOutline(hits.map((h) => h?.distance ?? null), angles));
  }
  const hang = skirt ? 1 : lerp(0.55, 0.95, design.fit);
  for (let r = 1; r < levels.length; r++) for (let c = 0; c < N; c++) {
    const above = outline[r - 1]![c]!, own = outline[r]![c]!;
    if (above > own) outline[r]![c] = lerp(own, above, skirt ? 1 : Math.pow(hang, (levels[r - 1]! - levels[r]!) / 0.06));
  }
  const rings = levels.map((y, r) => Array.from({ length: N }, (_, c) => {
    const a = angles[c]!, drop = waist - y;
    d.set(Math.sin(a), 0, Math.cos(a));
    const settle = lerp(0.4, 1, smoothstep(drop, 0, 0.1));
    let radius = outline[r]![c]! + ease * settle;
    if (skirt) {
      const fall = smoothstep(drop, 0.03, Math.max(0.2, waist - hem)) * (waist - hem);
      radius += fall * (0.08 + 0.55 * design.flare);
      const pleats = Math.round(lerp(9, 13, design.flare));
      radius += Math.cos((c / N) * 2 * Math.PI * pleats) * lerp(0.002, 0.026, smoothstep(drop, 0.02, 0.45)) * (0.45 + design.flare);
    }
    const p = d.clone().multiplyScalar(radius).setY(y);
    return sheet.add(p, held[r]![c] ?? trunk.nearest(p).anchor, d, { part: 'hips', s: angleArc(a) * size, t: y }, [c / N, drop / 1.1]);
  }));
  const trim = skirt && design.hemColor ? hem + lerp(0.02 * size, 0.5 * (waist - hem), design.hemWidth ?? 0.2) : -Infinity;
  // Quads take one color each, so the band ends at the nearest row.
  sheet.weave(rings, true, (row) => ((levels[row]! + levels[row + 1]!) / 2 < trim ? HEM : skirt && row === rings.length - 2 ? LINE : 0));

  if (!skirt) {
    const last = rings.at(-1)!;
    const seam = 9;
    const front = sheet.position[last[0]!]!, back = sheet.position[last[HALF]!]!;
    // The inseam runs from center front to center back just below the body.
    const under = Array.from({ length: seam }, (_, i) => {
      const t = (i + 1) / (seam + 1);
      const p = front.clone().lerp(back, t);
      p.x = 0;
      p.y = crotch - 0.004 * Math.sin(Math.PI * t);
      return sheet.add(p, skin.nearest(p).anchor, new V(0, -1, 0), { part: 'hips', s: 0, t: crotch }, [0.5 * t, 0.2]);
    });
    for (const [side, name] of [[1, 'Left'], [-1, 'Right']] as const) {
      const outer = Array.from({ length: HALF + 1 }, (_, c) => last[side > 0 ? c : (N - c) % N]!);
      // Front center, around the outside, back center, then home along the inseam.
      const loop = [...outer, ...under.slice().reverse()];
      const M = loop.length;
      const top = body.joint(name + 'UpperLeg'), mid = body.joint(name + 'LowerLeg'), low = body.joint(name + 'Foot');
      const axis = (y: number) => (y > mid.y ? top.clone().lerp(mid, (top.y - y) / (top.y - mid.y)) : mid.clone().lerp(low, (mid.y - y) / (mid.y - low.y))).setY(y);
      const start = axis(crotch);
      const seen = loop.map((i) => {
        const p = sheet.position[i]!;
        return Math.atan2((p.x - start.x) * side, p.z - start.z);
      });
      const zero = seen[0]!;
      let previous = zero;
      const unrolled = seen.map((a) => {
        while (a < previous - Math.PI) a += 2 * Math.PI;
        while (a > previous + Math.PI) a -= 2 * Math.PI;
        previous = a;
        return a;
      });
      const across = (m: number) => ((m / M) * 2 * Math.PI > Math.PI * 1.55 ? m / M - 1 : m / M) * 2 * Math.PI * 0.06 * size;
      loop.forEach((i, m) => sheet.seams.set(i, [...(sheet.seams.get(i) ?? []), { part: name, s: across(m), t: crotch }]));
      const steps = Math.max(8, Math.round((crotch - hem) / (0.0118 * size)));
      const heights = [...Array.from({ length: steps }, (_, r) => lerp(crotch, hem + 0.009, (r + 1) / steps)), hem + 0.0045, hem];
      const found = heights.map((y) => {
        const center = axis(y);
        const even = smoothstep(crotch - y, 0.0, 0.16 * size);
        const dirs = unrolled.map((a, m) => {
          const b = lerp(a, zero + (m / M) * 2 * Math.PI, even);
          return new V(Math.sin(b) * side, 0, Math.cos(b));
        });
        const hits = dirs.map((v) => trunk.exit(center, v, 0.2));
        return { y, center, dirs, r0: hits.map((h) => h?.distance ?? 0.06), r: hits.map((h) => h?.distance ?? 0.06), anchors: hits.map((h) => h?.anchor ?? null) };
      });
      // Fall straight from the thigh and calf; the slim cut follows the leg more closely.
      const keep = lerp(0.62, 0.97, design.fit);
      for (let r = 0; r < found.length; r++) {
        const row = found[r]!, above = r ? found[r - 1]!.r : null;
        const mean = row.r.reduce((a, b) => a + b, 0) / M;
        row.r = row.r.map((own, m) => {
          const round = Math.max(own, lerp(own, mean, 0.5));
          return above ? Math.max(round, lerp(round, above[m]!, Math.pow(keep, 0.2))) : round;
        });
      }
      const loops = [loop, ...found.map(({ y, center, dirs, r, r0, anchors }) => dirs.map((dir, m) => {
        const down = (crotch - y) / Math.max(0.01, crotch - ankle);
        const open = smoothstep(down, 0.25, 1);
        let radius = r[m]! + ease * lerp(1, 0.85, down) + design.flare * 0.075 * size * open;
        // Never narrower than the trouser leg looks right over a shoe.
        if (y < knee.y) radius = Math.max(radius, lerp(0.045, 0.058, design.fit) * size * smoothstep(knee.y - y, 0, 0.3));
        if (tucked !== null) radius = lerp(r0[m]! + 0.0035, radius, smoothstep(y, tucked + 0.004, tucked + 0.05 * size));
        const boot = tucked === null ? shoes?.reach(center, dir, radius + 0.03) : null;
        if (boot) radius = Math.max(radius, boot.distance + 0.005);
        const p = center.clone().addScaledVector(dir, radius);
        // The legs part gradually below the seam and never cross the middle.
        const inner = 0.0022 + 0.02 * smoothstep(crotch - y, 0.02, 0.3) * (1 - design.fit * 0.6);
        if (p.x * side < inner) p.x = side * inner;
        return sheet.add(p, anchors[m] ?? skin.nearest(p).anchor, dir, { part: name, s: across(m), t: y }, [m / M, 0.2 + down * 0.8]);
      }))];
      sheet.weave(loops, true, (row) => (row === loops.length - 2 ? LINE : 0));
    }
  }

  sheet.smooth(skirt ? 2 : 4);
  sheet.clear(skin, 0.0048);
  sheet.smooth(1, 0.35);
  const pleats = Math.round(lerp(9, 13, design.flare));
  const folds: Fold[] = skirt
    ? Array.from({ length: pleats }, (_, n) => {
      const c = Math.round(((n + 0.3) / pleats) * N) % N, a = angleArc(angles[c]!) * size;
      return { part: 'hips', kind: 'rim' as const, width: 0.006 * size, height: 0, path: [[a, hem + 0.012], [a, waist - 0.05]] as [number, number][] };
    })
    : legFolds(design, { crotch, knee: knee.y, ankle, hem, size });
  // Pattern height as the ported folds expect it: 332 at the fork, 620 at the knee, 1020 at the ankle.
  const drop = (y: number) => (y > knee.y ? lerp(332, 620, (crotch - y) / (crotch - knee.y)) : lerp(620, 1020, (knee.y - y) / (knee.y - foot.y)));
  const deep = 0.001 * size * lerp(0.4, 0.8, design.fit);
  pressFolds(sheet, folds, skirt ? undefined : ({ part, s, t }) => (part === 'Left' || part === 'Right'
    ? deep * trouserFolds(s / (0.06 * size) + Math.PI / 2, drop(t), part === 'Left' ? 1 : -1, hem < ankle + 0.03) * smoothstep(t, hem, hem + 0.03) : 0));
  // Waistband.
  sheet.chart.forEach(({ part, t }, i) => {
    if (part === 'hips' && t > waist - 0.034 * size) sheet.relief[i]! += 0.0016;
  });
  sheet.emboss();
  sheet.clear(skin, 0.0034);
  return { sheet, folds, hem, waist, crotch, free: skirt };
}

/** Distance along the hip for a direction around it. */
const angleArc = (a: number) => a * 0.125;

interface Marks { crotch: number; knee: number; ankle: number; hem: number; size: number }

/** Leg pattern: s runs from the front crease outward around the leg, t is height. */
function legFolds(design: BottomDesign, { crotch, knee, ankle, hem, size: k }: Marks): Fold[] {
  const loose = lerp(0.8, 1.45, design.fit), folds: Fold[] = [];
  const one = (part: 'Left' | 'Right', path: [number, number][], width: number, height: number, kind?: Fold['kind']) => {
    if (Math.min(...path.map((p) => p[1])) >= hem + 0.012) folds.push({ part, kind, path: sweep(path), width: width * 0.001 * k, height: height * 0.001 * k * loose });
  };
  const line = (path: [number, number][], width: number, height: number, kind?: Fold['kind']) => {
    one('Left', path, width, height, kind);
    one('Right', path.map(([s, t]) => [s, t + 0.01 * k]), width, height, kind);
  };
  const hip = (path: [number, number][], width: number, height: number) => {
    for (const side of [1, -1]) folds.push({ part: 'hips', path: sweep(path.map(([s, t]) => [s * side, t + (side < 0 ? 0.008 * k : 0)])), width: width * 0.001 * k, height: height * 0.001 * k * loose });
  };
  // Pulls that fan out from the crotch over the hips and thighs.
  hip([[0.016 * k, crotch + 0.014], [0.05 * k, crotch + 0.034 * k], [0.12 * k, crotch + 0.072 * k]], 8, 4.5);
  hip([[0.37 * k, crotch + 0.02 * k], [0.32 * k, crotch + 0.04 * k], [0.25 * k, crotch + 0.085 * k]], 8, 4.5);
  one('Left', [[-0.004 * k, crotch - 0.02 * k], [0.05 * k, crotch - 0.05 * k], [0.092 * k, crotch - 0.11 * k]], 8, 4.5);
  one('Left', [[-0.02 * k, crotch - 0.075 * k], [0.008 * k, crotch - 0.17 * k], [0.03 * k, crotch - 0.27 * k]], 7.5, 0, 'rim');
  one('Right', [[-0.006 * k, crotch - 0.03 * k], [0.03 * k, crotch - 0.1 * k], [0.058 * k, crotch - 0.21 * k]], 9, 4.5);
  one('Right', [[0.0, crotch - 0.012 * k], [0.05 * k, crotch - 0.03 * k], [0.1 * k, crotch - 0.07 * k]], 6, 0, 'shade');
  // A long light plane down the outside, bent at the knee.
  const shin = Math.max(hem, ankle) + 0.06 * k;
  const plane = (part: string, path: [number, number][], width: number, kind: Fold['kind'] = 'rim') => folds.push({ part, kind, full: true, width: width * k, height: 0, path: sweep(path.map(([s, t]) => [s * k, t])) });
  for (const part of ['Left', 'Right']) plane(part, [[0.149, crotch + 0.02], [0.146, lerp(crotch, knee, 0.5)], [0.152, knee + 0.03 * k], [0.146, knee - 0.02 * k], [0.149, Math.min(shin, knee - 0.05 * k)], [0.149, hem - 0.03]], 0.031);
  for (const side of [1, -1]) plane('hips', [[side * 0.196, crotch - 0.03], [side * 0.196, crotch + 0.12 * k], [side * 0.196, crotch + 0.3 * k]], 0.031);
  // Fly and center-back seam.
  plane('hips', [[0, crotch + 0.004], [0, crotch + 0.3 * k]], 0.0009, 'shade');
  plane('hips', [[0.3912, crotch + 0.004], [0.3912, crotch + 0.3 * k]], 0.0014, 'shade');
  // Seat: shaded pulls fan out from the fork.
  for (const [s1, t1, s2, t2, w] of [[0.31, 0.034, 0.24, 0.028, 5], [0.33, 0.06, 0.27, 0.085, 4.5]] as const) for (const side of [1, -1])
    folds.push({ part: 'hips', kind: 'shade', width: w * 0.001 * k, height: 0, path: sweep([[side * 0.38 * k, crotch + 0.03 * k], [side * s1 * k, crotch + t1 * k], [side * s2 * k, crotch + t2 * k]]) });
  line([[0.286 * k, crotch - 0.02 * k], [0.262 * k, crotch - 0.09 * k], [0.226 * k, crotch - 0.22 * k]], 8, 0, 'shade');
  line([[0.28 * k, crotch - 0.03 * k], [0.24 * k, crotch - 0.05 * k], [0.205 * k, crotch - 0.1 * k]], 5, 0, 'shade');
  // Hollow of the knee: cloth gathers in a V.
  line([[0.2 * k, knee + 0.055 * k], [0.225 * k, knee + 0.0], [0.27 * k, knee - 0.052 * k]], 9, 0, 'shade');
  line([[0.29 * k, knee + 0.03 * k], [0.262 * k, knee - 0.012 * k], [0.235 * k, knee - 0.062 * k]], 7, 0, 'shade');
  line([[0.285 * k, knee - 0.07 * k], [0.27 * k, knee - 0.12 * k], [0.262 * k, knee - 0.2 * k]], 6, 0, 'shade');
  // Knee: cloth catches at the inside and outside, deeper behind.
  one('Left', [[0.118 * k, knee + 0.045 * k], [0.07 * k, knee + 0.012 * k], [0.026 * k, knee - 0.06 * k]], 8.5, 5);
  one('Left', [[-0.03 * k, knee + 0.03 * k], [0.01 * k, knee + 0.05 * k], [0.05 * k, knee + 0.1 * k]], 7.5, 4.5);
  one('Right', [[0.116 * k, knee + 0.012 * k], [0.072 * k, knee + 0.024 * k], [0.02 * k, knee + 0.075 * k]], 8.5, 5);
  one('Right', [[-0.03 * k, knee - 0.01 * k], [0.012 * k, knee - 0.05 * k], [0.05 * k, knee - 0.14 * k]], 8, 4.5);
  line([[0.24 * k, knee + 0.012 * k], [0.19 * k, knee + 0.002], [0.13 * k, knee + 0.04 * k]], 8, 5);
  line([[0.24 * k, knee - 0.02 * k], [0.19 * k, knee - 0.045 * k], [0.14 * k, knee - 0.12 * k]], 8, 5);
  // Long trousers stack where the hem meets the shoe.
  if (hem < ankle + 0.03) {
    line([[0.12 * k, hem + 0.15 * k], [0.07 * k, hem + 0.115 * k], [0.0, hem + 0.1 * k]], 7.5, 5);
    line([[-0.034 * k, hem + 0.1 * k], [0.02 * k, hem + 0.066 * k], [0.08 * k, hem + 0.056 * k]], 7.5, 6);
    line([[0.116 * k, hem + 0.045 * k], [0.08 * k, hem + 0.028 * k], [0.02 * k, hem + 0.034 * k]], 6.5, 5);
    line([[0.24 * k, hem + 0.09 * k], [0.19 * k, hem + 0.06 * k], [0.12 * k, hem + 0.05 * k]], 7.5, 5);
  } else {
    one('Left', [[-0.02 * k, hem + 0.1 * k], [0.01 * k, hem + 0.05 * k], [0.03 * k, hem + 0.018 * k]], 7, 0, 'shade');
    one('Right', [[0.09 * k, hem + 0.13 * k], [0.06 * k, hem + 0.08 * k], [0.045 * k, hem + 0.02 * k]], 8, 3.5);
  }
  return folds;
}
