import { z } from 'zod';

/**
 * AnatomyGuard's description of the body: every joint a character can move, the
 * directions it moves in and how far a person can move it. Angles are degrees from
 * standing straight with the arms hanging. Left and right share signs, so the same
 * numbers on both sides are a symmetrical pose.
 */
export type Motion = 'flex' | 'side' | 'twist';
export type Range = readonly [min: number, max: number];
export type JointGroup = 'torso' | 'head' | 'leftArm' | 'rightArm' | 'leftHand' | 'rightHand' | 'leftLeg' | 'rightLeg';
export interface JointSpec {
  /** Bone in the character's skeleton. */
  bone: string;
  label: string;
  group: JointGroup;
  motions: Partial<Record<Motion, { label: string; range: Range }>>;
}

const m = (label: string, min: number, max: number) => ({ label, range: [min, max] as const });
const specs: Record<string, JointSpec> = {
  hips: { bone: 'Hips', label: 'Hips', group: 'torso', motions: { flex: m('Tilt forward', -60, 90), side: m('Lean left', -45, 45), twist: m('Turn left', -180, 180) } },
  spine: { bone: 'Spine', label: 'Waist', group: 'torso', motions: { flex: m('Bend forward', -15, 30), side: m('Lean left', -15, 15), twist: m('Turn left', -15, 15) } },
  chest: { bone: 'Chest', label: 'Chest', group: 'torso', motions: { flex: m('Bend forward', -12, 25), side: m('Lean left', -12, 12), twist: m('Turn left', -15, 15) } },
  upperChest: { bone: 'UpperChest', label: 'Upper chest', group: 'torso', motions: { flex: m('Bend forward', -10, 20), side: m('Lean left', -10, 10), twist: m('Turn left', -12, 12) } },
  neck: { bone: 'Neck', label: 'Neck', group: 'head', motions: { flex: m('Look down', -30, 25), side: m('Lean left', -22, 22), twist: m('Turn left', -40, 40) } },
  head: { bone: 'Head', label: 'Head', group: 'head', motions: { flex: m('Look down', -30, 20), side: m('Lean left', -22, 22), twist: m('Turn left', -40, 40) } },
};
export const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'] as const;
export type Finger = (typeof FINGERS)[number];
for (const side of ['left', 'right'] as const) {
  const Side = side === 'left' ? 'Left' : 'Right', arm = `${side}Arm` as const, leg = `${side}Leg` as const;
  specs[side + 'Shoulder'] = { bone: Side + 'Shoulder', label: 'Shoulder', group: arm, motions: { flex: m('Raise', -10, 30), side: m('Forward', -20, 25) } };
  specs[side + 'UpperArm'] = { bone: Side + 'UpperArm', label: 'Upper arm', group: arm, motions: { flex: m('Forward', -50, 180), side: m('Outward', -40, 180), twist: m('Rotate out', -75, 90) } };
  specs[side + 'LowerArm'] = { bone: Side + 'LowerArm', label: 'Elbow', group: arm, motions: { flex: m('Bend', 0, 150), twist: m('Rotate out', -80, 80) } };
  specs[side + 'Hand'] = { bone: Side + 'Hand', label: 'Wrist', group: arm, motions: { flex: m('Bend to palm', -70, 80), side: m('Toward thumb', -30, 20) } };
  specs[side + 'UpperLeg'] = { bone: Side + 'UpperLeg', label: 'Upper leg', group: leg, motions: { flex: m('Forward', -30, 125), side: m('Outward', -30, 55), twist: m('Rotate out', -40, 45) } };
  specs[side + 'LowerLeg'] = { bone: Side + 'LowerLeg', label: 'Knee', group: leg, motions: { flex: m('Bend', 0, 145) } };
  specs[side + 'Foot'] = { bone: Side + 'Foot', label: 'Ankle', group: leg, motions: { flex: m('Toes up', -50, 25), side: m('Turn out', -20, 20), twist: m('Roll', -25, 35) } };
  specs[side + 'Toes'] = { bone: Side + 'Toes', label: 'Toes', group: leg, motions: { flex: m('Up', -40, 65) } };
  for (const finger of FINGERS) for (const n of [0, 1, 2] as const) {
    const thumb = finger === 'Thumb';
    const flex: Range = thumb ? ([[-15, 45], [-10, 60], [-15, 80]] as const)[n] : ([[-20, 90], [0, 110], [0, 80]] as const)[n];
    specs[`${side}${finger}${n}`] = {
      bone: `${Side[0]}${finger}${n}`,
      label: `${finger} ${['base', 'middle', 'tip'][n]}`,
      group: `${side}Hand`,
      motions: { flex: m('Curl', ...flex), ...(n === 0 && { side: thumb ? m('Open', -15, 45) : m('Spread', -15, 20) }) },
    };
  }
}
export const anatomyJoints: Readonly<Record<string, JointSpec>> = specs;
export const jointIds = Object.keys(specs);
export const jointGroups: Record<JointGroup, string> = {
  torso: 'Torso', head: 'Head & neck', leftArm: 'Left arm', rightArm: 'Right arm', leftHand: 'Left hand', rightHand: 'Right hand', leftLeg: 'Left leg', rightLeg: 'Right leg',
};

