import * as THREE from 'three';
import { HUMANOID_V1_BONES } from '@character-studio/rigging';
import type { BoneInfo, ScreenLabel } from './types';

const HUMANOID_SET = new Set<string>(HUMANOID_V1_BONES);

/**
 * Interactive 3D skeleton overlay showing bone connections, joint markers,
 * local XYZ axes, optional bind-pose ghost skeleton, and screen-projected labels.
 */
export class SkeletonOverlay {
  readonly group: THREE.Group;
  private readonly boneLineGeom: THREE.BufferGeometry;
  private readonly boneLineMat: THREE.LineBasicMaterial;
  private readonly boneLines: THREE.LineSegments;
  private readonly ghostGeom: THREE.BufferGeometry;
  private readonly ghostMat: THREE.LineBasicMaterial;
  private readonly ghostLines: THREE.LineSegments;
  private readonly axesGeom: THREE.BufferGeometry;
  private readonly axesMat: THREE.LineBasicMaterial;
  private readonly axesLines: THREE.LineSegments;
  private readonly jointGroup: THREE.Group;
  private readonly jointGeo: THREE.SphereGeometry;
  private readonly jointMats: {
    normal: THREE.MeshBasicMaterial;
    core: THREE.MeshBasicMaterial;
    selected: THREE.MeshBasicMaterial;
  };
  private readonly jointMeshes: Array<{ bone: THREE.Bone; mesh: THREE.Mesh }> = [];
  private bones: THREE.Bone[] = [];
  private bonePairs: Array<[THREE.Bone, THREE.Bone]> = [];
  private restWorldPositions = new Map<string, THREE.Vector3>();
  private tmpA = new THREE.Vector3();
  private tmpB = new THREE.Vector3();
  private tmpQ = new THREE.Quaternion();
  private tmpE = new THREE.Euler();
  private tmpX = new THREE.Vector3();
  private tmpY = new THREE.Vector3();
  private tmpZ = new THREE.Vector3();
  private rootInv = new THREE.Matrix4();
  private rootObj: THREE.Object3D;

  constructor(parent: THREE.Group, rootObj: THREE.Object3D, bones: THREE.Bone[]) {
    this.rootObj = rootObj;
    this.group = new THREE.Group();
    this.group.name = '__AnatomySkeletonOverlay';
    this.group.userData.__anatomyDebug = true;
    this.group.renderOrder = 40;
    parent.add(this.group);

    this.boneLineGeom = new THREE.BufferGeometry();
    this.boneLineMat = new THREE.LineBasicMaterial({
      color: '#b5a2f4',
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    });
    this.boneLines = new THREE.LineSegments(this.boneLineGeom, this.boneLineMat);
    this.boneLines.renderOrder = 41;
    this.boneLines.frustumCulled = false;
    this.group.add(this.boneLines);

    this.ghostGeom = new THREE.BufferGeometry();
    this.ghostMat = new THREE.LineBasicMaterial({
      color: '#5a6275',
      transparent: true,
      opacity: 0.55,
      depthTest: false,
    });
    this.ghostLines = new THREE.LineSegments(this.ghostGeom, this.ghostMat);
    this.ghostLines.renderOrder = 39;
    this.ghostLines.frustumCulled = false;
    this.group.add(this.ghostLines);

    this.axesGeom = new THREE.BufferGeometry();
    this.axesMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    this.axesLines = new THREE.LineSegments(this.axesGeom, this.axesMat);
    this.axesLines.renderOrder = 43;
    this.axesLines.frustumCulled = false;
    this.group.add(this.axesLines);

    this.jointGroup = new THREE.Group();
    this.group.add(this.jointGroup);
    this.jointGeo = new THREE.SphereGeometry(0.011, 10, 8);
    this.jointMats = {
      normal: new THREE.MeshBasicMaterial({ color: '#78b4e6', depthTest: false, transparent: true, opacity: 0.9 }),
      core: new THREE.MeshBasicMaterial({ color: '#d4b8ff', depthTest: false, transparent: true, opacity: 0.95 }),
      selected: new THREE.MeshBasicMaterial({ color: '#ffbd59', depthTest: false, transparent: true, opacity: 1.0 }),
    };

    this.setBones(rootObj, bones);
  }

  captureBindPoseFromSkeletons(): void {
    this.restWorldPositions.clear();
    const seen = new Set<string>();
    const inv = new THREE.Matrix4();
    this.rootObj.updateWorldMatrix(true, true);
    this.rootObj.traverse((obj) => {
      const sk = obj as THREE.SkinnedMesh;
      if (!sk.isSkinnedMesh || !sk.skeleton) return;
      for (let i = 0; i < sk.skeleton.bones.length; i++) {
        const bone = sk.skeleton.bones[i]!;
        const ibm = sk.skeleton.boneInverses[i];
        if (!ibm || seen.has(bone.name)) continue;
        seen.add(bone.name);
        inv.copy(ibm).invert().premultiply(sk.bindMatrix).premultiply(sk.matrixWorld);
        this.restWorldPositions.set(bone.name, new THREE.Vector3().setFromMatrixPosition(inv));
      }
    });
  }

