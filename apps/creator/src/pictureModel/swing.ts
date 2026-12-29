// Hair and skirts that swing. Loose hair and cloth hang on short chains of bones. Each joint is a damped spring that pulls towards where
// the body would hold it, trails behind in the air, and stays off the head, the chest and the legs. The result is written into every
// movement, so it also plays in other programs that open the file.
//
// The spring and the way cloth is laid over the legs come from Anime Pilot (https://github.com/andrewtdiz/anime-pilot,
// src/player/springs.ts). Copyright (c) 2026 Andrew DiZenzo, MIT licence, see apps/creator/THIRD_PARTY_NOTICES.md.
// Changed here: the chains are found from the shape of the picture model, and the movement is baked instead of run live.
import * as T from 'three';
import { JOINTS, type Joint, type Piece } from './build';
import type { Rig } from './toGlb';

interface Feel { /** Radians per second at the root and at the tip. Lower swings wider and slower. */ stiff: number; loose: number; /** 1 stops without swinging past. */ damping: number; air: number; inertia: number; /** Pull towards the true down when the body leans, in m/s². */ weight: number; /** The furthest one joint may turn away from where it is held, in radians. */ limit: number }
const HAIR: Feel = { stiff: 17, loose: 9, damping: 0.6, air: 1.35, inertia: 0.32, weight: 18, limit: 0.26 }, CLOTH: Feel = { stiff: 15, loose: 9, damping: 0.5, air: 1.15, inertia: 0.29, weight: 5, limit: 0.19 };

export interface Chain { cloth: boolean; parent: T.Bone; /** The last one only marks the tip. */ bones: T.Bone[]; /** Place in its ring. */ row: number; ring: number; hub: T.Vector3; out: T.Vector3 }
export interface Limb { a: T.Bone; b: T.Bone; r: number; tip: number }
export interface Swing { chains: Chain[]; bones: T.Bone[]; legs: Limb[]; clear: number }

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a || 1))); return t * t * (3 - 2 * t); };
const pointsOf = (pieces: Piece[]) => pieces.flatMap((p) => Array.from({ length: p.positions.length / 3 }, (_, i) => [p.positions[3 * i]!, p.positions[3 * i + 1]!, p.positions[3 * i + 2]!] as const));