/** Facial muscles. A two-sided range moves both ways from the resting face. */
export const faceChannels = {
  browRaiseLeft: { label: 'Left brow', group: 'Brows', range: [-1, 1] },
  browRaiseRight: { label: 'Right brow', group: 'Brows', range: [-1, 1] },
  browInnerUp: { label: 'Worry', group: 'Brows', range: [0, 1] },
  browFrown: { label: 'Frown', group: 'Brows', range: [0, 1] },
  lookX: { label: 'Look left', group: 'Eyes', range: [-1, 1] },
  lookY: { label: 'Look up', group: 'Eyes', range: [-1, 1] },
  eyeCloseLeft: { label: 'Close left', group: 'Eyes', range: [0, 1] },
  eyeCloseRight: { label: 'Close right', group: 'Eyes', range: [0, 1] },
  eyeWide: { label: 'Widen', group: 'Eyes', range: [0, 1] },
  eyeRelax: { label: 'Relax lids', group: 'Eyes', range: [0, 1] },
  eyeSquint: { label: 'Squint', group: 'Eyes', range: [0, 1] },
  noseSneer: { label: 'Wrinkle', group: 'Nose & cheeks', range: [0, 1] },
  noseFlare: { label: 'Flare', group: 'Nose & cheeks', range: [0, 1] },
  cheekLift: { label: 'Lift cheeks', group: 'Nose & cheeks', range: [0, 1] },
  cheekPuff: { label: 'Puff cheeks', group: 'Nose & cheeks', range: [0, 1] },
  jawOpen: { label: 'Jaw open', group: 'Mouth & jaw', range: [0, 1] },
  jawSide: { label: 'Jaw left', group: 'Mouth & jaw', range: [-1, 1] },
  mouthOpen: { label: 'Lips apart', group: 'Mouth & jaw', range: [0, 1] },
  mouthSmileLeft: { label: 'Left corner', group: 'Mouth & jaw', range: [-1, 1] },
  mouthSmileRight: { label: 'Right corner', group: 'Mouth & jaw', range: [-1, 1] },
  mouthWide: { label: 'Width', group: 'Mouth & jaw', range: [-1, 1] },
  browInnerLeft: { label: 'Left inner brow', group: 'Brows', range: [-1, 1] },
  browInnerRight: { label: 'Right inner brow', group: 'Brows', range: [-1, 1] },
  browOuterLeft: { label: 'Left outer brow', group: 'Brows', range: [-1, 1] },
  browOuterRight: { label: 'Right outer brow', group: 'Brows', range: [-1, 1] },
  eyeWideLeft: { label: 'Left widen', group: 'Eyes', range: [0, 1] },
  eyeWideRight: { label: 'Right widen', group: 'Eyes', range: [0, 1] },
  eyeSquintLeft: { label: 'Left squint', group: 'Eyes', range: [0, 1] },
  eyeSquintRight: { label: 'Right squint', group: 'Eyes', range: [0, 1] },
  cheekLiftLeft: { label: 'Left lift', group: 'Nose & cheeks', range: [0, 1] },
  cheekLiftRight: { label: 'Right lift', group: 'Nose & cheeks', range: [0, 1] },
  cheekPuffLeft: { label: 'Left puff', group: 'Nose & cheeks', range: [0, 1] },
  cheekPuffRight: { label: 'Right puff', group: 'Nose & cheeks', range: [0, 1] },
  noseSneerLeft: { label: 'Left sneer', group: 'Nose & cheeks', range: [0, 1] },
  noseSneerRight: { label: 'Right sneer', group: 'Nose & cheeks', range: [0, 1] },
  noseFlareLeft: { label: 'Left flare', group: 'Nose & cheeks', range: [0, 1] },
  noseFlareRight: { label: 'Right flare', group: 'Nose & cheeks', range: [0, 1] },
  cheekCompressLeft: { label: 'Left compress', group: 'Nose & cheeks', range: [0, 1] },
  cheekCompressRight: { label: 'Right compress', group: 'Nose & cheeks', range: [0, 1] },
  lipPress: { label: 'Press lips', group: 'Mouth & jaw', range: [0, 1] },
  chinRaise: { label: 'Raise chin', group: 'Mouth & jaw', range: [0, 1] },
  chinCompress: { label: 'Compress chin', group: 'Mouth & jaw', range: [0, 1] },
  tongue: { label: 'Tongue', group: 'Mouth & jaw', range: [0, 1] },
} as const satisfies Record<string, { label: string; group: string; range: Range }>;
export type FaceChannel = keyof typeof faceChannels;
export type FacePose = Partial<Record<FaceChannel, number>>;
export type JointAngles = Partial<Record<Motion, number>>;

