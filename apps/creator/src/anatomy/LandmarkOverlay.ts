import * as THREE from 'three';
import type { HumanoidBoneName } from '@character-studio/rigging';
import type { DeformedMeshData } from './deformedMesh';
import type { LandmarkItem, ScreenLabel } from './types';

function findSurfaceExtreme(
  body: DeformedMeshData,
  filter: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => boolean,
  score: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => number,
): [number, number, number] | null {
  let bestScore = -Infinity;
  let bestPos: [number, number, number] | null = null;
  const pos = body.positions;
  const norm = body.normals;
  for (let i = 0; i < body.vertexCount; i++) {
    const o = i * 3;
    const x = pos[o]!, y = pos[o + 1]!, z = pos[o + 2]!;
    const nx = norm[o]!, ny = norm[o + 1]!, nz = norm[o + 2]!;
    if (!filter(x, y, z, nx, ny, nz)) continue;
    const s = score(x, y, z, nx, ny, nz);
    if (s > bestScore) {
      bestScore = s;
      bestPos = [x, y, z];
    }
  }
  return bestPos;
}

function getBonePos(boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>>, name: HumanoidBoneName): THREE.Vector3 | null {
  const b = boneMap[name];
  if (!b) return null;
  return b.getWorldPosition(new THREE.Vector3());
}

/**
 * Computes exact skeletal joint landmarks and derived/estimated surface landmarks
 * from the currently deformed body mesh and live skeleton.
 */