/** Finds what hangs loose, hangs it on chains of bones and moves its weights there. Changes the pieces. */
export function addSwing(pieces: Piece[], rig: Rig, height: number): Swing {
  rig.bones.Hips.updateWorldMatrix(true, true);
  const at = (n: Joint) => rig.bones[n].getWorldPosition(new T.Vector3()), chains: Chain[] = [], bones: T.Bone[] = [], none: Swing = { chains, bones, legs: [], clear: 0.014 * height };
  const hang = (own: Piece[], parent: Joint, cloth: boolean, root: number, count: number, joints: number, least: number, along: Piece[] = []) => {
    const points = pointsOf(own), low = points.filter((p) => p[1] < root + 0.02 * height); if (low.length < 20) return;
    const near = low.filter((p) => p[1] > root - 0.03 * height), base = near.length > 4 ? near : low, hub = new T.Vector3((Math.min(...base.map((p) => p[0])) + Math.max(...base.map((p) => p[0]))) / 2, root, (Math.min(...base.map((p) => p[2])) + Math.max(...base.map((p) => p[2]))) / 2);
    const turnOf = (x: number, z: number) => ((Math.atan2(x - hub.x, z - hub.z) / (2 * Math.PI)) * count + count) % count, sectors: (typeof low)[number][][] = Array.from({ length: count }, () => []);
    for (const p of low) sectors[Math.round(turnOf(p[0], p[2])) % count]!.push(p);
    const first = bones.length + JOINTS.length, made: ({ index: number; end: number } | null)[] = [], back = rig.bones[parent].getWorldQuaternion(new T.Quaternion()).invert(), origin = at(parent);
    sectors.forEach((own, row) => {
      const ys = own.map((p) => p[1]).sort((a, b) => a - b), end = ys[Math.floor(0.03 * ys.length)] ?? root;
      if (own.length < 6 || root - end < least) { made.push(null); return; }
      const a = (row / count) * 2 * Math.PI, out = new T.Vector3(Math.sin(a), 0, Math.cos(a)), places: T.Vector3[] = [];
      for (let k = 0; k <= joints; k++) {
        const y = root - ((root - end) * k) / joints, band = own.filter((p) => Math.abs(p[1] - y) < (0.6 * (root - end)) / joints), far = band.map((p) => Math.hypot(p[0] - hub.x, p[2] - hub.z)).sort((p, q) => p - q), r = far[far.length >> 1] ?? places.at(-1)?.clone().sub(hub).setY(0).length() ?? 0.05 * height;
        places.push(new T.Vector3(hub.x + out.x * r, y, hub.z + out.z * r));
      }
      const list = places.map((p, k) => { const bone = new T.Bone(); bone.name = `${cloth ? 'Skirt' : 'Hair'}_${row + 1}_${k + 1}`; bone.position.copy(p).sub(k ? places[k - 1]! : origin); if (!k) bone.position.applyQuaternion(back); return bone; });
      // The chain stands as the room does, so its bones only carry the swing.
      list[0]!.quaternion.copy(back); rig.bones[parent].add(list[0]!); for (let k = 1; k < list.length; k++) list[k - 1]!.add(list[k]!);
      made.push({ index: first + chains.filter((c) => c.cloth === cloth).length * (joints + 1), end }); bones.push(...list); chains.push({ cloth, parent: rig.bones[parent], bones: list, row, ring: count, hub: hub.clone(), out });
    });
    if (!made.some(Boolean)) return;
    const own2 = JOINTS.indexOf(parent);
    for (const p of [...own, ...along]) for (let i = 0; i < p.positions.length / 3; i++) {
      const [x, y, z] = [p.positions[3 * i]!, p.positions[3 * i + 1]!, p.positions[3 * i + 2]!]; if (y >= root) continue;
      const t = turnOf(x, z), a = Math.floor(t), f = t - a, w = new Map<number, number>(), give = (j: number, v: number) => { if (v > 0) w.set(j, (w.get(j) ?? 0) + v); };
      // What only goes along keeps its hold on the body. The chains take over the part that the head carried.
      let part = 1; if (along.includes(p)) { part = 0; for (let k = 0; k < 4; k++) { const j = p.joints[4 * i + k]!, v = p.weights[4 * i + k]!; if (j === own2) part += v; else give(j, v); } if (!part) continue; }
      for (const [row, share] of [[a % count, part * (1 - f)], [(a + 1) % count, part * f]] as const) {
        const c = made[row]; if (!c) { give(own2, share); continue; }
        // From one bone to the next the weight changes around the joint, so that no crease shows.
        const s = Math.min(joints - 0.01, ((root - y) / (root - c.end)) * joints), k = Math.floor(s), g = s - k;
        if (k === 0 && g < 0.5) { const v = smooth(0, 0.5, g); give(own2, share * (1 - v)); give(c.index, share * v); } else { const mid = g < 0.5 ? k - 1 : k, v = g < 0.5 ? 0.5 + smooth(-0.5, 0.5, g) - 0.5 : smooth(0.5, 1.5, g), next = Math.min(joints - 1, mid + 1); give(c.index + mid, share * (1 - v)); give(c.index + next, share * v); }
      }
      const four = [...w].sort((q, r) => r[1] - q[1]).slice(0, 4), sum = four.reduce((q, v) => q + v[1], 0); for (let k = 0; k < 4; k++) { p.joints[4 * i + k] = four[k]?.[0] ?? 0; p.weights[4 * i + k] = (four[k]?.[1] ?? 0) / sum; }
    }
  };
  const hair = pieces.filter((p) => /^Hair (front|back|left|right|inside|lock \w+ \w+)$/.test(p.name)), body = pieces.filter((p) => /^Body (front|back|left|right)$/.test(p.name));
  if (hair.length) { const head = at('Head').y, top = Math.max(...pointsOf(hair).map((p) => p[1])); hang(hair, 'Head', false, head + 0.3 * (top - head), 8, 3, 0.16 * (top - head), pieces.filter((p) => p.name.startsWith('Hair chest '))); }
  // A tail is one long chain down its own middle.
  for (const [name, side] of [['Hair tail', 0], ['Hair left tail', 1], ['Hair right tail', -1]] as const) {
    const tail = pieces.filter((p) => p.name.startsWith(`${name} `)); if (!tail.length) continue;
    const points = pointsOf(tail), top = Math.max(...points.map((p) => p[1])), end = Math.min(...points.map((p) => p[1])), joints = 5, parent = rig.bones.Head, origin = at('Head'), back = parent.getWorldQuaternion(new T.Quaternion()).invert(), first = JOINTS.length + bones.length, places: T.Vector3[] = [];
    for (let k = 0; k <= joints; k++) { const y = top - ((top - end) * k) / joints, band = points.filter((p) => Math.abs(p[1] - y) < (0.5 * (top - end)) / joints), mid = (i: 0 | 2) => (Math.min(...band.map((p) => p[i])) + Math.max(...band.map((p) => p[i]))) / 2; places.push(new T.Vector3(mid(0), y, mid(2))); }
    const list = places.map((p, k) => { const bone = new T.Bone(); bone.name = `${name.replaceAll(' ', '_')}_${k + 1}`; bone.position.copy(p).sub(k ? places[k - 1]! : origin); if (!k) { bone.position.applyQuaternion(back); bone.quaternion.copy(back); } return bone; });
    parent.add(list[0]!); for (let k = 1; k < list.length; k++) list[k - 1]!.add(list[k]!); bones.push(...list); chains.push({ cloth: false, parent, bones: list, row: 0, ring: 1, hub: new T.Vector3(places[0]!.x, top, origin.z), out: side ? new T.Vector3(side, 0, 0) : new T.Vector3(0, 0, -1) });
    for (const p of tail) for (let i = 0; i < p.positions.length / 3; i++) { const s = Math.min(joints - 0.01, Math.max(0, ((top - p.positions[3 * i + 1]!) / (top - end)) * joints)), k = Math.floor(s), g = s - k, a = g < 0.5 ? Math.max(0, k - 1) : k, b = Math.min(joints - 1, a + 1), v = g < 0.5 ? (k ? smooth(-0.5, 0.5, g) : 0) : smooth(0.5, 1.5, g); p.joints.set([first + a, first + b, 0, 0], 4 * i); p.weights.set(a === b ? [1, 0, 0, 0] : [1 - v, v, 0, 0], 4 * i); }
  }
  if (body.length) {
    const hips = at('Hips').y, ys = pointsOf(body), end = Math.min(...ys.map((p) => p[1])), leg = hips - at('LeftFoot').y, width = (y: number) => { const xs = ys.filter((p) => Math.abs(p[1] - y) < 0.02 * height).map((p) => p[0]); return xs.length ? Math.max(...xs) - Math.min(...xs) : 0; };
    // Trousers end at the crotch. A skirt goes on below it and is no narrower there.
    if (hips - end > 0.2 * leg && width(end + 0.03 * height) > 0.95 * width(hips)) hang(body, 'Hips', true, hips, 10, 2, 0.12 * leg);
  }
  const thick = (side: 'Left' | 'Right', a: Joint, b: Joint) => { const p = at(a), q = at(b), line = q.clone().sub(p), far: number[] = []; for (const v of pointsOf(pieces.filter((s) => s.name.startsWith(`${side} leg`)))) { const w = new T.Vector3(...v).sub(p), t = w.dot(line) / line.lengthSq(); if (t > 0.35 && t < 0.95) far.push(w.addScaledVector(line, -t).length()); } far.sort((x, y) => x - y); return far[Math.floor(0.6 * far.length)] ?? 0.03 * height; };
  if (chains.some((c) => c.cloth)) for (const s of ['Left', 'Right'] as const) { const t = thick(s, `${s}UpperLeg`, `${s}LowerLeg`), c = thick(s, `${s}LowerLeg`, `${s}Foot`); none.legs.push({ a: rig.bones[`${s}UpperLeg`], b: rig.bones[`${s}LowerLeg`], r: 1.08 * t, tip: t }, { a: rig.bones[`${s}LowerLeg`], b: rig.bones[`${s}Foot`], r: t, tip: c }); }
  return none;
}