const angles = z.strictObject({ flex: z.number().finite().optional(), side: z.number().finite().optional(), twist: z.number().finite().optional() });
const clamp = (v: number, [min, max]: Range) => Math.min(max, Math.max(min, v));

export const poseSchema = z.strictObject({
  version: z.literal(1),
  /** Joints that leave the resting stance. */
  joints: z.record(z.string(), angles)
    .refine((joints) => Object.entries(joints).every(([id, a]) => Object.hasOwn(specs, id) && Object.entries(a).every(([motion, v]) => {
      const spec = specs[id]!.motions[motion as Motion];
      return !!spec && v !== undefined && v >= spec.range[0] - 1e-6 && v <= spec.range[1] + 1e-6;
    })), 'Joints must exist and stay inside their anatomical range.'),
  face: z.record(z.string(), z.number().finite())
    .refine((face) => Object.entries(face).every(([key, v]) => Object.hasOwn(faceChannels, key) && v >= faceChannels[key as FaceChannel].range[0] && v <= faceChannels[key as FaceChannel].range[1]), 'Unknown face control or value out of range.'),
  /** Moves the hips, in meters: left, up, forward. */
  move: z.tuple([z.number().min(-1).max(1), z.number().min(-1.2).max(1), z.number().min(-1).max(1)]).optional(),
});
export type CharacterPose = { version: 1; joints: Record<string, JointAngles>; face: FacePose; move?: [number, number, number] };

export const MAX_POSE_KEYS = 64;
export const poseClipSchema = z.strictObject({
  version: z.literal(1),
  duration: z.number().min(0.1).max(30),
  loop: z.boolean(),
  keys: z.array(z.strictObject({ time: z.number().min(0).max(1), pose: poseSchema })).min(1).max(MAX_POSE_KEYS),
});
/** Hand-made animation. Key times are shares of the duration. */
export interface PoseClip { version: 1; duration: number; loop: boolean; keys: { time: number; pose: CharacterPose }[] }

export const restPose = (): CharacterPose => ({ version: 1, joints: {}, face: {} });
export const isRestPose = (pose: CharacterPose | undefined) =>
  !pose || (!Object.keys(pose.joints).length && !Object.keys(pose.face).length && !pose.move);

export interface PosePatch {
  joints?: Record<string, JointAngles | null>;
  face?: Record<string, number | null>;
  move?: [number, number, number] | null;
}

/**
 * Applies a partial edit and keeps it anatomically possible. Null puts a joint or a
 * face control back to rest. Every correction is reported.
 */
