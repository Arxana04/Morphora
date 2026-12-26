import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { JOINTS, type Joint, type Piece, type Vec } from '../../apps/creator/src/pictureModel/build';
import { paceClips } from '../../apps/creator/src/pictureModel/paces';
import { addSwing, bakeSwing } from '../../apps/creator/src/pictureModel/swing';
import { makeRig } from '../../apps/creator/src/pictureModel/toGlb';

/** A plain figure, 1.6 m tall. `legs` stretches the legs only. */
function figure(legs = 1) {
  const hip = 0.85 * legs, up = hip - 0.85, side = (s: number): Partial<Record<string, Vec>> => ({ Shoulder: [s * 0.05, 1.3 + up, 0], UpperArm: [s * 0.15, 1.3 + up, 0], LowerArm: [s * 0.2, 1.06 + up, 0], Hand: [s * 0.24, 0.84 + up, 0], UpperLeg: [s * 0.08, hip, 0], LowerLeg: [s * 0.08, 0.5 * (hip + 0.08), 0], Foot: [s * 0.08, 0.08, 0], Toes: [s * 0.08, 0.02, 0.1] });
  const joints = { Hips: [0, hip + 0.03, 0], Spine: [0, 0.98 + up, 0], Chest: [0, 1.1 + up, 0], UpperChest: [0, 1.22 + up, 0], Neck: [0, 1.36 + up, 0], Head: [0, 1.42 + up, 0], ...Object.fromEntries([['Left', 1], ['Right', -1]].flatMap(([n, s]) => Object.entries(side(s as number)).map(([k, v]) => [`${n}${k}`, v]))) } as Record<Joint, Vec>;
  return makeRig({ joints, hands: { left: [0.27, 0.7 + up, 0], right: [-0.27, 0.7 + up, 0] } });
}
/** An upright tube between two heights, bound to one joint. */
function tube(name: string, joint: Joint, from: number, to: number, radius: (y: number) => number, x = 0): Piece {
  const positions: number[] = [], rows = 24, around = 32; for (let i = 0; i <= rows; i++) for (let k = 0; k < around; k++) { const y = from + ((to - from) * i) / rows, a = (k / around) * 2 * Math.PI, r = radius(y); positions.push(x + r * Math.sin(a), y, r * Math.cos(a)); }
  const n = positions.length / 3, joints = new Uint16Array(4 * n), weights = new Float32Array(4 * n); for (let i = 0; i < n; i++) { joints[4 * i] = JOINTS.indexOf(joint); weights[4 * i] = 1; }
  return { name, texture: 0, positions: Float32Array.from(positions), uvs: new Float32Array(2 * n), indices: [], joints, weights, shapes: [], outline: 0 };
}
const legs = () => ([['Left', 0.08], ['Right', -0.08]] as const).map(([s, x]) => tube(`${s} leg front`, `${s}UpperLeg`, 0.9, 0.02, () => 0.05, x));
const skirt = (length: number) => tube('Body front', 'Hips', 1.3, 0.88 - length, (y) => 0.12 + 0.3 * Math.max(0, 0.9 - y)), longHair = () => tube('Hair back', 'Head', 1.62, 1.1, () => 0.12);
const sceneOf = (rig: ReturnType<typeof figure>) => { const root = new T.Group(); root.add(rig.bones.Hips); root.updateMatrixWorld(true); return root; };
const play = (root: T.Object3D, clip: T.AnimationClip) => { const mixer = new T.AnimationMixer(root); mixer.clipAction(clip).play(); return (t: number) => { mixer.setTime(t); root.updateMatrixWorld(true); }; };
const place = (b: T.Object3D) => b.getWorldPosition(new T.Vector3());

describe('computed paces', () => {
  it('has six, each faster than the last, and longer legs go faster', () => {
    const own = paceClips(figure()), tall = paceClips(figure(1.3));
    expect(own.map((p) => p.name)).toEqual(['Stroll', 'Walk', 'Trot', 'Jog', 'Run', 'Sprint']);
    for (let i = 1; i < own.length; i++) expect(own[i]!.speed).toBeGreaterThan(own[i - 1]!.speed);
    own.forEach((p, i) => expect(tall[i]!.speed).toBeGreaterThan(p.speed));
  });
  it.each([0.6, 1, 1.3])('keeps the standing foot on the moving ground with legs of %s', (scale) => {
    const rig = figure(scale), root = sceneOf(rig);
    for (const { clip, speed, name } of paceClips(rig, 120)) {
      // The foot rolls over the ball, so the ankle may lag. The ball itself must go back exactly as fast as the ground.
      const at = play(root, clip), dt = clip.duration / 200, k = (0.77 * scale + 0.08 * (scale - 1)) / 0.785, ball = () => new T.Vector3(0, -0.094 * k, 0.11 * k).applyQuaternion(rig.bones.LeftFoot.getWorldQuaternion(new T.Quaternion())).add(place(rig.bones.LeftFoot)), ground = 0.08 - 0.094 * k;
      let low = Infinity, rows = 0, slid = 0; const off: number[] = [];
      for (let i = 0; i < 200; i++) {
        at(i * dt); const a = ball(); low = Math.min(low, a.y - ground); at((i + 1) * dt * 0.9999); const b = ball();
        if (Math.abs(a.y - ground) < 0.0015 && Math.abs(b.y - ground) < 0.0015) { rows++; const miss = Math.abs(b.z - a.z + speed * dt); slid += miss; off.push(miss / (speed * dt)); }
      }
      expect(low, name).toBeGreaterThan(-0.02 * scale); expect(rows, name).toBeGreaterThan(5); off.sort((a, b) => a - b); expect(off[off.length >> 1], name).toBeLessThan(0.02); expect(slid, `${name} slides, in metres`).toBeLessThan(0.011);
    }
  });
  it('ends as it begins', () => {
    for (const { clip } of paceClips(figure())) for (const t of clip.tracks) { const n = t.getValueSize(); for (let k = 0; k < n; k++) expect(Math.abs(t.values.at(k - n)!)).toBeCloseTo(Math.abs(t.values[k]!), 5); }
  });
});

