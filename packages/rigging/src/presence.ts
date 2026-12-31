import { chestTarget } from './contact.js';
import { articulate, profileFor, type Articulation, type Sound } from './articulation.js';
import { blendPoses, type PoseRig } from './anatomyGuard.js';
export * from './articulation.js';
import {
  bodyPose, expressions, blendFace, type ExpressionId,
  mirrorPose,
  handJoints,
  type CharacterPose,
  type FacePose,
  type Motion,
  type FaceChannel,
} from '@character-studio/shared-types';

const smile = (left: number, right = left): FacePose => ({
  mouthSmileLeft: left,
  mouthSmileRight: right,
});
const brows = (v: number) => ({ browRaiseLeft: v, browRaiseRight: v });
export const moods = {
  neutral: {},
  softSmile: { ...smile(0.48, 0.42), cheekLift: 0.31 },
  speaking: { mouthOpen: 0.18, jawOpen: 0.08 },
  cheerfulSmile: { ...smile(0.92, 0.85), cheekLift: 0.87, eyeSquint: 0.18, mouthOpen: 0.23, jawOpen: 0.08 },
  closedEyeSmile: { ...smile(0.87, 0.91), cheekLift: 1, eyeCloseLeft: 1, eyeCloseRight: 1 },
  curious: { ...smile(0.21, 0.33), browRaiseRight: 0.48, browInnerUp: 0.14 },
  excited: { ...smile(1), ...brows(0.64), eyeWide: 0.58, mouthOpen: 0.32 },
  confidentSmirk: { ...smile(0.9, 0.32), browRaiseLeft: 0.45 },
  surprised: { ...brows(0.85), eyeWide: 0.9, mouthWide: -0.48, mouthOpen: 0.65, jawOpen: 0.35 },
  embarrassed: { ...smile(0.4), browInnerUp: 0.5, lookY: -0.4 },
  thoughtful: { lookX: 0.5, browFrown: 0.25, mouthWide: -0.24 },
  bored: { eyeSquint: 0.8, ...brows(-0.26) },
  annoyed: { browFrown: 0.8, ...smile(-0.35) },
  sad: { ...smile(-0.75), browInnerUp: 0.72 },
  laughing: { ...smile(1), eyeCloseLeft: 0.9, eyeCloseRight: 0.9, mouthOpen: 0.8, jawOpen: 0.46 },
} satisfies Record<string, FacePose>;

const stance = bodyPose('standing').joints,
  wave = mirrorPose(bodyPose('wave')).joints;
const arms = (side: number, flex: number, bend: number, twist = 0) => ({
  leftUpperArm: { side, flex, twist },
  rightUpperArm: { side, flex, twist },
  leftLowerArm: { flex: bend },
  rightLowerArm: { flex: bend },
});
const pulse = (t: number, start: number, length: number) =>
  Math.sin(Math.PI * Math.min(1, Math.max(0, (t - start) / length))) ** 2;
