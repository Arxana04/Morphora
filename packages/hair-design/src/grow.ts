import * as T from 'three';
import type { HairDesign } from '@character-studio/shared-types';
import { curlPath } from './curl.js';
import { direction, type HairField } from './field.js';
import { INHERITED_HAIR_PROFILES } from './profiles.js';

export interface GrownLock {
  depthScale?:number;
  twist?:number;
  tip?:number;
  name: string;
  /** Metres in the head joint's frame, root first. */
  path: T.Vector3[];
  /** Half width at the widest section, metres. */
  width: number;
  /** Fraction of the path held against the scalp or a tie. It never swings. */
  anchor: number;
  accent: boolean;
  /** Cut straight across instead of tapering to a point. */
  blunt?: boolean;
  /** Fraction of the path that keeps its full width. */
  full?: number;
  /** Width at the root as a fraction of the widest section. */
  root?: number;
  /** Belongs to the close-cropped sides, which have a color of their own. */
  undercut?: boolean;
  /** Grows out of one continuous mass. 0 is lit from above, 1 sits in the shadow along the lower edge. */
  mass?: number;
}

type LockOptions = Pick<GrownLock, 'blunt' | 'root' | 'full' | 'undercut' | 'mass'> & { accent?: boolean };
export interface HairTie {
  center: T.Vector3;
  axis: T.Vector3;
  radius: number;
}
export interface Growth {
  locks: GrownLock[];
  ties: HairTie[];
}

const V = T.Vector3;
const { clamp, lerp, smoothstep } = T.MathUtils;
const RAD = Math.PI / 180;
const STATIONS = 25;