export function computeLandmarks(
  body: DeformedMeshData,
  boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>>,
): LandmarkItem[] {
  const items: LandmarkItem[] = [];
  const head = getBonePos(boneMap, 'Head');
  const neck = getBonePos(boneMap, 'Neck');
  const upperChest = getBonePos(boneMap, 'UpperChest');
  const chest = getBonePos(boneMap, 'Chest');
  const spine = getBonePos(boneMap, 'Spine');
  const hips = getBonePos(boneMap, 'Hips');
  const lEye = getBonePos(boneMap, 'LeftEye');
  const rEye = getBonePos(boneMap, 'RightEye');
  const jaw = getBonePos(boneMap, 'Jaw');
  const lClav = getBonePos(boneMap, 'LeftShoulder');
  const rClav = getBonePos(boneMap, 'RightShoulder');
  const lSh = getBonePos(boneMap, 'LeftUpperArm');
  const rSh = getBonePos(boneMap, 'RightUpperArm');
  const lEl = getBonePos(boneMap, 'LeftLowerArm');
  const rEl = getBonePos(boneMap, 'RightLowerArm');
  const lWr = getBonePos(boneMap, 'LeftHand');
  const rWr = getBonePos(boneMap, 'RightHand');
  const lHipJ = getBonePos(boneMap, 'LeftUpperLeg');
  const rHipJ = getBonePos(boneMap, 'RightUpperLeg');
  const lKnee = getBonePos(boneMap, 'LeftLowerLeg');
  const rKnee = getBonePos(boneMap, 'RightLowerLeg');
  const lAnkle = getBonePos(boneMap, 'LeftFoot');
  const rAnkle = getBonePos(boneMap, 'RightFoot');
  const lToes = getBonePos(boneMap, 'LeftToes');
  const rToes = getBonePos(boneMap, 'RightToes');

  const h = Math.max(0.5, body.bounds.max.y - body.bounds.min.y);
  const headY = head?.y ?? body.bounds.max.y * 0.87;
  const eyeY = lEye?.y ?? headY + h * 0.05;
  const jawY = jaw?.y ?? headY + h * 0.01;
  const shY = lSh?.y ?? h * 0.79;
  const hipsY = hips?.y ?? h * 0.54;
  const spineY = spine?.y ?? h * 0.61;
  const chestY = chest?.y ?? h * 0.71;

  // --- HEAD ---
  const crown = findSurfaceExtreme(body, (_x, y) => y > headY, (_x, y) => y);
  if (crown) items.push({ id: 'crown', label: 'Crown', group: 'head', kind: 'surface', position: crown, confidence: 'derived' });

  const forehead = findSurfaceExtreme(
    body,
    (x, y, z) => Math.abs(x) < 0.03 && y > eyeY + 0.02 && y < (crown?.[1] ?? headY + 0.22) - 0.02 && z > (head?.z ?? 0),
    (_x, _y, z) => z,
  );
  if (forehead) items.push({ id: 'forehead_center', label: 'Forehead', group: 'head', kind: 'surface', position: forehead, confidence: 'estimated' });

  if (lEye) items.push({ id: 'left_eye', label: 'Left Eye', group: 'head', kind: 'joint', position: [lEye.x, lEye.y, lEye.z], confidence: 'exact' });
  if (rEye) items.push({ id: 'right_eye', label: 'Right Eye', group: 'head', kind: 'joint', position: [rEye.x, rEye.y, rEye.z], confidence: 'exact' });

  const noseTip = findSurfaceExtreme(
    body,
    (x, y, z) => Math.abs(x) < 0.018 && y > jawY + 0.01 && y < eyeY + 0.005 && z > (head?.z ?? 0),
    (_x, _y, z) => z,
  );
  if (noseTip) items.push({ id: 'nose_tip', label: 'Nose tip', group: 'head', kind: 'surface', position: noseTip, confidence: 'derived' });

  const mouthY = jawY + (eyeY - jawY) * 0.34;
  const mouth = findSurfaceExtreme(
    body,
    (x, y, z) => Math.abs(x) < 0.018 && Math.abs(y - mouthY) < 0.016 && z > (head?.z ?? 0),
    (_x, _y, z) => z,
  );
  if (mouth) items.push({ id: 'mouth_center', label: 'Mouth', group: 'head', kind: 'surface', position: mouth, confidence: 'estimated' });

  const lJaw = findSurfaceExtreme(
    body,
    (x, y, z) => x > 0.02 && y > headY - 0.01 && y < eyeY - 0.02 && z > (head?.z ?? 0) - 0.02,
    (x) => x,
  );
  const rJaw = findSurfaceExtreme(
    body,
    (x, y, z) => x < -0.02 && y > headY - 0.01 && y < eyeY - 0.02 && z > (head?.z ?? 0) - 0.02,
    (x) => -x,
  );
  if (lJaw) items.push({ id: 'jaw_l', label: 'Jaw corner L', group: 'head', kind: 'surface', position: lJaw, confidence: 'estimated' });
  if (rJaw) items.push({ id: 'jaw_r', label: 'Jaw corner R', group: 'head', kind: 'surface', position: rJaw, confidence: 'estimated' });

  const chin = findSurfaceExtreme(
    body,
    (x, y, z) => Math.abs(x) < 0.025 && y > headY - 0.03 && y < eyeY - 0.035 && z > (head?.z ?? 0) + 0.02,
    (_x, y, z) => -y * 0.8 + z * 0.5,
  );
  if (chin) items.push({ id: 'chin', label: 'Chin', group: 'head', kind: 'surface', position: chin, confidence: 'derived' });

  const lEar = findSurfaceExtreme(
    body,
    (x, y, z) => x > 0.04 && y > jawY - 0.01 && y < eyeY + 0.025 && z > (head?.z ?? 0) - 0.05 && z < (head?.z ?? 0) + 0.035,
    (x) => x,
  );
  const rEar = findSurfaceExtreme(
    body,
    (x, y, z) => x < -0.04 && y > jawY - 0.01 && y < eyeY + 0.025 && z > (head?.z ?? 0) - 0.05 && z < (head?.z ?? 0) + 0.035,
    (x) => -x,
  );
  if (lEar) items.push({ id: 'ear_l', label: 'Ear L', group: 'head', kind: 'surface', position: lEar, confidence: 'estimated', note: 'No authored ear bone; derived from lateral head extreme.' });
  if (rEar) items.push({ id: 'ear_r', label: 'Ear R', group: 'head', kind: 'surface', position: rEar, confidence: 'estimated', note: 'No authored ear bone; derived from lateral head extreme.' });

  if (head) items.push({ id: 'skull_base', label: 'Skull base', group: 'head', kind: 'joint', position: [head.x, head.y, head.z], confidence: 'exact' });

  // --- UPPER BODY ---
  if (neck) items.push({ id: 'neck_base', label: 'Neck base', group: 'upperBody', kind: 'joint', position: [neck.x, neck.y, neck.z], confidence: 'exact' });
  if (lClav) items.push({ id: 'clavicle_l', label: 'Clavicle L', group: 'upperBody', kind: 'joint', position: [lClav.x, lClav.y, lClav.z], confidence: 'exact' });
  if (rClav) items.push({ id: 'clavicle_r', label: 'Clavicle R', group: 'upperBody', kind: 'joint', position: [rClav.x, rClav.y, rClav.z], confidence: 'exact' });
  if (lSh) items.push({ id: 'shoulder_joint_l', label: 'Shoulder joint L', group: 'upperBody', kind: 'joint', position: [lSh.x, lSh.y, lSh.z], confidence: 'exact' });
  if (rSh) items.push({ id: 'shoulder_joint_r', label: 'Shoulder joint R', group: 'upperBody', kind: 'joint', position: [rSh.x, rSh.y, rSh.z], confidence: 'exact' });

  const lShSurf = findSurfaceExtreme(
    body,
    (x, y) => x > (lSh?.x ?? 0.1) * 0.8 && Math.abs(y - shY) < 0.045,
    (x) => x,
  );
  const rShSurf = findSurfaceExtreme(
    body,
    (x, y) => x < (rSh?.x ?? -0.1) * 0.8 && Math.abs(y - shY) < 0.045,
    (x) => -x,
  );
  if (lShSurf) items.push({ id: 'shoulder_surf_l', label: 'Shoulder end L', group: 'upperBody', kind: 'surface', position: lShSurf, confidence: 'derived' });
  if (rShSurf) items.push({ id: 'shoulder_surf_r', label: 'Shoulder end R', group: 'upperBody', kind: 'surface', position: rShSurf, confidence: 'derived' });

  const lArmpit = findSurfaceExtreme(
    body,
    (x, y) => lSh ? (x > lSh.x * 0.55 && x < lSh.x * 1.15 && y < shY && y > shY - 0.16) : false,
    (_x, y, _z, _nx, ny) => ny * 0.2 - y * 0.05 + (y < shY - 0.04 ? 0.1 : -1),
  );
  const rArmpit = findSurfaceExtreme(
    body,
    (x, y) => rSh ? (x < rSh.x * 0.55 && x > rSh.x * 1.15 && y < shY && y > shY - 0.16) : false,
    (_x, y, _z, _nx, ny) => ny * 0.2 - y * 0.05 + (y < shY - 0.04 ? 0.1 : -1),
  );
  if (lArmpit) items.push({ id: 'armpit_l', label: 'Armpit apex L', group: 'upperBody', kind: 'surface', position: lArmpit, confidence: 'estimated' });
  if (rArmpit) items.push({ id: 'armpit_r', label: 'Armpit apex R', group: 'upperBody', kind: 'surface', position: rArmpit, confidence: 'estimated' });

  const chestCenterY = upperChest ? (upperChest.y + chestY) * 0.5 : chestY + 0.03;
  const chestSurf = findSurfaceExtreme(
    body,
    (x, y, z) => Math.abs(x) < 0.04 && Math.abs(y - chestCenterY) < 0.04 && z > 0,
    (_x, _y, z) => z,
  );
  if (chestSurf) items.push({ id: 'chest_center', label: 'Chest centre', group: 'upperBody', kind: 'surface', position: chestSurf, confidence: 'derived' });

  const ribBottomY = spineY + (chestY - spineY) * 0.45;
  const ribSurf = findSurfaceExtreme(
    body,
    (x, y, z) => Math.abs(x) < 0.04 && Math.abs(y - ribBottomY) < 0.025 && z > 0,
    (_x, _y, z) => z,
  );
  if (ribSurf) items.push({ id: 'ribcage_bottom', label: 'Ribcage bottom', group: 'upperBody', kind: 'surface', position: ribSurf, confidence: 'estimated' });

  if (lEl) items.push({ id: 'elbow_l', label: 'Elbow L', group: 'upperBody', kind: 'joint', position: [lEl.x, lEl.y, lEl.z], confidence: 'exact' });
  if (rEl) items.push({ id: 'elbow_r', label: 'Elbow R', group: 'upperBody', kind: 'joint', position: [rEl.x, rEl.y, rEl.z], confidence: 'exact' });
  if (lWr) items.push({ id: 'wrist_l', label: 'Wrist L', group: 'upperBody', kind: 'joint', position: [lWr.x, lWr.y, lWr.z], confidence: 'exact' });
  if (rWr) items.push({ id: 'wrist_r', label: 'Wrist R', group: 'upperBody', kind: 'joint', position: [rWr.x, rWr.y, rWr.z], confidence: 'exact' });

  // --- LOWER BODY ---
  const waistY = spineY + (hipsY - spineY) * 0.25;
  const waistSurf = findSurfaceExtreme(
    body,
    (x, y, z) => Math.abs(x) < 0.03 && Math.abs(y - waistY) < 0.02 && z > 0,
    (_x, _y, z) => z,
  );
  if (waistSurf) items.push({ id: 'natural_waist', label: 'Natural waist', group: 'lowerBody', kind: 'surface', position: waistSurf, confidence: 'estimated' });
  if (hips) items.push({ id: 'pelvis_center', label: 'Pelvis centre', group: 'lowerBody', kind: 'joint', position: [hips.x, hips.y, hips.z], confidence: 'exact' });
  if (lHipJ) items.push({ id: 'hip_joint_l', label: 'Hip joint L', group: 'lowerBody', kind: 'joint', position: [lHipJ.x, lHipJ.y, lHipJ.z], confidence: 'exact' });
  if (rHipJ) items.push({ id: 'hip_joint_r', label: 'Hip joint R', group: 'lowerBody', kind: 'joint', position: [rHipJ.x, rHipJ.y, rHipJ.z], confidence: 'exact' });

  const lWideHip = findSurfaceExtreme(
    body,
    (x, y) => x > 0.06 && y > hipsY - 0.12 && y < hipsY + 0.04,
    (x) => x,
  );
  const rWideHip = findSurfaceExtreme(
    body,
    (x, y) => x < -0.06 && y > hipsY - 0.12 && y < hipsY + 0.04,
    (x) => -x,
  );
  if (lWideHip) items.push({ id: 'wide_hip_l', label: 'Widest hip L', group: 'lowerBody', kind: 'surface', position: lWideHip, confidence: 'derived' });
  if (rWideHip) items.push({ id: 'wide_hip_r', label: 'Widest hip R', group: 'lowerBody', kind: 'surface', position: rWideHip, confidence: 'derived' });

  if (lKnee) items.push({ id: 'knee_l', label: 'Knee L', group: 'lowerBody', kind: 'joint', position: [lKnee.x, lKnee.y, lKnee.z], confidence: 'exact' });
  if (rKnee) items.push({ id: 'knee_r', label: 'Knee R', group: 'lowerBody', kind: 'joint', position: [rKnee.x, rKnee.y, rKnee.z], confidence: 'exact' });
  if (lAnkle) items.push({ id: 'ankle_l', label: 'Ankle L', group: 'lowerBody', kind: 'joint', position: [lAnkle.x, lAnkle.y, lAnkle.z], confidence: 'exact' });
  if (rAnkle) items.push({ id: 'ankle_r', label: 'Ankle R', group: 'lowerBody', kind: 'joint', position: [rAnkle.x, rAnkle.y, rAnkle.z], confidence: 'exact' });

  const lHeel = findSurfaceExtreme(
    body,
    (x, y) => x > 0.01 && y < (lAnkle?.y ?? 0.09),
    (_x, _y, z) => -z,
  );
  const rHeel = findSurfaceExtreme(
    body,
    (x, y) => x < -0.01 && y < (rAnkle?.y ?? 0.09),
    (_x, _y, z) => -z,
  );
  if (lHeel) items.push({ id: 'heel_l', label: 'Heel L', group: 'lowerBody', kind: 'surface', position: lHeel, confidence: 'derived' });
  if (rHeel) items.push({ id: 'heel_r', label: 'Heel R', group: 'lowerBody', kind: 'surface', position: rHeel, confidence: 'derived' });

  const lToeEnd = findSurfaceExtreme(
    body,
    (x, y) => x > 0.01 && y < (lAnkle?.y ?? 0.09),
    (_x, _y, z) => z,
  );
  const rToeEnd = findSurfaceExtreme(
    body,
    (x, y) => x < -0.01 && y < (rAnkle?.y ?? 0.09),
    (_x, _y, z) => z,
  );
  if (lToeEnd) items.push({ id: 'toe_l', label: 'Toe tip L', group: 'lowerBody', kind: 'surface', position: lToeEnd, confidence: 'derived' });
  else if (lToes) items.push({ id: 'toe_l', label: 'Toe joint L', group: 'lowerBody', kind: 'joint', position: [lToes.x, lToes.y, lToes.z], confidence: 'exact' });
  if (rToeEnd) items.push({ id: 'toe_r', label: 'Toe tip R', group: 'lowerBody', kind: 'surface', position: rToeEnd, confidence: 'derived' });
  else if (rToes) items.push({ id: 'toe_r', label: 'Toe joint R', group: 'lowerBody', kind: 'joint', position: [rToes.x, rToes.y, rToes.z], confidence: 'exact' });

  return items;
}

