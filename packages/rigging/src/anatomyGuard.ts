import * as THREE from 'three';
import { anatomyJoints, jointIds, type CharacterPose, type FacePose, type JointAngles, type Motion, type PoseClip } from '@character-studio/shared-types';

const { degToRad, radToDeg, clamp, lerp } = THREE.MathUtils;
const V = THREE.Vector3, Q = THREE.Quaternion;
const UP = new V(0, 1, 0), FRONT = new V(0, 0, 1);

/** How one bone turns: `basis` columns are the flex, side and twist axes in the rest pose. */
interface Joint {
  id: string;
  bone: THREE.Object3D;
  parent: string | null;
  basis: THREE.Quaternion;
  /** World rotation of the parent at rest, and the bone's own rest rotation. */
  frame: THREE.Quaternion;
  rest: THREE.Quaternion;
  /** Anatomical angles of the authored rest pose. Only the arms do not hang straight. */
  base: Required<JointAngles>;
  zero: THREE.Quaternion;
  /** From the point the skin bends around to the bone, where the two are apart. */
  arm?: THREE.Vector3;
}

export type Limb = 'leftHand' | 'rightHand' | 'leftFoot' | 'rightFoot';
export const limbs: Record<Limb, readonly [root: string, hinge: string, end: string]> = {
  leftHand: ['leftUpperArm', 'leftLowerArm', 'leftHand'], rightHand: ['rightUpperArm', 'rightLowerArm', 'rightHand'],
  leftFoot: ['leftUpperLeg', 'leftLowerLeg', 'leftFoot'], rightFoot: ['rightUpperLeg', 'rightLowerLeg', 'rightFoot'],
};

const square = (v: THREE.Vector3, ...to: THREE.Vector3[]) => {
  for (const t of to) v.addScaledVector(t, -v.dot(t));
  return v.normalize();
};

/** Direction of the bone at zero degrees, the way flexing moves its tip and the way the side motion moves it. */
function axes(id: string, along: THREE.Vector3, hand: { across: THREE.Vector3; palm: THREE.Vector3 } | null): [THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const out = new V(id.startsWith('right') ? -1 : 1, 0, 0), part = id.replace(/^(left|right)(?=[A-Z])/, ''), palm = hand?.palm.clone() ?? out.clone().negate(), thumbward = hand?.across ?? FRONT;
  const down = UP.clone().negate();
  if (part === 'Shoulder') return [out, UP.clone(), FRONT.clone()];
  if (part === 'UpperArm' || part === 'UpperLeg') return [down, FRONT.clone(), out];
  if (part === 'LowerLeg') return [down, FRONT.clone().negate(), out];
  if (part === 'Foot' || part === 'Toes') return [FRONT.clone(), UP.clone(), out];
  if (part === 'LowerArm') {
    const f = square(FRONT.clone(), along);
    return [along, f, square(out, along, f)];
  }
  if (part === 'Hand') {
    const f = square(palm, along);
    return [along, f, square(thumbward.clone(), along, f)];
  }
  if (part.startsWith('Thumb')) {
    const f = square(palm.multiplyScalar(0.75).addScaledVector(thumbward, -0.65), along);
    return [along, f, square(thumbward.clone(), along, f)];
  }
  if (/\d$/.test(part)) {
    const f = square(palm, along), away = /Ring|Little/.test(part) ? -1 : 1;
    return [along, f, square(thumbward.clone().multiplyScalar(away), along, f)];
  }
  return [UP.clone(), FRONT.clone(), out];
}

/**
 * Where the skin really bends. Some bodies were skinned with elbow, wrist and finger
 * bones centimeters short of their joints, and turning around those tears the hand.
 */