/** Small deterministic generator: the same design always grows the same hair. */
export function random(seed: number) {
  let s = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hairline elevation (radians) by azimuth: forehead, temple, over the ear, nape. */
export function hairline(az: number) {
  const a = Math.abs(((az / RAD + 540) % 360) - 180);
  const stops: [number, number][] = [[0, 31], [38, 30], [62, 17], [84, 4], [108, -6], [140, -38], [180, -48]];
  for (let i = 1; i < stops.length; i++) {
    const [x1, y1] = stops[i]!;
    if (a > x1) continue;
    const [x0, y0] = stops[i - 1]!;
    return lerp(y0, y1, smoothstep(a, x0, x1)) * RAD;
  }
  return -48 * RAD;
}

/** Lower edge of the main mass above an undercut. The forehead keeps its hairline. */
export function undercutLine(az: number) {
  const a = Math.abs(((az / RAD + 540) % 360) - 180);
  const stops: [number, number][] = [[50, 26], [66, 21], [100, 17], [140, -1], [180, -11]];
  if (a <= 50) return hairline(az);
  for (let i = 1; i < stops.length; i++) {
    const [x0, y0] = stops[i - 1]!, [x1, y1] = stops[i]!;
    if (a <= x1) return Math.max(hairline(az), lerp(y0, y1, smoothstep(a, x0, x1)) * RAD);
  }
  return -11 * RAD;
}

/** Lower edge of the main mass of one design. Sideburns pull it down in front of the ears. */
export function lineOf({ undercutColor, sideburns = 0 }: Pick<HairDesign, 'undercutColor' | 'sideburns'>) {
  const line = undercutColor ? undercutLine : hairline;
  if (!sideburns) return line;
  return (az: number) => {
    const a = Math.abs(((az / RAD + 540) % 360) - 180);
    return line(az) - 26 * RAD * sideburns * smoothstep(a, 68, 78) * (1 - smoothstep(a, 90, 98));
  };
}

/** Whorl-centred frame. Hair radiates from here, which is what sells a crown. */
class Crown {
  readonly axis: T.Vector3;
  readonly front: T.Vector3;
  readonly left: T.Vector3;
  constructor(part: number, private readonly line = hairline) {
    this.axis = direction((180 - part * 62) * RAD, (72 - Math.abs(part) * 8) * RAD);
    this.front = new V(0, 0, 1).addScaledVector(this.axis, -this.axis.z).normalize();
    this.left = new V().crossVectors(this.axis, this.front);
    if (this.left.x < 0) this.left.negate();
  }
  dir(theta: number, phi: number) {
    return new V().copy(this.axis).multiplyScalar(Math.cos(phi)).addScaledVector(this.radial(theta), Math.sin(phi));
  }
  tangent(theta: number, phi: number) {
    return new V().copy(this.axis).multiplyScalar(-Math.sin(phi)).addScaledVector(this.radial(theta), Math.cos(phi));
  }
  private radial(theta: number) {
    return new V().copy(this.front).multiplyScalar(Math.cos(theta)).addScaledVector(this.left, Math.sin(theta));
  }
  /** Polar angle where this heading meets the hairline. */
  edge(theta: number) {
    for (let phi = 10; phi < 175; phi += 2) {
      const d = this.dir(theta, phi * RAD);
      if (Math.asin(clamp(d.y, -1, 1)) < this.line(Math.atan2(d.x, d.z))) return phi * RAD;
    }
    return 130 * RAD;
  }
}

interface Strand {
  root: T.Vector3;
  heading: T.Vector3;
  length: number;
  /** Fraction of the length that lies on the scalp before the lock falls free. */
  hug: number;
  /** How strongly the lock leaves the head once free. 0 drops, 1 stands out. */
  lift: number;
  gravity: number;
  offset: number;
  /** Height of the root above the scalp, for tufts that leave a thicker mass. */
  base?: number;
  /** Bend of the free end. Positive flicks away from the head. */
  flick: number;
  /** Sideways pull on the free part. */
  sweep?: T.Vector3;
  /** Sideways S-bend of the tip, metres. */
  sway?: T.Vector3;
  front?: boolean;
  /** Optional natural gravity-aware rest physics (omitted on legacy saved designs). */
  naturalPhysics?: boolean;
  stiffness?: number;
  gravityOverride?: number;
  flowBias?: T.Vector3;
}

function grow(field: HairField, s: Strand): { path: T.Vector3[]; anchor: number } {
  const base = s.base ?? 0;
  const p = field.scalp(s.root, base || -0.004);
  const path = [p.clone()];
  const step = s.length / (STATIONS - 1);
  const v = s.heading.clone().normalize();
  const out = new V();
  const freeLen = Math.max(0, s.length * (1 - s.hug));
  const lengthSag = smoothstep(freeLen, 0.05, 0.34);
  const settle = (q: T.Vector3, clearance: number) => field.resolve(q, clearance, 0.01 + s.offset * 0.5, s.front);
  for (let i = 1; i < STATIONS; i++) {
    const t = i / (STATIONS - 1);
    const clearance = base + (s.offset - base) * smoothstep(t, 0, 0.14);
    const free = smoothstep(t, s.hug * 0.8, s.hug + 0.12);
    out.subVectors(p, field.center).normalize();
    // Below the jaw "outward" is horizontal, or long hair would flare from the skull centre.
    const low = smoothstep(field.center.y - p.y, 0.03, 0.12);
    out.y *= 1 - low;
    out.normalize();
    // Follow the skull first: cancel outward motion and any gap that has opened.
    const gap = field.height(p) - clearance;
    v.addScaledVector(out, -(1 - free) * (v.dot(out) + clamp(gap * 24, -0.5, 0.5)));

    if (s.naturalPhysics) {
      // Continuous gravity-aware rest geometry calibrated from Morphora's approved authored hair assets.
      const baseProf = s.length > 0.34
        ? INHERITED_HAIR_PROFILES.long
        : s.length > 0.19
          ? INHERITED_HAIR_PROFILES.medium
          : INHERITED_HAIR_PROFILES.short;
      const stiff = clamp(s.stiffness ?? lerp(baseProf.stiffness, 0.22, lengthSag * 0.6), 0, 1);
      const grav = clamp(s.gravityOverride ?? baseProf.gravity, 0, 1);
      const compliance = lerp(1.55, 0.16, stiff);
      const tipProgress = clamp((t - s.hug * 0.72) / Math.max(0.15, 1 - s.hug * 0.72), 0, 1);
      const arcWeight = 0.25 + 0.75 * tipProgress;
      const effectiveGravity = lerp(s.gravity, Math.max(s.gravity, 0.88), lengthSag * (1 - stiff * 0.78))
        * (0.35 + 1.1 * grav) * compliance * (0.45 + 0.95 * lengthSag) * arcWeight;
      v.y -= free * effectiveGravity * step * 36;

      // Outward lift establishes root volume only; long soft locks follow their resting curve instead of flaring.
      const liftDamp = lerp(1, 0.22, lengthSag * (1 - stiff * 0.82)) * (1 - grav * 0.35 * (1 - stiff));
      const rootWindow = 1 - smoothstep(t, Math.min(0.32, s.hug + 0.08), Math.min(0.62, s.hug + 0.32));
      v.addScaledVector(out, s.lift * liftDamp * step * 52 * free * rootWindow);
      // Tip flick affects the terminal section only, never redirecting the entire lock.
      v.addScaledVector(out, s.flick * lerp(1, 0.42, lengthSag * (1 - stiff * 0.7)) * step * 34 * smoothstep(t, 0.66, 1));

      if (s.flowBias) {
        v.addScaledVector(s.flowBias, step * 18 * free * (0.4 + 0.6 * arcWeight));
      }
      if (s.sweep) {
        // Decay lateral sweep gently with free length to prevent uncontrolled spreading / tentacles.
        const sweepDamp = lerp(1, 0.38, lengthSag * (1 - stiff * 0.55));
        v.addScaledVector(s.sweep, step * 20 * free * sweepDamp * (1 - 0.55 * tipProgress));
      }
      // Coherently gather long hair near the neck/shoulders instead of flaring laterally.
      const gather = low * step * (62 + 28 * lengthSag * (1 - stiff * 0.5));
      v.x -= gather * Math.sign(p.x) * Math.max(0, Math.abs(p.x) - 0.082);
    } else {
      v.y -= free * s.gravity * step * 34;
      // Release gradually so a spike arcs out of the scalp instead of kinking.
      v.addScaledVector(out, s.lift * step * 55 * free * (1 - smoothstep(t, s.hug + 0.12, s.hug + 0.5)));
      v.addScaledVector(out, s.flick * step * 40 * smoothstep(t, 0.5, 1));
      if (s.sweep) v.addScaledVector(s.sweep, step * 22 * free);
      // Long hair gathers behind or in front of the shoulders.
      v.x -= low * step * 60 * Math.sign(p.x) * Math.max(0, Math.abs(p.x) - 0.085);
    }
    v.normalize();
    const next = p.clone().addScaledVector(v, step);
    if (settle(next, clearance)) {
      // Slide along the surface. Re-normalizing keeps the authored length.
      v.subVectors(next, p);
      if (v.lengthSq() < 1e-12) v.set(0, -1, 0);
      v.normalize();
      next.copy(p).addScaledVector(v, step);
      settle(next, clearance);
    }
    p.copy(next);
    path.push(p.clone());
  }
  // The tip first leans against the bend, then hooks into it. Ported from Humanoit's sweepTip (MIT).
  if (s.sway) path.forEach((q, i) => {
    const t = clamp((i / (STATIONS - 1) - 0.3) / 0.7, 0, 1);
    q.addScaledVector(s.sway!, t * t * (1.85 * t - 0.85));
  });
  return { path, anchor: clamp(s.hug * 0.9, 0.12, 0.75) };
}

function relax(path: T.Vector3[], passes: number) {
  for (let k = 0; k < passes; k++) {
    const prior = path.map((p) => p.clone());
    for (let i = 1; i < path.length - 1; i++)
      path[i]!.copy(prior[i]!).multiplyScalar(0.5).addScaledVector(prior[i - 1]!, 0.25).addScaledVector(prior[i + 1]!, 0.25);
  }
  return path;
}

/** Follows the scalp from a root to a tie, as combed-back hair does. */
function comb(field: HairField, root: T.Vector3, tie: T.Vector3, offset: number) {
  const angle = root.angleTo(tie);
  const path: T.Vector3[] = [];
  const n = 15;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const d = angle < 1e-4 ? tie.clone() : root.clone().multiplyScalar(Math.sin((1 - t) * angle) / Math.sin(angle))
      .addScaledVector(tie, Math.sin(t * angle) / Math.sin(angle));
    path.push(field.scalp(d.normalize(), lerp(-0.003, offset + 0.006 * smoothstep(t, 0.6, 1), smoothstep(t, 0, 0.15))));
  }
  return path;
}

