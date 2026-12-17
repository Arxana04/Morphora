import * as THREE from 'three';
import type { AnatomicalRegionId } from './types';
import type { DeformedMeshData } from './deformedMesh';

export interface AnatomicalRegionDef {
  id: AnatomicalRegionId;
  label: string;
  color: string;
  source: 'approximate (bone-influence + spatial)';
}

export const ANATOMICAL_REGIONS: AnatomicalRegionDef[] = [
  { id: 'skull', label: 'Skull', color: '#7b6fa8', source: 'approximate (bone-influence + spatial)' },
  { id: 'forehead', label: 'Forehead', color: '#9c8fd1', source: 'approximate (bone-influence + spatial)' },
  { id: 'cheeks', label: 'Cheeks', color: '#d49aa8', source: 'approximate (bone-influence + spatial)' },
  { id: 'jaw', label: 'Jaw', color: '#b87e8c', source: 'approximate (bone-influence + spatial)' },
  { id: 'chin', label: 'Chin', color: '#e0b0a4', source: 'approximate (bone-influence + spatial)' },
  { id: 'ears', label: 'Ears', color: '#c48cb8', source: 'approximate (bone-influence + spatial)' },
  { id: 'neck', label: 'Neck', color: '#7aa6b8', source: 'approximate (bone-influence + spatial)' },
  { id: 'clavicles', label: 'Clavicles', color: '#6ba39e', source: 'approximate (bone-influence + spatial)' },
  { id: 'shoulders', label: 'Shoulders', color: '#78b08a', source: 'approximate (bone-influence + spatial)' },
  { id: 'deltoids', label: 'Deltoids', color: '#94bf7c', source: 'approximate (bone-influence + spatial)' },
  { id: 'upperArms', label: 'Upper arms', color: '#b8c474', source: 'approximate (bone-influence + spatial)' },
  { id: 'elbows', label: 'Elbows', color: '#cfb06b', source: 'approximate (bone-influence + spatial)' },
  { id: 'forearms', label: 'Forearms', color: '#d4956a', source: 'approximate (bone-influence + spatial)' },
  { id: 'wrists', label: 'Wrists', color: '#c77a6e', source: 'approximate (bone-influence + spatial)' },
  { id: 'hands', label: 'Hands', color: '#d98f9c', source: 'approximate (bone-influence + spatial)' },
  { id: 'chest', label: 'Chest', color: '#6989b8', source: 'approximate (bone-influence + spatial)' },
  { id: 'ribcage', label: 'Ribcage', color: '#5f7ba3', source: 'approximate (bone-influence + spatial)' },
  { id: 'abdomen', label: 'Abdomen', color: '#629ca8', source: 'approximate (bone-influence + spatial)' },
  { id: 'waist', label: 'Waist', color: '#76b59d', source: 'approximate (bone-influence + spatial)' },
  { id: 'pelvis', label: 'Pelvis', color: '#a19e67', source: 'approximate (bone-influence + spatial)' },
  { id: 'hips', label: 'Hips', color: '#bf9b63', source: 'approximate (bone-influence + spatial)' },
  { id: 'gluteal', label: 'Gluteal region', color: '#b57b65', source: 'approximate (bone-influence + spatial)' },
  { id: 'thighs', label: 'Thighs', color: '#8e84b8', source: 'approximate (bone-influence + spatial)' },
  { id: 'knees', label: 'Knees', color: '#a97db0', source: 'approximate (bone-influence + spatial)' },
  { id: 'calves', label: 'Calves', color: '#7d9bc4', source: 'approximate (bone-influence + spatial)' },
  { id: 'ankles', label: 'Ankles', color: '#6caeb0', source: 'approximate (bone-influence + spatial)' },
  { id: 'feet', label: 'Feet', color: '#82bf9e', source: 'approximate (bone-influence + spatial)' },
];

const REGION_COLOR_MAP = new Map(ANATOMICAL_REGIONS.map((r) => [r.id, new THREE.Color(r.color)]));

function getDominantBoneName(mesh: THREE.Mesh, vertexIndex: number): string | null {
  const skinned = mesh as THREE.SkinnedMesh;
  if (!skinned.isSkinnedMesh || !skinned.skeleton) return null;
  const si = mesh.geometry.getAttribute('skinIndex');
  const sw = mesh.geometry.getAttribute('skinWeight');
  if (!si || !sw) return null;

  let bestW = -1;
  let bestIdx = 0;
  const weights = [sw.getX(vertexIndex), sw.getY(vertexIndex), sw.getZ(vertexIndex), sw.getW(vertexIndex)];
  const indices = [si.getX(vertexIndex), si.getY(vertexIndex), si.getZ(vertexIndex), si.getW(vertexIndex)];
  for (let k = 0; k < 4; k++) {
    if (weights[k]! > bestW) {
      bestW = weights[k]!;
      bestIdx = Math.round(indices[k]!);
    }
  }
  return skinned.skeleton.bones[bestIdx]?.name ?? null;
}