/**
 * Renders 3D landmark markers distinguishing skeletal joints (cyan octahedra)
 * from external surface landmarks (amber spheres).
 */
export class LandmarkOverlay {
  readonly group: THREE.Group;
  private readonly jointGeo: THREE.OctahedronGeometry;
  private readonly surfaceGeo: THREE.SphereGeometry;
  private readonly jointMat: THREE.MeshBasicMaterial;
  private readonly surfaceMat: THREE.MeshBasicMaterial;
  private readonly markerGroup: THREE.Group;
  private items: LandmarkItem[] = [];
  private rootInv = new THREE.Matrix4();
  private tmp = new THREE.Vector3();

  constructor(parent: THREE.Group) {
    this.group = new THREE.Group();
    this.group.name = '__AnatomyLandmarksOverlay';
    this.group.userData.__anatomyDebug = true;
    this.group.renderOrder = 50;
    parent.add(this.group);

    this.jointGeo = new THREE.OctahedronGeometry(0.01, 0);
    this.surfaceGeo = new THREE.SphereGeometry(0.0085, 10, 8);
    this.jointMat = new THREE.MeshBasicMaterial({ color: '#45d1f0', depthTest: false, transparent: true, opacity: 0.95 });
    this.surfaceMat = new THREE.MeshBasicMaterial({ color: '#f5b342', depthTest: false, transparent: true, opacity: 0.95 });
    this.markerGroup = new THREE.Group();
    this.group.add(this.markerGroup);
  }