const palm = {
  rightUpperArm: { flex: 29, side: 25, twist: 34 },
  rightLowerArm: { flex: 49, twist: 55 },
  rightHand: { flex: -18 },
  ...handJoints('right', 'open'),
};
const chest = {
  rightUpperArm: { flex: 27, side: 12, twist: -52 },
  rightLowerArm: { flex: 126 },
  rightHand: { flex: 12 },
};
const ease = (t: number, start: number, end: number) => {
  const x = Math.max(0, Math.min(1, (t - start) / (end - start)));
  return x * x * (3 - 2 * x);
};
function transition(a: Joints, b: Joints, mix: number) {
  const pose = (joints: Joints): CharacterPose => ({ version: 1, joints, face: {} });
  return blendPoses(pose(a), pose(b), mix).joints;
}
const greeting = (t: number, id = 'body_male_alex_v2') => {
  const profile = profileFor(id);
  const up = ease(t, 0.04, 0.59) * (1 - ease(t, 1.89, 2.48));
  const prepare = pulse(t, 0, 0.31);
  const beat = pulse(t, 0.56, 0.31) - pulse(t, 0.87, 0.31) + pulse(t, 1.18, 0.31) - pulse(t, 1.49, 0.31);
  const fingers = transition(handJoints('right', 'relaxed'), handJoints('right', 'open'), ease(t, 0.23, 0.64));
  return transition(
    stance,
    {
      ...stance,
      ...fingers,
      head: { side: 3, twist: 5 },
      spine: { side: 2 },
      chest: { twist: -4 },
      rightShoulder: { flex: (profile?.shoulder ?? 8) + prepare * 4, side: 4 },
      rightUpperArm: { side: 68, flex: 20, twist: 63 },
      rightLowerArm: { flex: 107 + beat * 3, twist: 16 + beat * 6 },
      rightHand: { flex: -8, side: beat * 16 * (profile?.wrist ?? 1) },
    },
    up,
  );
};
const nod = (t: number) => 13 * pulse(t, 0.04, 0.58) - 3 * pulse(t, 0.62, 0.38);
type Joints = CharacterPose['joints'];
export const gestures = {
  awakening: (t: number) => ({
    head: { flex: 13 * (1 - Math.min(1, t / 0.85)) },
    chest: { flex: -4 * pulse(t, 0, 1.2) },
  }),
  friendlyWave: greeting,
  smallWave: (t: number) => ({
    ...wave,
    rightHand: { side: 10 * Math.sin(t * 8) },
    rightUpperArm: { side: 55, flex: 18, twist: 61 },
  }),
  nod: (t: number) => ({ head: { flex: nod(t), side: 5 } }),
  shake: (t: number) => ({ head: { twist: 14 * Math.sin(t * 9) } }),
  tilt: () => ({ head: { side: -8 }, chest: { flex: 4 } }),
  shrug: () => ({ leftShoulder: { side: 14 }, rightShoulder: { side: 14 }, ...arms(22, 5, 62, 34) }),
  openPalm: () => palm,
  handToChest: (t: number): Joints => ({
    ...transition(stance, { ...stance, ...chest }, ease(t, 0, 0.68) * (1 - ease(t, 1.42, 2.16))),
    head: { flex: 17 * pulse(t, 0, 1.45) },
    spine: { side: -3 },
  }),
  lookDown: (t: number) => ({
    head: { flex: 18 * (1 - ease(t, 0.75, 1.15)) + nod(t - 1) },
    chest: { twist: 8 },
  }),
  lookHands: () => ({ ...arms(19, 32, 72, 29), head: { flex: 19 } }),
  flex: (t: number) => ({
    ...arms(77, 14, 117, 65),
    ...handJoints('right', 'fist'),
    ...handJoints('left', 'fist'),
    head: { flex: 18 - 13 * ease(t, 0.5, 0.83), twist: -22 + 40 * ease(t, 1.18, 1.66) },
  }),
  stretch: () => arms(109, 18, 25, 38),
  crossedArms: () => arms(12, 45, 117, -68),
  laughing: (t: number) => ({ chest: { flex: 6 + 3 * Math.sin(t * 16) }, head: { flex: -8 } }),
  thinking: () => ({ ...chest, rightLowerArm: { flex: 144 }, head: { flex: 10, side: 5 } }),
  embarrassed: () => ({ head: { flex: 14, twist: 18 }, leftShoulder: { side: 9 } }),
  relaxed: () => ({}),
  attentive: () => ({ head: { side: 4 }, chest: { flex: 2 } }),
} satisfies Record<string, (t: number) => Joints>;