export function growHair(design: HairDesign, field: HairField): Growth {
  const rnd = random(design.seed);
  const jitter = (amount = 1) => (rnd() * 2 - 1) * amount * design.variation;
  const crown = new Crown(design.part, lineOf(design));
  const locks: GrownLock[] = [];
  const ties: HairTie[] = [];
  const cm = 0.01;
  const { style, volume, spike } = design;
  const tied = style === 'ponytail' || style === 'twinTails';
  const straight = style === 'hime' || style === 'bob';
  // Activate gravity-aware rest geometry on new/active designs while keeping legacy saves byte-identical.
  const naturalPhysics = design.shade !== undefined
    || design.stiffness !== undefined
    || design.gravity !== undefined
    || design.flow !== undefined
    || design.layering !== undefined;

  const flowVec = (root: T.Vector3): T.Vector3 | undefined => {
    if (!design.flow || design.flow === 'down') return undefined;
    if (design.flow === 'forward') return new V(0, -0.35, 0.92).normalize();
    if (design.flow === 'backward') return new V(0, -0.25, -0.95).normalize();
    return new V(Math.sign(root.x || 1) * 0.92, -0.38, 0).normalize();
  };

  const add = (name: string, s: Strand, width: number, options: LockOptions = {}) => {
    const pick = rnd();
    const noise = rnd() * 2 - 1;
    const strand: Strand = naturalPhysics ? {
      ...s,
      naturalPhysics: true,
      stiffness: design.stiffness,
      gravityOverride: design.gravity,
      flowBias: flowVec(s.root),
    } : s;
    let { path, anchor } = grow(field, strand);
    path = relax(path, 2);
    if (design.curlRadius > 0) {
      path = curlPath(path, {
        radius: design.curlRadius / 1000,
        pitch: design.curlPitch / 1000,
        start: Math.max(design.curlStart, 0.1),
        noise: noise * design.variation,
        side: path[path.length - 1]!.x < 0 ? -1 : 1,
      });
      for (let i = 2; i < path.length; i++) field.resolve(path[i]!, 0.002, 0.006, s.front);
      relax(path, 1);
    }
    // Longer locks carry more hair, and keep it for more of their length.
    const long = smoothstep(s.length, 0.2, 0.5);
    locks.push({
      name, path, anchor, width: width * (1 + 0.45 * long), blunt: options.blunt, root: options.root, full: options.full ?? lerp(0.35, 0.6, long),
      ...(options.undercut && { undercut: true }), ...(style === 'tousled' && { mass: options.mass ?? 0 }), accent: options.accent ?? pick < design.accentAmount,
    });
  };

  if (style !== 'custom') {
    const tieDirs = style === 'ponytail'
      ? [direction(180 * RAD, lerp(-22, 62, design.tieHeight) * RAD)]
      : style === 'twinTails'
        ? [1, -1].map((side) => direction(side * 128 * RAD, lerp(-20, 52, design.tieHeight) * RAD))
        : [];

    // Rings run from the crown to the hairline. Outer rings lie underneath.
    const rings = style === 'tousled' ? [] : tied ? [
      // Tied hair is combed from the hairline up, and from the crown back, to the tie.
      { at: 0.97, count: 34, layer: 0 },
      { at: 0.5, count: 17, layer: 0.35 },
      { at: 0.14, count: 9, layer: 0.6 },
    ] : [
      { at: 0.1, count: 9, layer: 1 },
      { at: 0.36, count: 13, layer: 0.72 },
      { at: 0.62, count: 17, layer: 0.42 },
      { at: 0.86, count: 21, layer: 0.12 },
    ];
    rings.forEach((ring, r) => {
      const count = Math.round(ring.count * design.density);
      for (let i = 0; i < count; i++) {
        const theta = ((i + (r % 2) * 0.5 + jitter(0.3)) / count) * 2 * Math.PI;
        const edge = crown.edge(theta);
        const phi = edge * clamp(ring.at + jitter(tied ? 0.02 : 0.05), 0.04, 0.98);
        const root = crown.dir(theta, phi);
        const end = crown.dir(theta, edge);
        const az = Math.abs(Math.atan2(end.x, end.z)) / RAD;
        if (az < (design.fringe === 'parted' && !tied ? 74 : 52)) continue; // The fringe pass owns the face.
        const width = (0.0165 + 0.004 * (1 - ring.at)) * design.lockWidth / Math.sqrt(design.density) * (1 + jitter(0.25));
        if (tied) {
          const tie = tieDirs.reduce((best, d) => (d.angleTo(root) < best.angleTo(root) ? d : best));
          const path = relax(comb(field, root, tie, 0.005 + 0.01 * volume * ring.layer), 1);
          locks.push({ name: `Combed ${r}-${i}`, path, width: width * 1.12, anchor: 1, accent: false, blunt: true });
          continue;
        }
        const back = smoothstep(az, 78, 118);
        const travel = (edge - phi) * field.radius(end);
        const reach = lerp(design.sideLength, design.backLength, back) * cm;
        // Upper layers of a layered cut stop short. One-length cuts end together.
        const defaultLayerFactor = straight ? 1 : style === 'long' ? lerp(1, 0.72, ring.layer) : lerp(1, 0.5, ring.layer);
        const layered = design.layering !== undefined
          ? lerp(1, lerp(1, 0.35, ring.layer), design.layering)
          : defaultLayerFactor;
        const flare = spike * (0.55 + 0.45 * ring.layer);
        const length = Math.max(0.025, travel + reach * layered * (1 + jitter(0.24)));
        const hugBase = clamp(travel / length, 0.1, 0.8) * lerp(0.95, 0.3, flare);
        const longExtend = naturalPhysics ? smoothstep(reach, 0.14, 0.45) : 0;
        const effectiveHug = naturalPhysics ? lerp(hugBase, Math.max(hugBase, clamp(travel / length, 0.12, 0.72) * 0.85), longExtend * (1 - (design.stiffness ?? 0.5) * 0.6)) : hugBase;
        add(back > 0.5 ? `Back ${r}-${i}` : `Side ${r}-${i}`, {
          root,
          heading: crown.tangent(theta, phi),
          length,
          hug: effectiveHug,
          lift: flare * 0.9 + volume * 0.06,
          gravity: straight ? 1.1 : lerp(0.8, 0.1, flare),
          offset: design.fringe === 'parted' ? 0.002 + 0.019 * volume * ring.layer + 0.002 * rnd() : 0.004 + (0.004 + 0.017 * volume) * ring.layer + 0.003 * rnd(),
          flick: straight ? (style === 'bob' ? -0.2 : 0) : flare * 0.25 + jitter(0.14),
          front: az < 88,
        }, width, { blunt: straight });
      }
    });

    if (style === 'tousled') tufts(design, field, crown, rnd, jitter, add);
    if (design.fringe === 'parted') locks.push(...parted(design, field, crown, rnd, jitter));
    else fringe(design, field, crown, jitter, add);

    // Face-framing sidelocks cover the edge between fringe and side hair.
    if (style === 'hime' || tied || style === 'long' || style === 'wolf') {
      for (const side of [1, -1]) for (let k = 0; k < 2; k++) {
        const root = direction(side * (54 + k * 15) * RAD, (43 - k * 5) * RAD);
        const down = downward(root);
        add(`Sidelock ${side > 0 ? 'left' : 'right'} ${k}`, {
          root, heading: down, length: 0.05 + design.sideLength * cm * (style === 'hime' ? 1 : 1 - 0.18 * k),
          hug: 0.12, lift: 0, gravity: 1, offset: 0.009 + 0.004 * volume, flick: style === 'hime' ? 0 : jitter(0.1), front: true,
        }, 0.0125 * design.lockWidth, { blunt: style === 'hime' });
      }
    }

    tieDirs.forEach((dir, index) => {
      const base = field.scalp(dir, 0.012 + 0.012 * volume);
      const side = style === 'twinTails' ? Math.sign(dir.x) : 0;
      const lead = dir.clone().add(new V(side * 0.3, 0.12, side ? 0 : -0.25)).normalize();
      ties.push({ center: base.clone().addScaledVector(lead, 0.006), axis: lead, radius: 0.0165 });
      const count = Math.round((side ? 13 : 19) * design.density);
      const u = new V(0, 1, 0).cross(lead).normalize();
      if (!Number.isFinite(u.x) || u.lengthSq() < 0.5) u.set(1, 0, 0);
      const w = new V().crossVectors(lead, u);
      for (let i = 0; i < count; i++) {
        const a = i * 2.39996;
        const r = Math.sqrt((i + 0.3) / count);
        const spread = u.clone().multiplyScalar(Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r);
        const length = design.backLength * cm * (1 - 0.3 * r + jitter(0.12));
        const path = tail(field, base.clone().addScaledVector(spread, 0.009), lead, spread, Math.max(0.05, length), volume, spike);
        const curled = design.curlRadius > 0
          ? curlPath(path, { radius: design.curlRadius / 1000, pitch: design.curlPitch / 1000, start: Math.max(0.12, design.curlStart), noise: (rnd() * 2 - 1) * design.variation, side: side < 0 ? -1 : 1 })
          : path;
        for (let k = 2; k < curled.length; k++) field.resolve(curled[k]!, 0.006, 0.014);
        locks.push({ name: `Tail ${index}-${i}`, path: relax(curled, 1), width: 0.0175 * design.lockWidth / Math.sqrt(design.density), full: 0.6, anchor: 0.06, accent: rnd() < design.accentAmount });
      }
    });

    for (let i = 0; i < design.ahoge; i++) {
      const theta = (0.2 + i * 2.1 + rnd()) * 1.3;
      const root = crown.dir(theta, 0.12);
      add(`Loose ${i}`, {
        root, heading: crown.tangent(theta, 0.12), length: 0.075 + 0.03 * rnd(), hug: 0, lift: 1.5,
        gravity: 0.5, offset: 0.012, flick: 0.2,
      }, 0.0042, { accent: false });
    }
  }

  if (design.undercutColor && style !== 'custom') undercut(field, rnd, locks);

  design.locks.forEach((lock, index) => {
    const points = lock.points.map(([x, y, z]) => new V(x, y, z).multiplyScalar(cm));
    const sides = lock.mirror ? [1, -1] : [1];
    for (const side of sides) {
      const own = points.map((p) => new V(p.x * side, p.y, p.z));
      const root = own[0]!.clone().sub(field.center).normalize();
      own[0]!.copy(field.scalp(root, -0.004));
      const path = new T.CatmullRomCurve3(own, false, 'centripetal').getSpacedPoints(STATIONS - 1);
      for (let i = 1; i < path.length; i++) field.resolve(path[i]!, 0.003 * smoothstep(i, 0, 3), 0.008);
      locks.push({
        name: (lock.name ?? `Lock ${index + 1}`) + (lock.mirror ? (side > 0 ? ' L' : ' R') : ''),
        path, width: (lock.width * cm) / 2, anchor: 0.15, accent: !!lock.accent, ...(style === 'tousled' && { mass: 0 }),
      });
    }
  });
  return { locks, ties };
}