  update(
    items: LandmarkItem[],
    visible: boolean,
    showJoints: boolean,
    showSurface: boolean,
  ): void {
    this.items = items;
    this.group.visible = visible;
    while (this.markerGroup.children.length > 0) {
      this.markerGroup.remove(this.markerGroup.children[0]!);
    }
    if (!visible) return;

    this.group.parent?.updateWorldMatrix(true, false);
    this.rootInv.copy(this.group.parent?.matrixWorld ?? new THREE.Matrix4()).invert();

    for (const item of items) {
      if (item.kind === 'joint' && !showJoints) continue;
      if (item.kind === 'surface' && !showSurface) continue;
      const mesh = new THREE.Mesh(
        item.kind === 'joint' ? this.jointGeo : this.surfaceGeo,
        item.kind === 'joint' ? this.jointMat : this.surfaceMat,
      );
      this.tmp.set(item.position[0], item.position[1], item.position[2]).applyMatrix4(this.rootInv);
      mesh.position.copy(this.tmp);
      mesh.renderOrder = 51;
      mesh.userData.__anatomyDebug = true;
      this.markerGroup.add(mesh);
    }
  }

  projectLabels(
    camera: THREE.Camera,
    width: number,
    height: number,
    showJoints: boolean,
    showSurface: boolean,
  ): ScreenLabel[] {
    const out: ScreenLabel[] = [];
    const proj = new THREE.Vector3();
    for (const item of this.items) {
      if (item.kind === 'joint' && !showJoints) continue;
      if (item.kind === 'surface' && !showSurface) continue;
      proj.set(item.position[0], item.position[1], item.position[2]).project(camera);
      if (proj.z < -1 || proj.z > 1) continue;
      const x = (proj.x * 0.5 + 0.5) * width;
      const y = (-proj.y * 0.5 + 0.5) * height;
      if (x < 0 || x > width || y < 0 || y > height) continue;
      out.push({
        id: `lm:${item.id}`,
        text: item.label,
        subtext: item.kind === 'joint' ? 'joint' : item.confidence,
        x,
        y,
        color: item.kind === 'joint' ? '#58daf7' : '#f7bf59',
        kind: item.kind,
      });
    }
    return out;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.jointGeo.dispose();
    this.surfaceGeo.dispose();
    this.jointMat.dispose();
    this.surfaceMat.dispose();
  }
}