/** Limbs are felt as a row of balls. A limb lifts a chain fully up to the first angle to its side, and less and less up to the second. */
const BEADS = 8, FULL = Math.cos(0.56), NONE = Math.cos(1.2), ACROSS = 1.09, HIGHEST = 1.5, KEEP = 0.35, SINK = 13, SHARE = 0.42, GATHER = 0.8, /** How sharply the cloth may fold outwards at a joint. */ FOLD = 0.5, HEM = 1.15;
const DOWN = new T.Vector3(0, -1, 0);

interface Strand { chain: Chain; feel: Feel; rest: T.Quaternion[]; reach: T.Vector3[]; length: number[]; at: T.Vector3[]; speed: T.Vector3[]; upright: T.Quaternion; hub: T.Vector3; made: number[]; lift: number[]; beside: number[][]; /** Distance of every joint from the middle of the head and of the neck. */ off: [number, number][] }

export class Springs {
  private strands: Strand[] = []; private ready = false; private neckRest: T.Quaternion; private headRest: T.Quaternion;
  /** Build while the model still stands in the pose it was made in. */
  constructor(private swing: Swing, private rig: Rig) {
    rig.bones.Hips.updateWorldMatrix(true, true); const head = rig.bones.Head.getWorldPosition(new T.Vector3()), neck = rig.bones.Neck.getWorldPosition(new T.Vector3());
    this.headRest = rig.bones.Head.getWorldQuaternion(new T.Quaternion()).invert(); this.neckRest = rig.bones.UpperChest.getWorldQuaternion(new T.Quaternion()).invert();
    for (const c of swing.chains) {
      const n = c.bones.length - 1, s: Strand = { chain: c, feel: c.cloth ? CLOTH : HAIR, rest: [], reach: [], length: [], at: [], speed: [], upright: c.parent.getWorldQuaternion(new T.Quaternion()).invert(), hub: c.parent.worldToLocal(c.hub.clone()), made: [], lift: [], beside: [], off: [] };
      for (let i = 0; i < n; i++) {
        const p = c.bones[i + 1]!.getWorldPosition(new T.Vector3()), d = p.clone().sub(c.bones[i]!.getWorldPosition(new T.Vector3()));
        s.rest.push(c.bones[i]!.quaternion.clone()); s.reach.push(c.bones[i + 1]!.position.clone()); s.length.push(d.length()); s.at.push(new T.Vector3()); s.speed.push(new T.Vector3()); s.lift.push(0);
        s.made.push(Math.atan2(d.dot(c.out), -d.y)); s.off.push([Math.hypot(p.x - head.x, p.z - head.z), p.y < neck.y + 0.4 * (head.y - neck.y) ? Math.hypot(p.x - neck.x, p.z - neck.z) : 0]);
      }
      this.strands.push(s);
    }
    for (const s of this.strands) if (s.chain.cloth) for (const d of [1, -1]) { const o = this.strands.find((v) => v.chain.cloth && v.chain.row === (s.chain.row + d + s.chain.ring) % s.chain.ring); if (o) s.beside.push(o.lift); }
  }
  /** Moves the chains on by `dt` seconds. The body must stand in its new pose. `ahead` is how fast it travels to the front, in m/s. */
  update(ahead: number, clock: number, dt: number): void {
    const { rig, swing } = this; rig.bones.Hips.updateWorldMatrix(true, true);
    const steps = Math.max(1, Math.ceil(dt / 0.0085)), h = dt / steps, balls: [T.Vector3, number, boolean][] = [];
    for (const l of swing.legs) { const a = l.a.getWorldPosition(new T.Vector3()), b = l.b.getWorldPosition(new T.Vector3()); for (let j = 0; j < BEADS; j++) { const t = j / (BEADS - 1); balls.push([a.clone().lerp(b, t), l.r + (l.tip - l.r) * t, j === 0]); } }
    const centre = [rig.bones.Head.getWorldPosition(new T.Vector3()), rig.bones.Neck.getWorldPosition(new T.Vector3())], axis = [rig.bones.Head.getWorldQuaternion(new T.Quaternion()).multiply(this.headRest), rig.bones.UpperChest.getWorldQuaternion(new T.Quaternion()).multiply(this.neckRest)].map((q) => new T.Vector3(0, 1, 0).applyQuaternion(q));
    const above = new T.Quaternion(), held = new T.Quaternion(), q = new T.Quaternion(), placed = new T.Quaternion(), lifted = new T.Quaternion(), base = new T.Vector3(), goal = new T.Vector3(), here = new T.Vector3(), dir = new T.Vector3(), down = new T.Vector3(), breeze = new T.Vector3(), side = new T.Vector3();
    for (const s of this.strands) {
      const w = s.feel, n = s.at.length, c = s.chain; c.parent.getWorldQuaternion(above); placed.copy(above);
      const upright = above.clone().multiply(s.upright);
      // The pull of true down, less the down it was made with, turned along with the body.
      down.copy(DOWN).applyQuaternion(upright).sub(DOWN).multiplyScalar(-w.weight); c.bones[0]!.getWorldPosition(base);
      const lay = c.cloth ? this.feel(s, upright, base, balls) : null;
      for (let i = 0; i < n; i++) {
        const x = s.at[i]!, v = s.speed[i]!, tip = n === 1 ? 1 : i / (n - 1), stiff = w.stiff + (w.loose - w.stiff) * tip, free = 0.35 + 0.65 * tip, r = s.length[i]!;
        held.copy(above).multiply(s.rest[i]!); goal.copy(s.reach[i]!).applyQuaternion(held).add(base);
        if (!this.ready) { x.copy(goal); v.set(0, 0, 0); }
        // A light wind, and the air it runs through.
        const p = clock + goal.x * 3.1 + goal.z * 2.3 - goal.y * 1.7; breeze.set(Math.sin(p) * 0.46 + Math.sin(2 * p + 1) * 0.2, Math.sin(p + 2) * 0.08, Math.cos(p) * 0.28 - ahead);
        for (let k = 0; k < steps; k++) {
          dir.copy(goal).sub(x).multiplyScalar(stiff * stiff).addScaledVector(v, -2 * w.damping * stiff).addScaledVector(breeze, w.air * free).addScaledVector(down, free); v.addScaledVector(dir, h);
          here.copy(x).addScaledVector(v, h).sub(base).normalize(); dir.copy(goal).sub(base).multiplyScalar(1 / r);
          // Its length never changes, and it bends only so far.
          const bend = Math.acos(Math.max(-1, Math.min(1, dir.dot(here)))); if (bend > w.limit) here.lerp(dir, 1 - w.limit / bend).normalize();
          if (!c.cloth) for (const m of [0, 1] as const) {
            // Hair never comes nearer to the middle of the head or the neck than it was drawn, or it would sink in.
            const least = 0.96 * s.off[i]![m]; if (!least) continue; side.copy(here).multiplyScalar(r).add(base).sub(centre[m]!); side.addScaledVector(axis[m]!, -side.dot(axis[m]!)); const far = side.length(); if (far < least && far > 1e-6) here.addScaledVector(side, (least - far) / far / r).normalize();
          }
          here.multiplyScalar(r).add(base); v.copy(here).sub(x).multiplyScalar(1 / h); x.copy(here);
        }
        dir.copy(s.reach[i]!).applyQuaternion(held).normalize(); here.copy(x).sub(base).normalize(); base.copy(x); q.setFromUnitVectors(dir, here).multiply(held);
        // It swings as if nothing were inside it. Only what is drawn is lifted, so the legs never shake it.
        if (lay) lifted.setFromAxisAngle(lay.hinge, lay.lift(i, here, dt)).multiply(q); else lifted.copy(q);
        c.bones[i]!.quaternion.copy(placed.invert()).multiply(lifted); placed.copy(lifted); above.copy(q);
      }
    }
    this.ready = true;
  }
  /** Which way is out for a chain of a skirt, and how far each of its bones has to turn outwards to clear the legs. */
  private feel(s: Strand, upright: T.Quaternion, base: T.Vector3, balls: [T.Vector3, number, boolean][]) {
    const up = new T.Vector3(0, 1, 0).applyQuaternion(upright), out = s.chain.out.clone().applyQuaternion(upright), hinge = new T.Vector3().crossVectors(out, up), hub = s.chain.parent.localToWorld(s.hub.clone()), to = base.clone().sub(hub), root = { x: to.dot(out), y: to.dot(up) }; let above = HIGHEST; const near: [number, number, number, number, boolean][] = [];
    for (const [p, r, first] of balls) { to.copy(p).sub(hub); const y = to.dot(up), far = to.addScaledVector(up, -y).length(), x = to.dot(out); if (x > NONE * far) near.push([Math.min(far, x * ACROSS), y, r, smooth(NONE, FULL, x / far), first]); }
    return { hinge, lift: (i: number, here: T.Vector3, dt: number): number => {
      const last = i === s.at.length - 1, long = s.length[i]! * (last ? HEM : 1), gap = this.swing.clear * (i === 0 ? GATHER : 1), flat = here.dot(out), drop = -here.dot(up), free = Math.atan2(flat, drop); let need = i === 0 ? 0 : s.lift[i - 1]! * KEEP;
      for (const b of s.beside) need = Math.max(need, b[i]! * SHARE);
      for (const [bx, by, br, share, first] of near) {
        const x = bx - root.x, y = root.y - by, r = br + gap, far = Math.hypot(x, y); if (far >= long + r) continue;
        // Along the bone it touches the ball sideways, or else with its end.
        const along = Math.sqrt(Math.max(0, far * far - r * r)), turn0 = along <= long ? Math.asin(Math.min(1, r / Math.max(1e-6, far))) : Math.acos(Math.min(1, (far * far + long * long - r * r) / (2 * far * long))); let turn = Math.atan2(x, y) + turn0;
        // The top of the leg stays where it is in the hips, and the cloth was drawn lying on it.
        if (first) turn = Math.min(turn, s.made[i]!); need = Math.max(need, (turn - free) * share * smooth(0, 0.35 * long, along) * Math.min(1, (long + r - far) / r));
      }
      need = Math.max(0, Math.min(HIGHEST - free, above + FOLD - free, need)); s.lift[i] = need + Math.max(0, s.lift[i]! - need) * Math.exp(-SINK * dt);
      const turn = free + s.lift[i]!, reach = Math.hypot(flat, drop) * s.length[i]!; root.x += Math.sin(turn) * reach; root.y -= Math.cos(turn) * reach; above = turn; return s.lift[i]!;
    } };
  }
}

