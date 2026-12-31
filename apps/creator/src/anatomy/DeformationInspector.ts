import * as THREE from 'three';
import type { HumanoidBoneName } from '@character-studio/rigging';
import type { DeformedMeshData } from './deformedMesh';
import type { DebugPoseId, DeformationDiagnosticItem } from './types';

export interface DebugPoseDefinition {
  id: DebugPoseId;
  label: string;
  description: string;
  group: 'standard' | 'arms' | 'torso' | 'lower' | 'locomotion';
}

export const DEBUG_POSES: DebugPoseDefinition[] = [
  { id: 'original', label: 'Current / Original', description: 'Keep live creator pose or animation', group: 'standard' },
  { id: 'aPose', label: 'Neutral A-pose', description: 'Arms ~35° below horizontal', group: 'standard' },
  { id: 'tPose', label: 'T-pose', description: 'Arms level horizontally', group: 'standard' },
  { id: 'armsRaised', label: 'Arms raised', description: 'Overhead reach (~165° elevation)', group: 'arms' },
  { id: 'armsForward', label: 'Arms extended forward', description: 'Straight ahead shoulder flexion', group: 'arms' },
  { id: 'armsCrossed', label: 'Arms crossed', description: 'Cross-chest stress test for armpit/deltoid', group: 'arms' },
  { id: 'elbowsBent', label: 'Elbows bent', description: '95° elbow flexion pinch test', group: 'arms' },
  { id: 'shoulderShrug', label: 'Shoulder shrug', description: 'Clavicle elevation deformation test', group: 'arms' },
  { id: 'headRotation', label: 'Head rotation', description: '55° neck/head yaw twist test', group: 'torso' },
  { id: 'headTilt', label: 'Head tilt', description: '30° lateral ear-to-shoulder tilt', group: 'torso' },
  { id: 'torsoTwist', label: 'Torso twist', description: 'Distributed spine/chest yaw test', group: 'torso' },
  { id: 'forwardBend', label: 'Forward bend', description: 'Hip & spine forward flexion test', group: 'torso' },
  { id: 'sitting', label: 'Sitting', description: '90° hip and knee seated fold', group: 'lower' },
  { id: 'squatting', label: 'Squatting', description: 'Deep hip/knee/ankle compression test', group: 'lower' },
  { id: 'walking', label: 'Walking (static pose)', description: 'Mid-stride gait contact pose', group: 'locomotion' },
  { id: 'running', label: 'Running (static pose)', description: 'Athletic mid-run flexion pose', group: 'locomotion' },
];

export type BonePoseSnapshot = Map<THREE.Bone, { pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 }>;

export function captureBoneSnapshot(bones: THREE.Bone[]): BonePoseSnapshot {
  const map: BonePoseSnapshot = new Map();
  for (const b of bones) {
    map.set(b, { pos: b.position.clone(), quat: b.quaternion.clone(), scale: b.scale.clone() });
  }
  return map;
}

export function restoreBoneSnapshot(snapshot: BonePoseSnapshot): void {
  for (const [b, s] of snapshot.entries()) {
    b.position.copy(s.pos);
    b.quaternion.copy(s.quat);
    b.scale.copy(s.scale);
  }
}

/**
 * Applies a world-space rotation delta around `worldAxis` to a bone (relative to its rest pose),
 * handling differences between Alex v2 (relaxed low arms) and Anya v2 (36° A-pose) seamlessly.
 */
function rotateBoneWorld(
  bone: THREE.Bone | undefined,
  worldAxis: THREE.Vector3,
  angleDeg: number,
): void {
  if (!bone || Math.abs(angleDeg) < 0.01) return;
  bone.updateWorldMatrix(true, false);
  const parentWorldQ = new THREE.Quaternion();
  if (bone.parent) bone.parent.getWorldQuaternion(parentWorldQ);
  const deltaWorldQ = new THREE.Quaternion().setFromAxisAngle(
    worldAxis.clone().normalize(),
    THREE.MathUtils.degToRad(angleDeg),
  );
  const curWorldQ = new THREE.Quaternion();
  bone.getWorldQuaternion(curWorldQ);
  const nextWorldQ = deltaWorldQ.multiply(curWorldQ);
  bone.quaternion.copy(parentWorldQ.invert().multiply(nextWorldQ));
  bone.updateWorldMatrix(false, true);
}