function skinJoints(root: THREE.Object3D, at: (node: THREE.Object3D) => THREE.Matrix4): Map<string, THREE.Vector3> {
  const found = new Map<string, THREE.Vector3>();
  root.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || Array.isArray(mesh.material) || mesh.material.name !== 'mat_body_skin') return;
    const { bones, boneInverses } = mesh.skeleton, { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    if (!position || !skinIndex || !skinWeight) return;
    const moves = bones.map((bone, i) => at(bone).clone().multiply(boneInverses[i]!).multiply(mesh.bindMatrix));
    const above = bones.map((bone) => (/LowerArm$|Hand$|\d$/.test(bone.name) ? bones.indexOf(bone.parent as THREE.Bone) : -1));
    const sums = bones.map(() => ({ p: new V(), n: 0 })), own = new V(), part = new V(), v = new V();
    for (let i = 0; i < position.count; i++) {
      const slots = [0, 1, 2, 3].map((k) => [skinIndex.getComponent(i, k), skinWeight.getComponent(i, k)] as const).filter(([, w]) => w > 0);
      for (const [bone, w] of slots) {
        // Skin shared evenly with the bone above lies right on the joint.
        const shared = 4 * w * (slots.find(([other]) => other === above[bone])?.[1] ?? 0);
        if (above[bone]! < 0 || shared < 0.02) continue;
        own.fromBufferAttribute(position, i);
        v.set(0, 0, 0);
        for (const [other, weight] of slots) v.addScaledVector(part.copy(own).applyMatrix4(moves[other]!), weight);
        sums[bone]!.p.addScaledVector(v, shared);
        sums[bone]!.n += shared;
      }
    }
    bones.forEach((bone, i) => { if (sums[i]!.n > 1) found.set(bone.name, sums[i]!.p.divideScalar(sums[i]!.n)); });
  });
  return found;
}

const turn = (matrix: THREE.Matrix4) => { const q = new Q(); matrix.decompose(new V(), q, new V()); return q; };

export class FacialBones {
  private readonly jaw?: { bone: THREE.Object3D; rest: THREE.Quaternion; place: THREE.Vector3; drop: number };
  private readonly eyes: { bone: THREE.Object3D; rest: THREE.Quaternion }[] = [];
  constructor(byName: ReadonlyMap<string, THREE.Object3D>, rest: (node: THREE.Object3D) => THREE.Matrix4 = node => node.matrix) {
    const jaw = byName.get('Jaw'), head = byName.get('Head');
    if (jaw && head) {
      const place=new V().setFromMatrixPosition(rest(jaw));
      this.jaw={bone:jaw,rest:turn(rest(jaw)),place,drop:place.length()*.085};
    }
    for (const name of ['LeftEye', 'RightEye']) {
      const eye = byName.get(name);
      if (eye) this.eyes.push({ bone: eye, rest: turn(rest(eye)) });
    }
  }

  face(face: FacePose = {}): void {
    if (this.jaw) {
      const open = clamp(face.jawOpen ?? 0,0,1)*(1-clamp(face.lipPress??0,0,1)), across = clamp(face.jawSide ?? 0,-1,1);
      this.jaw.bone.quaternion.copy(this.jaw.rest).multiply(new Q().setFromEuler(new THREE.Euler(degToRad(11 * open), degToRad(7 * across), 0)));
      this.jaw.bone.position.copy(this.jaw.place).add(new V(this.jaw.drop * .25 * across, -this.jaw.drop * open, 0));
    }
    for (const { bone, rest } of this.eyes)
      bone.quaternion.copy(rest).multiply(new Q().setFromEuler(new THREE.Euler(degToRad(-18 * (face.lookY ?? 0)), degToRad(28 * (face.lookX ?? 0)), 0)));
  }

}

/**
 * Turns anatomical angles into bone rotations and back, for any humanoid_v1
 * skeleton. Build it while the character stands in its rest pose.
 */
export class PoseRig {
  readonly joints = new Map<string, Joint>();
  private hips?: { bone: THREE.Object3D; rest: () => THREE.Vector3 };
  private readonly facialBones: FacialBones;
  private readonly fists: Partial<Record<'left' | 'right', { center: THREE.Vector3; turn: THREE.Quaternion }>> = {};
  private readonly held = new Set<string>();
  private moved = false;

