import * as THREE from 'three';
import type { BodyProportionKey } from '@character-studio/shared-types';

export * from './anatomyGuard.js';

export const HUMANOID_V1_BONES = [
  'Root',
  'Hips',
  'Spine',
  'Chest',
  'UpperChest',
  'Neck',
  'Head',
  'LeftEye',
  'RightEye',
  'Jaw',
  'LeftShoulder',
  'LeftUpperArm',
  'LeftLowerArm',
  'LeftHand',
  'RightShoulder',
  'RightUpperArm',
  'RightLowerArm',
  'RightHand',
  'LeftUpperLeg',
  'LeftLowerLeg',
  'LeftFoot',
  'LeftToes',
  'RightUpperLeg',
  'RightLowerLeg',
  'RightFoot',
  'RightToes',
] as const;

export type HumanoidBoneName = (typeof HUMANOID_V1_BONES)[number];

export const HUMANOID_V1_PARENTS: Record<HumanoidBoneName, HumanoidBoneName | null> = {
  Root: null,
  Hips: 'Root',
  Spine: 'Hips',
  Chest: 'Spine',
  UpperChest: 'Chest',
  Neck: 'UpperChest',
  Head: 'Neck',
  LeftEye: 'Head',
  RightEye: 'Head',
  Jaw: 'Head',
  LeftShoulder: 'UpperChest',
  LeftUpperArm: 'LeftShoulder',
  LeftLowerArm: 'LeftUpperArm',
  LeftHand: 'LeftLowerArm',
  RightShoulder: 'UpperChest',
  RightUpperArm: 'RightShoulder',
  RightLowerArm: 'RightUpperArm',
  RightHand: 'RightLowerArm',
  LeftUpperLeg: 'Hips',
  LeftLowerLeg: 'LeftUpperLeg',
  LeftFoot: 'LeftLowerLeg',
  LeftToes: 'LeftFoot',
  RightUpperLeg: 'Hips',
  RightLowerLeg: 'RightUpperLeg',
  RightFoot: 'RightLowerLeg',
  RightToes: 'RightFoot',
};

export interface SocketDefinition {
  name: string;
  parentBone: HumanoidBoneName;
  localOffset: [number, number, number];
}

export const HUMANOID_V1_SOCKETS: ReadonlyArray<SocketDefinition> = [
  { name: 'socket_head_top', parentBone: 'Head', localOffset: [0, 0.2, 0] },
  { name: 'socket_face_eyes', parentBone: 'Head', localOffset: [0, 0.06, 0.09] },
  { name: 'socket_left_ear', parentBone: 'Head', localOffset: [0.08, 0.04, 0] },
  { name: 'socket_right_ear', parentBone: 'Head', localOffset: [-0.08, 0.04, 0] },
  { name: 'socket_back', parentBone: 'UpperChest', localOffset: [0, 0.05, -0.14] },
  { name: 'socket_hand_l', parentBone: 'LeftHand', localOffset: [0.04, -0.02, 0.02] },
  { name: 'socket_hand_r', parentBone: 'RightHand', localOffset: [-0.04, -0.02, 0.02] },
  { name: 'socket_hips_l', parentBone: 'Hips', localOffset: [0.15, 0, 0] },
  { name: 'socket_hips_r', parentBone: 'Hips', localOffset: [-0.15, 0, 0] },
];

