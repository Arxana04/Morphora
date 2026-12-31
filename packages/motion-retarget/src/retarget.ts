import * as T from 'three';
import { HUMANOID_V1_BONES, type HumanoidBoneName } from '@character-studio/rigging';
import { SOMA_HANDS, SOMA_JOINTS, SOMA_LEGS, SOMA_MAP, type SomaMotion } from './soma.js';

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
  // One direction leaves the roll open, so palms are matched on two: toward the
  // middle knuckle and across the knuckles. Hands without fingers follow the arm.
  for (const side of ['Left', 'Right'] as const) {
    const hand = joints[need(`${side}Hand`)]!, own = handFrame(root, side);
    const wrist = restWorld[need(`${side}Hand`)]!.q;
    if (own) hand.align.copy(frame(SOMA_HANDS[side])).multiply(own.invert()).multiply(wrist.clone().invert());
    else hand.align.copy(joints[need(`${side}LowerArm`)]!.align);
  }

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
  const wrists = (['Left', 'Right'] as const).map((side) => {
    const lower = need(`${side}LowerArm`), hand = need(`${side}Hand`), straight = turn[hand]!;
    return { lower, hand, straight, axis: offset[hand]!.clone().normalize().applyQuaternion(straight.clone().invert()) };
  });
  const arms = armClearance(root, inverse, restWorld, need);
  const pose = (f: number) => {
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
  };
  // Wider hips than the source body would swallow resting hands. The push is
  // found for the whole clip first, then smoothed, so hands do not pop.
  if (arms) {
    for (let f = 0; f < frames; f++) {
      pose(f);
      arms.measure(world, f, frames);
    }
    arms.smooth(motion.fps);
  }
  for (let f = 0; f < frames; f++) {
    pose(f);
    arms?.apply(world, f);
    for (const { lower, hand, axis, straight } of wrists) {
      // The forearm takes half of the wrist's twist, as real forearms do. Otherwise skin pinches at the wrist.
      q.copy(world[lower]!.q).multiply(straight).invert().multiply(world[hand]!.q);
      const along = q.x * axis.x + q.y * axis.y + q.z * axis.z;
      let twist = 2 * Math.atan2(along, q.w);
      if (twist > Math.PI) twist -= 2 * Math.PI;
      if (twist < -Math.PI) twist += 2 * Math.PI;
      world[lower]!.q.multiply(delta.setFromAxisAngle(step.copy(axis).applyQuaternion(straight), twist / 2));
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
  tracks.push(...relaxedFingers(root, times[frames - 1]!));
  return new T.AnimationClip(options.name, times[frames - 1]!, tracks);
}

/** Rotation whose X axis is `along` and whose Z axis leans toward `across`. */
function frame([along, across]: readonly [readonly number[], readonly number[]]): T.Quaternion {
  const x = new V().fromArray(along).normalize(), z = new V().fromArray(across);
  z.addScaledVector(x, -z.dot(x)).normalize();
  return new Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x, new V().crossVectors(z, x), z));
}

function handFrame(root: T.Object3D, side: 'Left' | 'Right'): T.Quaternion | null {
  const [middle, index, little] = ['Middle0', 'Index0', 'Little0'].map((n) => root.getObjectByName(side[0] + n)?.position);
  return middle && index && little ? frame([middle.toArray(), index.clone().sub(little).toArray()]) : null;
}

type Placed = { p: T.Vector3; q: T.Quaternion };