  constructor(readonly root: THREE.Object3D, private readonly rest: (node: THREE.Object3D) => THREE.Matrix4 = (node) => node.matrix) {
    const byName = new Map<string, THREE.Object3D>();
    root.traverse((node) => { if ((node as THREE.Bone).isBone && !byName.has(node.name)) byName.set(node.name, node); });
    const world = new Map<THREE.Object3D, THREE.Matrix4>();
    const at = (node: THREE.Object3D): THREE.Matrix4 => {
      let found = world.get(node);
      if (!found) {
        found = rest(node).clone();
        if (node.parent && node !== root) found.premultiply(at(node.parent));
        world.set(node, found);
      }
      return found;
    };
    const bends = skinJoints(root, at);
    const place = (node: THREE.Object3D) => new V().setFromMatrixPosition(at(node));
    // Hands rest differently on every body, so the knuckles say which way the palm faces.
    const hands = Object.fromEntries((['left', 'right'] as const).map((side) => {
      const [hand, index, middle, little] = ['Hand', 'Index0', 'Middle0', 'Little0'].map((part) => byName.get((part === 'Hand' ? side.replace(/^./, (c) => c.toUpperCase()) : side[0]!.toUpperCase()) + part));
      if (!hand || !index || !middle || !little) return [side, null];
      const along = place(middle).sub(place(hand)).normalize(), across = square(place(index).sub(place(little)), along);
      return [side, { across, palm: (side === 'left' ? along.clone().cross(across) : across.clone().cross(along)).normalize() }];
    })) as Record<'left' | 'right', { across: THREE.Vector3; palm: THREE.Vector3 } | null>;
    const idOf = new Map(jointIds.map((id) => [anatomyJoints[id]!.bone, id]));
    for (const id of jointIds) {
      const bone = byName.get(anatomyJoints[id]!.bone);
      if (!bone?.parent) continue;
      // Direction to the next joint of the limb. A fingertip continues the way its finger was going.
      const next = id.endsWith('Hand') ? byName.get(bone.name[0] + 'Middle0') : bone.children.find((c) => (c as THREE.Bone).isBone);
      const along = next ? place(next).sub(place(bone)) : place(bone).sub(place(bone.parent));
      if (along.lengthSq() < 1e-10) along.copy(UP).negate();
      const [dir, flex, side] = axes(id, along.normalize(), /Hand$|\d$/.test(id) ? hands[id.startsWith('left') ? 'left' : 'right'] : null);
      const x = dir.clone().cross(flex).normalize(), y = dir.clone().cross(side).normalize(), z = x.clone().cross(y);
      const basis = new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
      const base = { flex: 0, side: 0, twist: 0 };
      if (/UpperArm$/.test(id)) {
        base.side = radToDeg(Math.asin(clamp(along.dot(side), -1, 1)));
        base.flex = radToDeg(Math.atan2(along.z, -along.y));
      }
      let up: THREE.Object3D | null = bone.parent;
      while (up && !idOf.has(up.name)) up = up.parent;
      const joint: Joint = { id, bone, parent: up ? idOf.get(up.name)! : null, basis, frame: turn(at(bone.parent)), rest: turn(rest(bone)), base, zero: new Q() };
      joint.zero.copy(this.rotation(joint, base)).invert();
      const bend = bends.get(bone.name);
      if (bend && bend.distanceTo(place(bone)) > 0.01) joint.arm = new V().setFromMatrixPosition(rest(bone)).sub(bend.clone().applyMatrix4(at(bone.parent).clone().invert()));
      this.joints.set(id, joint);
    }
    for (const side of ['left', 'right'] as const) {
      const hand = this.joints.get(side + 'Hand'), frame = hands[side], knuckles = ['Index0', 'Middle0', 'Ring0', 'Little0'].map((part) => this.joints.get(side + part));
      if (!hand?.arm || !frame || !knuckles.every((k) => k?.arm)) continue;
      const local = at(hand.bone).clone().invert(), center = new V();
      for (const k of knuckles) center.add(bends.get(k!.bone.name)!);
      center.divideScalar(4).addScaledVector(frame.palm, 0.017);
      const up = frame.palm.clone().cross(frame.across).multiplyScalar(side === 'left' ? 1 : -1), x = up.clone().cross(frame.across);
      const turned = new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, frame.across));
      this.fists[side] = { center: center.applyMatrix4(local), turn: turn(at(hand.bone)).invert().multiply(turned) };
    }
    const hips = byName.get('Hips');
    if (hips) this.hips = { bone: hips, rest: () => new V().setFromMatrixPosition(rest(hips)) };
    this.facialBones = new FacialBones(byName, rest);
  }

  /** Where a closed hand holds things, for hands that do not line up with their bone: Y up the arm, Z toward the thumb. */
  fist(side: 'left' | 'right') {
    return this.fists[side];
  }

  /** Resting position of the hips. */
  home(): THREE.Vector3 | undefined {
    return this.hips?.rest();
  }

  private rotation({ basis }: Pick<Joint, 'basis'>, a: JointAngles): THREE.Quaternion {
    const local = new Q().setFromEuler(new THREE.Euler(degToRad(a.flex ?? 0), degToRad(a.side ?? 0), degToRad(a.twist ?? 0), 'XYZ'));
    return basis.clone().multiply(local).multiply(basis.clone().invert());
  }

  /** Angles of a joint, with the authored rest pose standing in for anything unset. */
  angles(id: string, pose?: Pick<CharacterPose, 'joints'>): Required<JointAngles> {
    const joint = this.joints.get(id), own = pose?.joints[id];
    return { flex: 0, side: 0, twist: 0, ...joint?.base, ...own };
  }

  quaternion(id: string, a: JointAngles, out = new Q()): THREE.Quaternion {
    const joint = this.joints.get(id)!;
    const { frame, rest, zero } = joint;
    return out.copy(frame).invert().multiply(this.rotation(joint, { ...joint.base, ...a })).multiply(zero).multiply(frame).multiply(rest);
  }

  /** Where the bone sits once it has turned. Only joints that bend beside their bone move. */
  position(id: string, q: THREE.Quaternion, out = new V()): THREE.Vector3 {
    const { bone, arm, rest } = this.joints.get(id)!;
    out.setFromMatrixPosition(this.rest(bone));
    if (!arm) return out;
    return out.sub(arm).add(arm.clone().applyQuaternion(rest.clone().invert().premultiply(q)));
  }

  /** World position a joint turns around. */
  pivot(id: string, out = new V()): THREE.Vector3 {
    const { bone, arm, rest } = this.joints.get(id)!;
    bone.updateWorldMatrix(true, false);
    if (!arm) return out.setFromMatrixPosition(bone.matrixWorld);
    out.copy(arm).applyQuaternion(rest.clone().invert().premultiply(bone.quaternion)).negate().add(bone.position);
    return out.applyMatrix4(bone.parent!.matrixWorld);
  }

  /** World rotation whose X, Y and Z are the joint's flex, side and twist axes as it stands now. */
  axes(id: string, out = new Q()): THREE.Quaternion {
    const { bone, frame, rest, basis } = this.joints.get(id)!;
    return bone.getWorldQuaternion(out).multiply(frame.clone().multiply(rest).invert()).multiply(basis);
  }

  /** The angles that turn those axes to a world rotation. */
  readAxes(id: string, world: THREE.Quaternion, near: JointAngles): JointAngles {
    const { bone, frame, rest, basis } = this.joints.get(id)!;
    const turned = world.clone().multiply(basis.clone().invert()).multiply(frame).multiply(rest);
    return this.read(id, bone.parent!.getWorldQuaternion(new Q()).invert().multiply(turned), near);
  }

  /** Turns a joint so that a point riding on it heads for a world position. */
  aim(id: string, from: THREE.Vector3, to: THREE.Vector3, near: JointAngles): JointAngles {
    const at = this.pivot(id), turn = new Q().setFromUnitVectors(from.clone().sub(at).normalize(), to.clone().sub(at).normalize());
    return this.readAxes(id, this.axes(id).premultiply(turn), near);
  }

  /** Turns one joint, or puts it back to rest. */
  turn(id: string, a?: JointAngles): void {
    const joint = this.joints.get(id)!;
    if (a) this.quaternion(id, a, joint.bone.quaternion);
    else joint.bone.quaternion.copy(joint.rest);
    if (joint.arm) this.position(id, joint.bone.quaternion, joint.bone.position);
  }

  /** Reads a bone rotation back as the closest angles a person can reach. */
  read(id: string, q: THREE.Quaternion, near: JointAngles = {}): JointAngles {
    const joint = this.joints.get(id)!, { frame, rest, zero, basis } = joint, motions = anatomyJoints[id]!.motions;
    const wanted = frame.clone().multiply(q).multiply(rest.clone().invert()).multiply(frame.clone().invert()).multiply(zero.clone().invert());
    const local = basis.clone().invert().multiply(wanted).multiply(basis);
    const e = new THREE.Euler().setFromQuaternion(local, 'XYZ');
    // Whole turns are taken off so the angle lands nearest to what the joint allows.
    const wrap = (v: number, [min, max]: readonly [number, number]) => v - 360 * Math.round((v - (min + max) / 2) / 360);
    const raw = [e.x, e.y, e.z].map(radToDeg) as [number, number, number];
    const options: [number, number, number][] = [raw, [raw[0] + 180, 180 - raw[1], raw[2] + 180]];
    // With the limb straight out to the side, flexing and twisting are the same motion. Keep the twist it had.
    if (Math.abs(Math.cos(e.y)) < 0.05) {
      const twist = near.twist ?? 0, sign = Math.sin(e.y) > 0 ? 1 : -1;
      options.push([raw[0] + sign * (raw[2] - twist), raw[1], twist]);
    }
    let best: JointAngles = {}, error = Infinity;
    for (const option of options) {
      const fitted: JointAngles = {};
      (['flex', 'side', 'twist'] as const).forEach((motion, i) => {
        const range = motions[motion]?.range;
        if (range) fitted[motion] = clamp(wrap(option[i]!, range), range[0], range[1]);
      });
      const far = this.rotation(joint, fitted).angleTo(wanted)
        + 1e-3 * (['flex', 'side', 'twist'] as const).reduce((sum, k) => sum + Math.abs((fitted[k] ?? 0) - (near[k] ?? joint.base[k])) / 180, 0);
      if (far < error) { error = far; best = fitted; }
    }
    return best;
  }

  /**
   * Poses the skeleton. Joints named in `skip` belong to something else right now,
   * such as a playing clip. Joints that left the pose go back to rest once.
   */
  apply(pose: CharacterPose | undefined, skip?: (id: string) => boolean): void {
    for (const id of this.joints.keys()) {
      const a = pose?.joints[id];
      if (skip?.(id)) { this.held.delete(id); continue; }
      if (a) { this.turn(id, a); this.held.add(id); }
      else if (this.held.delete(id)) this.turn(id);
    }
    if (this.hips && !skip?.('hips')) {
      if (pose?.move) { this.hips.bone.position.copy(this.hips.rest()).add(new V(...pose.move)); this.moved = true; }
      else if (this.moved) { this.hips.bone.position.copy(this.hips.rest()); this.moved = false; }
    } else this.moved = false;
    this.face(pose?.face);
  }

  /** Jaw and eye bones follow the face controls, so exported skeletons carry them too. */
  face(face: FacePose = {}): void { this.facialBones.face(face); }

  /** Bends the two joints of a limb so its hand or foot gets to a world position, or as near as it can. */
  reach(limb: Limb, target: THREE.Vector3, pose: CharacterPose): Record<string, JointAngles> {
    const [rootId, hingeId, endId] = limbs[limb];
    const top = this.joints.get(rootId)!, hinge = this.joints.get(hingeId)!, end = this.joints.get(endId)!;
    top.bone.parent!.updateWorldMatrix(true, false);
    const goal = top.bone.parent!.worldToLocal(target.clone()).sub(top.bone.position);
    const lower = end.bone.position, mid = new V(), q1 = new Q(), q2 = new Q(), p = new V();
    const own = this.angles(hingeId, pose), limits = anatomyJoints[rootId]!.motions, [min, max] = anatomyJoints[hingeId]!.motions.flex!.range;
    const elbow = (flex: number) => p.copy(lower).multiply(hinge.bone.scale).applyQuaternion(this.quaternion(hingeId, { ...own, flex }, q2)).add(this.position(hingeId, q2, mid)).multiply(top.bone.scale);
    // Bending always shortens the limb, so halving the interval finds the angle.
    let lo = min, hi = max;
    for (let i = 0; i < 18; i++) {
      const half = (lo + hi) / 2;
      if (elbow(half).length() > goal.length()) lo = half;
      else hi = half;
    }
    let flex = (lo + hi) / 2;
    const now = this.angles(rootId, pose), from = this.quaternion(rootId, now);
    const turned = new Q().setFromUnitVectors(elbow(flex).clone().applyQuaternion(from).normalize(), goal.clone().normalize());
    let root = this.read(rootId, turned.multiply(from), now);
    // Where a limit stops the straight answer, trade between the joints for the closest point.
    const miss = (a: JointAngles, bend: number) => elbow(bend).applyQuaternion(this.quaternion(rootId, a, q1)).distanceTo(goal);
    let error = miss(root, flex);
    for (let step = 24; step > 0.05 && error > 1e-3; ) {
      let better = false;
      for (const motion of ['flex', 'side', 'twist', 'bend'] as const) for (const sign of [step, -step]) {
        const range = motion === 'bend' ? ([min, max] as const) : limits[motion]!.range;
        const value = clamp((motion === 'bend' ? flex : root[motion]!) + sign, range[0], range[1]);
        const next = motion === 'bend' ? root : { ...root, [motion]: value }, bend = motion === 'bend' ? value : flex, off = miss(next, bend);
        if (off < error - 1e-6) { error = off; root = next; flex = bend; better = true; }
      }
      if (!better) step /= 2;
    }
    return { [rootId]: root, [hingeId]: { ...pose.joints[hingeId], flex } };
  }
}

