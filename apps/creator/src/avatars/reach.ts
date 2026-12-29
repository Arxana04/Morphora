import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import type { MotionBone } from '@character-studio/character-exporter';
import type { AvatarEdits, Triplet } from './vrm';
import { curlHand, turnJoint } from './posing';

type Rig = AvatarEdits['rotation'];
type Bone = keyof Rig;
type Side = 'left' | 'right';
const rad = MathUtils.degToRad, deg = MathUtils.radToDeg;
const euler = (q: Quaternion): Triplet => {
  const a = new Euler().setFromQuaternion(q, 'YXZ');
  return [deg(a.x), deg(a.y), deg(a.z)].map((n) => +n.toFixed(4)) as Triplet;
};

function joint(skeleton: MotionBone[], rig: Rig, name: string) {
  const chain: MotionBone[] = [];
  let cursor = skeleton.find((bone) => bone.name === name);
  while (cursor && chain.length < skeleton.length) {
    const parent = cursor.parent;
    chain.unshift(cursor); cursor = skeleton.find((bone) => bone.name === parent);
  }
  const position = new Vector3(), orientation = new Quaternion(), parent = new Quaternion();
  for (const bone of chain) {
    position.add(new Vector3().fromArray(bone.position).applyQuaternion(orientation));
    parent.copy(orientation);
    const [x, y, z] = rig[bone.name as Bone] ?? [0,0,0];
    orientation.multiply(new Quaternion().setFromEuler(new Euler(rad(x), rad(y), rad(z), 'YXZ')));
  }
  return { position, orientation, parent, local: new Vector3().fromArray(chain.at(-1)?.position ?? [0,0,0]) };
}

export function armOffset(skeleton: MotionBone[], rig: Rig, side: Side): Triplet {
  const shoulder = joint(skeleton, rig, side + 'UpperArm'), wrist = joint(skeleton, rig, side + 'Hand');
  return wrist.position.sub(shoulder.position).toArray();
}

function frame(axis: Vector3, normal: Vector3) {
  const x = axis.clone().normalize(), z = new Vector3().crossVectors(x, normal).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, new Vector3().crossVectors(z,x), z));
}

/** Two fixed-length links. Project unreachable targets to the nearest point on the arm's workspace.
 * The elbow pole is below and behind the wrist. Swivel rotates that pole around the reach line. */
export function reachArm(skeleton: MotionBone[], rig: Rig, side: Side, offset: Triplet, swivel: number, mirror: boolean) {
  const upper = (side + 'UpperArm') as Bone, lower = (side + 'LowerArm') as Bone;
  const root = joint(skeleton, rig, upper), u = joint(skeleton, rig, lower).local, v = joint(skeleton, rig, side + 'Hand').local;
  const a = u.length(), b = v.length();
  if (a < 1e-5 || b < 1e-5) throw Error('Cannot solve an arm with a missing or zero-length segment.');
  const goal = new Vector3(...offset), distance = goal.length(), direction = distance > 1e-8 ? goal.clone().normalize() : new Vector3(0,-1,0);
  const d = MathUtils.clamp(distance, Math.abs(a-b) + 1e-6, a+b - 1e-6);
  const along = (a*a - b*b + d*d) / (2*d), height = Math.sqrt(Math.max(0, a*a - along*along));
  const sign = side === 'left' ? 1 : -1;
  const pole = new Vector3(sign * .25, -1, -.32).applyQuaternion(root.parent).projectOnPlane(direction);
  if (pole.lengthSq() < 1e-8) pole.copy(Math.abs(direction.x) < .9 ? new Vector3(1,0,0) : new Vector3(0,0,-1)).projectOnPlane(direction);
  pole.normalize().applyAxisAngle(direction, rad(swivel));
  const elbow = direction.clone().multiplyScalar(along).addScaledVector(pole, height);
  const forearm = direction.clone().multiplyScalar(d).sub(elbow);
  const axis = new Vector3().crossVectors(elbow,forearm).normalize(), rest = new Vector3(0,-sign,0);
  const upperWorld = frame(elbow,axis).multiply(frame(u,rest).invert());
  const lowerWorld = frame(forearm,axis).multiply(frame(v,rest).invert());
  const names = skeleton.map((bone) => bone.name as Bone);
  let rotation = turnJoint(rig, upper, euler(root.parent.clone().invert().multiply(upperWorld)), mirror, names);
  rotation = turnJoint(rotation, lower, euler(upperWorld.clone().invert().multiply(lowerWorld)), mirror, names);
  return { rotation, error: Math.abs(distance - d), lowerWorld };
}

export function thinkingPose(skeleton: MotionBone[], bones: Bone[]) {
  const rig: Rig = { leftUpperArm: [0,0,-71], leftLowerArm: [0,-14,0], head: [8,-9,-5] };
  const head = joint(skeleton,rig,'head').position, shoulder = joint(skeleton,rig,'rightUpperArm').position;
  const scale = joint(skeleton,rig,'rightHand').local.length() / .247;
  const wrist = head.sub(shoulder).addScaledVector(new Vector3(-.082, -.119, .148), scale);
  const { rotation, lowerWorld } = reachArm(skeleton,rig,'right',wrist.toArray(),-22,false);
  const direction = new Vector3(.36, .9, -.16).normalize();
  const point = new Vector3(-1,0,0).applyQuaternion(lowerWorld);
  const bend = new Quaternion().setFromUnitVectors(point,direction);
  rotation.rightHand = euler(lowerWorld.clone().invert().multiply(bend).multiply(lowerWorld));
  const hand = curlHand(rotation,'right',.68,bones);
  for (const bone of bones) if (bone.startsWith('rightIndex')) hand[bone] = [0,0,7];
  return hand;
}
