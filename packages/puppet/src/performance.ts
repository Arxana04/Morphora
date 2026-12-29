import { z } from 'zod';
import { digits, parameterIds, type Values } from './format.js';
import { clampValues } from './rig.js';

export interface PoseKey { time: number; values: Values }
export interface Performance2D { keys: PoseKey[]; mode: 'linear' | 'hold' }
export const durationOf = ({ keys }: Performance2D) => keys.at(-1)?.time ?? 0;
export const emptyPerformance = (): Performance2D => ({ keys: [], mode: 'linear' });

/** Random access also works for dense input recordings, without stepping earlier frames. */
export function samplePerformance({ keys, mode }: Performance2D, time: number): Values {
  if (!keys.length || time < keys[0]!.time) return {};
  let start = 0, end = keys.length;
  while (start + 1 < end) {
    const mid = (start + end) >> 1;
    if (keys[mid]!.time <= time) start = mid;
    else end = mid;
  }
  const a = keys[start]!, b = keys[end];
  if (mode === 'hold' || !b || time === a.time) return { ...a.values };
  const out: Values = {}, t = (time - a.time) / (b.time - a.time);
  for (const name of parameterIds) {
    if (a.values[name] === undefined && b.values[name] === undefined) continue;
    out[name] = (1 - t) * (a.values[name] ?? 0) + t * (b.values[name] ?? 0);
  }
  return out;
}

// The JSON wire format uses normalized units and the character's left and right.
// Morphora's screen-side eye and limb labels face the viewer.
const fields: [string, keyof Values, number][] = [
  ['headYaw', 'head.yaw', 30], ['headPitch', 'head.pitch', 20], ['headRoll', 'head.roll', 20],
  ['bodySway', 'body.yaw', 15], ['bodyRoll', 'body.lean', 10], ['breath', 'body.breath', 1],
  ['gazeX', 'gaze.x', 1], ['gazeY', 'gaze.y', 1],
  ['blinkLeft', 'eye.right', 1], ['blinkRight', 'eye.left', 1], ['mouthOpen', 'mouth.open', 1],
  ['mouthO', 'mouth.o', 1], ['smile', 'mouth.smile', 1],
  ['armLeft', 'arm.right', 75], ['armRight', 'arm.left', 75],
  ['elbowLeft', 'elbow.right', 145], ['elbowRight', 'elbow.left', 145],
  ['wristLeft','wrist.right',42], ['wristRight','wrist.left',42],
  ['forearmDepthLeft','reach.right',55], ['forearmDepthRight','reach.left',55],
  ['palmTurnLeft','palm.right',1], ['palmTurnRight','palm.left',1],
  ['handLeftOpen','spread.right',1], ['handRightOpen','spread.left',1],
];
const curls = (side: string) => digits.map((digit) => digit+'Curl'+side);
const recognized = new Set([...fields.map(([name]) => name), ...curls('Left'),...curls('Right'), 'blink', 'browLeft', 'browRight', 'mouthA', 'mouthI', 'mouthU', 'mouthE']);

export function normalizedMotion(values: Values) {
  const v = clampValues(values), motion: Record<string, number> = {};
  for (const [wire, id, scale] of fields) motion[wire] = +(v[id] / scale).toFixed(5);
  for (const [wire,side] of [['Left','right'],['Right','left']] as const) {
    for (const digit of digits) motion[digit+'Curl'+wire] = +Math.min(1,v[`curl.${side}`]+v[`${digit}.${side}`]).toFixed(5);
  }
  motion.blink = Math.min(v['eye.left'], v['eye.right']);
  motion.browLeft = motion.browRight = v['brow.up'] - v['brow.down'];
  return motion;
}

function toValues(motion: Record<string, number>) {
  const v: Values = {};
  for (const [wire, id, scale] of fields) if (motion[wire] !== undefined) v[id] = motion[wire]! * scale;
  for (const [wire,side] of [['Left','right'],['Right','left']] as const) {
    // Keep common flexion on the hand slider and preserve independent finger tracks.
    const samples = digits.map(digit => Math.max(0, motion[digit+'Curl'+wire] ?? 0));
    const common = Math.min(...samples);
    v[`curl.${side}`] = common;
    digits.forEach((digit,i) => { v[`${digit}.${side}`] = samples[i]! - common; });
  }
  if (motion.blink !== undefined) {
    v['eye.right'] ??= motion.blink;
    v['eye.left'] ??= motion.blink;
  }
  const brow = ((motion.browLeft ?? 0) + (motion.browRight ?? 0)) * 0.5;
  if (brow) v[brow < 0 ? 'brow.down' : 'brow.up'] = Math.abs(brow);
  if (motion.mouthOpen === undefined) v['mouth.open'] = Math.max(motion.mouthA ?? 0, (motion.mouthE ?? 0) * .55,
    (motion.mouthI ?? 0) * .25, (motion.mouthU ?? 0) * .4, (motion.mouthO ?? 0) * .7);
  return clampValues(v);
}

