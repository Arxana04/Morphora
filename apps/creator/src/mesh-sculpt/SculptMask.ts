import * as THREE from 'three';
import { computeAnatomicalRegionColors } from '../anatomy/anatomicalRegions';
import { evaluateDeformedMesh } from '../anatomy/deformedMesh';
import type { AnatomicalRegionId } from '../anatomy/types';
import type { SculptGeometry } from './SculptGeometry';
import type { MaskProtectionSettings } from './types';

/**
 * Paintable per-vertex deformation mask + high-risk anatomical region protection.
 * Mask values range from 0 (fully editable) to 1 (fully locked/protected).
 */
export class SculptMask {
  readonly geometry: SculptGeometry;
  readonly weights: Float32Array;
  private autoProtectionWeights: Float32Array;
  private effectiveWeights: Float32Array;
  private effectiveDirty = true;

  constructor(geometry: SculptGeometry) {
    this.geometry = geometry;
    this.weights = new Float32Array(geometry.vertexCount);
    this.autoProtectionWeights = new Float32Array(geometry.vertexCount);
    this.effectiveWeights = new Float32Array(geometry.vertexCount);
  }

  /**
   * Returns combined mask = max(paintMask, autoProtectionMask) per vertex.
   */
  restorePaint(values: ArrayLike<number>) {
    if(values.length!==this.weights.length||Array.from(values).some(x=>!Number.isFinite(x)||x<0||x>1)) throw Error('Invalid mask');
    this.weights.set(values);
    this.effectiveDirty=true;
  }

  getEffectiveMask(): Float32Array {
    if (this.effectiveDirty) {
      for (let i = 0; i < this.geometry.vertexCount; i++) {
        this.effectiveWeights[i] = Math.max(this.weights[i]!, this.autoProtectionWeights[i]!);
      }
      this.effectiveDirty = false;
    }
    return this.effectiveWeights;
  }

  setLogicalMask(logicalId: number, value: number): void {
    const clamped = Math.max(0, Math.min(1, value));
    for (const r of this.geometry.logicalToRaw[logicalId] ?? []) {
      this.weights[r] = clamped;
    }
    this.effectiveDirty = true;
  }

  clear(): void {
    this.weights.fill(0);
    this.effectiveDirty = true;
  }

  invert(): void {
    for (let i = 0; i < this.weights.length; i++) {
      this.weights[i] = 1 - this.weights[i]!;
    }
    this.effectiveDirty = true;
  }

  feather(iterations = 2): void {
    const next = new Float32Array(this.geometry.logicalCount);
    for (let it = 0; it < iterations; it++) {
      for (let lid = 0; lid < this.geometry.logicalCount; lid++) {
        const rep = this.geometry.logicalToRaw[lid]![0]!;
        const nbrs = this.geometry.logicalNeighbors[lid]!;
        if (nbrs.length === 0) {
          next[lid] = this.weights[rep]!;
          continue;
        }
        let sum = this.weights[rep]!;
        for (const nb of nbrs) {
          const nr = this.geometry.logicalToRaw[nb]![0]!;
          sum += this.weights[nr]!;
        }
        next[lid] = sum / (nbrs.length + 1);
      }
      for (let lid = 0; lid < this.geometry.logicalCount; lid++) {
        this.setLogicalMask(lid, next[lid]!);
      }
    }
    this.effectiveDirty = true;
  }

  lockVertices(rawVertices: Iterable<number>, lockValue = 1): void {
    for (const vi of rawVertices) {
      const lid = this.geometry.logicalVertexId[vi];
      if (lid === undefined) continue;
      this.setLogicalMask(lid, lockValue);
    }
  }

  lockShellContaining(seedVertex: number, lockValue = 1): void {
    const lid = this.geometry.logicalVertexId[seedVertex];
    if (lid === undefined) return;
    const shell = this.geometry.shellIdByLogical[lid];
    for (let i = 0; i < this.geometry.logicalCount; i++) {
      if (this.geometry.shellIdByLogical[i] === shell) {
        this.setLogicalMask(i, lockValue);
      }
    }
  }