/**
 * Aims a limb segment from its current child bone direction toward `targetDirWorld`.
 */
function aimBoneToward(
  bone: THREE.Bone | undefined,
  childBone: THREE.Bone | undefined,
  targetDirWorld: THREE.Vector3,
): void {
  if (!bone || !childBone) return;
  bone.updateWorldMatrix(true, true);
  const pA = bone.getWorldPosition(new THREE.Vector3());
  const pB = childBone.getWorldPosition(new THREE.Vector3());
  const curDir = pB.sub(pA);
  if (curDir.lengthSq() < 1e-8) return;
  curDir.normalize();
  const target = targetDirWorld.clone().normalize();
  const dq = new THREE.Quaternion().setFromUnitVectors(curDir, target);
  const parentWorldQ = new THREE.Quaternion();
  if (bone.parent) bone.parent.getWorldQuaternion(parentWorldQ);
  const curWorldQ = bone.getWorldQuaternion(new THREE.Quaternion());
  const nextWorldQ = dq.multiply(curWorldQ);
  bone.quaternion.copy(parentWorldQ.invert().multiply(nextWorldQ));
  bone.updateWorldMatrix(false, true);
}

/**
 * Applies a safe, temporary procedural debug pose starting from the captured rest snapshot.
 * Never alters original animation clips or rig assets.
 */