function downward(root: T.Vector3) {
  return new V(0, -1, 0).addScaledVector(root, root.y).normalize();
}

function tail(field: HairField, start: T.Vector3, lead: T.Vector3, spread: T.Vector3, length: number, volume: number, spike: number) {
  const step = length / (STATIONS - 1);
  const v = lead.clone().addScaledVector(spread, 0.22).normalize();
  const p = start.clone();
  const path = [p.clone()];
  for (let i = 1; i < STATIONS; i++) {
    const t = i / (STATIONS - 1);
    v.y -= step * lerp(17, 9, spike);
    // Fan out below the tie, then gather again toward the tips.
    v.addScaledVector(spread, step * (5 + 9 * volume) * (0.42 - t)).normalize();
    p.addScaledVector(v, step);
    if (field.resolve(p, 0.008, 0.016)) {
      v.subVectors(p, path[i - 1]!).normalize();
      p.copy(path[i - 1]!).addScaledVector(v, step);
      field.resolve(p, 0.008, 0.016);
    }
    path.push(p.clone());
  }
  return relax(path, 2);
}

type Add = (name: string, s: Strand, width: number, options?: LockOptions) => void;

/**
 * Thickness of the continuous mass of a tousled cut. Tufts leave this surface
 * instead of the scalp, so their roots never show.
 */
