import type { HumanoidBoneName } from '@character-studio/rigging';
import { readNpz } from './npz.js';

/** Joint count of NVIDIA's SOMA skeleton as written by Kimodo. Y up, +Z forward, metres. */
export const SOMA_JOINTS = 77;
/** Hip height above the floor in the SOMA rest pose. */
export const SOMA_HIP_HEIGHT = 1.0051847;
export const MAX_MOTION_FRAMES = 1800;

export interface SomaMotion {
  frames: number;
  fps: number;
  /** World rotations, row-major 3×3, [frame][joint]. Identity is the T-pose. */
  rotations: Float32Array;
  /** Hip positions in metres, [frame]. */
  root: Float32Array;
  hipHeight: number;
}

export interface SomaLink {
  joint: number;
  /** Direction toward the next joint in the SOMA T-pose. Limbs only. */
  aim?: readonly [number, number, number];
  toward?: HumanoidBoneName;
}

const limb = (joint: number, aim: SomaLink['aim'], toward: HumanoidBoneName): SomaLink => ({ joint, aim, toward });

/** humanoid_v1 bone → SOMA joint. Bones not listed follow their parent. */
export const SOMA_MAP: Partial<Record<HumanoidBoneName, SomaLink>> = {
  Hips: { joint: 0 },
  Spine: { joint: 1 },
  Chest: { joint: 2 },
  UpperChest: { joint: 3 },
  Neck: { joint: 4 },
  Head: { joint: 6 },
  LeftShoulder: { joint: 11 },
  LeftUpperArm: limb(12, [1, 0, 0], 'LeftLowerArm'),
  LeftLowerArm: limb(13, [1, 0, 0], 'LeftHand'),
  LeftHand: { joint: 14 },
  RightShoulder: { joint: 39 },
  RightUpperArm: limb(40, [-1, 0, 0], 'RightLowerArm'),
  RightLowerArm: limb(41, [-1, 0, 0], 'RightHand'),
  RightHand: { joint: 42 },
  LeftUpperLeg: limb(67, [0, -0.433, -0.008], 'LeftLowerLeg'),
  LeftLowerLeg: limb(68, [0, -0.421, -0.035], 'LeftFoot'),
  LeftFoot: { joint: 69 },
  LeftToes: { joint: 70 },
  RightUpperLeg: limb(72, [0, -0.434, -0.008], 'RightLowerLeg'),
  RightLowerLeg: limb(73, [0, -0.421, -0.035], 'RightFoot'),
  RightFoot: { joint: 74 },
  RightToes: { joint: 75 },
};

/** Hip → knee → ankle offsets in the SOMA rest pose, used to place planted feet. */
export const SOMA_LEGS = {
  Left: { joints: [0, 67, 68], offsets: [[0.1, -0.084, 0.026], [0, -0.433, -0.008], [0, -0.421, -0.035]] },
  Right: { joints: [0, 72, 73], offsets: [[-0.1, -0.083, 0.026], [0, -0.434, -0.008], [0, -0.421, -0.035]] },
} as const;

/** Wrist → middle knuckle, and little → index knuckle, in the SOMA rest pose. */
export const SOMA_HANDS = {
  Left: [[0.093, -0.0018, -0.0024], [0.0177, 0.0121, 0.0565]],
  Right: [[-0.093, -0.0018, -0.002], [-0.0171, 0.013, 0.0556]],
} as const;

/** Reads a Kimodo result: this repo's generator, kimodo_glb.py masters and Kimodo's own .npz files. */
export async function readSomaMotion(bytes: ArrayBuffer): Promise<SomaMotion> {
  const arrays = await readNpz(bytes);
  const rotations = arrays.get('soma_global_rots') ?? arrays.get('global_rot_mats');
  const root = arrays.get('soma_root_pos') ?? arrays.get('root_positions');
  if (!rotations || !root) throw new Error('This file has no Kimodo motion in it.');
  const trim = (shape: number[], rank: number) => (shape.length === rank + 1 && shape[0] === 1 ? shape.slice(1) : shape);
  const [frames = 0, joints, a, b] = trim(rotations.shape, 4);
  const [rows, axes] = trim(root.shape, 2);
  if (joints !== SOMA_JOINTS || a !== 3 || b !== 3 || rows !== frames || axes !== 3)
    throw new Error('Only motion for the 77-joint SOMA skeleton is supported.');
  if (frames < 2 || frames > MAX_MOTION_FRAMES) throw new Error(`Motion must have 2 to ${MAX_MOTION_FRAMES} frames.`);
  if (!rotations.data.every(Number.isFinite) || !root.data.every((v) => Number.isFinite(v) && Math.abs(v) < 1000))
    throw new Error('The motion contains invalid numbers.');
  const fps = arrays.get('fps')?.data[0] ?? 30;
  const hipHeight = arrays.get('soma_hip_y')?.data[0] ?? SOMA_HIP_HEIGHT;
  if (!(fps >= 1 && fps <= 240) || !(hipHeight > 0.1 && hipHeight < 5)) throw new Error('The motion has an invalid scale or frame rate.');
  return { frames, fps, rotations: rotations.data, root: root.data, hipHeight };
}