export function applyDebugPose(
  pose: DebugPoseId,
  boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>>,
  restSnapshot: BonePoseSnapshot,
): void {
  restoreBoneSnapshot(restSnapshot);
  if (pose === 'original') return;

  const X = new THREE.Vector3(1, 0, 0);
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);

  const lSh = boneMap.LeftShoulder;
  const rSh = boneMap.RightShoulder;
  const lUA = boneMap.LeftUpperArm;
  const rUA = boneMap.RightUpperArm;
  const lLA = boneMap.LeftLowerArm;
  const rLA = boneMap.RightLowerArm;
  const lH = boneMap.LeftHand;
  const rH = boneMap.RightHand;
  const lUL = boneMap.LeftUpperLeg;
  const rUL = boneMap.RightUpperLeg;
  const lLL = boneMap.LeftLowerLeg;
  const rLL = boneMap.RightLowerLeg;
  const lF = boneMap.LeftFoot;
  const rF = boneMap.RightFoot;
  const hips = boneMap.Hips;
  const spine = boneMap.Spine;
  const chest = boneMap.Chest;
  const upperChest = boneMap.UpperChest;
  const neck = boneMap.Neck;
  const head = boneMap.Head;

  switch (pose) {
    case 'aPose':
      aimBoneToward(lUA, lLA, new THREE.Vector3(0.82, -0.57, 0));
      aimBoneToward(rUA, rLA, new THREE.Vector3(-0.82, -0.57, 0));
      aimBoneToward(lLA, lH, new THREE.Vector3(0.82, -0.57, 0));
      aimBoneToward(rLA, rH, new THREE.Vector3(-0.82, -0.57, 0));
      break;
    case 'tPose':
      aimBoneToward(lUA, lLA, new THREE.Vector3(1, 0, 0));
      aimBoneToward(rUA, rLA, new THREE.Vector3(-1, 0, 0));
      aimBoneToward(lLA, lH, new THREE.Vector3(1, 0, 0));
      aimBoneToward(rLA, rH, new THREE.Vector3(-1, 0, 0));
      break;
    case 'armsRaised':
      rotateBoneWorld(lSh, Z, 18);
      rotateBoneWorld(rSh, Z, -18);
      aimBoneToward(lUA, lLA, new THREE.Vector3(0.28, 0.96, 0.05));
      aimBoneToward(rUA, rLA, new THREE.Vector3(-0.28, 0.96, 0.05));
      aimBoneToward(lLA, lH, new THREE.Vector3(0.18, 0.98, 0.05));
      aimBoneToward(rLA, rH, new THREE.Vector3(-0.18, 0.98, 0.05));
      break;
    case 'armsForward':
      aimBoneToward(lUA, lLA, new THREE.Vector3(0.05, 0.02, 1));
      aimBoneToward(rUA, rLA, new THREE.Vector3(-0.05, 0.02, 1));
      aimBoneToward(lLA, lH, new THREE.Vector3(0, 0, 1));
      aimBoneToward(rLA, rH, new THREE.Vector3(0, 0, 1));
      break;
    case 'armsCrossed':
      aimBoneToward(lUA, lLA, new THREE.Vector3(-0.25, -0.62, 0.74));
      aimBoneToward(rUA, rLA, new THREE.Vector3(0.25, -0.62, 0.74));
      aimBoneToward(lLA, lH, new THREE.Vector3(-0.92, 0.14, 0.35));
      aimBoneToward(rLA, rH, new THREE.Vector3(0.92, 0.14, 0.35));
      break;
    case 'elbowsBent':
      aimBoneToward(lUA, lLA, new THREE.Vector3(0.35, -0.93, 0.05));
      aimBoneToward(rUA, rLA, new THREE.Vector3(-0.35, -0.93, 0.05));
      aimBoneToward(lLA, lH, new THREE.Vector3(-0.05, 0.15, 0.98));
      aimBoneToward(rLA, rH, new THREE.Vector3(0.05, 0.15, 0.98));
      break;
    case 'shoulderShrug':
      rotateBoneWorld(lSh, Z, 22);
      rotateBoneWorld(rSh, Z, -22);
      if (lSh) lSh.position.y += 0.022;
      if (rSh) rSh.position.y += 0.022;
      break;
    case 'headRotation':
      rotateBoneWorld(neck, Y, 18);
      rotateBoneWorld(head, Y, 38);
      break;
    case 'headTilt':
      rotateBoneWorld(neck, Z, 12);
      rotateBoneWorld(head, Z, 18);
      break;
    case 'torsoTwist':
      rotateBoneWorld(spine, Y, 14);
      rotateBoneWorld(chest, Y, 18);
      rotateBoneWorld(upperChest, Y, 12);
      rotateBoneWorld(neck, Y, -10);
      break;
    case 'forwardBend':
      rotateBoneWorld(spine, X, 22);
      rotateBoneWorld(chest, X, 20);
      rotateBoneWorld(upperChest, X, 14);
      rotateBoneWorld(neck, X, -14);
      break;
    case 'sitting':
      if (hips) hips.position.y -= 0.32;
      rotateBoneWorld(lUL, X, -88);
      rotateBoneWorld(rUL, X, -88);
      rotateBoneWorld(lLL, X, 88);
      rotateBoneWorld(rLL, X, 88);
      aimBoneToward(lUA, lLA, new THREE.Vector3(0.25, -0.82, 0.5));
      aimBoneToward(rUA, rLA, new THREE.Vector3(-0.25, -0.82, 0.5));
      aimBoneToward(lLA, lH, new THREE.Vector3(-0.15, 0, 0.98));
      aimBoneToward(rLA, rH, new THREE.Vector3(0.15, 0, 0.98));
      break;
    case 'squatting':
      if (hips) hips.position.y -= 0.28;
      rotateBoneWorld(spine, X, 18);
      rotateBoneWorld(lUL, X, -75);
      rotateBoneWorld(rUL, X, -75);
      rotateBoneWorld(lLL, X, 108);
      rotateBoneWorld(rLL, X, 108);
      rotateBoneWorld(lF, X, -32);
      rotateBoneWorld(rF, X, -32);
      aimBoneToward(lUA, lLA, new THREE.Vector3(0.1, 0.05, 0.99));
      aimBoneToward(rUA, rLA, new THREE.Vector3(-0.1, 0.05, 0.99));
      break;
    case 'walking':
      rotateBoneWorld(hips, Y, 6);
      rotateBoneWorld(chest, Y, -8);
      rotateBoneWorld(lUL, X, -26);
      rotateBoneWorld(lLL, X, 14);
      rotateBoneWorld(rUL, X, 22);
      rotateBoneWorld(rLL, X, 28);
      rotateBoneWorld(lUA, X, 22);
      rotateBoneWorld(lLA, X, -20);
      rotateBoneWorld(rUA, X, -24);
      rotateBoneWorld(rLA, X, -32);
      break;
    case 'running':
      if (hips) hips.position.y -= 0.06;
      rotateBoneWorld(spine, X, 12);
      rotateBoneWorld(chest, Y, -14);
      rotateBoneWorld(lUL, X, -58);
      rotateBoneWorld(lLL, X, 76);
      rotateBoneWorld(rUL, X, 36);
      rotateBoneWorld(rLL, X, 64);
      rotateBoneWorld(lUA, X, 38);
      rotateBoneWorld(lLA, X, -72);
      rotateBoneWorld(rUA, X, -48);
      rotateBoneWorld(rLA, X, -86);
      break;
  }
}