const ease = (t: number) => t * t * (3 - 2 * t);
/** The pose of a hand-made animation at a share of its duration. */
export function samplePoseClip(clip: PoseClip, at: number, rig?: PoseRig): CharacterPose {
  const keys = [...clip.keys].sort((a, b) => a.time - b.time), first = keys[0]!, last = keys.at(-1)!;
  if (keys.length === 1) return first.pose;
  let from = last, to = first, t: number;
  const i = keys.findIndex((k) => k.time > at);
  if (i > 0) { from = keys[i - 1]!; to = keys[i]!; t = (at - from.time) / (to.time - from.time); }
  else if (!clip.loop) return i === 0 ? first.pose : last.pose;
  else {
    // A loop closes over the seam between the last key and the first.
    const gap = 1 - last.time + first.time;
    if (gap < 1e-6) return first.pose;
    t = (at >= last.time ? at - last.time : at + 1 - last.time) / gap;
  }
  return blendPoses(from.pose, to.pose, ease(clamp(t, 0, 1)), rig);
}

export function blendPoses(a: CharacterPose, b: CharacterPose, t: number, rig?: PoseRig): CharacterPose {
  const joints: CharacterPose['joints'] = {}, face: FacePose = {};
  for (const id of new Set([...Object.keys(a.joints), ...Object.keys(b.joints)])) {
    const p = rig?.angles(id, a) ?? { ...a.joints[id] }, q = rig?.angles(id, b) ?? { ...b.joints[id] }, mix: JointAngles = {};
    for (const motion of Object.keys(anatomyJoints[id]?.motions ?? {}) as Motion[]) mix[motion] = lerp(p[motion] ?? 0, q[motion] ?? 0, t);
    joints[id] = mix;
  }
  for (const key of new Set([...Object.keys(a.face), ...Object.keys(b.face)]) as Set<keyof FacePose>) face[key] = lerp(a.face[key] ?? 0, b.face[key] ?? 0, t);
  const move = a.move || b.move ? ([0, 1, 2].map((i) => lerp(a.move?.[i] ?? 0, b.move?.[i] ?? 0, t)) as [number, number, number]) : undefined;
  return { version: 1, joints, face, ...(move && { move }) };
}

