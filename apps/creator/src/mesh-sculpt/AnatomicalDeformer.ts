import * as THREE from 'three';
import type { HumanoidBoneName } from '@character-studio/rigging';
import type { SculptGeometry } from './SculptGeometry';
import type { AnatomicalControlDef } from './types';

export const ANATOMICAL_CONTROLS: readonly AnatomicalControlDef[] = [
  ...Object.entries({
    pecLeft:'Left pectoral', pecRight:'Right pectoral', sternum:'Sternum groove',
    clavicle:'Clavicle ridge', deltoid:'Deltoid cap', biceps:'Biceps',triceps:'Triceps',
    upperAbs:'Upper abdominals',middleAbs:'Middle abdominals',lowerAbs:'Lower abdominals',
    lineaAlba:'Abdominal midline', oblique:'Obliques',scapula:'Scapula',lat:'Latissimus',
    quadriceps:'Quadriceps',calf:'Calf'
  }).map(([id,label]):AnatomicalControlDef=>({
    id,label,group:['quadriceps','calf'].includes(id)?'pelvisLegs':['biceps','triceps','deltoid'].includes(id)?'arms':
      ['upperAbs','middleAbs','lowerAbs','lineaAlba','oblique'].includes(id)?'torsoWaist':'shouldersTorso',
    classification:'surface',min:-8,max:16,step:0.25,unit:'mm',description:'Local bind-space surface displacement'
  })),
  // Head and Face
  { id: 'headWidth', label: 'Head Width', group: 'headFace', classification: 'surface', min: -25, max: 25, step: 0.5, unit: 'mm', description: 'Bitemporal skull and cranium breadth' },
  { id: 'headDepth', label: 'Head Depth', group: 'headFace', classification: 'surface', min: -25, max: 25, step: 0.5, unit: 'mm', description: 'Anteroposterior cranium depth' },
  { id: 'jawWidth', label: 'Jaw Width', group: 'headFace', classification: 'surface', min: -20, max: 20, step: 0.5, unit: 'mm', description: 'Gonial angle and mandible breadth' },
  { id: 'jawCurvature', label: 'Jaw Curvature', group: 'headFace', classification: 'surface', min: -15, max: 15, step: 0.5, unit: 'mm', description: 'Vertical taper along the lower jawline' },
  { id: 'chinWidth', label: 'Chin Width', group: 'headFace', classification: 'surface', min: -15, max: 15, step: 0.5, unit: 'mm', description: 'Mentalis / chin tip width' },
  { id: 'chinProjection', label: 'Chin Projection', group: 'headFace', classification: 'surface', min: -15, max: 15, step: 0.5, unit: 'mm', description: 'Forward chin protrusion' },
  { id: 'cheekVolume', label: 'Cheek Volume', group: 'headFace', classification: 'surface', min: -15, max: 15, step: 0.5, unit: 'mm', description: 'Zygomatic / malar fullness' },
  { id: 'foreheadCurvature', label: 'Forehead Curvature', group: 'headFace', classification: 'surface', min: -15, max: 15, step: 0.5, unit: 'mm', description: 'Frontal bone contour projection' },
  { id: 'earSize', label: 'Ear Size', group: 'headFace', classification: 'surface', min: -12, max: 12, step: 0.5, unit: 'mm', description: 'Radial ear scaling around ear center' },
  { id: 'earPosition', label: 'Ear Position', group: 'headFace', classification: 'surface', min: -15, max: 15, step: 0.5, unit: 'mm', description: 'Vertical ear placement' },
  { id: 'earRotation', label: 'Ear Rotation', group: 'headFace', classification: 'surface', min: -20, max: 20, step: 1, unit: 'deg', description: 'Ear flare / outward yaw angle' },

  // Neck
  { id: 'neckWidth', label: 'Neck Width', group: 'neck', classification: 'surface', min: -20, max: 20, step: 0.5, unit: 'mm', description: 'Lateral neck breadth' },
  { id: 'neckDepth', label: 'Neck Depth', group: 'neck', classification: 'surface', min: -20, max: 20, step: 0.5, unit: 'mm', description: 'Front-to-back neck depth' },
  { id: 'neckLength', label: 'Neck Length', group: 'neck', classification: 'structural', min: -25, max: 25, step: 0.5, unit: 'mm', description: 'Cervical spine elongation (adapts Neck/Head joints)' },
  { id: 'neckInclination', label: 'Neck Inclination', group: 'neck', classification: 'structural', min: -20, max: 20, step: 0.5, unit: 'mm', description: 'Forward cervical posture offset' },
  { id: 'neckShoulderTransition', label: 'Neck-Shoulder Blend', group: 'neck', classification: 'surface', min: -18, max: 18, step: 0.5, unit: 'mm', description: 'Trapezius transition slope' },

  // Shoulders and Upper Torso
  { id: 'shoulderWidth', label: 'Shoulder Width', group: 'shouldersTorso', classification: 'structural', min: -40, max: 40, step: 0.5, unit: 'mm', description: 'Biacromial span (adapts Shoulder/UpperArm joints)' },
  { id: 'shoulderSlope', label: 'Shoulder Slope', group: 'shouldersTorso', classification: 'structural', min: -25, max: 25, step: 0.5, unit: 'mm', description: 'Acromion vertical slope (adapts UpperArm joints)' },
  { id: 'shoulderDepth', label: 'Shoulder Depth', group: 'shouldersTorso', classification: 'surface', min: -25, max: 25, step: 0.5, unit: 'mm', description: 'Front-to-back shoulder contour' },
  { id: 'clavicleAlignment', label: 'Clavicle Alignment', group: 'shouldersTorso', classification: 'structural', min: -20, max: 20, step: 0.5, unit: 'mm', description: 'Clavicle height & forward sweep' },
  { id: 'deltoidVolume', label: 'Deltoid Volume', group: 'shouldersTorso', classification: 'surface', min: -25, max: 25, step: 0.5, unit: 'mm', description: 'Deltoid cap fullness' },
  { id: 'upperTorsoWidth', label: 'Upper Torso Width', group: 'shouldersTorso', classification: 'surface', min: -35, max: 35, step: 0.5, unit: 'mm', description: 'Upper chest lateral breadth' },
  { id: 'chestDepth', label: 'Chest Depth', group: 'shouldersTorso', classification: 'surface', min: -35, max: 35, step: 0.5, unit: 'mm', description: 'Pectoral / anterior chest projection' },
  { id: 'ribcageWidth', label: 'Ribcage Width', group: 'shouldersTorso', classification: 'surface', min: -30, max: 30, step: 0.5, unit: 'mm', description: 'Lower ribcage lateral span' },
  { id: 'upperBackCurvature', label: 'Upper Back Curvature', group: 'shouldersTorso', classification: 'surface', min: -25, max: 25, step: 0.5, unit: 'mm', description: 'Thoracic posterior curvature' },

  // Arms
  { id: 'upperArmCirc', label: 'Upper Arm Circumference', group: 'arms', classification: 'surface', min: -25, max: 25, step: 0.5, unit: 'mm', description: 'Bicep / tricep radial thickness' },
  { id: 'forearmCirc', label: 'Forearm Circumference', group: 'arms', classification: 'surface', min: -20, max: 20, step: 0.5, unit: 'mm', description: 'Forearm radial thickness' },
  { id: 'elbowPosition', label: 'Elbow Position', group: 'arms', classification: 'structural', min: -25, max: 25, step: 0.5, unit: 'mm', description: 'Upper-to-lower arm joint split (adapts LowerArm)' },
  { id: 'wristCirc', label: 'Wrist Circumference', group: 'arms', classification: 'surface', min: -12, max: 12, step: 0.5, unit: 'mm', description: 'Wrist radial taper' },
  { id: 'armLength', label: 'Arm Length', group: 'arms', classification: 'structural', min: -45, max: 45, step: 0.5, unit: 'mm', description: 'Arm elongation (adapts LowerArm & Hand joints)' },
  { id: 'armpitDepth', label: 'Armpit Depth', group: 'arms', classification: 'surface', min: -18, max: 18, step: 0.5, unit: 'mm', description: 'Axillary apex elevation & depth' },
  { id: 'armpitCurvature', label: 'Armpit Curvature', group: 'arms', classification: 'surface', min: -18, max: 18, step: 0.5, unit: 'mm', description: 'Axillary fold fullness' },
  { id: 'armTorsoTransition', label: 'Arm-Torso Transition', group: 'arms', classification: 'surface', min: -20, max: 20, step: 0.5, unit: 'mm', description: 'Latissimus-to-deltoid transition' },

  // Torso and Waist
  { id: 'torsoLength', label: 'Torso Length', group: 'torsoWaist', classification: 'structural', min: -40, max: 40, step: 0.5, unit: 'mm', description: 'Spine elongation (adapts Spine/Chest/UpperChest)' },
  { id: 'waistWidth', label: 'Waist Width', group: 'torsoWaist', classification: 'surface', min: -35, max: 35, step: 0.5, unit: 'mm', description: 'Natural waist lateral breadth' },
  { id: 'waistDepth', label: 'Waist Depth', group: 'torsoWaist', classification: 'surface', min: -30, max: 30, step: 0.5, unit: 'mm', description: 'Natural waist anteroposterior depth' },
  { id: 'abdominalCurvature', label: 'Abdominal Curvature', group: 'torsoWaist', classification: 'surface', min: -25, max: 25, step: 0.5, unit: 'mm', description: 'Anterior abdominal projection' },
  { id: 'lowerBackCurvature', label: 'Lower Back Curvature', group: 'torsoWaist', classification: 'surface', min: -25, max: 25, step: 0.5, unit: 'mm', description: 'Lumbar lordosis depth' },
  { id: 'sideSilhouette', label: 'Side Silhouette', group: 'torsoWaist', classification: 'surface', min: -25, max: 25, step: 0.5, unit: 'mm', description: 'Lateral torso taper curve' },

  // Pelvis and Legs
  { id: 'pelvisWidth', label: 'Pelvis Width', group: 'pelvisLegs', classification: 'structural', min: -35, max: 35, step: 0.5, unit: 'mm', description: 'Pelvic breadth & hip joint spacing' },
  { id: 'hipWidth', label: 'Hip Width', group: 'pelvisLegs', classification: 'surface', min: -40, max: 40, step: 0.5, unit: 'mm', description: 'Trochanteric lateral hip fullness' },
  { id: 'hipCurvature', label: 'Hip Curvature', group: 'pelvisLegs', classification: 'surface', min: -30, max: 30, step: 0.5, unit: 'mm', description: 'Gluteal / posterior hip contour' },
  { id: 'thighCirc', label: 'Thigh Circumference', group: 'pelvisLegs', classification: 'surface', min: -35, max: 35, step: 0.5, unit: 'mm', description: 'Upper thigh radial fullness' },
  { id: 'kneePosition', label: 'Knee Position', group: 'pelvisLegs', classification: 'structural', min: -30, max: 30, step: 0.5, unit: 'mm', description: 'Knee joint vertical placement' },
  { id: 'calfCirc', label: 'Calf Circumference', group: 'pelvisLegs', classification: 'surface', min: -25, max: 25, step: 0.5, unit: 'mm', description: 'Gastrocnemius radial fullness' },
  { id: 'ankleCirc', label: 'Ankle Circumference', group: 'pelvisLegs', classification: 'surface', min: -15, max: 15, step: 0.5, unit: 'mm', description: 'Ankle radial thickness' },
  { id: 'legLength', label: 'Leg Length', group: 'pelvisLegs', classification: 'structural', min: -50, max: 50, step: 0.5, unit: 'mm', description: 'Leg elongation (adapts LowerLeg/Foot/Hips)' },
  { id: 'footSize', label: 'Foot Size', group: 'pelvisLegs', classification: 'structural', min: -25, max: 25, step: 0.5, unit: 'mm', description: 'Foot volume & length (adapts Foot bone)' },
];

