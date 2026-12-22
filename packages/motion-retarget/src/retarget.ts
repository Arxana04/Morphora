import * as T from 'three';
import { HUMANOID_V1_BONES, type HumanoidBoneName } from '@character-studio/rigging';
import { SOMA_JOINTS, SOMA_LEGS, SOMA_MAP, type SomaMotion } from './soma.js';

export interface RetargetOptions {
  name: string;
  /** Keeps the character on the spot. Height changes such as jumps stay. */
  inPlace?: boolean;
  /** Eases the last frames into the first one so the clip can repeat. */
  loop?: boolean;
}

interface Joint {
  bone: T.Object3D;
  name: HumanoidBoneName;
  parent: number;
  position: T.Vector3;
  rest: T.Quaternion;
  /** Fixed local rotation of whatever sits between this bone and its rig parent. */
  align: T.Quaternion;
  source: number;
}

const V = T.Vector3, Q = T.Quaternion;

/**
 * Transfers Kimodo motion to a humanoid_v1 character standing in its rest pose.
 *
 * Rotations use kimodo_glb.py's approach (Apache-2.0): world rotation =
 * source rotation × rest alignment × target rest rotation. Legs are then solved
 * to the scaled source ankles, so planted feet stay planted on any leg length.
 */
export function retargetSoma(root: T.Object3D, motion: SomaMotion, options: RetargetOptions): T.AnimationClip {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert();
  const joints: Joint[] = [];
  const at = new Map<string, number>();
  const restWorld: { p: T.Vector3; q: T.Quaternion }[] = [];
  const m = new T.Matrix4(), s = new V();
  for (const name of HUMANOID_V1_BONES) {
    const bone = root.getObjectByName(name);
    if (!bone) continue;
    let parent = -1;
    for (let p = bone.parent; p && p !== root.parent; p = p.parent) if (at.has(p.name)) {
      parent = at.get(p.name)!;
      break;
    }
    const world = { p: new V(), q: new Q() };
    m.multiplyMatrices(inverse, bone.matrixWorld).decompose(world.p, world.q, s);
    at.set(name, joints.length);
    restWorld.push(world);
    joints.push({
      bone, name, parent, position: bone.position.clone(), rest: bone.quaternion.clone(),
      align: new Q(), source: SOMA_MAP[name]?.joint ?? -1,
    });
  }
  const need = (name: HumanoidBoneName) => {
    const i = at.get(name);
    if (i === undefined) throw new Error(`This character has no ${name} bone.`);
    return i;
  };
  const hips = need('Hips');
  for (const [name, link] of Object.entries(SOMA_MAP) as [HumanoidBoneName, (typeof SOMA_MAP)[HumanoidBoneName]][]) {
    const i = at.get(name);
    if (i === undefined || !link?.aim || !link.toward) continue;
    const own = restWorld[need(link.toward)]!.p.clone().sub(restWorld[i]!.p).normalize();
    joints[i]!.align.setFromUnitVectors(own, new V(...link.aim).normalize());
  }
  // Hands and toes have no aim of their own. They keep their angle to the limb.
  for (const side of ['Left', 'Right'] as const)
    joints[need(`${side}Hand`)]!.align.copy(joints[need(`${side}LowerArm`)]!.align);

  const ratio = restWorld[hips]!.p.y / motion.hipHeight;
  if (!(ratio > 0.05 && ratio < 20)) throw new Error('The character is not standing on the floor in its rest pose.');
  const legs = (['Left', 'Right'] as const).map((side) => {
    const chain = [need(`${side}UpperLeg`), need(`${side}LowerLeg`), need(`${side}Foot`)] as const;
    const spec = SOMA_LEGS[side];
    const ankle = motion.hipHeight + spec.offsets.reduce((y, o) => y + o[1], 0);
    const [a, b, c] = chain.map((i) => restWorld[i]!.p) as [T.Vector3, T.Vector3, T.Vector3];
    return { chain, spec, lift: c.y - ankle * ratio, upper: a.distanceTo(b), lower: b.distanceTo(c) };
  });

  const { frames, rotations } = motion;
  const times = Float32Array.from({ length: frames }, (_, i) => i / motion.fps);
  const animated = joints.map((j, i) => i).filter((i) => joints[i]!.source >= 0);
  const values = new Map(animated.map((i) => [i, new Float32Array(frames * 4)]));
  const travel = new Float32Array(frames * 3);
  const hipParent = joints[hips]!.bone.parent!;
  const toLocal = new T.Matrix4().multiplyMatrices(inverse, hipParent.matrixWorld).invert();

  const world = joints.map(() => ({ p: new V(), q: new Q() }));
  const rest3 = new T.Matrix4(), q = new Q(), p = new V();
  const read = (frame: number, joint: number, out: T.Quaternion) => {
    const o = (frame * SOMA_JOINTS + joint) * 9, r = rotations;
    rest3.set(r[o]!, r[o + 1]!, r[o + 2]!, 0, r[o + 3]!, r[o + 4]!, r[o + 5]!, 0, r[o + 6]!, r[o + 7]!, r[o + 8]!, 0, 0, 0, 0, 1);
    return out.setFromRotationMatrix(rest3).normalize();
  };
  // Rest offsets between rig joints in the parent's rest frame, in root units.
  const offset = joints.map((j, i) => j.parent < 0 ? restWorld[i]!.p.clone()
    : restWorld[i]!.p.clone().sub(restWorld[j.parent]!.p).applyQuaternion(restWorld[j.parent]!.q.clone().invert()));
  const turn = joints.map((j, i) => j.parent < 0 ? restWorld[i]!.q.clone()
    : restWorld[j.parent]!.q.clone().invert().multiply(restWorld[i]!.q));
  // Bones between a rig joint and its rig parent keep their rest rotation.
  const between = joints.map((j, i) => turn[i]!.clone().multiply(j.rest.clone().invert()));
  const place = (i: number) => {
    const j = joints[i]!, up = j.parent < 0 ? undefined : world[j.parent]!;
    world[i]!.p.copy(offset[i]!);
    if (up) world[i]!.p.applyQuaternion(up.q).add(up.p);
  };

  const [ox, oz] = [motion.root[0]!, motion.root[2]!];
  const delta = new Q(), from = new V(), to = new V(), knee = new V(), aim = new V(), pole = new V(), goal = new V(), step = new V();
  for (let f = 0; f < frames; f++) {
    joints.forEach((j, i) => {
      place(i);
      if (i === hips) {
        const r = motion.root;
        world[i]!.p.set((r[f * 3]! - ox) * ratio, r[f * 3 + 1]! * ratio, (r[f * 3 + 2]! - oz) * ratio);
        world[i]!.p.x += restWorld[hips]!.p.x;
        world[i]!.p.z += restWorld[hips]!.p.z;
      }
      if (j.source >= 0) world[i]!.q.copy(read(f, j.source, q)).multiply(j.align).multiply(restWorld[i]!.q).normalize();
      else {
        const up = j.parent < 0 ? undefined : world[j.parent]!;
        world[i]!.q.copy(turn[i]!);
        if (up) world[i]!.q.premultiply(up.q);
      }
    });
    for (const { chain, spec, lift, upper, lower } of legs) {
      goal.fromArray(motion.root, f * 3);
      spec.joints.forEach((joint, k) => goal.add(step.fromArray(spec.offsets[k]!).applyQuaternion(read(f, joint, q))));
      goal.x = (goal.x - ox) * ratio + restWorld[hips]!.p.x;
      goal.z = (goal.z - oz) * ratio + restWorld[hips]!.p.z;
      goal.y = goal.y * ratio + lift;
      const [a, b, c] = chain.map((i) => world[i]!) as [typeof world[0], typeof world[0], typeof world[0]];
      aim.subVectors(goal, a.p);
      const reach = T.MathUtils.clamp(aim.length(), Math.abs(upper - lower) + 1e-3, (upper + lower) * 0.9995);
      aim.normalize();
      const along = (upper * upper - lower * lower + reach * reach) / (2 * reach);
      pole.subVectors(b.p, a.p).addScaledVector(aim, -pole.dot(aim));
      // A straight leg has no bend plane. Knees point where the thigh faces.
      if (pole.lengthSq() < 1e-8) pole.set(0, 0, 1).applyQuaternion(read(f, spec.joints[1], q)).addScaledVector(aim, -pole.dot(aim));
      pole.normalize();
      knee.copy(a.p).addScaledVector(aim, along).addScaledVector(pole, Math.sqrt(Math.max(0, upper * upper - along * along)));
      goal.copy(a.p).addScaledVector(aim, reach);
      a.q.premultiply(delta.setFromUnitVectors(from.subVectors(b.p, a.p).normalize(), to.subVectors(knee, a.p).normalize()));
      b.q.premultiply(delta.setFromUnitVectors(from.subVectors(c.p, b.p).normalize(), to.subVectors(goal, knee).normalize()));
    }
    for (const i of animated) {
      const j = joints[i]!, out = values.get(i)!;
      q.copy(world[i]!.q);
      if (j.parent >= 0) q.premultiply(delta.copy(world[j.parent]!.q).invert());
      q.premultiply(delta.copy(between[i]!).invert()).normalize();
      const o = f * 4;
      if (f && q.x * out[o - 4]! + q.y * out[o - 3]! + q.z * out[o - 2]! + q.w * out[o - 1]! < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      q.toArray(out, o);
    }
    p.copy(world[hips]!.p);
    if (options.inPlace) p.setX(restWorld[hips]!.p.x).setZ(restWorld[hips]!.p.z);
    p.applyMatrix4(toLocal).toArray(travel, f * 3);
  }
  if (options.loop) closeLoop(values, travel, frames, motion.fps, !!options.inPlace);

  const tracks: T.KeyframeTrack[] = [new T.VectorKeyframeTrack('Hips.position', times, travel)];
  for (const [i, v] of values) tracks.push(new T.QuaternionKeyframeTrack(`${joints[i]!.name}.quaternion`, times, v));
  return new T.AnimationClip(options.name, times[frames - 1]!, tracks);
}

function closeLoop(values: Map<number, Float32Array>, travel: Float32Array, frames: number, fps: number, inPlace: boolean) {
  const blend = Math.min(Math.round(fps * 0.35), Math.floor(frames / 3));
  const a = new Q(), b = new Q();
  for (let k = 1; k <= blend; k++) {
    const f = frames - 1 - blend + k, w = T.MathUtils.smoothstep(k / blend, 0, 1);
    for (const v of values.values()) a.fromArray(v, f * 4).slerp(b.fromArray(v, 0), w).toArray(v, f * 4);
    for (let c = 0; c < 3; c++) if (inPlace || c === 1) travel[f * 3 + c]! += (travel[c]! - travel[f * 3 + c]!) * w;
  }
}