  setBones(rootObj: THREE.Object3D, bones: THREE.Bone[]): void {
    this.rootObj = rootObj;
    this.bones = bones;
    this.bonePairs = [];
    const boneSet = new Set(bones);

    for (const jm of this.jointMeshes) {
      this.jointGroup.remove(jm.mesh);
    }
    this.jointMeshes.length = 0;

    for (const bone of bones) {
      if (bone.parent && (bone.parent as THREE.Bone).isBone && boneSet.has(bone.parent as THREE.Bone)) {
        this.bonePairs.push([bone.parent as THREE.Bone, bone]);
      }
      const isCore = HUMANOID_SET.has(bone.name);
      const m = new THREE.Mesh(this.jointGeo, isCore ? this.jointMats.core : this.jointMats.normal);
      m.scale.setScalar(isCore ? 1.0 : 0.6);
      m.userData.__anatomyDebug = true;
      m.userData.__boneName = bone.name;
      m.renderOrder = 42;
      this.jointGroup.add(m);
      this.jointMeshes.push({ bone, mesh: m });
    }

    const pairVerts = new Float32Array(this.bonePairs.length * 6);
    this.boneLineGeom.setAttribute('position', new THREE.BufferAttribute(pairVerts, 3));
    this.ghostGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.bonePairs.length * 6), 3));

    const axesVerts = new Float32Array(bones.length * 6 * 3);
    const axesCols = new Float32Array(bones.length * 6 * 3);
    for (let i = 0; i < bones.length; i++) {
      const base = i * 18;
      // X red
      axesCols[base] = 1; axesCols[base + 1] = 0.28; axesCols[base + 2] = 0.28;
      axesCols[base + 3] = 1; axesCols[base + 4] = 0.28; axesCols[base + 5] = 0.28;
      // Y green
      axesCols[base + 6] = 0.3; axesCols[base + 7] = 0.95; axesCols[base + 8] = 0.4;
      axesCols[base + 9] = 0.3; axesCols[base + 10] = 0.95; axesCols[base + 11] = 0.4;
      // Z blue
      axesCols[base + 12] = 0.32; axesCols[base + 13] = 0.62; axesCols[base + 14] = 1;
      axesCols[base + 15] = 0.32; axesCols[base + 16] = 0.62; axesCols[base + 17] = 1;
    }
    this.axesGeom.setAttribute('position', new THREE.BufferAttribute(axesVerts, 3));
    this.axesGeom.setAttribute('color', new THREE.BufferAttribute(axesCols, 3));
    this.captureBindPoseFromSkeletons();
  }

  getPickableMeshes(): THREE.Mesh[] {
    return this.jointMeshes.map((j) => j.mesh);
  }

  update(params: {
    visible: boolean;
    opacity: number;
    showAxes: boolean;
    showBindPoseGhost: boolean;
    depthTest: boolean;
    selectedBoneName: string | null;
  }): void {
    this.group.visible = params.visible;
    if (!params.visible) return;

    this.group.parent?.updateWorldMatrix(true, false);
    this.rootInv.copy(this.group.parent?.matrixWorld ?? new THREE.Matrix4()).invert();

    this.boneLineMat.depthTest = params.depthTest;
    this.boneLineMat.opacity = params.opacity;
    this.axesMat.depthTest = params.depthTest;
    this.jointMats.normal.depthTest = params.depthTest;
    this.jointMats.normal.opacity = params.opacity * 0.9;
    this.jointMats.core.depthTest = params.depthTest;
    this.jointMats.core.opacity = params.opacity;
    this.jointMats.selected.depthTest = false;

    const linePos = this.boneLineGeom.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.bonePairs.length; i++) {
      const [parent, child] = this.bonePairs[i]!;
      parent.getWorldPosition(this.tmpA).applyMatrix4(this.rootInv);
      child.getWorldPosition(this.tmpB).applyMatrix4(this.rootInv);
      linePos.setXYZ(i * 2, this.tmpA.x, this.tmpA.y, this.tmpA.z);
      linePos.setXYZ(i * 2 + 1, this.tmpB.x, this.tmpB.y, this.tmpB.z);
    }
    linePos.needsUpdate = true;

    this.ghostLines.visible = params.showBindPoseGhost;
    if (params.showBindPoseGhost) {
      const gPos = this.ghostGeom.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < this.bonePairs.length; i++) {
        const [parent, child] = this.bonePairs[i]!;
        const pa = this.restWorldPositions.get(parent.name);
        const pb = this.restWorldPositions.get(child.name);
        if (pa && pb) {
          this.tmpA.copy(pa).applyMatrix4(this.rootInv);
          this.tmpB.copy(pb).applyMatrix4(this.rootInv);
          gPos.setXYZ(i * 2, this.tmpA.x, this.tmpA.y, this.tmpA.z);
          gPos.setXYZ(i * 2 + 1, this.tmpB.x, this.tmpB.y, this.tmpB.z);
        } else {
          gPos.setXYZ(i * 2, 0, 0, 0);
          gPos.setXYZ(i * 2 + 1, 0, 0, 0);
        }
      }
      gPos.needsUpdate = true;
    }

    for (const jm of this.jointMeshes) {
      jm.bone.getWorldPosition(this.tmpA).applyMatrix4(this.rootInv);
      jm.mesh.position.copy(this.tmpA);
      const isSelected = jm.bone.name === params.selectedBoneName;
      const isCore = HUMANOID_SET.has(jm.bone.name);
      jm.mesh.material = isSelected ? this.jointMats.selected : isCore ? this.jointMats.core : this.jointMats.normal;
      jm.mesh.scale.setScalar(isSelected ? 1.55 : isCore ? 1.0 : 0.6);
    }

    this.axesLines.visible = params.showAxes;
    if (params.showAxes) {
      const aPos = this.axesGeom.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < this.bones.length; i++) {
        const bone = this.bones[i]!;
        const len = bone.name === params.selectedBoneName ? 0.09 : HUMANOID_SET.has(bone.name) ? 0.055 : 0.025;
        bone.getWorldPosition(this.tmpA).applyMatrix4(this.rootInv);
        bone.getWorldQuaternion(this.tmpQ);
        this.tmpX.set(len, 0, 0).applyQuaternion(this.tmpQ).add(this.tmpA);
        this.tmpY.set(0, len, 0).applyQuaternion(this.tmpQ).add(this.tmpA);
        this.tmpZ.set(0, 0, len).applyQuaternion(this.tmpQ).add(this.tmpA);
        const idx = i * 6;
        aPos.setXYZ(idx, this.tmpA.x, this.tmpA.y, this.tmpA.z);
        aPos.setXYZ(idx + 1, this.tmpX.x, this.tmpX.y, this.tmpX.z);
        aPos.setXYZ(idx + 2, this.tmpA.x, this.tmpA.y, this.tmpA.z);
        aPos.setXYZ(idx + 3, this.tmpY.x, this.tmpY.y, this.tmpY.z);
        aPos.setXYZ(idx + 4, this.tmpA.x, this.tmpA.y, this.tmpA.z);
        aPos.setXYZ(idx + 5, this.tmpZ.x, this.tmpZ.y, this.tmpZ.z);
      }
      aPos.needsUpdate = true;
    }
  }

  getBoneInfos(): BoneInfo[] {
    const boneSet = new Set(this.bones);
    const infos: BoneInfo[] = [];
    for (const bone of this.bones) {
      bone.getWorldPosition(this.tmpA);
      this.tmpE.setFromQuaternion(bone.quaternion, 'XYZ');
      let depth = 0;
      let cur: THREE.Object3D | null = bone.parent;
      while (cur && boneSet.has(cur as THREE.Bone)) {
        depth++;
        cur = cur.parent;
      }
      const parentName = bone.parent && boneSet.has(bone.parent as THREE.Bone) ? bone.parent.name : null;
      infos.push({
        name: bone.name,
        parentName,
        depth,
        worldPosition: [this.tmpA.x, this.tmpA.y, this.tmpA.z],
        localEulerDeg: [
          THREE.MathUtils.radToDeg(this.tmpE.x),
          THREE.MathUtils.radToDeg(this.tmpE.y),
          THREE.MathUtils.radToDeg(this.tmpE.z),
        ],
        localQuaternion: [bone.quaternion.x, bone.quaternion.y, bone.quaternion.z, bone.quaternion.w],
        isHumanoidCore: HUMANOID_SET.has(bone.name),
        influencedMeshCount: 0,
      });
    }
    return infos;
  }

  projectLabels(
    camera: THREE.Camera,
    width: number,
    height: number,
    selectedBoneName: string | null,
  ): ScreenLabel[] {
    const labels: ScreenLabel[] = [];
    const proj = new THREE.Vector3();
    for (const bone of this.bones) {
      const isSelected = bone.name === selectedBoneName;
      if (!isSelected && !HUMANOID_SET.has(bone.name)) continue;
      bone.getWorldPosition(proj);
      proj.project(camera);
      if (proj.z < -1 || proj.z > 1) continue;
      const x = (proj.x * 0.5 + 0.5) * width;
      const y = (-proj.y * 0.5 + 0.5) * height;
      if (x < 0 || x > width || y < 0 || y > height) continue;
      labels.push({
        id: `bone:${bone.name}`,
        text: bone.name,
        x,
        y,
        color: isSelected ? '#ffbd59' : '#c7b8ff',
        kind: 'bone',
      });
    }
    return labels;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.boneLineGeom.dispose();
    this.boneLineMat.dispose();
    this.ghostGeom.dispose();
    this.ghostMat.dispose();
    this.axesGeom.dispose();
    this.axesMat.dispose();
    this.jointGeo.dispose();
    this.jointMats.normal.dispose();
    this.jointMats.core.dispose();
    this.jointMats.selected.dispose();
  }
}