export function massLift(design: HairDesign, az: number, el: number) {
  // Sideburns stay flat however thick the rest is.
  const line = lineOf(design)(az), full = (design.undercutColor ? undercutLine : hairline)(az);
  return 0.003 + (0.004 + 0.015 * design.volume) * Math.sqrt(smoothstep(el - line, -0.04, 0.62)) + 0.03 * (design.bulk ?? 0) * Math.sqrt(smoothstep(el - full, -0.02, 0.5));
}

/** Curved tufts over the mass. The upper ones form the burst, the lower ones its jagged edge. */
function tufts(design: HairDesign, field: HairField, crown: Crown, rnd: () => number, jitter: (n?: number) => number, add: Add) {
  const { spike } = design;
  // `reach` is a little shorter on top, which keeps the outline round.
  const rings: { at: number; count: number; size: number; reach: number; edge?: boolean }[] = [
    { at: 0.05, count: 4, size: 1.05, reach: 0.92 }, { at: 0.17, count: 8, size: 1.15, reach: 0.92 },
    { at: 0.3, count: 13, size: 1.2, reach: 0.95 }, { at: 0.43, count: 18, size: 1.15, reach: 0.95 },
    { at: 0.56, count: 22, size: 1.08, reach: 1.02 }, { at: 0.69, count: 28, size: 0.98, reach: 1.02 },
    // Without an undercut the mass reaches the nape and needs one more row.
    ...(design.undercutColor ? [] : [{ at: 0.63, count: 24, size: 1.05, reach: 0.9 }]),
    { at: 0.81, count: 38, size: 0.8, reach: 0.64 },
    // The lower edge hangs in the shadow of the ring above it.
    { at: 0.91, count: 50, size: 0.78, reach: 0.72, edge: true },
  ];
  rings.forEach((ring, r) => {
    const count = Math.round(ring.count * design.density);
    for (let i = 0; i < count; i++) {
      const theta = ((i + (r % 2) * 0.5 + jitter(0.5)) / count) * 2 * Math.PI;
      const edge = crown.edge(theta);
      const phi = edge * clamp(ring.at + jitter(0.05), 0.03, 0.98);
      const end = crown.dir(theta, edge);
      const az = Math.abs(Math.atan2(end.x, end.z)) / RAD;
      const front = 1 - smoothstep(az, 44, 64);
      if (front > 0.5 && ring.at > 0.8) continue; // The fringe pass owns the forehead's edge.
      const root = crown.dir(theta, phi);
      const back = smoothstep(az, 78, 118);
      const low = smoothstep(ring.at, 0.45, 0.88);
      const reach = lerp(design.sideLength, design.backLength, back) * 0.01;
      const wide = rnd();
      let length = Math.max(0.02, reach * ring.reach * (0.85 + 0.35 * wide + jitter(0.16)));
      // Above sideburns the temples are cut clean.
      const temple = (1 - smoothstep(az, 62, 85)) * (1 - (design.sideburns ?? 0));
      length *= 1 + 0.35 * low * temple;
      // Tufts above the forehead end before the fringe does.
      const room = (edge - phi) * field.radius(end) + design.frontLength * 0.006;
      if (front > 0) length = lerp(length, Math.min(length, Math.max(0.022, room)), front);
      const side = new V().crossVectors(root, crown.tangent(theta, phi)).normalize();
      const lean = jitter(1);
      const base = massLift(design, Math.atan2(root.x, root.z), Math.asin(clamp(root.y, -1, 1)));
      // Over the temples and the nape the lower tufts hang; beside the ears they still fan out.
      const hang = low * Math.max(back * smoothstep(az, 115, 155), temple);
      const stand = spike * (1 - 0.8 * hang);
      // Every other tuft of the burst stands up. The rest lie over its roots.
      const up = i % 2 ? 1 - smoothstep(ring.at, 0.5, 0.75) : 0;
      // Seen from the front, a hooked tuft on the crown reads as a curl, so those stay nearly straight.
      const straight = lerp(0.25, 1, smoothstep(ring.at, 0.2, 0.5));
      add(`Tuft ${r}-${i}`, {
        root,
        heading: crown.tangent(theta, phi).addScaledVector(side, lean * 0.7),
        length,
        base: Math.max(0.001, base - 0.01),
        hug: lerp(0.45, lerp(0.24, 0.12, up), stand),
        lift: (0.08 + lerp(0.48, 1, up) * stand) * (1 + jitter(0.35)),
        gravity: lerp(0.9, 0.15, stand),
        offset: base - 0.002 + 0.003 * wide,
        // Tips curl up and away from the head like flames.
        flick: 0.1 + straight * (lerp(0.8, 0.55, up) * stand + jitter(0.2)),
        sweep: new V(0, lerp(0.5, 0.8, up) * stand * (1 + jitter(0.4)), 0).addScaledVector(side, -lean * 0.6),
        sway: side.clone().multiplyScalar(length * 0.3 * (lean < 0 ? -1 : 1) * (0.5 + 0.5 * wide) * (1 - 0.7 * low) * straight),
        front: az < 88,
      }, (0.0068 + 0.0032 * wide) * ring.size * design.lockWidth / Math.sqrt(design.density), {
        mass: ring.edge ? lerp(0.72, 1, smoothstep(az, 80, 120)) : 0.35 * low,
      });
    }
  });
}

