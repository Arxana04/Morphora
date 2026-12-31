import type { AvatarEdits, Triplet } from './vrm';

type Rig = AvatarEdits['rotation'];
type Bone = keyof Rig;

export function opposite(bone: Bone): Bone | undefined {
  if (bone.startsWith('left')) return ('right' + bone.slice(4)) as Bone;
  if (bone.startsWith('right')) return ('left' + bone.slice(5)) as Bone;
}

/** Reflection across the sagittal plane in normalized YXZ joint space. */
export function turnJoint(rig: Rig, bone: Bone, angles: Triplet, mirror: boolean, bones: Bone[]): Rig {
  const next = { ...rig, [bone]: angles };
  const other = opposite(bone);
  if (mirror && other && bones.includes(other)) next[other] = [angles[0], -angles[1], -angles[2]];
  return next;
}

export const poses = {
  'Relax arms': { leftUpperArm: [0,0,-65], rightUpperArm: [0,0,65] },
  'Wave': { leftUpperArm: [0,0,-70], rightUpperArm: [0,0,15], rightLowerArm: [0,25,-102], rightHand: [0,-12,18], head: [-3,8,5] },
  'Thinking': {},
  'At ease': { leftUpperArm: [5,-12,-72], rightUpperArm: [-6,12,72], leftLowerArm: [0,-18,0], rightLowerArm: [0,18,0], head: [2,-10,-5], spine: [0,6,-3] },
} as const;

export function poseAngles(id: keyof typeof poses): Rig {
  const rotation: Rig = {};
  for (const [bone, angles] of Object.entries(poses[id])) rotation[bone as Bone] = [...angles] as Triplet;
  return rotation;
}

export function curlHand(rig: Rig, side: 'left' | 'right', amount: number, bones: Bone[]): Rig {
  const next = { ...rig }, direction = side === 'left' ? -1 : 1;
  for (const bone of bones) {
    if (!bone.startsWith(side)) continue;
    if (/(Index|Middle|Ring|Little)(Proximal|Intermediate|Distal)$/.test(bone)) {
      const angle = bone.endsWith('Intermediate') ? 86 : bone.endsWith('Proximal') ? 64 : 52;
      next[bone] = [0,0,direction * amount * angle];
    } else if (/Thumb(Metacarpal|Proximal|Distal)$/.test(bone)) {
      const root = bone.endsWith('Metacarpal');
      next[bone] = [root ? -22 * amount : 0, direction * (root ? 19 : 31) * amount, direction * 19 * amount];
    }
  }
  return next;
}

export function relaxArms(rig: Rig): Rig {
  const rotation = { ...rig };
  for (const bone of Object.keys(rotation) as Bone[]) {
    if (/^(left|right)(Shoulder|UpperArm|LowerArm|Hand|Thumb|Index|Middle|Ring|Little)/.test(bone)) delete rotation[bone];
  }
  return { ...rotation, ...poseAngles('Relax arms') };
}