  maskByAnatomicalRegion(
    regionId: AnatomicalRegionId,
    boneWorldPos: Map<string, THREE.Vector3>,
    lockValue = 1,
  ): number {
    const data = evaluateDeformedMesh(this.geometry.mesh);
    const { regionIds } = computeAnatomicalRegionColors(data, boneWorldPos, regionId);
    let count = 0;
    for (let i = 0; i < regionIds.length; i++) {
      if (regionIds[i] === regionId) {
        const lid = this.geometry.logicalVertexId[i];
        if (lid !== undefined) {
          this.setLogicalMask(lid, lockValue);
          count++;
        }
      }
    }
    return count;
  }

  /**
   * Updates high-risk region protection (eyes, eyelids, lips, facial boundaries,
   * neck seams, hands, fingers, feet, joint centers, attachments, UV seams).
   */
  updateAutoProtection(
    settings: MaskProtectionSettings,
    bones: THREE.Bone[],
    boneMap: Record<string, THREE.Bone | undefined>,
  ): void {
    this.autoProtectionWeights.fill(0);
    const anyActive = Object.values(settings).some(Boolean);
    if (!anyActive) {
      this.effectiveDirty = true;
      return;
    }

    const skinned = this.geometry.mesh as THREE.SkinnedMesh;
    const si = this.geometry.editableGeometry.getAttribute('skinIndex');
    const sw = this.geometry.editableGeometry.getAttribute('skinWeight');
    const uv = this.geometry.editableGeometry.getAttribute('uv');
    const faceZone = this.geometry.editableGeometry.getAttribute('_facezone');
    const worldPos = this.geometry.computeWorldSpacePositions();

    const boneWorld = new Map<string, THREE.Vector3>();
    for (const b of bones) {
      boneWorld.set(b.name, b.getWorldPosition(new THREE.Vector3()));
    }
    const headPos = boneMap.Head?.getWorldPosition(new THREE.Vector3());
    const neckPos = boneMap.Neck?.getWorldPosition(new THREE.Vector3());
    const lEyePos = boneMap.LeftEye?.getWorldPosition(new THREE.Vector3());
    const rEyePos = boneMap.RightEye?.getWorldPosition(new THREE.Vector3());
    const jawPos = boneMap.Jaw?.getWorldPosition(new THREE.Vector3());

    const getDominantBone = (vi: number): string => {
      if (!skinned.isSkinnedMesh || !skinned.skeleton || !si || !sw) return '';
      let bestW = -1;
      let bestIdx = 0;
      const ws = [sw.getX(vi), sw.getY(vi), sw.getZ(vi), sw.getW(vi)];
      const is = [si.getX(vi), si.getY(vi), si.getZ(vi), si.getW(vi)];
      for (let k = 0; k < 4; k++) {
        if (ws[k]! > bestW) {
          bestW = ws[k]!;
          bestIdx = Math.round(is[k]!);
        }
      }
      return (skinned.skeleton.bones[bestIdx]?.name ?? '').toLowerCase();
    };

    const jointCenters: THREE.Vector3[] = [];
    if (settings.protectJointCenters) {
      for (const name of [
        'LeftUpperArm', 'RightUpperArm', 'LeftLowerArm', 'RightLowerArm',
        'LeftHand', 'RightHand', 'LeftUpperLeg', 'RightUpperLeg',
        'LeftLowerLeg', 'RightLowerLeg', 'LeftFoot', 'RightFoot', 'Neck',
      ]) {
        const p = boneMap[name]?.getWorldPosition(new THREE.Vector3());
        if (p) jointCenters.push(p);
      }
    }

    for (let i = 0; i < this.geometry.vertexCount; i++) {
      let prot = 0;
      const wx = worldPos[i * 3]!;
      const wy = worldPos[i * 3 + 1]!;
      const wz = worldPos[i * 3 + 2]!;
      const bn = getDominantBone(i);

      if (settings.protectUvSeams && this.geometry.seamVertexMask[i]) {
        prot = Math.max(prot, 1);
      }
      if (settings.protectHands && (bn.includes('hand') || bn.includes('thumb') || bn.includes('index') || bn.includes('middle') || bn.includes('ring') || bn.includes('little'))) {
        prot = Math.max(prot, 1);
      }
      if (settings.protectFingers && (bn.includes('thumb') || bn.includes('index') || bn.includes('middle') || bn.includes('ring') || bn.includes('little'))) {
        prot = Math.max(prot, 1);
      }
      if (settings.protectFeet && (bn.includes('foot') || bn.includes('toe'))) {
        prot = Math.max(prot, 1);
      }
      if (settings.protectNeckSeams && neckPos) {
        const dy = Math.abs(wy - neckPos.y);
        if (dy < 0.024 && Math.hypot(wx - neckPos.x, wz - neckPos.z) < 0.085) {
          prot = Math.max(prot, 1);
        }
      }
      if ((settings.protectEyes || settings.protectEyelids) && lEyePos && rEyePos) {
        const dl = Math.hypot(wx - lEyePos.x, wy - lEyePos.y, wz - lEyePos.z);
        const dr = Math.hypot(wx - rEyePos.x, wy - rEyePos.y, wz - rEyePos.z);
        const rad = settings.protectEyelids ? 0.036 : 0.026;
        if (dl < rad || dr < rad) prot = Math.max(prot, 1);
      }
      if (settings.protectLips && jawPos && lEyePos) {
        const mouthY = jawPos.y + (lEyePos.y - jawPos.y) * 0.34;
        if (Math.abs(wx) < 0.034 && Math.abs(wy - mouthY) < 0.022 && wz > (headPos?.z ?? 0) + 0.03) {
          prot = Math.max(prot, 1);
        }
      }
      if (settings.protectFacialBoundaries) {
        const isFaceZone = faceZone ? faceZone.getX(i) > 0.3 : (headPos ? wy > headPos.y + 0.01 && wz > headPos.z + 0.025 : false);
        if (isFaceZone && uv && uv.getX(i) > 0.08 && uv.getX(i) < 0.92) {
          // Protect portrait boundary transitions
          if (Math.abs(wx) > 0.055 && Math.abs(wx) < 0.075) prot = Math.max(prot, 0.85);
        }
      }
      if (settings.protectAttachments && headPos) {
        // Protect scalp hair attachment cap & ear attachment sockets
        if (wy > headPos.y + 0.14) prot = Math.max(prot, 1);
      }
      if (settings.protectJointCenters) {
        for (const jc of jointCenters) {
          if (Math.hypot(wx - jc.x, wy - jc.y, wz - jc.z) < 0.028) {
            prot = Math.max(prot, 0.9);
            break;
          }
        }
      }

      this.autoProtectionWeights[i] = prot;
    }

    // Ensure logical seam consistency across welded vertices
    for (let lid = 0; lid < this.geometry.logicalCount; lid++) {
      let maxP = 0;
      const raw = this.geometry.logicalToRaw[lid]!;
      for (const r of raw) maxP = Math.max(maxP, this.autoProtectionWeights[r]!);
      if (maxP > 0) {
        for (const r of raw) this.autoProtectionWeights[r] = maxP;
      }
    }

    this.effectiveDirty = true;
  }

  /**
   * Builds per-vertex dark overlay colors for visualizing masked regions.
   */
  buildMaskOverlayColors(): Float32Array {
    const eff = this.getEffectiveMask();
    const colors = new Float32Array(this.geometry.vertexCount * 3);
    for (let i = 0; i < this.geometry.vertexCount; i++) {
      const m = eff[i]!;
      // Unmasked = neutral light clay, Masked = deep indigo/charcoal tint
      const r = THREE.MathUtils.lerp(0.86, 0.24, m);
      const g = THREE.MathUtils.lerp(0.86, 0.16, m);
      const b = THREE.MathUtils.lerp(0.89, 0.42, m);
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }
    return colors;
  }
}