const BONE_ALIASES: Record<string, HumanoidBoneName> = {
  root: 'Root',
  armature: 'Root',
  hips: 'Hips',
  pelvis: 'Hips',
  'mixamorig:hips': 'Hips',
  mixamorighips: 'Hips',
  j_bip_c_hips: 'Hips',
  spine: 'Spine',
  'mixamorig:spine': 'Spine',
  j_bip_c_spine: 'Spine',
  chest: 'Chest',
  spine1: 'Chest',
  'mixamorig:spine1': 'Chest',
  j_bip_c_chest: 'Chest',
  upperchest: 'UpperChest',
  spine2: 'UpperChest',
  'mixamorig:spine2': 'UpperChest',
  j_bip_c_upperchest: 'UpperChest',
  neck: 'Neck',
  'mixamorig:neck': 'Neck',
  j_bip_c_neck: 'Neck',
  head: 'Head',
  'mixamorig:head': 'Head',
  j_bip_c_head: 'Head',
  lefteye: 'LeftEye',
  'eye.l': 'LeftEye',
  j_adj_l_faceeye: 'LeftEye',
  righteye: 'RightEye',
  'eye.r': 'RightEye',
  j_adj_r_faceeye: 'RightEye',
  jaw: 'Jaw',
  leftshoulder: 'LeftShoulder',
  'shoulder.l': 'LeftShoulder',
  'mixamorig:leftshoulder': 'LeftShoulder',
  j_bip_l_shoulder: 'LeftShoulder',
  leftupperarm: 'LeftUpperArm',
  'upper_arm.l': 'LeftUpperArm',
  'mixamorig:leftarm': 'LeftUpperArm',
  j_bip_l_upperarm: 'LeftUpperArm',
  leftlowerarm: 'LeftLowerArm',
  'forearm.l': 'LeftLowerArm',
  'mixamorig:leftforearm': 'LeftLowerArm',
  j_bip_l_lowerarm: 'LeftLowerArm',
  lefthand: 'LeftHand',
  'hand.l': 'LeftHand',
  'mixamorig:lefthand': 'LeftHand',
  j_bip_l_hand: 'LeftHand',
  rightshoulder: 'RightShoulder',
  'shoulder.r': 'RightShoulder',
  'mixamorig:rightshoulder': 'RightShoulder',
  j_bip_r_shoulder: 'RightShoulder',
  rightupperarm: 'RightUpperArm',
  'upper_arm.r': 'RightUpperArm',
  'mixamorig:rightarm': 'RightUpperArm',
  j_bip_r_upperarm: 'RightUpperArm',
  rightlowerarm: 'RightLowerArm',
  'forearm.r': 'RightLowerArm',
  'mixamorig:rightforearm': 'RightLowerArm',
  j_bip_r_lowerarm: 'RightLowerArm',
  righthand: 'RightHand',
  'hand.r': 'RightHand',
  'mixamorig:righthand': 'RightHand',
  j_bip_r_hand: 'RightHand',
  leftupperleg: 'LeftUpperLeg',
  'thigh.l': 'LeftUpperLeg',
  'mixamorig:leftupleg': 'LeftUpperLeg',
  j_bip_l_upperleg: 'LeftUpperLeg',
  leftlowerleg: 'LeftLowerLeg',
  'shin.l': 'LeftLowerLeg',
  'mixamorig:leftleg': 'LeftLowerLeg',
  j_bip_l_lowerleg: 'LeftLowerLeg',
  leftfoot: 'LeftFoot',
  'foot.l': 'LeftFoot',
  'mixamorig:leftfoot': 'LeftFoot',
  j_bip_l_foot: 'LeftFoot',
  lefttoes: 'LeftToes',
  'toe.l': 'LeftToes',
  'mixamorig:lefttoebase': 'LeftToes',
  j_bip_l_toebase: 'LeftToes',
  rightupperleg: 'RightUpperLeg',
  'thigh.r': 'RightUpperLeg',
  'mixamorig:rightupleg': 'RightUpperLeg',
  j_bip_r_upperleg: 'RightUpperLeg',
  rightlowerleg: 'RightLowerLeg',
  'shin.r': 'RightLowerLeg',
  'mixamorig:rightleg': 'RightLowerLeg',
  j_bip_r_lowerleg: 'RightLowerLeg',
  rightfoot: 'RightFoot',
  'foot.r': 'RightFoot',
  'mixamorig:rightfoot': 'RightFoot',
  j_bip_r_foot: 'RightFoot',
  righttoes: 'RightToes',
  'toe.r': 'RightToes',
  'mixamorig:righttoebase': 'RightToes',
  j_bip_r_toebase: 'RightToes',
};

export function resolveCanonicalBoneName(
  rawName: string,
  customMapping?: Record<string, string>,
): HumanoidBoneName | null {
  if (customMapping && rawName in customMapping) {
    const mapped = customMapping[rawName];
    if (mapped && (HUMANOID_V1_BONES as readonly string[]).includes(mapped)) {
      return mapped as HumanoidBoneName;
    }
  }
  if ((HUMANOID_V1_BONES as readonly string[]).includes(rawName)) {
    return rawName as HumanoidBoneName;
  }
  const normalized = rawName.trim().toLowerCase();
  return BONE_ALIASES[normalized] ?? null;
}

