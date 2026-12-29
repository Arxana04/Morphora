import { parameters, type ParameterId, type Puppet, type Values } from './format.js';
import { HAIR_GROUPS, jointFrames, noSway, clampValues, type Sway } from './rig.js';

/** The same number always gives the same row of numbers. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** 0 at both ends, 1 in between. */
const rise = (t: number, seconds: number) => { const e = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); }; return Math.min(e(t / 0.35), e((seconds - t) / 0.35)); };

const BLINK = [0.07, 0.04, 0.12] as const;
/** Lids shut quickly, hold for a moment and open more slowly. `t` is seconds since the blink began. */
export function blinkAt(t: number): number {
  const [close, hold, open] = BLINK, ease = (x: number) => x * x * (3 - 2 * x);
  if (t <= 0 || t >= close + hold + open) return 0;
  return t < close ? ease(t / close) : t < close + hold ? 1 : 1 - ease((t - close - hold) / open);
}

/** Quiet life when nothing else moves the puppet: breath, small turns, glances and blinks. A function of time alone. */
export class Idle {
  private readonly phases: number[];
  private readonly blinks: number[] = [];
  private readonly next: () => number;
  constructor(readonly seed = 1) {
    const random = seeded(seed);
    this.phases = Array.from({ length: 8 }, () => random() * Math.PI * 2);
    this.next = random;
  }
  at(time: number): Values {
    const [a, b, c, d, e, f, g, h] = this.phases as [number, number, number, number, number, number, number, number];
    const wave = (rate: number, phase: number) => Math.sin(time * rate + phase);
    while ((this.blinks.at(-1) ?? 0) < time + 1) this.blinks.push((this.blinks.at(-1) ?? 0.6) + 2 + this.next() * 3.4);
    const start = this.blinks.filter((t) => t <= time).at(-1) ?? Infinity, shut = blinkAt(time - start);
    return {
      'body.breath': 0.5 - 0.5 * Math.cos(time * 1.55), 'body.lean': 0.7 * wave(0.41, a), 'body.yaw': 1.2 * wave(0.33, b),
      'head.yaw': 3.2 * wave(0.52, c) + 1.6 * wave(1.13, d), 'head.pitch': 1.6 * wave(0.61, e), 'head.roll': 1.8 * wave(0.37, f),
      'gaze.x': 0.16 * wave(0.7, g), 'gaze.y': 0.1 * wave(0.9, h), 'eye.left': shut, 'eye.right': shut,
    };
  }
}

/** No step of the springs is longer than this. */
const STEP = 1 / 240;
/** One damped spring a hair group, pulled along by its root on the head. Small steps that fill each frame, so any frame rate gives the same path. */
export class HairSprings {
  readonly sway: Sway = noSway();
  private readonly speed = new Float64Array(2 * HAIR_GROUPS);
  private readonly from = new Float64Array(2 * HAIR_GROUPS);
  private started = false;
  constructor(private readonly puppet: Puppet) {}
  reset() { this.sway.fill(0); this.speed.fill(0); this.started = false; }

  update(values: Values, seconds: number): Sway {
    const { header } = this.puppet, [, , head] = jointFrames(this.puppet, clampValues(values, header.limits)), [hx, hy, hz] = header.joints[2];
    const at = new Float64Array(2 * HAIR_GROUPS);
    for (let g = 0; g < HAIR_GROUPS; g++) {
      // A point at the side of the head, a little below it, where locks hang free.
      const x = hx + (g - 1) * 0.08, y = hy - 0.06, z = hz + 0.03;
      at[2 * g] = head[0]! * x + head[1]! * y + head[2]! * z + head[3]!; at[2 * g + 1] = head[4]! * x + head[5]! * y + head[6]! * z + head[7]!;
    }
    if (!this.started || !(seconds >= 0) || seconds > 0.25) { this.reset(); this.from.set(at); this.started = true; return this.sway; }
    if (seconds === 0) return this.sway;
    const { frequency, damping } = header.hair, w = 2 * Math.PI * frequency;
    // The tip is followed on its own and pulled towards its root, which glides from its last place to this one.
    const now = at.map((v, i) => (v - this.from[i]!) / seconds), tip = this.sway.map((v, i) => v + this.from[i]!);
    const steps = Math.ceil(seconds / STEP - 1e-6), h = seconds / steps;
    for (let k = 1; k <= steps; k++) for (let i = 0; i < at.length; i++) {
      const root = this.from[i]! + now[i]! * h * k;
      this.speed[i]! += (w * w * (root - tip[i]!) + 2 * damping * w * (now[i]! - this.speed[i]!)) * h;
      tip[i]! += this.speed[i]! * h;
    }
    for (let i = 0; i < at.length; i++) this.sway[i] = tip[i]! - at[i]!;
    this.from.set(at);
    for (let i = 0; i < at.length; i++) { const s = this.sway[i]!; if (!Number.isFinite(s)) { this.reset(); break; } if (Math.abs(s) > 0.09) { this.sway[i] = Math.sign(s) * 0.09; this.speed[i] = 0; } }
    return this.sway;
  }
}