/** Plays a movement, lets hair and cloth follow it and writes what they did into the clip. */
export function bakeSwing(clip: T.AnimationClip, root: T.Object3D, rig: Rig, swing: Swing, ahead = 0, fps = 30): void {
  if (!swing.chains.length) return;
  const all = [...Object.values(rig.bones), ...swing.bones], was = all.map((b) => [b.position.clone(), b.quaternion.clone()] as const), springs = new Springs(swing, rig), mixer = new T.AnimationMixer(root), only = new T.AnimationClip(clip.name, clip.duration, clip.tracks.filter((t) => (JOINTS as readonly string[]).includes(t.name.split('.')[0]!)));
  mixer.clipAction(only).play();
  const frames = Math.max(2, Math.round(clip.duration * fps)), dt = clip.duration / frames, moving = swing.chains.flatMap((c) => c.bones.slice(0, -1)), values = moving.map((): number[] => []), times: number[] = [];
  // Movements repeat. Two rounds before the one that is kept let the swing settle, so it closes on itself.
  const warm = Math.max(2, Math.ceil(1.5 / clip.duration)) * frames, turn = (2 * Math.PI) / clip.duration;
  for (let f = -warm; f <= frames; f++) {
    const t = (((f % frames) + frames) % frames) * dt; mixer.setTime(t); springs.update(ahead, t * turn * Math.max(1, Math.round(clip.duration / 5)), dt); if (f < 0) continue;
    times.push(f * dt); moving.forEach((b, i) => { const v = values[i]!, k = v.length - 4, q = b.quaternion, flip = k >= 0 && v[k]! * q.x + v[k + 1]! * q.y + v[k + 2]! * q.z + v[k + 3]! * q.w < 0 ? -1 : 1; v.push(flip * q.x, flip * q.y, flip * q.z, flip * q.w); });
  }
  // The very end is the very beginning.
  for (const v of values) { const k = v.length - 4, flip = v[0]! * v[k]! + v[1]! * v[k + 1]! + v[2]! * v[k + 2]! + v[3]! * v[k + 3]! < 0 ? -1 : 1; for (let j = 0; j < 4; j++) v[k + j] = flip * v[j]!; }
  clip.tracks.push(...moving.map((b, i) => new T.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, values[i]!)));
  mixer.stopAllAction(); mixer.uncacheRoot(root); all.forEach((b, i) => { b.position.copy(was[i]![0]); b.quaternion.copy(was[i]![1]); }); root.updateMatrixWorld(true);
}