export interface RigValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>>;
  allBones: THREE.Bone[];
  skinnedMeshes: THREE.SkinnedMesh[];
}

function isAncestor(ancestor: THREE.Object3D, node: THREE.Object3D): boolean {
  let curr = node.parent;
  while (curr) {
    if (curr === ancestor) return true;
    curr = curr.parent;
  }
  return false;
}

export function validateHumanoidRig(
  rootObject: THREE.Object3D,
  customMapping?: Record<string, string>,
): RigValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>> = {};
  const allBones: THREE.Bone[] = [];
  const skinnedMeshes: THREE.SkinnedMesh[] = [];

  rootObject.updateMatrixWorld(true);

  rootObject.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      const bone = obj as THREE.Bone;
      allBones.push(bone);
      const canonical = resolveCanonicalBoneName(bone.name, customMapping);
      if (canonical && !boneMap[canonical]) {
        boneMap[canonical] = bone;
      }
    }
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      skinnedMeshes.push(obj as THREE.SkinnedMesh);
    }
  });

  if (allBones.length === 0) {
    errors.push('No skeletal bones found in asset.');
  }

  for (const requiredBone of HUMANOID_V1_BONES) {
    if (!boneMap[requiredBone]) {
      errors.push(`Missing required humanoid_v1 bone: ${requiredBone}`);
    }
  }

  // Verify parent-child ancestor relationships
  for (const boneName of HUMANOID_V1_BONES) {
    const expectedParent = HUMANOID_V1_PARENTS[boneName];
    if (!expectedParent) continue;
    const childBone = boneMap[boneName];
    const parentBone = boneMap[expectedParent];
    if (childBone && parentBone && !isAncestor(parentBone, childBone)) {
      errors.push(
        `Invalid bone hierarchy: ${boneName} is not a descendant of ${expectedParent}.`,
      );
    }
  }

  // Validate skinned mesh bindings and inverse bind matrices
  if (skinnedMeshes.length === 0) {
    warnings.push('No SkinnedMesh found; asset contains only rigid geometry.');
  }

  for (const mesh of skinnedMeshes) {
    const skeleton = mesh.skeleton;
    if (!skeleton || skeleton.bones.length === 0) {
      errors.push(`SkinnedMesh "${mesh.name || 'unnamed'}" has an empty skeleton.`);
      continue;
    }

    if (skeleton.boneInverses.length !== skeleton.bones.length) {
      errors.push(
        `SkinnedMesh "${mesh.name || 'unnamed'}" has mismatched boneInverses (${skeleton.boneInverses.length}) vs bones (${skeleton.bones.length}).`,
      );
    } else {
      for (let i = 0; i < skeleton.boneInverses.length; i++) {
        const det = skeleton.boneInverses[i]!.determinant();
        if (!Number.isFinite(det) || Math.abs(det) < 1e-10) {
          errors.push(
            `SkinnedMesh "${mesh.name || 'unnamed'}" has singular inverse bind matrix at bone index ${i}.`,
          );
          break;
        }
      }
    }

    const skinWeight = mesh.geometry.getAttribute('skinWeight');
    const skinIndex = mesh.geometry.getAttribute('skinIndex');
    if (!skinWeight || !skinIndex) {
      errors.push(`SkinnedMesh "${mesh.name || 'unnamed'}" is missing skinWeight/skinIndex attributes.`);
    } else {
      let unnormalizedCount = 0;
      const sampleCount = Math.min(skinWeight.count, 500);
      const stride = Math.max(1, Math.floor(skinWeight.count / sampleCount));
      for (let i = 0; i < skinWeight.count; i += stride) {
        const sum =
          skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i);
        if (Math.abs(sum - 1) > 0.05) {
          unnormalizedCount++;
        }
      }
      if (unnormalizedCount > 0) {
        warnings.push(
          `SkinnedMesh "${mesh.name || 'unnamed'}" has ${unnormalizedCount} sampled vertices with unnormalized skin weights.`,
        );
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    boneMap,
    allBones,
    skinnedMeshes,
  };
}

export interface BoneRestPose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
}

export type RestPoseMap = Map<HumanoidBoneName, BoneRestPose>;