function gaussian(dist: number, sigma: number): number {
  const r = dist / Math.max(1e-4, sigma);
  return Math.exp(-0.5 * r * r);
}

function smoothBand(val: number, min: number, max: number, feather: number): number {
  if (val <= min - feather || val >= max + feather) return 0;
  const lo = THREE.MathUtils.smoothstep(val, min - feather, min + feather);
  const hi = 1 - THREE.MathUtils.smoothstep(val, max - feather, max + feather);
  return lo * hi;
}

function closestPointOnSegment(
  px: number, py: number, pz: number,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
): { cx: number; cy: number; cz: number; t: number; dist: number } {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq)) : 0;
  const cx = ax + abx * t, cy = ay + aby * t, cz = az + abz * t;
  return { cx, cy, cz, t, dist: Math.hypot(px - cx, py - cy, pz - cz) };
}

/**
 * Computes smooth, region-aware bind-space deformation deltas for all 46 anatomical sliders
 * using verified humanoid_v1 bone positions & anatomical spatial weights — never global scaling.
 */
export function computeAnatomicalDeformationDeltas(
  geometry: SculptGeometry,
  boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>>,
  params: Record<string, number>,
  maskWeights?: Float32Array,
): Float32Array {
  const out = new Float32Array(geometry.vertexCount * 3);
  const activeEntries = Object.entries(params).filter(([, v]) => Math.abs(v) > 1e-4);
  if (activeEntries.length === 0) return out;

  const mesh = geometry.mesh;
  const skinned = mesh as THREE.SkinnedMesh;
  const bones = skinned.skeleton?.bones ?? [];
  const inverseBind = skinned.bindMatrix?.clone().invert();
  const invScale = 1 / Math.max(0.1, geometry.getCharacterScale());

  const bpBind = (name: HumanoidBoneName, fallback: [number, number, number]): THREE.Vector3 => {
    const b = boneMap[name];
    // Geometry deltas are in mesh bind space. Preview transforms must not
    // enter the authored layer, even while the user inspects a raised arm.
    const inverse = b && skinned.skeleton?.boneInverses[bones.indexOf(b)];
    if (!inverse || !inverseBind) return new THREE.Vector3(...fallback);
    return new THREE.Vector3().setFromMatrixPosition(inverse.clone().invert()).applyMatrix4(inverseBind);
  };

  const pos = geometry.originalBindPositions;
  const norm = geometry.originalBindNormals;
  const head = bpBind('Head', [0, 1.38, 0]);
  const neck = bpBind('Neck', [0, 1.30, 0]);
  const upperChest = bpBind('UpperChest', [0, 1.21, 0]);
  const chest = bpBind('Chest', [0, 1.11, 0]);
  const spine = bpBind('Spine', [0, 0.96, 0]);
  const hips = bpBind('Hips', [0, 0.85, 0]);
  const lEye = bpBind('LeftEye', [0.03, 1.44, 0.08]);
  const jaw = bpBind('Jaw', [0, 1.39, 0.03]);
  const lSh = bpBind('LeftUpperArm', [0.16, 1.24, 0]);
  const rSh = bpBind('RightUpperArm', [-0.16, 1.24, 0]);
  const lEl = bpBind('LeftLowerArm', [0.33, 1.04, 0]);
  const rEl = bpBind('RightLowerArm', [-0.33, 1.04, 0]);
  const lWr = bpBind('LeftHand', [0.49, 0.84, 0]);
  const rWr = bpBind('RightHand', [-0.49, 0.84, 0]);
  const lHip = bpBind('LeftUpperLeg', [0.085, 0.81, 0]);
  const rHip = bpBind('RightUpperLeg', [-0.085, 0.81, 0]);
  const lKnee = bpBind('LeftLowerLeg', [0.085, 0.44, 0]);
  const rKnee = bpBind('RightLowerLeg', [-0.085, 0.44, 0]);
  const lAnk = bpBind('LeftFoot', [0.085, 0.08, 0]);
  const rAnk = bpBind('RightFoot', [-0.085, 0.08, 0]);

  const si = geometry.editableGeometry.getAttribute('skinIndex');
  const sw = geometry.editableGeometry.getAttribute('skinWeight');


  const getDominantBone = (vi: number): string => {
    if (!si || !sw || bones.length === 0) return '';
    let bestW = -1, bestIdx = 0;
    const ws = [sw.getX(vi), sw.getY(vi), sw.getZ(vi), sw.getW(vi)];
    const is = [si.getX(vi), si.getY(vi), si.getZ(vi), si.getW(vi)];
    for (let k = 0; k < 4; k++) {
      if (ws[k]! > bestW) { bestW = ws[k]!; bestIdx = Math.round(is[k]!); }
    }
    return (bones[bestIdx]?.name ?? '').toLowerCase();
  };

  // Convert mm parameter to bind-space meters
  const mm = (key: string) => ((params[key] ?? 0) / 1000) * invScale;
  const deg = (key: string) => THREE.MathUtils.degToRad(params[key] ?? 0);

  for (let lid = 0; lid < geometry.logicalCount; lid++) {
    const r0 = geometry.logicalToRaw[lid]![0]!;
    const x = pos[r0 * 3]!;
    const y = pos[r0 * 3 + 1]!;
    const z = pos[r0 * 3 + 2]!;
    const nx = norm[r0 * 3]!;
    const ny = norm[r0 * 3 + 1]!;
    const nz = norm[r0 * 3 + 2]!;
    const domBone = getDominantBone(r0);
    const isArmBone = domBone.includes('arm') || domBone.includes('hand') || domBone.includes('thumb') || domBone.includes('index') || domBone.includes('middle') || domBone.includes('ring') || domBone.includes('little');
    const isLegBone = domBone.includes('leg') || domBone.includes('foot') || domBone.includes('toe');
    const isHeadBone = domBone === 'head' || domBone === 'jaw' || domBone.includes('eye') || y > head.y + 0.015;
    const signX = x >= 0 ? 1 : -1;

    let dx = 0, dy = 0, dz = 0;

    // --- HEAD & FACE ---
    if (isHeadBone) {
      const headBand = smoothBand(y, head.y - 0.02, head.y + 0.25, 0.03);
      if (mm('headWidth') !== 0) dx += signX * mm('headWidth') * 0.5 * headBand * Math.min(1, Math.abs(x) / 0.06);
      if (mm('headDepth') !== 0) dz += (z - head.z) >= 0 ? mm('headDepth') * 0.5 * headBand : -mm('headDepth') * 0.5 * headBand;

      const jawW = smoothBand(y, head.y - 0.015, jaw.y + 0.03, 0.025) * smoothBand(z, head.z - 0.02, head.z + 0.14, 0.03);
      if (mm('jawWidth') !== 0) dx += signX * mm('jawWidth') * 0.5 * jawW * smoothBand(Math.abs(x), 0.02, 0.08, 0.02);
      if (mm('jawCurvature') !== 0) dy += mm('jawCurvature') * 0.5 * jawW * smoothBand(Math.abs(x), 0.015, 0.07, 0.02);

      const chinW = gaussian(Math.hypot(x, y - (jaw.y - 0.015), z - (head.z + 0.075)), 0.035);
      if (mm('chinWidth') !== 0) dx += signX * mm('chinWidth') * 0.5 * chinW * Math.min(1, Math.abs(x) / 0.025);
      if (mm('chinProjection') !== 0) dz += mm('chinProjection') * chinW;

      const cheekW = gaussian(Math.hypot(Math.abs(x) - 0.045, y - (lEye.y - 0.025), z - (head.z + 0.055)), 0.032);
      if (mm('cheekVolume') !== 0) {
        dx += nx * mm('cheekVolume') * cheekW;
        dz += nz * mm('cheekVolume') * cheekW;
      }

      const foreW = gaussian(Math.hypot(x, y - (lEye.y + 0.055), z - (head.z + 0.055)), 0.055) * (z > head.z ? 1 : 0);
      if (mm('foreheadCurvature') !== 0) dz += mm('foreheadCurvature') * foreW;

      // Ears (lateral head extremes around eye/jaw band)
      const earCenter = [signX * 0.068, lEye.y - 0.015, head.z - 0.01];
      const earDist = Math.hypot(x - earCenter[0]!, y - earCenter[1]!, z - earCenter[2]!);
      const earW = gaussian(earDist, 0.026) * (Math.abs(x) > 0.055 ? 1 : 0);
      if (earW > 0.02) {
        if (mm('earSize') !== 0) {
          const s = mm('earSize') / 0.025;
          dx += (x - earCenter[0]!) * s * earW;
          dy += (y - earCenter[1]!) * s * earW;
          dz += (z - earCenter[2]!) * s * earW;
        }
        if (mm('earPosition') !== 0) dy += mm('earPosition') * earW;
        if (deg('earRotation') !== 0) {
          const ang = deg('earRotation') * signX;
          const rx = x - earCenter[0]!;
          const rz = z - earCenter[2]!;
          dx += (rx * Math.cos(ang) - rz * Math.sin(ang) - rx) * earW;
          dz += (rx * Math.sin(ang) + rz * Math.cos(ang) - rz) * earW;
        }
      }
    }

    // --- NECK ---
    const neckBand = smoothBand(y, neck.y - 0.02, head.y + 0.025, 0.025) * (Math.abs(x) < 0.085 && !isArmBone ? 1 : 0);
    if (neckBand > 0.005) {
      if (mm('neckWidth') !== 0) dx += signX * mm('neckWidth') * 0.5 * neckBand * Math.min(1, Math.abs(x) / 0.04);
      if (mm('neckDepth') !== 0) dz += Math.sign(z - neck.z) * mm('neckDepth') * 0.5 * neckBand;
    }
    if (mm('neckLength') !== 0) {
      const liftW = THREE.MathUtils.smoothstep(y, neck.y - 0.01, head.y + 0.02);
      dy += mm('neckLength') * liftW;
    }
    if (mm('neckInclination') !== 0) {
      const incW = THREE.MathUtils.smoothstep(y, neck.y - 0.02, head.y + 0.03);
      dz += mm('neckInclination') * incW;
    }
    if (mm('neckShoulderTransition') !== 0) {
      const trapW = smoothBand(y, upperChest.y + 0.02, neck.y + 0.03, 0.03) * smoothBand(Math.abs(x), 0.035, 0.14, 0.03) * (!isArmBone ? 1 : 0);
      dy += mm('neckShoulderTransition') * trapW;
    }

    // --- SHOULDERS & UPPER TORSO ---
    if (mm('shoulderWidth') !== 0) {
      const latW = smoothBand(Math.abs(x), 0.06, 0.7, 0.04) * smoothBand(y, chest.y - 0.06, neck.y + 0.02, 0.06);
      const armCarry = isArmBone ? 1 : latW;
      dx += signX * mm('shoulderWidth') * 0.5 * armCarry;
    }
    if (mm('shoulderSlope') !== 0) {
      const slopeW = smoothBand(Math.abs(x), 0.06, 0.7, 0.04) * smoothBand(y, chest.y - 0.05, neck.y + 0.01, 0.05);
      const armCarry = isArmBone ? 1 : slopeW;
      dy -= mm('shoulderSlope') * 0.5 * armCarry * Math.min(1, Math.abs(x) / Math.max(0.08, Math.abs(lSh.x)));
    }
    if (mm('shoulderDepth') !== 0) {
      const shD = (gaussian(Math.hypot(x - lSh.x, y - lSh.y, z - lSh.z), 0.09) + gaussian(Math.hypot(x - rSh.x, y - rSh.y, z - rSh.z), 0.09));
      dz += Math.sign(z - lSh.z) * mm('shoulderDepth') * 0.5 * shD;
    }
    if (mm('clavicleAlignment') !== 0) {
      const clavW = smoothBand(y, upperChest.y, neck.y, 0.03) * smoothBand(Math.abs(x), 0.02, 0.16, 0.03) * (z > 0 ? 1 : 0.3);
      dy += mm('clavicleAlignment') * 0.5 * clavW;
      dz += mm('clavicleAlignment') * 0.35 * clavW;
    }
    if (mm('deltoidVolume') !== 0) {
      const delW = Math.max(
        gaussian(Math.hypot(x - lSh.x, y - lSh.y, z - lSh.z), 0.075),
        gaussian(Math.hypot(x - rSh.x, y - rSh.y, z - rSh.z), 0.075),
      );
      dx += nx * mm('deltoidVolume') * delW;
      dy += ny * mm('deltoidVolume') * delW;
      dz += nz * mm('deltoidVolume') * delW;
    }
    if (!isArmBone && !isLegBone) {
      const uTorsoW = smoothBand(y, chest.y - 0.02, upperChest.y + 0.05, 0.04) * smoothBand(Math.abs(x), 0.02, 0.18, 0.03);
      if (mm('upperTorsoWidth') !== 0) dx += signX * mm('upperTorsoWidth') * 0.5 * uTorsoW;
      if (mm('chestDepth') !== 0) {
        const frontW = smoothBand(y, chest.y - 0.04, upperChest.y + 0.04, 0.04) * (z > 0 ? 1 : 0.25);
        dz += Math.sign(z) * mm('chestDepth') * 0.5 * frontW;
      }
      if (mm('ribcageWidth') !== 0) {
        const ribW = smoothBand(y, spine.y + 0.02, chest.y + 0.02, 0.04);
        dx += signX * mm('ribcageWidth') * 0.5 * ribW * Math.min(1, Math.abs(x) / 0.1);
      }
      if (mm('upperBackCurvature') !== 0 && z < 0) {
        const backW = smoothBand(y, chest.y - 0.02, neck.y - 0.01, 0.04);
        dz -= mm('upperBackCurvature') * backW;
      }
    }

    // --- ARMS ---
    if (isArmBone) {
      const sh = x >= 0 ? lSh : rSh;
      const el = x >= 0 ? lEl : rEl;
      const wr = x >= 0 ? lWr : rWr;
      const uSeg = closestPointOnSegment(x, y, z, sh.x, sh.y, sh.z, el.x, el.y, el.z);
      const fSeg = closestPointOnSegment(x, y, z, el.x, el.y, el.z, wr.x, wr.y, wr.z);

      if (mm('upperArmCirc') !== 0 && uSeg.dist < 0.09 && uSeg.t > 0.12 && uSeg.t < 0.92) {
        const w = Math.sin(uSeg.t * Math.PI);
        const rx = x - uSeg.cx, ry = y - uSeg.cy, rz = z - uSeg.cz;
        const rLen = Math.hypot(rx, ry, rz) || 1;
        const amt = (mm('upperArmCirc') / (2 * Math.PI)) * w;
        dx += (rx / rLen) * amt;
        dy += (ry / rLen) * amt;
        dz += (rz / rLen) * amt;
      }
      if (mm('forearmCirc') !== 0 && fSeg.dist < 0.08 && fSeg.t > 0.08 && fSeg.t < 0.9) {
        const w = Math.sin(fSeg.t * Math.PI);
        const rx = x - fSeg.cx, ry = y - fSeg.cy, rz = z - fSeg.cz;
        const rLen = Math.hypot(rx, ry, rz) || 1;
        const amt = (mm('forearmCirc') / (2 * Math.PI)) * w;
        dx += (rx / rLen) * amt;
        dy += (ry / rLen) * amt;
        dz += (rz / rLen) * amt;
      }
      if (mm('wristCirc') !== 0) {
        const wrW = gaussian(Math.hypot(x - wr.x, y - wr.y, z - wr.z), 0.04);
        const rx = x - wr.x, ry = y - wr.y, rz = z - wr.z;
        const rLen = Math.hypot(rx, ry, rz) || 1;
        const amt = (mm('wristCirc') / (2 * Math.PI)) * wrW;
        dx += (rx / rLen) * amt;
        dy += (ry / rLen) * amt;
        dz += (rz / rLen) * amt;
      }
      if (mm('armLength') !== 0) {
        const armDir = wr.clone().sub(sh).normalize();
        const totalArm = sh.distanceTo(el) + el.distanceTo(wr);
        const along = Math.max(0, new THREE.Vector3(x - sh.x, y - sh.y, z - sh.z).dot(armDir)) / Math.max(0.1, totalArm);
        const shift = mm('armLength') * Math.min(1.15, along);
        dx += armDir.x * shift;
        dy += armDir.y * shift;
        dz += armDir.z * shift;
      }
      if (mm('elbowPosition') !== 0) {
        const armDir = wr.clone().sub(sh).normalize();
        const elW = gaussian(Math.hypot(x - el.x, y - el.y, z - el.z), 0.08);
        dx += armDir.x * mm('elbowPosition') * elW;
        dy += armDir.y * mm('elbowPosition') * elW;
        dz += armDir.z * mm('elbowPosition') * elW;
      }
    }

    // Armpit & Arm-Torso Transition
    const pitL = gaussian(Math.hypot(x - lSh.x * 0.85, y - (lSh.y - 0.06), z - lSh.z), 0.06);
    const pitR = gaussian(Math.hypot(x - rSh.x * 0.85, y - (rSh.y - 0.06), z - rSh.z), 0.06);
    const pitW = Math.max(pitL, pitR);
    if (pitW > 0.02) {
      if (mm('armpitDepth') !== 0) dy += mm('armpitDepth') * pitW;
      if (mm('armpitCurvature') !== 0) {
        dx += nx * mm('armpitCurvature') * pitW;
        dz += nz * mm('armpitCurvature') * pitW;
      }
      if (mm('armTorsoTransition') !== 0) {
        dx += signX * mm('armTorsoTransition') * 0.5 * pitW;
      }
    }

    // --- TORSO & WAIST ---
    if (!isArmBone && !isLegBone && !isHeadBone) {
      if (mm('torsoLength') !== 0) {
        const tW = THREE.MathUtils.smoothstep(y, hips.y, upperChest.y + 0.04);
        dy += mm('torsoLength') * tW;
      }
      const waistW = smoothBand(y, hips.y + 0.03, chest.y - 0.02, 0.045);
      if (waistW > 0.01) {
        if (mm('waistWidth') !== 0) dx += signX * mm('waistWidth') * 0.5 * waistW * Math.min(1, Math.abs(x) / 0.09);
        if (mm('waistDepth') !== 0) dz += Math.sign(z) * mm('waistDepth') * 0.5 * waistW;
        if (mm('abdominalCurvature') !== 0 && z > 0) dz += mm('abdominalCurvature') * waistW;
        if (mm('lowerBackCurvature') !== 0 && z < 0) dz -= mm('lowerBackCurvature') * waistW;
        if (mm('sideSilhouette') !== 0) dx += signX * mm('sideSilhouette') * 0.5 * waistW * Math.min(1, Math.abs(x) / 0.1);
      }
    }
    if ((isArmBone || isHeadBone) && mm('torsoLength') !== 0) {
      dy += mm('torsoLength');
    }

    // --- PELVIS & LEGS ---
    if (!isArmBone && !isHeadBone) {
      const hipBand = smoothBand(y, hips.y - 0.12, hips.y + 0.05, 0.045);
      if (hipBand > 0.01) {
        if (mm('pelvisWidth') !== 0) dx += signX * mm('pelvisWidth') * 0.5 * hipBand * Math.min(1, Math.abs(x) / 0.08);
        if (mm('hipWidth') !== 0) dx += signX * mm('hipWidth') * 0.5 * hipBand * Math.min(1, Math.abs(x) / 0.1);
        if (mm('hipCurvature') !== 0 && z < 0) dz -= mm('hipCurvature') * hipBand;
      }
    }

    if (isLegBone) {
      const hipJ = x >= 0 ? lHip : rHip;
      const kneeJ = x >= 0 ? lKnee : rKnee;
      const ankJ = x >= 0 ? lAnk : rAnk;
      const thighSeg = closestPointOnSegment(x, y, z, hipJ.x, hipJ.y, hipJ.z, kneeJ.x, kneeJ.y, kneeJ.z);
      const calfSeg = closestPointOnSegment(x, y, z, kneeJ.x, kneeJ.y, kneeJ.z, ankJ.x, ankJ.y, ankJ.z);

      if (mm('thighCirc') !== 0 && thighSeg.dist < 0.14 && thighSeg.t > 0.08 && thighSeg.t < 0.92) {
        const w = Math.sin(thighSeg.t * Math.PI);
        const rx = x - thighSeg.cx, rz = z - thighSeg.cz;
        const rLen = Math.hypot(rx, rz) || 1;
        const amt = (mm('thighCirc') / (2 * Math.PI)) * w;
        dx += (rx / rLen) * amt;
        dz += (rz / rLen) * amt;
      }
      if (mm('calfCirc') !== 0 && calfSeg.dist < 0.11 && calfSeg.t > 0.08 && calfSeg.t < 0.9) {
        const w = Math.sin(calfSeg.t * Math.PI);
        const rx = x - calfSeg.cx, rz = z - calfSeg.cz;
        const rLen = Math.hypot(rx, rz) || 1;
        const amt = (mm('calfCirc') / (2 * Math.PI)) * w;
        dx += (rx / rLen) * amt;
        dz += (rz / rLen) * amt;
      }
      if (mm('ankleCirc') !== 0) {
        const ankW = gaussian(Math.hypot(x - ankJ.x, y - ankJ.y, z - ankJ.z), 0.055);
        const rx = x - ankJ.x, rz = z - ankJ.z;
        const rLen = Math.hypot(rx, rz) || 1;
        const amt = (mm('ankleCirc') / (2 * Math.PI)) * ankW;
        dx += (rx / rLen) * amt;
        dz += (rz / rLen) * amt;
      }
      if (mm('kneePosition') !== 0) {
        const knW = gaussian(Math.hypot(x - kneeJ.x, y - kneeJ.y, z - kneeJ.z), 0.09);
        dy += mm('kneePosition') * knW;
      }
      if (mm('footSize') !== 0 && y < ankJ.y + 0.03) {
        const fW = THREE.MathUtils.smoothstep(ankJ.y + 0.03 - y, 0, 0.06);
        const s = mm('footSize') / 0.12;
        dx += (x - ankJ.x) * s * fW;
        dz += (z - ankJ.z) * s * fW;
      }
    }

    if (mm('legLength') !== 0) {
      // Lift everything above ankles smoothly as leg elongates (feet stay grounded at Y=0)
      const legLift = THREE.MathUtils.smoothstep(y, lAnk.y, lHip.y);
      dy += mm('legLength') * legLift;
    }

    // Compact ellipses in joint-relative coordinates. Displace along the
    // evaluated bind normal to carry volumes round the sides of the torso.
    const bump=(u:number,v:number)=>Math.max(0,1-u*u-v*v)**3;
    const front=THREE.MathUtils.smoothstep(nz,0.08,0.78);
    const rear=THREE.MathUtils.smoothstep(-nz,0.08,0.78);
    let volume=0;
    if(!isArmBone&&!isHeadBone&&!isLegBone){
      const w=Math.max(.05,Math.abs(lSh.x-rSh.x)*.5);
      const u=Math.abs(x)/w, t=(y-hips.y)/Math.max(.1,(lSh.y+rSh.y)*.5-hips.y);
      volume+=front*(
        mm(x>0?'pecLeft':'pecRight')*bump((u-.48)/.53,(t-.77+.035*u)/.226)
        -mm('sternum')*bump(u/.119,(t-.77)/.26)
        +mm('clavicle')*bump((u-.46)/.59,(t-.88-.105*u)/.073)
        -mm('lineaAlba')*bump(u/.071,(t-.38)/.33)
        +mm('oblique')*bump((u-.57)/.25,(t-.4)/.34)
        +bump((u-.194)/.223,0)*(mm('upperAbs')*bump(0,(t-.566)/.12)+
        mm('middleAbs')*bump(0,(t-.427)/.114)+mm('lowerAbs')*bump(0,(t-.283)/.135)));
      volume+=rear*(mm('scapula')*bump((u-.52)/.38,(t-.81)/.19)+mm('lat')*bump((u-.64)/.38,(t-.58)/.34));
    }
    if(domBone.includes('upperarm')||domBone.includes('shoulder')){
      const a=x>0?lSh:rSh,b=x>0?lEl:rEl;
      const t=((x-a.x)*(b.x-a.x)+(y-a.y)*(b.y-a.y)+(z-a.z)*(b.z-a.z))/Math.max(.001,a.distanceToSquared(b));
      const lateral=THREE.MathUtils.smoothstep(signX*(x-a.x),-.015,.032);
      volume+=lateral*mm('deltoid')*bump((t-.09)/.32,0)+mm('biceps')*front*bump((t-.54)/.43,0)+mm('triceps')*rear*bump((t-.46)/.46,0);
    }
    if(domBone.includes('upperleg'))volume+=mm('quadriceps')*front*bump((y-lKnee.y)/(lHip.y-lKnee.y)-.53,0)**5;
    if(domBone.includes('lowerleg'))volume+=mm('calf')*rear*bump(((y-lAnk.y)/(lKnee.y-lAnk.y)-.66)/.47,0);
    dx+=nx*volume;dy+=ny*volume;dz+=nz*volume;

    // Apply per-vertex mask
    for (const r of geometry.logicalToRaw[lid]!) {
      const allow = maskWeights ? 1 - (maskWeights[r] ?? 0) : 1;
      out[r * 3] = dx * allow;
      out[r * 3 + 1] = dy * allow;
      out[r * 3 + 2] = dz * allow;
    }
  }

  return out;
}