/**
 * Classifies each vertex of a character mesh into one of the 27 anatomical regions.
 * NOTE: Morphora assets currently do not embed authored anatomical region masks, so
 * this classification is explicitly derived heuristically from live bone influences
 * plus anatomical height/lateral/facing ratios.
 */
export function computeAnatomicalRegionColors(
  data: DeformedMeshData,
  boneWorldPos: Map<string, THREE.Vector3>,
  selectedRegion: AnatomicalRegionId | null,
): { colors: Float32Array; regionIds: AnatomicalRegionId[] } {
  const count = data.vertexCount;
  const colors = new Float32Array(count * 3);
  const regionIds: AnatomicalRegionId[] = new Array(count);

  const headPos = boneWorldPos.get('Head') ?? new THREE.Vector3(0, data.bounds.max.y * 0.87, 0);
  const neckPos = boneWorldPos.get('Neck') ?? new THREE.Vector3(0, data.bounds.max.y * 0.84, 0);
  const upperChestPos = boneWorldPos.get('UpperChest') ?? new THREE.Vector3(0, data.bounds.max.y * 0.76, 0);
  const chestPos = boneWorldPos.get('Chest') ?? new THREE.Vector3(0, data.bounds.max.y * 0.71, 0);
  const spinePos = boneWorldPos.get('Spine') ?? new THREE.Vector3(0, data.bounds.max.y * 0.61, 0);
  const hipsPos = boneWorldPos.get('Hips') ?? new THREE.Vector3(0, data.bounds.max.y * 0.54, 0);
  const lKneePos = boneWorldPos.get('LeftLowerLeg') ?? new THREE.Vector3(0.08, data.bounds.max.y * 0.29, 0);
  const lAnklePos = boneWorldPos.get('LeftFoot') ?? new THREE.Vector3(0.08, data.bounds.max.y * 0.055, 0);
  const lElbowPos = boneWorldPos.get('LeftLowerArm');
  const lWristPos = boneWorldPos.get('LeftHand');
  const lShoulderPos = boneWorldPos.get('LeftUpperArm');
  const rShoulderPos = boneWorldPos.get('RightUpperArm');
  const lEyePos = boneWorldPos.get('LeftEye');
  const eyeY = lEyePos ? lEyePos.y : headPos.y + 0.075;
  const jawY = boneWorldPos.get('Jaw')?.y ?? headPos.y + 0.015;
  const headHeight = Math.max(0.14, data.bounds.max.y - headPos.y);
  const headHalfW = headHeight * 0.36;

  const p = new THREE.Vector3();
  const dim = new THREE.Color('#2c2e38');
  const c = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const x = data.positions[i * 3]!;
    const y = data.positions[i * 3 + 1]!;
    const z = data.positions[i * 3 + 2]!;
    p.set(x, y, z);

    const boneName = getDominantBoneName(data.mesh, i) ?? '';
    const bn = boneName.toLowerCase();
    let region: AnatomicalRegionId = 'chest';

    if (data.category === 'hair' || bn === 'head' || bn === 'lefteye' || bn === 'righteye' || bn === 'jaw' || bn === 'hair' || y > headPos.y + 0.005) {
      if (z < headPos.z - 0.015) {
        region = 'skull';
      } else if (Math.abs(x - headPos.x) > headHalfW * 0.85 && y < eyeY + 0.03 && y > jawY - 0.015 && z > headPos.z - 0.045 && z < headPos.z + 0.03) {
        region = 'ears';
      } else if (y > eyeY + 0.025 && z >= headPos.z + 0.015) {
        region = y > eyeY + headHeight * 0.32 ? 'skull' : 'forehead';
      } else if (y <= jawY - 0.01 && z >= headPos.z + 0.035 && Math.abs(x) < headHalfW * 0.42) {
        region = 'chin';
      } else if (y <= jawY + 0.018 && z >= headPos.z - 0.01) {
        region = 'jaw';
      } else if (z >= headPos.z + 0.015 && y <= eyeY + 0.025) {
        region = 'cheeks';
      } else {
        region = 'skull';
      }
    } else if (bn === 'neck' || (y > neckPos.y - 0.03 && y <= headPos.y + 0.005 && Math.abs(x) < 0.075)) {
      region = 'neck';
    } else if (bn.includes('thumb') || bn.includes('index') || bn.includes('middle') || bn.includes('ring') || bn.includes('little') || bn.includes('hand')) {
      const wrist = x >= 0 ? lWristPos : boneWorldPos.get('RightHand');
      if (wrist && p.distanceTo(wrist) < 0.028) region = 'wrists';
      else region = 'hands';
    } else if (bn.includes('lowerarm')) {
      const elbow = x >= 0 ? lElbowPos : boneWorldPos.get('RightLowerArm');
      const wrist = x >= 0 ? lWristPos : boneWorldPos.get('RightHand');
      if (elbow && p.distanceTo(elbow) < 0.04) region = 'elbows';
      else if (wrist && p.distanceTo(wrist) < 0.032) region = 'wrists';
      else region = 'forearms';
    } else if (bn.includes('upperarm')) {
      const sh = x >= 0 ? lShoulderPos : rShoulderPos;
      const el = x >= 0 ? lElbowPos : boneWorldPos.get('RightLowerArm');
      if (sh && p.distanceTo(sh) < 0.068) region = 'deltoids';
      else if (el && p.distanceTo(el) < 0.042) region = 'elbows';
      else region = 'upperArms';
    } else if (bn.includes('shoulder')) {
      const sh = x >= 0 ? lShoulderPos : rShoulderPos;
      if (sh && p.distanceTo(sh) < 0.055) region = 'shoulders';
      else if (z > 0.01 && y > upperChestPos.y + 0.04) region = 'clavicles';
      else region = 'shoulders';
    } else if (bn === 'upperchest' || bn === 'chest' || bn.startsWith('tie')) {
      if (y > upperChestPos.y + 0.055 && z > 0.01) region = 'clavicles';
      else if (y > chestPos.y - 0.015) region = 'chest';
      else region = 'ribcage';
    } else if (bn === 'spine') {
      if (y > spinePos.y + 0.06) region = 'ribcage';
      else if (y > spinePos.y - 0.015) region = 'abdomen';
      else region = 'waist';
    } else if (bn === 'hips') {
      if (z < hipsPos.z - 0.035 && y < hipsPos.y + 0.035) region = 'gluteal';
      else if (Math.abs(x) > 0.115 && y < hipsPos.y + 0.045) region = 'hips';
      else if (y > hipsPos.y + 0.055) region = 'waist';
      else region = 'pelvis';
    } else if (bn.includes('upperleg')) {
      const knee = x >= 0 ? lKneePos : boneWorldPos.get('RightLowerLeg') ?? lKneePos;
      if (z < hipsPos.z - 0.035 && y > hipsPos.y - 0.085) region = 'gluteal';
      else if (Math.abs(x) > 0.115 && y > hipsPos.y - 0.05) region = 'hips';
      else if (y < knee.y + 0.055) region = 'knees';
      else region = 'thighs';
    } else if (bn.includes('lowerleg')) {
      const knee = x >= 0 ? lKneePos : boneWorldPos.get('RightLowerLeg') ?? lKneePos;
      const ankle = x >= 0 ? lAnklePos : boneWorldPos.get('RightFoot') ?? lAnklePos;
      if (y > knee.y - 0.05) region = 'knees';
      else if (y < ankle.y + 0.045) region = 'ankles';
      else region = 'calves';
    } else if (bn.includes('foot') || bn.includes('toes')) {
      const ankle = x >= 0 ? lAnklePos : boneWorldPos.get('RightFoot') ?? lAnklePos;
      if (y > ankle.y - 0.01) region = 'ankles';
      else region = 'feet';
    } else {
      // Fallback spatial classifier for unskinned meshes
      if (y > neckPos.y) region = 'neck';
      else if (y > chestPos.y) region = 'chest';
      else if (y > spinePos.y) region = 'abdomen';
      else if (y > hipsPos.y) region = 'waist';
      else if (y > lKneePos.y + 0.05) region = 'thighs';
      else if (y > lKneePos.y - 0.05) region = 'knees';
      else if (y > lAnklePos.y + 0.04) region = 'calves';
      else region = 'feet';
    }

    regionIds[i] = region;
    const regColor = REGION_COLOR_MAP.get(region) ?? dim;
    if (selectedRegion && region !== selectedRegion) {
      c.copy(regColor).lerp(dim, 0.78);
    } else {
      c.copy(regColor);
      if (selectedRegion === region) c.offsetHSL(0, 0.08, 0.12);
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  return { colors, regionIds };
}
