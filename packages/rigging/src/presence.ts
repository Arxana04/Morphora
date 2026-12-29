import {
  bodyPose,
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
  eyeSquint: Math.max(0, left * 0.36),
  cheekPuff: Math.max(0, left * 0.12),
});
const brows = (v: number) => ({ browRaiseLeft: v, browRaiseRight: v });
export const moods = {
  neutral: {},
  softSmile: smile(0.5),
  cheerfulSmile: { ...smile(0.95), ...brows(0.35), mouthOpen: 0.16 },
  closedEyeSmile: { ...smile(0.9), eyeCloseLeft: 1, eyeCloseRight: 1 },
  curious: { ...smile(0.52), browRaiseRight: 0.8, browInnerUp: 0.22 },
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

export const visemes = {
  rest: [0, 0],
  A: [0.62, 0.12],
  E: [0.32, 0.46],
  I: [0.18, 0.56],
  O: [0.49, -0.56],
  U: [0.2, -0.72],
  MBP: [0, -0.08],
  FV: [0.08, 0.16],
  L: [0.23, 0.14],
  ST: [0.1, 0.33],
} as const;
export function shape(letter: string): keyof typeof visemes {
  const c = letter.toUpperCase();
  if (!/^[A-Z]$/.test(c)) return 'rest';
  if (/[MBP]/.test(c)) return 'MBP';
  if (/[FV]/.test(c)) return 'FV';
  if (/[STZCX]/.test(c)) return 'ST';
  return /^[AEIOUL]$/.test(c) ? (c as keyof typeof visemes) : 'E';
}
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
const nod = (t: number) => 13 * pulse(t, 0.04, 0.58) - 3 * pulse(t, 0.62, 0.38);
type Joints = CharacterPose['joints'];
export const gestures = {
  awakening: (t: number) => ({
    head: { flex: 13 * (1 - Math.min(1, t / 0.85)) },
    chest: { flex: -4 * pulse(t, 0, 1.2) },
  }),
  friendlyWave: (t: number) => ({
    ...wave,
    head: { side: 3, twist: 6 },
    rightUpperArm: { side: 74, flex: 18, twist: 64 },
    rightShoulder: { flex: 7, side: 5 },
    rightLowerArm: { flex: 109 + 7 * Math.sin(t * 7), twist: 17 },
    rightHand: { flex: -9, side: 17 * Math.sin(2 * Math.PI * Math.min(2, Math.max(0, t - 0.45) / 0.68)) },
  }),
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
  handToChest: (t: number) => ({
    ...(t < 1.6 ? chest : palm),
    head: { flex: 17 * pulse(t, 0, 1.45) },
    spine: { side: -3 },
  }),
  lookDown: (t: number) => ({ head: { flex: t < 1 ? 18 : nod(t - 1) }, chest: { twist: 8 } }),
  lookHands: () => ({ ...arms(19, 32, 72, 29), head: { flex: 19 } }),
  flex: (t: number) => ({
    ...arms(77, 14, 117, 65),
    ...handJoints('right', 'fist'),
    ...handJoints('left', 'fist'),
    head: { flex: t < 0.65 ? 18 : 5, twist: t < 1.4 ? -22 : 18 },
  }),
  stretch: () => arms(109, 18, 25, 38),
  crossedArms: () => arms(12, 45, 117, -68),
  laughing: (t: number) => ({ chest: { flex: 6 + 3 * Math.sin(t * 16) }, head: { flex: -8 } }),
  thinking: () => ({ ...chest, rightLowerArm: { flex: 144 }, head: { flex: 10, side: 5 } }),
  embarrassed: () => ({ head: { flex: 14, twist: 18 }, leftShoulder: { side: 9 } }),
  relaxed: () => ({}),
  attentive: () => ({ head: { side: 4 }, chest: { flex: 2 } }),
} satisfies Record<string, (t: number) => Joints>;

export type PerformanceCue = { gesture: keyof typeof gestures; expression: keyof typeof moods; intensity: number };
export function perform(
  cue: PerformanceCue,
  t: number,
  clock: number,
  voice: keyof typeof visemes,
  energy = 1,
  contact = 1,
): CharacterPose {
  energy = Math.max(0, Math.min(1, energy));
  const face: FacePose = { ...moods[cue.expression] };
  for (const key of Object.keys(face) as FaceChannel[])
    face[key] = face[key]! * Math.max(0, Math.min(1, cue.intensity));
  if (voice !== 'rest') {
    const [open, width] = visemes[voice];
    face.mouthOpen = open * (0.88 + 0.12 * Math.cos(clock * 13));
    face.jawOpen = face.mouthOpen * 0.52;
    face.mouthWide = width;
    if (voice === 'L') face.tongue = 0.22;
  }
  const g = cue.gesture;
  if (g === 'tilt' || cue.expression === 'excited' || g === 'nod') {
    const blink = pulse(t, g === 'tilt' ? 0.9 : 0.26, 0.34);
    face.eyeCloseLeft = face.eyeCloseRight = blink;
  }
  if (g === 'awakening') face.eyeCloseLeft = face.eyeCloseRight = 0.65 * Math.max(0, 1 - t / 0.6);
  face.lookX ??= (0.05 + 0.25 * (1 - contact)) * Math.sin(clock * 1.7);
  face.lookY ??= g === 'handToChest' || g === 'lookDown' || g === 'flex' ? -0.52 * pulse(t, 0, 1.4) : 0;
  const joints: Joints = { ...stance, ...gestures[g](t) };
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
  return { version: 1, joints, face };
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