/** Lower edge of clipped sides: a sideburn in front of the ear, over the ear, then down to the nape. */
export function clippedLine(az: number) {
  const a = Math.abs(((az / RAD + 540) % 360) - 180);
  const stops: [number, number][] = [[62, 17], [80, 9], [92, -6], [97, -17], [106, -19], [110, -11], [114, -7], [180, -7]];
  if (a <= 62) return hairline(az);
  for (let i = 1; i < stops.length; i++) {
    const [x0, y0] = stops[i - 1]!, [x1, y1] = stops[i]!;
    if (a <= x1) return lerp(y0, y1, (a - x0) / (x1 - x0)) * RAD;
  }
  return -7 * RAD;
}

/** The same edge behind the ears, as metres from the skull centre: a steep rise, then level across the neck. */
export function napeLine(az: number) {
  const a = Math.abs(((az / RAD + 540) % 360) - 180);
  const stops: [number, number][] = [[114, -0.01], [118, -0.012], [121, -0.045], [128, -0.075], [140, -0.081], [180, -0.077]];
  for (let i = 1; i < stops.length; i++) {
    const [x0, y0] = stops[i - 1]!, [x1, y1] = stops[i]!;
    if (a <= x1) return lerp(y0, y1, clamp((a - x0) / (x1 - x0), 0, 1));
  }
  return -0.077;
}