/** Keeps hands out of the hips and thighs, which are measured on the visible meshes. */
function armClearance(root: T.Object3D, inverse: T.Matrix4, rest: Placed[], need: (name: HumanoidBoneName) => number) {
  const thighs = (['Left', 'Right'] as const).map((side) => ({ top: need(`${side}UpperLeg`), knee: need(`${side}LowerLeg`), wide: [] as number[], thin: [] as number[] }));
  const hips = need('Hips'), pelvis: number[] = [];
  const v = new V(), axis = new V(), m = new T.Matrix4();
  root.traverseVisible((node) => {
    const mesh = node as T.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const { skinIndex, skinWeight, position } = mesh.geometry.attributes;
    if (!skinIndex || !skinWeight || !position) return;
    const slots = ['LeftUpperLeg', 'RightUpperLeg'].map((n) => mesh.skeleton.bones.findIndex((b) => b.name === n));
    const hip = mesh.skeleton.bones.findIndex((b) => b.name === 'Hips');
    m.multiplyMatrices(inverse, mesh.matrixWorld);
    for (let i = 0; i < position.count; i++) for (let k = 0; k < 4; k++) {
      if (skinIndex.getComponent(i, k) === hip && skinWeight.getComponent(i, k) >= 0.5) {
        mesh.getVertexPosition(i, v).applyMatrix4(m).sub(rest[hips]!.p);
        // Only the band beside the hip joints. The waist above it is narrower.
        if (Math.abs(v.y) < 0.06) pelvis.push(Math.hypot(Math.max(0, Math.abs(v.x) - Math.abs(rest[thighs[0]!.top]!.p.x - rest[hips]!.p.x)), v.z));
      }
      const side = slots.indexOf(skinIndex.getComponent(i, k));
      if (side < 0 || skinWeight.getComponent(i, k) < 0.6) continue;
      const thigh = thighs[side]!, a = rest[thigh.top]!.p;
      axis.subVectors(rest[thigh.knee]!.p, a);
      mesh.getVertexPosition(i, v).applyMatrix4(m).sub(a);
      const t = v.dot(axis) / axis.lengthSq();
      if (t < 0 || t > 1) continue;
      (t < 0.4 ? thigh.wide : thigh.thin).push(v.addScaledVector(axis, -t).length());
    }
  });
  if (thighs.some((t) => t.wide.length < 8 || t.thin.length < 8)) return null;
  const typical = (list: number[]) => list.sort((a, b) => a - b)[Math.floor(list.length * 0.98)]!;
  const shapes = thighs.map(({ top, knee, wide, thin }) => ({ a: top, b: knee, ra: typical(wide), rb: typical(thin) }));
  shapes.push({ a: shapes[0]!.a, b: shapes[1]!.a, ra: Math.max(shapes[0]!.ra, pelvis.length > 8 ? typical(pelvis) : 0), rb: Math.max(shapes[1]!.ra, pelvis.length > 8 ? typical(pelvis) : 0) });

  const hands = (['Left', 'Right'] as const).flatMap((side) => {
    const root0 = root.getObjectByName(`${side[0]}Middle0`), chain = [need(`${side}UpperArm`), need(`${side}LowerArm`), need(`${side}Hand`)] as const;
    if (!root0) return [];
    // Wrist, knuckles and the joints and tips of the relaxed fingers.
    const points = [new V(), ...['Index', 'Middle', 'Little'].flatMap((finger) => relaxedPoints(root, side, finger))];
    const [a, b, c] = chain.map((i) => rest[i]!.p) as [T.Vector3, T.Vector3, T.Vector3];
    return [{ chain, points, upper: a.distanceTo(b), lower: b.distanceTo(c), push: new Float32Array() }];
  });
  // Half the thickness of a hand.
  const PALM = 0.015, LIMIT = 0.14;
  const at = new V(), near = new V(), total = new V(), out = new V();
  return {
    measure(world: Placed[], f: number, frames: number) {
      for (const hand of hands) {
        if (!f) hand.push = new Float32Array(frames * 3);
        const wrist = world[hand.chain[2]]!;
        total.set(0, 0, 0);
        for (let pass = 0; pass < 6; pass++) for (const point of hand.points) for (const { a, b, ra, rb } of shapes) {
          at.copy(point).applyQuaternion(wrist.q).add(wrist.p).add(total);
          const [from, to] = [world[a]!.p, world[b]!.p];
          axis.subVectors(to, from);
          const t = T.MathUtils.clamp(near.subVectors(at, from).dot(axis) / axis.lengthSq(), 0, 1);
          out.subVectors(at, near.copy(from).addScaledVector(axis, t));
          const distance = out.length(), depth = ra + (rb - ra) * t + PALM - distance;
          if (depth > 0 && distance > 1e-4) total.addScaledVector(out, depth / distance);
        }
        total.clampLength(0, LIMIT).toArray(hand.push, f * 3);
      }
    },
    smooth(fps: number) {
      const reach = Math.max(1, Math.round(fps * 0.12));
      for (const hand of hands) {
        const raw = hand.push, n = raw.length / 3;
        hand.push = raw.map((_, o) => {
          const f = Math.floor(o / 3), c = o % 3;
          let sum = 0, weight = 0;
          for (let k = -reach; k <= reach; k++) {
            const w = 1 - Math.abs(k) / (reach + 1), g = T.MathUtils.clamp(f + k, 0, n - 1);
            sum += raw[g * 3 + c]! * w;
            weight += w;
          }
          return sum / weight;
        });
      }
    },
    apply(world: Placed[], f: number) {
      for (const { chain, push, upper, lower } of hands) {
        total.fromArray(push, f * 3);
        if (total.lengthSq() < 1e-8) continue;
        const [a, b, c] = chain.map((i) => world[i]!) as [Placed, Placed, Placed];
        bend(a, b, c, total.add(c.p), upper, lower);
      }
    },
  };
}