/** Follows a target without jumps. Eyes lead, the head follows, the body last. */
export class Follow {
  readonly now: Record<string, number> = {};
  towards(target: Values, seconds: number): Values {
    for (const [id, value] of Object.entries(target) as [ParameterId, number][]) {
      const rate = id.startsWith('gaze') || id.startsWith('eye') ? 22 : id.startsWith('mouth') ? 18 : id.startsWith('brow') ? 14 : id.startsWith('body') ? 3.5 : 7;
      const from = this.now[id] ?? 0;
      this.now[id] = from + (value - from) * (1 - Math.exp(-rate * Math.max(0, seconds)));
    }
    return this.now as Values;
  }
}

export const expressions = {
  neutral: { label: 'Neutral', values: {} },
  happy: { label: 'Happy', values: { 'mouth.smile': 0.8, 'brow.up': 0.25 } },
  laugh: { label: 'Laugh', values: { 'mouth.smile': 0.9, 'mouth.open': 0.4, 'eye.left': 0.75, 'eye.right': 0.75, 'brow.up': 0.3 } },
  sad: { label: 'Sad', values: { 'mouth.frown': 0.75, 'brow.up': 0.5, 'gaze.y': -0.4, 'eye.left': 0.25, 'eye.right': 0.25 } },
  angry: { label: 'Angry', values: { 'brow.down': 0.9, 'mouth.frown': 0.45, 'mouth.press': 0.4 } },
  surprised: { label: 'Surprised', values: { 'brow.up': 1, 'mouth.open': 0.35, 'mouth.o': 0.4 } },
  wink: { label: 'Wink', values: { 'eye.left': 1, 'mouth.smile': 0.6 } },
} as const satisfies Record<string, { label: string; values: Values }>;
export type ExpressionId = keyof typeof expressions;

/** Short movements of the arms with the face to match. Each is a function of the seconds since it began. */
export const gestures = {
  wave: { label: 'Wave', seconds: 2.6, at: (t: number): Values => { const e = rise(t, 2.6); return { 'arm.right': 48 * e, 'elbow.right': e * (78 + 20 * Math.sin(t * 10)), 'mouth.smile': 0.7 * e, 'head.roll': 4 * e }; } },
  shrug: { label: 'Shrug', seconds: 1.8, at: (t: number): Values => { const e = rise(t, 1.8); return { 'arm.left': 14 * e, 'arm.right': 14 * e, 'elbow.left': 62 * e, 'elbow.right': 62 * e, 'brow.up': 0.8 * e, 'head.roll': -7 * e }; } },
  nod: { label: 'Nod', seconds: 1.4, at: (t: number): Values => ({ 'head.pitch': -11 * rise(t, 1.4) * Math.abs(Math.sin(t * 6.5)) }) },
  shake: { label: 'Shake head', seconds: 1.5, at: (t: number): Values => ({ 'head.yaw': 15 * rise(t, 1.5) * Math.sin(t * 9) }) },
  cheer: { label: 'Cheer', seconds: 2.2, at: (t: number): Values => { const e = rise(t, 2.2), beat = 6 * Math.sin(t * 12); return { 'arm.left': (66 + beat) * e, 'arm.right': (66 + beat) * e, 'elbow.left': 42 * e, 'elbow.right': 42 * e, 'mouth.smile': 0.9 * e, 'mouth.open': 0.35 * e, 'brow.up': 0.5 * e }; } },
} as const;
export type GestureId = keyof typeof gestures;

export const vowels = {
  a: { 'mouth.open': 0.6 }, i: { 'mouth.open': 0.12, 'mouth.smile': 0.5 }, u: { 'mouth.open': 0.12, 'mouth.o': 0.9 }, e: { 'mouth.open': 0.3, 'mouth.smile': 0.35 }, o: { 'mouth.open': 0.4, 'mouth.o': 0.75 },
} as const satisfies Record<string, Values>;

export const range = (id: ParameterId) => parameters[id];