/** Clipped hair is smooth. Fine strokes break up its lower edge only. */
function undercut(field: HairField, rnd: () => number, locks: GrownLock[]) {
  const count = 30;
  for (let i = 0; i < count; i++) {
    const az = lerp(122, 238, (i + rnd()) / count) * RAD;
    const y = field.center.y + napeLine(az);
    // Combed along the edge toward the middle of the neck, falling a little.
    const way = (Math.PI - az > 0 ? 1 : -1) * (0.12 + 0.12 * rnd());
    const fall = 0.003 + 0.007 * rnd();
    const path = Array.from({ length: 5 }, (_, k) => field.nape(az + way * (k / 4 - 0.3), y + 0.0015 - fall * (k / 4), 0.0016));
    locks.push({ name: `Undercut ${i}`, path, width: 0.0004 + 0.0003 * rnd(), anchor: 1, accent: false, undercut: true, root: 0.5 });
  }
}

/**
 * No bangs: hair is combed from a parting over the scalp to both temples and falls beside the face. The front rows
 * dip over the forehead by a quarter of the fringe length, more on the side that carries more hair.
 */
function parted(design: HairDesign, field: HairField, crown: Crown, rnd: () => number, jitter: (n?: number) => number): GrownLock[] {
  const out: GrownLock[] = [], split = design.part * 40, line = lineOf(design), combed = 13;
  const from = direction(split * RAD, line(split * RAD) + (13 - Math.min(8, design.frontLength)) * RAD), arc = from.angleTo(crown.axis);
  const along = (s: number) => from.clone().multiplyScalar(Math.sin((1 - s) * arc) / Math.sin(arc)).addScaledVector(crown.axis, Math.sin(s * arc) / Math.sin(arc)).normalize();
  const width = (0.0175 * design.lockWidth) / Math.sqrt(design.density), straight = design.style === 'hime' || design.style === 'bob', tied = design.style === 'ponytail' || design.style === 'twinTails';
  for (const side of [1, -1]) for (const [layer, { count, lift, offset }] of [{ count: 13, lift: 0, offset: 0 }, { count: 11, lift: 1, offset: 0.45 }].entries()) {
    const rows = Math.round(count * design.density), heavy = 0.5 - 0.5 * side * Math.sign(design.part) * Math.min(1, Math.abs(design.part) * 2);
    for (let i = 0; i < rows; i++) {
      const s = clamp((i + offset + jitter(0.25)) / rows, 0, 0.97), end = lerp(64, 118, s) * side * RAD;
      const root = along(s), target = direction(end, line(end) + (tied ? 5 : lerp(-3, 8, s)) * RAD), angle = root.angleTo(target);
      const clear = 0.003 + (0.002 + 0.014 * design.volume) * (0.5 + 0.5 * lift) + 0.001 * rnd();
      const dip = 0.0025 * design.frontLength * (0.35 + 0.65 * heavy) * (1 - smoothstep(s, 0, 0.45));
      const path: T.Vector3[] = [];
      for (let k = 0; k < combed; k++) {
        const t = k / (combed - 1), d = root.clone().multiplyScalar(Math.sin((1 - t) * angle) / Math.sin(angle)).addScaledVector(target, Math.sin(t * angle) / Math.sin(angle));
        d.y -= (dip / field.radius(d)) * Math.sin(Math.PI * Math.min(1, t * 1.05));
        // Hair stands up a little where it leaves the parting.
        path.push(field.scalp(d.normalize(), lerp(-0.003, clear, smoothstep(t, 0, 0.16)) + 0.004 * design.volume * Math.sin(Math.PI * Math.min(1, t * 2))));
      }
      const name = `Parted ${side > 0 ? 'left' : 'right'} ${layer}-${i}`;
      if (tied) {
        // The rest is combed back to the tie.
        out.push({ name, path: relax(path, 1), width, anchor: 1, accent: false, blunt: true });
        continue;
      }
      const last = path.at(-1)!, back = smoothstep(Math.abs(end) / RAD, 78, 118);
      const reach = lerp(design.sideLength, design.backLength, back) * 0.01 * (1 - (straight ? 0 : 0.16) * lift) * (1 + jitter(0.12));
      const { path: fall } = grow(field, {
        root: last.clone().sub(field.center).normalize(), heading: last.clone().sub(path.at(-2)!).normalize().add(new V(0, -0.6, 0)).normalize(), length: Math.max(0.03, reach),
        hug: 0.12, lift: 0.02 + 0.05 * design.volume, gravity: 1, offset: clear, base: clear, flick: straight ? -0.1 : 0.12 * design.spike + jitter(0.1), front: true, naturalPhysics: true, stiffness: design.stiffness, gravityOverride: design.gravity,
      });
      const whole = relax(new T.CatmullRomCurve3([...path, ...fall.slice(1)], false, 'centripetal').getSpacedPoints(STATIONS + 7), 2);
      for (let k = 2; k < whole.length; k++) field.resolve(whole[k]!, clear * 0.8, 0.012, true);
      const total = angle * 0.1 + reach;
      out.push({ name, path: whole, width: width * (1 + jitter(0.18)), anchor: clamp((angle * 0.1) / total, 0.12, 0.75), blunt: straight, full: 0.7, accent: rnd() < design.accentAmount });
    }
  }
  return out;
}