export function editPose(current: CharacterPose | undefined, patch: PosePatch) {
  const warnings: string[] = [];
  const next: CharacterPose = { version: 1, joints: structuredClone(current?.joints ?? {}), face: { ...current?.face }, ...(current?.move && { move: [...current.move] }) };
  for (const [id, change] of Object.entries(patch.joints ?? {})) {
    const spec = Object.hasOwn(specs, id) ? specs[id] : undefined;
    if (!spec) { warnings.push(`ignored unknown joint "${id}"`); continue; }
    if (change === null) { delete next.joints[id]; continue; }
    const joint: JointAngles = { ...next.joints[id] };
    for (const [motion, value] of Object.entries(change)) {
      const limit = spec.motions[motion as Motion];
      if (!limit) { warnings.push(`${id} cannot ${motion}`); continue; }
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${id}.${motion} must be a number of degrees.`);
      const fitted = clamp(value, limit.range);
      if (Math.abs(fitted - value) > 0.05) warnings.push(`${id}.${motion} ${Math.round(value)}° is outside ${limit.range[0]}..${limit.range[1]}°, used ${fitted}°`);
      joint[motion as Motion] = Math.round(fitted * 100) / 100;
    }
    next.joints[id] = joint;
  }
  for (const [key, value] of Object.entries(patch.face ?? {})) {
    if (!Object.hasOwn(faceChannels, key)) { warnings.push(`ignored unknown face control "${key}"`); continue; }
    if (value === null) { delete next.face[key as FaceChannel]; continue; }
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`face.${key} must be a number.`);
    const range = faceChannels[key as FaceChannel].range, fitted = clamp(value, range);
    if (fitted !== value) warnings.push(`${key} adjusted to ${fitted}`);
    if (fitted) next.face[key as FaceChannel] = fitted;
    else delete next.face[key as FaceChannel];
  }
  if (patch.move === null) delete next.move;
  else if (patch.move) {
    if (patch.move.length !== 3 || !patch.move.every(Number.isFinite)) throw new Error('move must be three numbers in meters.');
    next.move = [clamp(patch.move[0], [-1, 1]), clamp(patch.move[1], [-1.2, 1]), clamp(patch.move[2], [-1, 1])];
    if (next.move.every((v) => !v)) delete next.move;
  }
  return { pose: next, warnings };
}

const other = (name: string) => name.replace(/^(left|right)(?=[A-Z])/, (s) => (s === 'left' ? 'right' : 'left'));
const otherChannel = (name: string) => name.replace(/(Left|Right)$/, (s) => (s === 'Left' ? 'Right' : 'Left')) as FaceChannel;

/** The pose seen in a mirror. */
export function mirrorPose(pose: CharacterPose): CharacterPose {
  const joints: CharacterPose['joints'] = {};
  for (const [id, a] of Object.entries(pose.joints)) {
    const to = other(id);
    // Middle joints lean and turn the other way. Paired joints swap sides.
    joints[to] = to === id ? { ...a, ...(a.side !== undefined && { side: -a.side }), ...(a.twist !== undefined && { twist: -a.twist }) } : { ...a };
  }
  const face: FacePose = {};
  for (const [key, v] of Object.entries(pose.face) as [FaceChannel, number][])
    face[otherChannel(key)] = key === 'lookX' || key === 'jawSide' ? -v : v;
  return { version: 1, joints, face, ...(pose.move && { move: [-pose.move[0], pose.move[1], pose.move[2]] as [number, number, number] }) };
}

/** Copies one side onto the other. */
export function copySide(pose: CharacterPose, from: 'left' | 'right', only?: (id: string) => boolean): CharacterPose {
  const next = structuredClone(pose);
  for (const id of jointIds) {
    if (!id.startsWith(from) || (only && !only(id))) continue;
    if (pose.joints[id]) next.joints[other(id)] = { ...pose.joints[id] };
    else delete next.joints[other(id)];
  }
  return next;
}

// ---- Libraries -------------------------------------------------------------

type HandShape = Partial<Record<Finger, readonly [number, number, number, number?]>>;
/** Curl of the three joints in degrees, then the spread. */
export const handPoses = {
  relaxed: { label: 'Relaxed', shape: { Thumb: [8, 12, 10, 5], Index: [14, 20, 10], Middle: [18, 26, 14], Ring: [22, 30, 16], Little: [24, 32, 18] } },
  open: { label: 'Open', shape: { Thumb: [-8, 0, 0, 30], Index: [-4, 0, 0, 10], Middle: [-4, 0, 0], Ring: [-4, 0, 0, 8], Little: [-4, 0, 0, 16] } },
  fist: { label: 'Fist', shape: { Thumb: [35, 45, 40, 0], Index: [80, 100, 60], Middle: [82, 102, 62], Ring: [84, 102, 62], Little: [86, 102, 62] } },
  point: { label: 'Point', shape: { Thumb: [30, 40, 35, 0], Index: [0, 2, 0], Middle: [80, 100, 60], Ring: [82, 100, 60], Little: [84, 100, 60] } },
  peace: { label: 'Peace', shape: { Thumb: [38, 48, 40, 0], Index: [0, 0, 0, 14], Middle: [0, 0, 0, -8], Ring: [82, 100, 60], Little: [84, 100, 60] } },
  thumbsUp: { label: 'Thumbs up', shape: { Thumb: [-15, -10, -10, 40], Index: [80, 100, 60], Middle: [82, 100, 60], Ring: [84, 100, 60], Little: [86, 100, 60] } },
  grip: { label: 'Grip', shape: { Thumb: [30, 38, 28, 10], Index: [54, 77, 50], Middle: [56, 80, 52], Ring: [58, 80, 52], Little: [60, 80, 52] } },
  claw: { label: 'Claw', shape: { Thumb: [0, 30, 40, 35], Index: [-10, 60, 45, 12], Middle: [-10, 62, 45], Ring: [-10, 62, 45, 10], Little: [-10, 60, 45, 18] } },
} as const satisfies Record<string, { label: string; shape: HandShape }>;
export type HandPoseId = keyof typeof handPoses;
export const handPoseIds = Object.keys(handPoses) as HandPoseId[];

export function handJoints(side: 'left' | 'right', id: HandPoseId): Record<string, JointAngles> {
  const joints: Record<string, JointAngles> = {};
  for (const [finger, [a, b, c, spread = 0]] of Object.entries(handPoses[id].shape as Required<HandShape>)) {
    joints[`${side}${finger}0`] = { flex: a, side: spread };
    joints[`${side}${finger}1`] = { flex: b };
    joints[`${side}${finger}2`] = { flex: c };
  }
  return joints;
}

/** Expressions carry the names of the VRM 1.0 presets where one exists, so other tools recognise them. */
export const expressions = {
  neutral: { label: 'Neutral', face: {} },
  happy: { label: 'Happy', face: { cheekLift: 0.64, mouthSmileLeft: 0.8, mouthSmileRight: 0.8, mouthWide: 0.35, mouthOpen: 0.5, jawOpen: 0.15, browRaiseLeft: 0.25, browRaiseRight: 0.25, eyeSquint: 0.3 } },
  angry: { label: 'Angry', face: { browFrown: 1, noseSneer: 0.6, noseFlare: 0.4, eyeSquint: 0.25, mouthSmileLeft: -0.6, mouthSmileRight: -0.6 } },
  sad: { label: 'Sad', face: { browInnerUp: 0.9, eyeSquint: 0.2, lookY: -0.35, mouthSmileLeft: -0.65, mouthSmileRight: -0.65, mouthWide: -0.15 } },
  relaxed: { label: 'Relaxed', face: { eyeRelax: 1, mouthSmileLeft: 0.12, mouthSmileRight: 0.12, browInnerUp: 0.05, cheekLift: 0.04 } },
  surprised: { label: 'Surprised', face: { browRaiseLeft: 0.9, browRaiseRight: 0.9, eyeWide: 0.9, jawOpen: 0.5, mouthOpen: 0.65, mouthWide: -0.5 } },
  shout: { label: 'Shout', face: { browFrown: 0.9, noseSneer: 0.7, eyeWide: 0.35, jawOpen: 0.9, mouthOpen: 1, mouthWide: 0.3 } },
  smirk: { label: 'Smirk', face: { mouthSmileLeft: 0.8, mouthSmileRight: -0.05, browRaiseLeft: 0.6, browRaiseRight: -0.2, eyeSquint: 0.2 } },
  blinkLeft: { label: 'Left wink', face: { eyeCloseLeft: 1, mouthSmileLeft: 0.7, mouthSmileRight: 0.4, browRaiseLeft: -0.3 } },
  fearful: { label: 'Fearful', face: { eyeWideLeft: 0.10, browInnerUp: 0.85, eyeWide: 0.85, mouthWide: 0.37, mouthOpen: 0.36, jawOpen: 0.18, mouthSmileLeft: -0.35, mouthSmileRight: -0.35 } },
  disgusted: { label: 'Disgusted', face: { noseSneer: 0.95, noseFlare: 0.5, eyeSquint: 0.52, browFrown: 0.56, mouthSmileRight: -0.58, mouthSmileLeft: -0.24, chinRaise: 0.48 } },
  gentleSmile: { label: 'Gentle smile', face: { browRaiseLeft: 0.12, browRaiseRight: 0.12, mouthSmileLeft: 0.44, mouthSmileRight: 0.44, cheekLift: 0.31, eyeSquint: 0.12 } },
  confidentSmile: { label: 'Confident smile', face: { eyeSquintLeft: 0.12, mouthSmileLeft: 0.73, mouthSmileRight: 0.73, browOuterLeft: 0.39, browFrown: 0.23, cheekLift: 0.48, eyeSquint: 0.21 } },
  mischievous: { label: 'Mischievous', face: { mouthSmileLeft: 0.95, mouthSmileRight: 0.43, browOuterLeft: 0.78, browInnerRight: -0.47, eyeSquintRight: 0.72, cheekLiftLeft: 0.55 } },
  determined: { label: 'Determined', face: { browFrown: 0.78, lipPress: 0.7, eyeSquint: 0.38, chinRaise: 0.22 } },
  annoyed: { label: 'Annoyed', face: { browFrown: 0.55, browOuterRight: 0.52, eyeSquint: 0.63, mouthSmileLeft: -0.38, mouthSmileRight: -0.38, lookX: 0.4 } },
  furious: { label: 'Furious', face: { eyeSquint: 0.42, browFrown: 1, browRaiseLeft: -0.28, browRaiseRight: -0.28, noseSneer: 0.92, noseFlare: 0.84, mouthSmileLeft: -0.7, mouthSmileRight: -0.7, mouthWide: 0.54, mouthOpen: 0.49, jawOpen: 0.26 } },
  embarrassed: { label: 'Embarrassed', face: { eyeSquint: 0.24, lookY: -0.57, lookX: -0.23, browInnerUp: 0.48, mouthSmileLeft: 0.37, mouthSmileRight: 0.37, cheekLift: 0.56 } },
  flustered: { label: 'Flustered', face: { eyeWide: 0.62, browInnerUp: 0.64, browOuterLeft: 0.42, lookX: 0.38, mouthOpen: 0.45, mouthWide: -0.33, jawOpen: 0.14 } },
  pouting: { label: 'Pouting', face: { browInnerUp: 0.36, eyeSquint: 0.24, cheekPuff: 0.92, chinRaise: 0.78, lipPress: 0.74, mouthSmileLeft: -0.42, mouthSmileRight: -0.42, mouthWide: -0.65 } },
  worried: { label: 'Worried', face: { browOuterRight: -0.25, browInnerUp: 0.72, mouthSmileLeft: -0.42, mouthSmileRight: -0.42, chinCompress: 0.4, eyeSquint: 0.16 } },
  confused: { label: 'Confused', face: { browRaiseLeft: 0.74, browInnerRight: -0.52, eyeSquintRight: 0.68, mouthSmileRight: -0.5, mouthWide: -0.28 } },
  shocked: { label: 'Shocked', face: { browInnerUp: 0.28, eyeWide: 1, browRaiseLeft: 1, browRaiseRight: 1, mouthOpen: 0.84, mouthWide: -0.34, jawOpen: 0.76 } },
  terrified: { label: 'Terrified', face: { eyeWide: 1, browInnerUp: 1, browRaiseLeft: 0.33, browRaiseRight: 0.33, mouthSmileLeft: -0.8, mouthSmileRight: -0.8, mouthOpen: 0.93, jawOpen: 0.8, mouthWide: 0.41 } },
  crying: { label: 'Crying', face: { browInnerUp: 0.96, eyeCloseLeft: 0.86, eyeCloseRight: 0.9, cheekLift: 0.65, chinRaise: 0.62, mouthSmileLeft: -0.96, mouthSmileRight: -0.96, mouthOpen: 0.46, jawOpen: 0.25 } },
  devastated: { label: 'Devastated', face: { browInnerUp: 1, lookY: -0.72, eyeSquint: 0.74, mouthSmileLeft: -0.95, mouthSmileRight: -0.95, mouthOpen: 0.27, chinCompress: 0.8 } },
  laughing: { label: 'Laughing', face: { mouthSmileLeft: 1, mouthSmileRight: 1, cheekLift: 1, eyeCloseLeft: 0.92, eyeCloseRight: 0.92, mouthOpen: 0.83, jawOpen: 0.49, mouthWide: 0.35 } },
  sleepy: { label: 'Sleepy', face: { lookY: -0.2, eyeCloseLeft: 0.73, eyeCloseRight: 0.73, browRaiseLeft: -0.26, browRaiseRight: -0.26, mouthOpen: 0.12 } },
  exhausted: { label: 'Exhausted', face: { browOuterRight: -0.25, eyeCloseLeft: 0.52, eyeCloseRight: 0.58, browInnerUp: 0.49, lookY: -0.53, mouthSmileLeft: -0.32, mouthSmileRight: -0.32, mouthOpen: 0.24, jawOpen: 0.17 } },
  blink: { label: 'Blink', face: { eyeCloseLeft: 1, eyeCloseRight: 1 } },
  blinkRight: { label: 'Right wink', face: { eyeCloseRight: 1, mouthSmileRight: 0.7, mouthSmileLeft: 0.4, browRaiseRight: -0.3 } },
  talking: { label: 'Talking', face: { browRaiseLeft: 0.08, mouthOpen: 0.42, jawOpen: 0.22, mouthWide: 0.12, tongue: 0.28 } },
  mouthOpening: { label: 'Mouth opening', face: { jawOpen: 0.66, mouthOpen: 0.85 } },
  scream: { label: 'Scream', face: { browInnerUp: 0.67, eyeWide: 0.85, jawOpen: 1, mouthOpen: 1, mouthWide: 0.48, mouthSmileLeft: -0.4, mouthSmileRight: -0.4 } },
  yawn: { label: 'Yawn', face: { eyeCloseLeft: 0.94, eyeCloseRight: 0.94, browInnerUp: 0.48, mouthWide: -0.6, mouthOpen: 1, jawOpen: 0.94, cheekLift: 0.4 } },
  aa: { label: 'A', face: { jawOpen: 0.6, mouthOpen: 0.75, mouthWide: 0.1 } },
  ih: { label: 'I', face: { jawOpen: 0.1, mouthOpen: 0.28, mouthWide: 0.55 } },
  ou: { label: 'U', face: { jawOpen: 0.12, mouthOpen: 0.3, mouthWide: -0.85 } },
  ee: { label: 'E', face: { jawOpen: 0.25, mouthOpen: 0.42, mouthWide: 0.35 } },
  oh: { label: 'O', face: { jawOpen: 0.42, mouthOpen: 0.6, mouthWide: -0.6 } },
} as const satisfies Record<string, { label: string; face: FacePose }>;
export type ExpressionId = keyof typeof expressions;
export const expressionIds = Object.keys(expressions) as ExpressionId[];

interface BodyPose { label: string; joints: Record<string, JointAngles>; hands?: Partial<Record<'left' | 'right', HandPoseId>>; move?: [number, number, number] }
const both = (part: string, a: JointAngles) => ({ ['left' + part]: a, ['right' + part]: a });
export const bodyPoses = {
  tPose: { label: 'T-pose', joints: both('UpperArm', { flex: 0, side: 90, twist: 0 }), hands: {} },
  aPose: { label: 'A-pose', joints: both('UpperArm', { flex: 0, side: 45, twist: 0 }), hands: {} },
  standing: {
    label: 'Standing', hands: { left: 'relaxed', right: 'relaxed' },
    joints: { ...both('UpperArm', { flex: 4, side: 9, twist: 0 }), ...both('LowerArm', { flex: 14 }), ...both('UpperLeg', { side: 4 }), ...both('Foot', { side: 6 }) },
  },
  hero: {
    label: 'Hands on hips', hands: { left: 'fist', right: 'fist' },
    joints: {
      ...both('UpperArm', { flex: -18, side: 48, twist: -38 }), ...both('LowerArm', { flex: 92 }), ...both('Hand', { flex: 20 }),
      ...both('UpperLeg', { side: 13, twist: 8 }), ...both('Foot', { twist: -10 }), chest: { flex: -6 }, head: { flex: -4 },
    },
  },
  wave: {
    label: 'Wave', hands: { left: 'open', right: 'relaxed' },
    joints: { leftUpperArm: { flex: 20, side: 88, twist: 60 }, leftLowerArm: { flex: 92 }, rightUpperArm: { flex: 4, side: 9 }, rightLowerArm: { flex: 14 }, head: { side: -6, twist: 8 }, spine: { side: -4 } },
  },
  guard: {
    label: 'Fighting guard', hands: { left: 'fist', right: 'fist' }, move: [0, -0.07, 0],
    joints: {
      hips: { twist: -30 }, chest: { twist: 6, flex: 8 }, neck: { twist: 20 }, head: { flex: 4 },
      leftUpperArm: { flex: 62, side: 12, twist: -10 }, leftLowerArm: { flex: 105 }, rightUpperArm: { flex: 38, side: 12, twist: -10 }, rightLowerArm: { flex: 128 },
      leftUpperLeg: { flex: 32, side: 10 }, leftLowerLeg: { flex: 36 }, leftFoot: { flex: 4 }, rightUpperLeg: { flex: -8, side: 16, twist: 10 }, rightLowerLeg: { flex: 30 }, rightFoot: { flex: 20 },
    },
  },
  punch: {
    label: 'Punch', hands: { left: 'fist', right: 'fist' }, move: [0, -0.08, 0.06],
    joints: {
      hips: { twist: 28, flex: 6 }, spine: { twist: 12 }, chest: { twist: 12, flex: 6 }, neck: { twist: -28 }, head: { twist: -18 },
      rightShoulder: { side: 20 }, rightUpperArm: { flex: 88, side: -8, twist: -20 }, rightLowerArm: { flex: 6 }, leftUpperArm: { flex: 20, side: 18, twist: -10 }, leftLowerArm: { flex: 132 },
      leftUpperLeg: { flex: 48, side: 6 }, leftLowerLeg: { flex: 50 }, leftFoot: { flex: -2 }, rightUpperLeg: { flex: -20, side: 10 }, rightLowerLeg: { flex: 14 }, rightFoot: { flex: -10 }, rightToes: { flex: 35 },
    },
  },
  crouch: {
    label: 'Crouch', hands: { left: 'relaxed', right: 'relaxed' }, move: [0, -0.42, -0.1],
    joints: {
      hips: { flex: 28 }, spine: { flex: 14 }, chest: { flex: 10 }, neck: { flex: -18 }, head: { flex: -16 },
      ...both('UpperLeg', { flex: 122, side: 18 }), ...both('LowerLeg', { flex: 118 }), ...both('Foot', { flex: 22 }),
      ...both('UpperArm', { flex: 48, side: 14 }), ...both('LowerArm', { flex: 48 }),
    },
  },
  sit: {
    label: 'Sitting', hands: { left: 'relaxed', right: 'relaxed' }, move: [0, -0.4, 0],
    joints: { ...both('UpperLeg', { flex: 88, side: 8 }), ...both('LowerLeg', { flex: 88 }), ...both('UpperArm', { flex: 32, side: 8 }), ...both('LowerArm', { flex: 58 }), spine: { flex: 4 } },
  },
} as const satisfies Record<string, BodyPose>;
export type BodyPoseId = keyof typeof bodyPoses;
export const bodyPoseIds = Object.keys(bodyPoses) as BodyPoseId[];

/** A library stance. The face stays as it is. */
export function bodyPose(id: BodyPoseId, current?: CharacterPose): CharacterPose {
  const source: BodyPose = bodyPoses[id];
  const joints = structuredClone(source.joints) as CharacterPose['joints'];
  for (const [side, hand] of Object.entries(source.hands ?? {})) Object.assign(joints, handJoints(side as 'left' | 'right', hand));
  return { version: 1, joints, face: { ...current?.face }, ...(source.move && { move: [...source.move] as [number, number, number] }) };
}

/** Authored morphs that don't share a canonical pose channel name. */
export const facialAliases = {
  blinkLeft:'eyeCloseLeft', blinkRight:'eyeCloseRight', eyeBlinkLeft:'eyeCloseLeft', eyeBlinkRight:'eyeCloseRight',
  squintLeft:'eyeSquintLeft', squintRight:'eyeSquintRight', eyeSquint_L:'eyeSquintLeft', eyeSquint_R:'eyeSquintRight',
  smile:'mouthSmileLeft', frown:'mouthSmileLeft', mouthFrownLeft:'mouthSmileLeft', mouthFrownRight:'mouthSmileRight',
  mouthClose:'lipPress', visemeO:'mouthWide', visemeM:'lipPress', mouthPucker:'mouthWide', mouthFunnel:'mouthWide',
  browInnerUpLeft:'browInnerLeft',browInnerUpRight:'browInnerRight',browInnerDownLeft:'browInnerLeft',browInnerDownRight:'browInnerRight',
  browOuterDownLeft:'browOuterLeft',browOuterDownRight:'browOuterRight',
  browUp:'browInnerUp', browDown:'browFrown', browDownLeft:'browInnerLeft', browDownRight:'browInnerRight',
  browOuterUpLeft:'browOuterLeft', browOuterUpRight:'browOuterRight', tongueOut:'tongue',
} as const satisfies Record<string,FaceChannel>;
export const isFacialMorph=(key:string)=>Object.hasOwn(faceChannels,key)||Object.hasOwn(facialAliases,key);

const unit=(x:number)=>Number.isFinite(x)?Math.min(1,Math.max(0,x)):0;
export function blendFace(from:FacePose,to:FacePose,amount:number):FacePose {
  const t=unit(amount),out:FacePose={};
  for(const k of Object.keys({...from,...to}) as FaceChannel[]){
    const value=(1-t)*(from[k]??0)+t*(to[k]??0);
    if(value)out[k]=value;
  }
  return out;
}
export function resolveExpression(id:ExpressionId,intensity=1):FacePose{
  return blendFace({},expressions[id].face,intensity);
}

/** Evaluate once from intent each frame. Never feed the output back as identity. */
export function resolveFacialActions(intent:FacePose):FacePose{
  const a:FacePose={};
  for(const k of Object.keys(intent) as FaceChannel[]){
    const v=intent[k];
    if(v&&Number.isFinite(v)&&Object.hasOwn(faceChannels,k))a[k]=clamp(v,faceChannels[k].range);
  }
  const seal=a.lipPress??0;
  a.jawOpen=(a.jawOpen??0)*(1-seal);
  a.mouthOpen=Math.max((a.mouthOpen??0)*(1-seal),.52*a.jawOpen);
  a.tongue=Math.min(a.tongue??0,2*a.mouthOpen);
  a.chinRaise=(a.chinRaise??0)*(1-a.jawOpen);
  for(const side of ['Left','Right'] as const){
    const smile=a[`mouthSmile${side}`]??0;
    const squint=unit((a.eyeSquint??0)+(a[`eyeSquint${side}`]??0));
    a[`eyeClose${side}`]=Math.max(a[`eyeClose${side}`]??0,.36*squint);
    a[`eyeWide${side}`]=unit((a.eyeWide??0)+(a[`eyeWide${side}`]??0))*(1-squint);
    a[`cheekLift${side}`]=unit(Math.max((a.cheekLift??0)+(a[`cheekLift${side}`]??0),.43*smile,.28*squint));
    a[`cheekPuff${side}`]=unit((a.cheekPuff??0)+(a[`cheekPuff${side}`]??0))*(1-a.mouthOpen);
    for(const region of ['noseSneer','noseFlare'] as const)a[`${region}${side}`]=unit((a[region]??0)+(a[`${region}${side}`]??0));
    const lift=a[`browRaise${side}`]??0;
    const inner=(a.browInnerUp??0)-(a.browFrown??0);
    a[`browInner${side}`]=clamp(lift+inner+(a[`browInner${side}`]??0),[-1,1]);
    a[`browOuter${side}`]=clamp(lift-.31*inner+(a[`browOuter${side}`]??0),[-1,1]);
  }
  return a;
}