const source = z.object({
  id: z.string().min(1).max(128),
  motion: z.record(z.string().max(64), z.number().min(-1).max(1)).optional(),
  priority: z.number().min(0).max(100).optional(), blend: z.number().min(0).max(1).optional(),
  ttlMs: z.number().min(50).max(60000).optional(),
  parameters: z.unknown().optional(), expressions: z.unknown().optional(), characterState: z.unknown().optional(),
});
const session = z.object({
  version: z.literal(1), durationMs: z.number().positive().max(120000),
  events: z.array(z.object({
    atMs: z.number().nonnegative(), op: z.enum(['set','release','trigger']),
    source: source.optional(), sourceId: z.string().optional(),
  })).min(1).max(12000),
});

/** Read standard motion channels from a local PuppetLoom runtime recording. Paths in viewer metadata are ignored. */
export function readLoomPerformance(input: unknown): { performance: Performance2D; notes: string[] } {
  const parsed = session.safeParse(input);
  if (!parsed.success) throw Error('Choose a PuppetLoom v1 input session up to 120 seconds and 12,000 events.');
  const { durationMs, events } = parsed.data, samples = new Map<number, Values>(), notes = new Set<string>();
  const active = new Map<string, { at: number; until: number; priority: number; blend: number; motion: Record<string, number> }>();
  let previous = 0, supported = false;
  function record(t: number) {
    const mixed: Record<string, number> = Object.create(null);
    const tracks = [...active.values()].sort((a,b) => a.priority - b.priority || a.at - b.at);
    for (const { motion, blend } of tracks) for (const [k, x] of Object.entries(motion)) {
      if (recognized.has(k)) { supported = true; mixed[k] = (mixed[k] ?? 0) * (1 - blend) + x * blend; }
      else notes.add('The recording contains motion channels outside this 2D rig.');
    }
    samples.set(t / 1000, toValues(mixed));
  }
  function expire(t: number) {
    const times = new Set([...active.values()].map((s) => s.until).filter((ms) => ms <= t));
    for (const ms of [...times].sort((a, b) => a - b)) {
      for (const [id, s] of active) if (s.until <= ms) active.delete(id);
      record(ms);
    }
  }
  for (const { atMs, op, source: s, sourceId } of events) {
    if (atMs < previous || atMs > durationMs) throw Error('The recording has out-of-order or out-of-range times.');
    previous = atMs;
    expire(atMs);
    if (op === 'release') { if (sourceId) active.delete(sourceId); else active.clear(); }
    if (op === 'set') {
      if (!s) throw Error('A recorded set event has no source.');
      const before = active.get(s.id);
      if (s.parameters || s.expressions || s.characterState) notes.add('Project-specific parameters, expressions and states are omitted.');
      active.set(s.id, { at: atMs, until: s.ttlMs ? atMs + s.ttlMs : Infinity, priority: s.priority ?? before?.priority ?? 50,
        blend: s.blend ?? before?.blend ?? 1, motion: s.motion ?? {} });
      if (active.size > 32) throw Error('A recording can use up to 32 simultaneous sources.');
    }
    if (op === 'trigger') notes.add('Project-specific action triggers are omitted.');
    record(atMs);
  }
  expire(durationMs);
  record(durationMs);
  if (!supported) throw Error('No supported motion channels in this recording.');
  return { performance: { mode: 'hold', keys: Array.from(samples, ([time, values]) => ({ time, values })) }, notes: [...notes] };
}

/** A portable take. No machine paths, source art, microphone audio or camera frames. */
export function writeLoomPerformance(performance: Performance2D, projectName: string) {
  const duration = durationOf(performance);
  if (!Number.isFinite(duration) || duration < 0.01 || duration > 120 || performance.keys.length < 2 ||
    performance.keys.some((k, i, keys) => !Number.isFinite(k.time) || k.time < 0 || (i > 0 && k.time <= keys[i - 1]!.time))) {
    throw Error('Set at least two timed poses within 120 seconds.');
  }
  const durationMs = Math.round(duration * 1000);
  const times = new Set(performance.keys.map((key) => Math.round(key.time * 1000)));
  if (performance.mode === 'linear') for (let frame = 0; frame < Math.ceil(duration * 30); frame++) times.add(Math.round(frame * 1000 / 30));
  if (times.size > 12000) throw Error('The performance exceeds 12,000 samples.');
  const events = [...times].sort((a, b) => a - b).map((atMs) => ({
    op: 'set', atMs, source: { id: 'morphora', priority: 50, blend: 1, motion: normalizedMotion(samplePerformance(performance, atMs / 1000)) },
  }));
  return { version: 1, id: crypto.randomUUID(), recordedAt: new Date().toISOString(), durationMs,
    viewer: { projectName: projectName.trim() || 'Morphora', projectDirectory: '.' }, events };
}