/** Moves the end of a two-bone limb to `goal`. The end keeps its world rotation. */
function bend(a: Placed, b: Placed, c: Placed, goal: T.Vector3, upper: number, lower: number) {
  const aim = goal.clone().sub(a.p);
  const reach = T.MathUtils.clamp(aim.length(), Math.abs(upper - lower) + 1e-3, (upper + lower) * 0.9995);
  aim.normalize();
  const along = (upper * upper - lower * lower + reach * reach) / (2 * reach);
  const pole = b.p.clone().sub(a.p);
  pole.addScaledVector(aim, -pole.dot(aim));
  if (pole.lengthSq() < 1e-8) return;
  const elbow = a.p.clone().addScaledVector(aim, along).addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, upper * upper - along * along)));
  const end = a.p.clone().addScaledVector(aim, reach), turn = new Q();
  a.q.premultiply(turn.setFromUnitVectors(b.p.clone().sub(a.p).normalize(), elbow.clone().sub(a.p).normalize()));
  b.q.premultiply(turn.setFromUnitVectors(c.p.clone().sub(b.p).normalize(), end.clone().sub(elbow).normalize()));
  b.p.copy(elbow);
  c.p.copy(end);
}

/**
 * Bend of each finger joint in degrees. SOMA files list finger joints, but Kimodo
 * holds them at one fixed template pose, so there is no finger motion to copy.
 * These angles follow that template and keep hands from looking like flat boards.
 */
const RELAXED = { Thumb: [8, 14, 12], Index: [14, 20, 16], Middle: [20, 22, 18], Ring: [24, 26, 18], Little: [28, 24, 18] } as const;

function relaxedFingers(root: T.Object3D, duration: number): T.KeyframeTrack[] {
  return (['Left', 'Right'] as const).flatMap((side) => [...relaxedPose(root, side)].map(([bone, q]) =>
    new T.QuaternionKeyframeTrack(`${bone.name}.quaternion`, [0, duration], [...q.toArray(), ...q.toArray()])));
}

/** Where a relaxed finger's joints and tip sit in the hand's frame. */
function relaxedPoints(root: T.Object3D, side: 'Left' | 'Right', finger: string): T.Vector3[] {
  const pose = relaxedPose(root, side), at = new V(), turn = new Q(), points: T.Vector3[] = [];
  let last = new V();
  for (let i = 0; i < 3; i++) {
    const bone = root.getObjectByName(side[0] + finger + i);
    if (!bone) return points;
    points.push(at.add(last.copy(bone.position).applyQuaternion(turn)).clone());
    turn.multiply(pose.get(bone) ?? bone.quaternion);
    last = bone.position.clone();
  }
  // The rig ends at the last joint. A fingertip is about as long as the bone before it.
  points.push(at.clone().add(last.applyQuaternion(turn)));
  return points;
}

function relaxedPose(root: T.Object3D, side: 'Left' | 'Right') {
  const pose = new Map<T.Object3D, T.Quaternion>();
  const sign = side === 'Left' ? 1 : -1;
  const joint = (finger: string, i: number) => root.getObjectByName(side[0] + finger + i);
  const [middle, index, little] = [joint('Middle', 0), joint('Index', 0), joint('Little', 0)];
  if (!middle || !index || !little) return pose;
  // All three hang on the hand, so their offsets give its length and width.
  const along = middle.position.clone().normalize();
  const palm = new V().crossVectors(along, index.position.clone().sub(little.position)).multiplyScalar(sign).normalize();
  for (const [finger, bends] of Object.entries(RELAXED)) {
    // Fingers rest nearly straight, so one hinge in the hand's frame serves the whole chain.
    const toHand = new Q();
    bends.forEach((degrees, i) => {
      const bone = joint(finger, i);
      if (!bone) return;
      const hinge = new V().crossVectors(along, palm).normalize().applyQuaternion(toHand.clone().invert());
      const q = new Q().setFromAxisAngle(hinge, T.MathUtils.degToRad(degrees)).multiply(bone.quaternion);
      toHand.multiply(bone.quaternion);
      pose.set(bone, q);
    });
  }
  return pose;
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