export type PerformanceCue = {
  gesture: keyof typeof gestures;
  expression: keyof typeof moods | ExpressionId;
  intensity: number;
};
const performances = new WeakSet<CharacterPose>();
export const isPerformance = (pose: CharacterPose) => performances.has(pose);
export function perform(
  cue: PerformanceCue,
  t: number,
  clock: number,
  voice: Sound | Articulation,
  energy = 1,
  contact = 1,
  assetId = 'body_male_alex_v2',
  rig?: PoseRig | null,
): CharacterPose {
  energy = Math.max(0, Math.min(1, energy));
  const intent=Object.hasOwn(moods,cue.expression)?moods[cue.expression as keyof typeof moods]:expressions[cue.expression as ExpressionId].face;
  const face=blendFace({},intent,cue.intensity);
  const g = cue.gesture;
  if (g === 'tilt' || cue.expression === 'excited' || g === 'nod') {
    const blink = pulse(t, g === 'tilt' ? 0.9 : 0.26, 0.34);
    face.eyeCloseLeft=Math.max(face.eyeCloseLeft??0,blink);
    face.eyeCloseRight=Math.max(face.eyeCloseRight??0,blink);
  }
  if (g === 'awakening') face.eyeCloseLeft = face.eyeCloseRight = 0.65 * Math.max(0, 1 - t / 0.6);
  face.lookX ??= (0.05 + 0.25 * (1 - contact)) * Math.sin(clock * 1.7);
  face.lookY ??= g === 'handToChest' || g === 'lookDown' || g === 'flex' ? -0.52 * pulse(t, 0, 1.4) : 0;
  if (cue.expression === 'closedEyeSmile')
    face.eyeCloseLeft = face.eyeCloseRight = ease(cue.intensity, 0, 0.85);
  articulate(face, voice, assetId);
  const joints: Joints = { ...stance, ...(g === 'friendlyWave' ? greeting(t, assetId) : gestures[g](t)) };
  for (const key of Object.keys(joints)) {
    const a = (joints[key] = { ...joints[key] });
    for (const m of Object.keys(a) as Motion[]) a[m] = (a[m] ?? 0) * energy;
  }
  joints.spine ??= {};
  joints.spine.side = (joints.spine.side ?? 0) + 1.3 * Math.sin(clock * 1.12);
  joints.chest ??= {};
  joints.chest.flex = (joints.chest.flex ?? 0) - 1.3 * Math.sin(clock * 1.9);
  joints.head ??= {};
  joints.head.twist = (joints.head.twist ?? 0) + 1.6 * Math.sin(clock * 0.87);
  const pose: CharacterPose = { version: 1, joints, face };
  if (
    g === 'handToChest' &&
    rig &&
    ['rightUpperArm', 'rightLowerArm', 'rightHand', 'chest', 'neck'].every((k) => rig.joints.has(k))
  ) {
    const contactWeight = ease(t, 0.24, 0.75) * (1 - ease(t, 1.42, 1.96));
    if (contactWeight > 0) {
      const reach = rig.reach('rightHand', chestTarget(rig), pose);
      pose.joints = transition(joints, { ...joints, ...reach }, contactWeight);
    }
  }
  performances.add(pose);
  return pose;
}

/** Exponential smoothing also releases channels omitted by the next cue. */
export function blendPerformance(prev: CharacterPose, next: CharacterPose, dt: number) {
  const mix = (a = 0, b = 0, k = 10) => b + (a - b) * Math.exp(-dt * k);
  for (const id of new Set([...Object.keys(prev.joints), ...Object.keys(next.joints)])) {
    const a = prev.joints[id],
      b = (next.joints[id] ??= {});
    for (const m of ['flex', 'side', 'twist'] as const)
      if (a?.[m] !== undefined || b[m] !== undefined) b[m] = mix(a?.[m], b[m]);
  }
  for (const key of new Set([...Object.keys(prev.face), ...Object.keys(next.face)]) as Set<FaceChannel>)
    next.face[key] = mix(
      prev.face[key],
      next.face[key],
      /^(mouthOpen|jaw|mouthWide|eyeClose)/.test(key) ? 36 : 12,
    );
  return next;
}