/**
 * Computes per-vertex edge stretch / compression ratio relative to neutral reference mesh.
 * Returns colors (blue = compression, green = neutral, red = stretch) and diagnostic metrics.
 */
export function computeDeformationAnalysis(params: {
  current: DeformedMeshData;
  reference: DeformedMeshData;
  boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>>;
  mode: 'stretch' | 'compression' | 'both';
}): {
  colors: Float32Array;
  ratios: Float32Array;
  diagnostics: DeformationDiagnosticItem[];
} {
  const { current, reference, boneMap, mode } = params;
  const n = Math.min(current.vertexCount, reference.vertexCount);
  const peak = new Float64Array(n);
  const idx = current.indices;
  const triCount = Math.floor(idx.length / 3);

  const edgeLen = (pos: Float32Array, a: number, b: number) =>
    Math.hypot(pos[a * 3]! - pos[b * 3]!, pos[a * 3 + 1]! - pos[b * 3 + 1]!, pos[a * 3 + 2]! - pos[b * 3 + 2]!);

  for (let t = 0; t < triCount; t++) {
    const a = idx[t * 3]!, b = idx[t * 3 + 1]!, c = idx[t * 3 + 2]!;
    if (a >= n || b >= n || c >= n) continue;
    for (const [u, v] of [[a, b], [b, c], [c, a]] as Array<[number, number]>) {
      const lr = edgeLen(reference.positions, u, v);
      const lc = edgeLen(current.positions, u, v);
      if (lr < 1e-6) continue;
      const relative=lc/lr-1;
      for(const vertex of [u,v]){
        const old=peak[vertex]!;
        if(mode==='stretch'?relative>old:mode==='compression'?relative<old:Math.abs(relative)>Math.abs(old)) peak[vertex]=relative;
      }
    }
  }

  const ratios = new Float32Array(n);
  const colors = new Float32Array(n * 3);
  const col = new THREE.Color();

  for (let i = 0; i < n; i++) {
    const r = 1+peak[i]!;
    ratios[i] = r;
    const delta = r - 1.0; // negative = compression, positive = stretch

    if (mode === 'stretch') {
      const t = THREE.MathUtils.clamp(delta / 0.35, 0, 1);
      col.setRGB(0.18 + 0.8 * t, 0.72 * (1 - t * 0.75), 0.32 * (1 - t));
    } else if (mode === 'compression') {
      const t = THREE.MathUtils.clamp(-delta / 0.35, 0, 1);
      col.setRGB(0.18 * (1 - t), 0.72 * (1 - t * 0.45), 0.35 + 0.65 * t);
    } else {
      if (delta >= 0) {
        const t = THREE.MathUtils.clamp(delta / 0.35, 0, 1);
        col.setRGB(0.2 + 0.78 * t, 0.75 - 0.58 * t, 0.35 - 0.3 * t);
      } else {
        const t = THREE.MathUtils.clamp(-delta / 0.35, 0, 1);
        col.setRGB(0.2 - 0.12 * t, 0.75 - 0.32 * t, 0.35 + 0.63 * t);
      }
    }
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }

  // Regional deformation checks around key anatomical joints
  const checkJoint = (id: string, label: string, boneName: HumanoidBoneName, radius: number, offsetY = 0) => {
    const bone = boneMap[boneName];
    if (!bone) return null;
    const bp = bone.getWorldPosition(new THREE.Vector3());
    bp.y += offsetY;
    let maxStretch = 1;
    let minComp = 1;
    let hits = 0;
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(
        current.positions[i * 3]! - bp.x,
        current.positions[i * 3 + 1]! - bp.y,
        current.positions[i * 3 + 2]! - bp.z,
      );
      if (d > radius) continue;
      hits++;
      if (ratios[i]! > maxStretch) maxStretch = ratios[i]!;
      if (ratios[i]! < minComp) minComp = ratios[i]!;
    }
    if (hits === 0) return null;
    const maxAbsPct = Math.max((maxStretch - 1) * 100, (1 - minComp) * 100);
    const severity = maxAbsPct > 38 ? 'error' : maxAbsPct > 20 ? 'warning' : 'info';
    return {
      id,
      label,
      severity,
      metricLabel: maxStretch - 1 >= 1 - minComp ? 'Peak stretch' : 'Peak compression',
      value: Number(((maxStretch - 1 >= 1 - minComp ? maxStretch - 1 : minComp - 1) * 100).toFixed(1)),
      unit: '%',
      note: `Range ${((minComp - 1) * 100).toFixed(1)}% to +${((maxStretch - 1) * 100).toFixed(1)}% across ${hits} verts.`,
      focusPoint: [bp.x, bp.y, bp.z] as [number, number, number],
    } as DeformationDiagnosticItem;
  };

  const diagnostics = [
    checkJoint('shoulder_l', 'Shoulder collapse (L)', 'LeftUpperArm', 0.085),
    checkJoint('shoulder_r', 'Shoulder collapse (R)', 'RightUpperArm', 0.085),
    checkJoint('armpit_l', 'Armpit collapse (L)', 'LeftUpperArm', 0.075, -0.055),
    checkJoint('armpit_r', 'Armpit collapse (R)', 'RightUpperArm', 0.075, -0.055),
    checkJoint('elbow_l', 'Elbow pinching (L)', 'LeftLowerArm', 0.065),
    checkJoint('elbow_r', 'Elbow pinching (R)', 'RightLowerArm', 0.065),
    checkJoint('wrist_l', 'Wrist (L)', 'LeftHand', .045),
    checkJoint('wrist_r', 'Wrist (R)', 'RightHand', .045),
    checkJoint('ankle_l', 'Ankle (L)', 'LeftFoot', .06),
    checkJoint('ankle_r', 'Ankle (R)', 'RightFoot', .06),
    checkJoint('jaw', 'Jaw', 'Jaw', .055),
    checkJoint('neck', 'Neck distortion', 'Neck', 0.075),
    checkJoint('waist', 'Waist twisting', 'Spine', 0.14),
    checkJoint('hip_l', 'Hip deformation (L)', 'LeftUpperLeg', 0.11),
    checkJoint('hip_r', 'Hip deformation (R)', 'RightUpperLeg', 0.11),
    checkJoint('knee_l', 'Knee collapse (L)', 'LeftLowerLeg', 0.075),
    checkJoint('knee_r', 'Knee collapse (R)', 'RightLowerLeg', 0.075),
  ].filter((x): x is DeformationDiagnosticItem => x !== null);

  return { colors, ratios, diagnostics };
}