export function captureRestBoneTransforms(
  boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>>,
): RestPoseMap {
  const rest: RestPoseMap = new Map();
  for (const [name, bone] of Object.entries(boneMap) as Array<[HumanoidBoneName, THREE.Bone]>) {
    if (!bone) continue;
    rest.set(name, {
      position: bone.position.clone(),
      quaternion: bone.quaternion.clone(),
      scale: bone.scale.clone(),
    });
  }
  return rest;
}

export function resetToRestPose(
  boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>>,
  restMap: RestPoseMap,
): void {
  for (const [name, rest] of restMap.entries()) {
    const bone = boneMap[name];
    if (!bone) continue;
    bone.position.copy(rest.position);
    bone.quaternion.copy(rest.quaternion);
    bone.scale.copy(rest.scale);
  }
}

export function applySkeletalProportions(
  boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>>,
  restMap: RestPoseMap,
  proportions: Record<BodyProportionKey, number>,
): void {
  resetToRestPose(boneMap, restMap);

  const scaleRestOffset = (name: HumanoidBoneName, multiplier: number) => {
    const bone = boneMap[name];
    const rest = restMap.get(name);
    if (!bone || !rest) return;
    bone.position.copy(rest.position).multiplyScalar(multiplier);
  };

  // Leg proportions: extend lower leg & foot along rest vector, lift Hips so feet remain at Y=0
  const legMult = proportions.legProportion;
  scaleRestOffset('LeftLowerLeg', legMult);
  scaleRestOffset('LeftFoot', legMult);
  scaleRestOffset('RightLowerLeg', legMult);
  scaleRestOffset('RightFoot', legMult);

  const hipsBone = boneMap.Hips;
  const hipsRest = restMap.get('Hips');
  const leftLowerLegRest = restMap.get('LeftLowerLeg');
  const leftFootRest = restMap.get('LeftFoot');
  if (hipsBone && hipsRest && leftLowerLegRest && leftFootRest) {
    const baseLegDrop = Math.abs(leftLowerLegRest.position.y) + Math.abs(leftFootRest.position.y);
    const legDelta = baseLegDrop * (legMult - 1);
    hipsBone.position.y = hipsRest.position.y + legDelta;
  }

  // Torso proportions: scale spine/chest/upperChest spacing vertically
  const torsoMult = proportions.torsoProportion;
  scaleRestOffset('Spine', torsoMult);
  scaleRestOffset('Chest', torsoMult);
  scaleRestOffset('UpperChest', torsoMult);

  // Neck proportion
  const neckMult = proportions.neckProportion;
  scaleRestOffset('Neck', neckMult);
  scaleRestOffset('Head', neckMult);

  // Arm proportions: extend elbow and wrist along arm bone rest vectors
  const armMult = proportions.armProportion;
  scaleRestOffset('LeftLowerArm', armMult);
  scaleRestOffset('LeftHand', armMult);
  scaleRestOffset('RightLowerArm', armMult);
  scaleRestOffset('RightHand', armMult);

  // Eyes, jaw, face and hair hang on the head, so they grow with it.
  const headBone = boneMap.Head, headRest = restMap.get('Head');
  if (headBone && headRest) headBone.scale.copy(headRest.scale).multiplyScalar(proportions.headSize ?? 1);

  // Hand & Foot uniform scaling (no parent shear)
  for (const handName of ['LeftHand', 'RightHand'] as const) {
    const bone = boneMap[handName];
    const rest = restMap.get(handName);
    if (bone && rest) {
      bone.scale.copy(rest.scale).multiplyScalar(proportions.handSize);
    }
  }
  for (const footName of ['LeftFoot', 'RightFoot'] as const) {
    const bone = boneMap[footName];
    const rest = restMap.get(footName);
    if (bone && rest) {
      bone.scale.copy(rest.scale).multiplyScalar(proportions.footSize);
    }
  }
}

export function resolveSocketParent(
  boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>>,
  socketName: string,
): { bone: THREE.Bone; offset: THREE.Vector3 } | null {
  const def = HUMANOID_V1_SOCKETS.find((s) => s.name === socketName);
  if (!def) return null;
  const bone = boneMap[def.parentBone];
  if (!bone) return null;
  return {
    bone,
    offset: new THREE.Vector3(...def.localOffset),
  };
}
export * from './presence.js';