/** Bangs run from the crown over the forehead, so no seam shows at the hairline. */
function fringe(design: HairDesign, field: HairField, crown: Crown, jitter: (n?: number) => number, add: Add) {
  const { fringe: kind, volume, part, spike } = design;
  const scale = design.lockWidth / Math.sqrt(design.density);
  const tousled = design.style === 'tousled';
  const layers = tousled ? [
    { count: 17, from: 0.88, lift: 0, size: 1 },
    { count: 15, from: 0.78, lift: 0.5, size: 0.72 },
    { count: 12, from: 0.66, lift: 1, size: 0.4 },
  ] : [
    { count: 13, from: 0.62, lift: 0.0, size: 0.94 },
    { count: 10, from: 0.2, lift: 1, size: 1 },
  ];
  const split = part * 34;
  layers.forEach((layer, l) => {
    const count = Math.round(layer.count * design.density);
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count;
      const az = lerp(-56, 56, u) + jitter(2.5);
      const end = direction(az * RAD, hairline(az * RAD));
      const theta = Math.atan2(end.dot(crown.left), end.dot(crown.front));
      const edge = end.angleTo(crown.axis);
      const from = edge * clamp(layer.from + jitter(0.05), 0.08, 0.9);
      const travel = (edge - from) * field.radius(end);
      const left = new V(0, 1, 0).cross(end).normalize();
      const rim = Math.abs(az) / 56;
      let sweep = 0;
      let length = design.frontLength * 0.01 * layer.size;
      let flick = 0;
      let blunt = false;
      if (kind === 'none') {
        length = 0.004;
      } else if (kind === 'spikes') {
        sweep = ((az - split) / 56) * 0.22 + jitter(0.3);
        length *= (i % 2 ? 0.84 : 1.05) * (1 + 0.25 * rim + jitter(0.16));
        flick = 0.06 + spike * 0.12;
      } else if (kind === 'swept') {
        const way = part >= 0 ? -1 : 1;
        sweep = way * (0.8 - 0.2 * rim) + jitter(0.1);
        length *= 1.05 + 0.3 * (way > 0 ? u : 1 - u) + jitter(0.1);
        flick = 0.06;
      } else if (kind === 'curtain') {
        const away = Math.sign(az - split) || 1;
        sweep = away * (0.95 - 0.45 * rim) + jitter(0.06);
        length *= 0.85 + 0.5 * rim + jitter(0.08);
        flick = 0.1;
      } else {
        sweep = jitter(0.05);
        length *= 1 + 0.04 * rim + jitter(0.04);
        blunt = true;
      }
      const total = travel + Math.max(0.004, length);
      const root = crown.dir(theta, from);
      const base = tousled ? massLift(design, Math.atan2(root.x, root.z), Math.asin(clamp(root.y, -1, 1))) : 0;
      add(`Fringe ${l}-${i}`, {
        root,
        heading: crown.tangent(theta, from),
        length: total,
        hug: clamp(travel / total, 0.05, 0.95) * 0.92,
        lift: 0.05 + volume * 0.08,
        gravity: 0.75,
        offset: tousled ? 0.004 + 0.5 * base : 0.005 + 0.004 * layer.lift + 0.01 * volume * (0.5 + 0.5 * layer.lift) + (i % 2) * 0.002,
        ...(tousled && { base: Math.max(0.001, base - 0.006) }),
        flick,
        ...(tousled && !blunt && { sway: left.clone().multiplyScalar(jitter(0.3) * total) }),
        sweep: left.multiplyScalar(sweep),
        front: true,
      }, (tousled ? 0.0085 : blunt ? 0.0135 : 0.0145) * scale * (1 + jitter(0.18)), { blunt: blunt || kind === 'none', mass: [0.6, 0.3, 0][l] });
    }
  });
}