/** Bone tracks of a hand-made animation, or of a held pose, ready for a GLB. */
export function poseAnimation(rig: PoseRig, source: PoseClip | CharacterPose, name: string): THREE.AnimationClip {
  const clip: PoseClip = 'keys' in source ? source : { version: 1, duration: 1, loop: true, keys: [{ time: 0, pose: source }] };
  const still = clip.keys.length === 1, count = still ? 1 : Math.max(2, Math.ceil(clip.duration * 30));
  const times = still ? [0, clip.duration] : Array.from({ length: count + 1 }, (_, i) => (i / count) * clip.duration);
  const poses = times.map((time) => samplePoseClip(clip, still ? 0 : clip.loop && time === clip.duration ? 0 : Math.min(1, time / clip.duration), rig));
  const used = new Set(clip.keys.flatMap((k) => Object.keys(k.pose.joints)));
  const tracks: THREE.KeyframeTrack[] = [];
  const turn = (bone: THREE.Object3D, at: (pose: CharacterPose) => THREE.Quaternion) => {
    const values: number[] = [], last = new Q();
    for (const [i, pose] of poses.entries()) {
      const q = at(pose);
      if (i && q.dot(last) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      last.copy(q);
      values.push(q.x, q.y, q.z, q.w);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(bone.name + '.quaternion', times, values));
  };
  for (const id of used) {
    const joint = rig.joints.get(id);
    if (!joint) continue;
    turn(joint.bone, (pose) => rig.quaternion(id, pose.joints[id] ?? {}));
    if (joint.arm) tracks.push(new THREE.VectorKeyframeTrack(joint.bone.name + '.position', times, poses.flatMap((pose) => rig.position(id, rig.quaternion(id, pose.joints[id] ?? {})).toArray())));
  }
  const parts = [...['Jaw', 'LeftEye', 'RightEye'].map((n) => rig.root.getObjectByName(n)), rig.joints.get('hips')?.bone].filter((n) => n !== undefined);
  const kept = parts.map((n) => ({ n, q: n.quaternion.clone(), p: n.position.clone() }));
  const rows = poses.map((pose) => {
    rig.face(pose.face);
    return parts.map((n) => ({ q: n.quaternion.clone(), p: n.position.clone() }));
  });
  for (const { n, q, p } of kept) { n.quaternion.copy(q); n.position.copy(p); }
  parts.forEach((bone, k) => {
    if (bone.name === 'Hips') return;
    turn(bone, (pose) => rows[poses.indexOf(pose)]![k]!.q);
    if (bone.name === 'Jaw') tracks.push(new THREE.VectorKeyframeTrack('Jaw.position', times, rows.flatMap((r) => r[k]!.p.toArray())));
  });
  const home = rig.home();
  if (home) tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, poses.flatMap((pose) => home.clone().add(new V(...(pose.move ?? [0, 0, 0]))).toArray())));
  return new THREE.AnimationClip(name, clip.duration, tracks);
}