describe('swinging hair and skirts', () => {
  it('hangs long hair and a skirt on chains and keeps the crown on the head', () => {
    const rig = figure(), hair = longHair(), cloth = skirt(0.35), pieces = [hair, cloth, ...legs()], swing = addSwing(pieces, rig, 1.6);
    expect(swing.chains.filter((c) => c.cloth)).toHaveLength(10); expect(swing.chains.filter((c) => !c.cloth)).toHaveLength(8);
    for (const p of [hair, cloth]) for (let i = 0; i < p.positions.length / 3; i++) { const w = p.weights.subarray(4 * i, 4 * i + 4); expect(w.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 5); if (p.positions[3 * i + 1]! > (p === hair ? 1.5 : 0.89)) expect(p.joints[4 * i]).toBeLessThan(JOINTS.length); }
    expect(Math.max(...hair.joints, ...cloth.joints)).toBeLessThan(JOINTS.length + swing.bones.length);
  });
  it('leaves short hair and trousers alone', () => {
    const rig = figure(), pieces = [tube('Hair front', 'Head', 1.62, 1.45, () => 0.1), skirt(0.1), ...legs()], before = pieces.map((p) => [...p.weights]);
    expect(addSwing(pieces, rig, 1.6).chains).toHaveLength(0); expect(pieces.map((p) => [...p.weights])).toEqual(before);
  });
  it('lifts the skirt over the legs, closes the loop and puts the figure back', () => {
    const rig = figure(), pieces = [longHair(), skirt(0.4), ...legs()], swing = addSwing(pieces, rig, 1.6), root = sceneOf(rig), run = paceClips(rig).find((p) => p.name === 'Run')!, before = swing.bones.map((b) => b.quaternion.toArray()), hips = rig.bones.Hips.position.toArray();
    const bare = run.clip.clone(); bakeSwing(run.clip, root, rig, swing, run.speed);
    expect(swing.bones.map((b) => b.quaternion.toArray())).toEqual(before); expect(rig.bones.Hips.position.toArray()).toEqual(hips);
    const own = run.clip.tracks.filter((t) => /^(Hair|Skirt)_/.test(t.name)); expect(own).toHaveLength(10 * 2 + 8 * 3);
    for (const t of own) { expect(t.values.every(Number.isFinite)).toBe(true); expect([...t.values.slice(-4)].map(Math.abs)).toEqual([...t.values.slice(0, 4)].map(Math.abs)); }
    // How deep the front chain sinks into the thighs, with and without the swing.
    const front = swing.chains.find((c) => c.cloth && c.row === 0)!, deepest = (clip: T.AnimationClip) => { const at = play(root, clip); let deep = 0; for (let i = 0; i < 40; i++) { at((i / 40) * clip.duration); const hem = place(front.bones[1]!); for (const l of swing.legs) { const a = place(l.a), b = place(l.b), line = b.clone().sub(a), t = Math.min(1, Math.max(0, hem.clone().sub(a).dot(line) / line.lengthSq())); const d = hem.clone().sub(a).addScaledVector(line, -t); deep = Math.max(deep, l.r - Math.hypot(d.x * 0.2, d.y, d.z)); } } return deep; };
    const loose = deepest(bare); front.bones[0]!.quaternion.fromArray(before[swing.bones.indexOf(front.bones[0]!)]!); expect(deepest(run.clip)).toBeLessThanOrEqual(loose);
    // Hair trails behind a runner, away from the head.
    const back = swing.chains.find((c) => !c.cloth && c.row === 4)!, at = play(root, run.clip); at(0); const tip = place(back.bones.at(-1)!), top = place(back.bones[0]!); expect(tip.z).toBeLessThan(top.z);
  });
});
