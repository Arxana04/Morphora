import { registerRigOverride } from '@character-studio/cloth-engine';
import * as THREE from 'three';
import {
  HUMANOID_V1_PARENTS,
  type HumanoidBoneName,
  validateHumanoidRig,
} from '@character-studio/rigging';
import type { CharacterInstance } from '@character-studio/character-assembler';
import type { SculptGeometry } from './SculptGeometry';
import type { RigAdaptationStatus, RigJointProposal, SculptEditClassification } from './types';

const STRUCTURAL_ANATOMY_KEYS = new Set([
  'neckLength',
  'neckInclination',
  'shoulderWidth',
  'shoulderSlope',
  'clavicleAlignment',
  'elbowPosition',
  'armLength',
  'torsoLength',
  'pelvisWidth',
  'kneePosition',
  'legLength',
  'footSize',
]);

/**
 * Constrained humanoid_v1 skeleton & joint adaptation engine.
 * Differentiates surface-only edits from structural edits that affect joint centers/bone lengths,
 * previews original vs proposed joints, recomputes valid inverse bind matrices cleanly in canonical bind pose,
 * and rejects invalid/singular rig configurations.
 */
export class RigAdaptation {
  private originalLocalPositions = new Map<string, THREE.Vector3>();
  private originalBoneInverses = new Map<THREE.SkinnedMesh, THREE.Matrix4[]>();
  private appliedCorrections: Record<string, [number, number, number]> = {};

  private static active = new WeakMap<CharacterInstance, RigAdaptation>();
  static release(instance: CharacterInstance) {
    const rig = this.active.get(instance);
    if (rig) {
      rig.restoreOriginalRig();
      this.active.delete(instance);
    }
  }

  constructor(
    private readonly instance: CharacterInstance,
    private readonly geometry: SculptGeometry,
  ) {
    RigAdaptation.release(instance);
    this.captureOriginalRig();
    RigAdaptation.active.set(instance, this);
  }

  private captureOriginalRig(): void {
    this.originalLocalPositions.clear();
    this.originalBoneInverses.clear();
    for (const bone of this.instance.allBones) {
      this.originalLocalPositions.set(bone.name, bone.position.clone());
    }
    const isolatedSkeletons = new Map<THREE.Skeleton, THREE.Skeleton>();
    this.instance.object3D.traverse((obj) => {
      const sk = obj as THREE.SkinnedMesh;
      if (sk.isSkinnedMesh && sk.skeleton) {
        let iso = isolatedSkeletons.get(sk.skeleton);
        if (!iso) {
          iso = new THREE.Skeleton(
            sk.skeleton.bones.slice(),
            sk.skeleton.boneInverses.map((m) => m.clone()),
          );
          isolatedSkeletons.set(sk.skeleton, iso);
        }
        sk.skeleton = iso;
        this.originalBoneInverses.set(
          sk,
          sk.skeleton.boneInverses.map((m) => m.clone()),
        );
      }
    });
  }

  classifyEdit(anatomicalParams: Record<string, number>, manualDeltas?: Float32Array): SculptEditClassification {
    for (const [k, v] of Object.entries(anatomicalParams)) {
      if (STRUCTURAL_ANATOMY_KEYS.has(k) && Math.abs(v) > 0.25) {
        return 'structural';
      }
    }
    if (manualDeltas) {
      // Detect large net displacement near key joint centers (> 15mm)
      const bp = (name: HumanoidBoneName) => this.instance.boneMap[name];
      const joints: HumanoidBoneName[] = [
        'LeftUpperArm',
        'RightUpperArm',
        'LeftLowerArm',
        'RightLowerArm',
        'LeftUpperLeg',
        'RightUpperLeg',
        'LeftLowerLeg',
        'RightLowerLeg',
        'Neck',
        'Head',
      ];
      const invMesh = new THREE.Matrix4();
      this.geometry.mesh.updateWorldMatrix(true, false);
      invMesh.copy(this.geometry.mesh.matrixWorld).invert();
      const pos = this.geometry.originalBindPositions;

      for (const jn of joints) {
        const bone = bp(jn);
        if (!bone) continue;
        const jLocal = bone.getWorldPosition(new THREE.Vector3()).applyMatrix4(invMesh);
        let sumDisp = 0;
        let cnt = 0;
        for (let i = 0; i < this.geometry.vertexCount; i += 3) {
          const d = Math.hypot(pos[i * 3]! - jLocal.x, pos[i * 3 + 1]! - jLocal.y, pos[i * 3 + 2]! - jLocal.z);
          if (d < 0.06) {
            sumDisp += Math.hypot(manualDeltas[i * 3]!, manualDeltas[i * 3 + 1]!, manualDeltas[i * 3 + 2]!);
            cnt++;
          }
        }
        if (cnt > 4 && sumDisp / cnt > 0.015) {
          return 'structural';
        }
      }
    }
    return 'surface';
  }

  /**
   * Computes proposed joint adjustments from structural anatomical parameters
   * without mutating the active skeleton until committed.
   */
  computeProposals(anatomicalParams: Record<string, number>): RigAdaptationStatus {
    const classification = this.classifyEdit(anatomicalParams);
    const proposals: RigJointProposal[] = [];
    const errors: string[] = [];
    const warnings: string[] = [];

    const invScale = 1 / Math.max(0.1, this.geometry.getCharacterScale());
    const mmToBind = (k: string) => ((anatomicalParams[k] ?? 0) / 1000) * invScale;

    const jointOffsets = new Map<HumanoidBoneName, THREE.Vector3>();
    const addOffset = (name: HumanoidBoneName, dx: number, dy: number, dz: number) => {
      const cur = jointOffsets.get(name) ?? new THREE.Vector3();
      cur.x += dx;
      cur.y += dy;
      cur.z += dz;
      jointOffsets.set(name, cur);
    };

    const shW = mmToBind('shoulderWidth') * 0.5;
    const shSlope = mmToBind('shoulderSlope') * 0.5;
    if (Math.abs(shW) > 1e-5 || Math.abs(shSlope) > 1e-5) {
      addOffset('LeftUpperArm', shW, -shSlope, 0);
      addOffset('RightUpperArm', -shW, -shSlope, 0);
    }

    const clav = mmToBind('clavicleAlignment') * 0.5;
    if (Math.abs(clav) > 1e-5) {
      addOffset('LeftShoulder', 0, clav, clav * 0.5);
      addOffset('RightShoulder', 0, clav, clav * 0.5);
    }

    const neckL = mmToBind('neckLength');
    const neckInc = mmToBind('neckInclination');
    if (Math.abs(neckL) > 1e-5 || Math.abs(neckInc) > 1e-5) {
      addOffset('Head', 0, neckL, neckInc);
    }

    const torsoL = mmToBind('torsoLength');
    if (Math.abs(torsoL) > 1e-5) {
      addOffset('Spine', 0, torsoL * 0.3, 0);
      addOffset('Chest', 0, torsoL * 0.35, 0);
      addOffset('UpperChest', 0, torsoL * 0.35, 0);
    }

    const elbPos = mmToBind('elbowPosition');
    const armLen = mmToBind('armLength');
    if (Math.abs(elbPos) > 1e-5 || Math.abs(armLen) > 1e-5) {
      // LowerArm shifts along parent->child axis
      const lArmBone = this.instance.boneMap.LeftLowerArm;
      const rArmBone = this.instance.boneMap.RightLowerArm;
      if (lArmBone) {
        const dir = lArmBone.position.clone().normalize();
        const d = dir.multiplyScalar(armLen * 0.5 + elbPos);
        addOffset('LeftLowerArm', d.x, d.y, d.z);
      }
      if (rArmBone) {
        const dir = rArmBone.position.clone().normalize();
        const d = dir.multiplyScalar(armLen * 0.5 + elbPos);
        addOffset('RightLowerArm', d.x, d.y, d.z);
      }
      const lHand = this.instance.boneMap.LeftHand;
      const rHand = this.instance.boneMap.RightHand;
      if (lHand) {
        const dir = lHand.position.clone().normalize();
        const d = dir.multiplyScalar(armLen * 0.5 - elbPos * 0.5);
        addOffset('LeftHand', d.x, d.y, d.z);
      }
      if (rHand) {
        const dir = rHand.position.clone().normalize();
        const d = dir.multiplyScalar(armLen * 0.5 - elbPos * 0.5);
        addOffset('RightHand', d.x, d.y, d.z);
      }
    }

    const pelvW = mmToBind('pelvisWidth') * 0.5;
    if (Math.abs(pelvW) > 1e-5) {
      addOffset('LeftUpperLeg', pelvW, 0, 0);
      addOffset('RightUpperLeg', -pelvW, 0, 0);
    }

    const legLen = mmToBind('legLength');
    const kneePos = mmToBind('kneePosition');
    if (Math.abs(legLen) > 1e-5 || Math.abs(kneePos) > 1e-5) {
      addOffset('Hips', 0, legLen, 0);
      addOffset('LeftLowerLeg', 0, -legLen * 0.5 + kneePos, 0);
      addOffset('RightLowerLeg', 0, -legLen * 0.5 + kneePos, 0);
      addOffset('LeftFoot', 0, -legLen * 0.5 - kneePos * 0.5, 0);
      addOffset('RightFoot', 0, -legLen * 0.5 - kneePos * 0.5, 0);
    }

    this.instance.object3D.updateMatrixWorld(true);
    for (const [bName, offset] of jointOffsets.entries()) {
      const bone = this.instance.boneMap[bName];
      const origLocal = this.originalLocalPositions.get(bName);
      if (!bone || !origLocal) continue;

      const proposedLocal = origLocal.clone().add(offset);
      // Validate positive bone length relative to parent (except Root/Hips)
      const parentName = HUMANOID_V1_PARENTS[bName];
      if (parentName && bName !== 'Hips' && proposedLocal.length() < 0.015) {
        errors.push(`Proposed offset for ${bName} would collapse bone length below 15 mm.`);
      }

      const origWorld = bone.getWorldPosition(new THREE.Vector3());
      const parentMat = bone.parent ? bone.parent.matrixWorld : new THREE.Matrix4();
      const proposedWorld = proposedLocal.clone().applyMatrix4(parentMat);
      const deltaMm = Number((origWorld.distanceTo(proposedWorld) * 1000).toFixed(2));

      proposals.push({
        boneName: bName,
        originalLocalPos: [origLocal.x, origLocal.y, origLocal.z],
        proposedLocalPos: [proposedLocal.x, proposedLocal.y, proposedLocal.z],
        originalWorldPos: [origWorld.x, origWorld.y, origWorld.z],
        proposedWorldPos: [proposedWorld.x, proposedWorld.y, proposedWorld.z],
        deltaMm,
      });
    }

    return {
      classification,
      hasPendingRigChanges: proposals.length > 0,
      valid: errors.length === 0,
      errors,
      warnings,
      proposals,
      appliedCorrections: { ...this.appliedCorrections },
    };
  }

  /**
   * Commits validated rig corrections in canonical bind pose, propagates world matrices
   * through descendants, and recomputes valid inverse bind matrices on all skinned meshes.
   */
  applyProposals(proposals: RigJointProposal[]): RigAdaptationStatus {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Save rollback snapshot
    const previous = structuredClone(this.appliedCorrections);
    const rollback = new Map<THREE.Bone, THREE.Vector3>();
    for (const b of this.instance.allBones) rollback.set(b, b.position.clone());

    try {
      for (const p of proposals) {
        const bone = this.instance.allBones.find((b) => b.name === p.boneName);
        if (!bone) continue;
        if (!p.proposedLocalPos.every(Number.isFinite)) throw Error('Non-finite joint position');
        bone.position.fromArray(p.proposedLocalPos);
        const orig = this.originalLocalPositions.get(p.boneName);
        if (orig) {
          this.appliedCorrections[p.boneName] = [
            p.proposedLocalPos[0] - orig.x,
            p.proposedLocalPos[1] - orig.y,
            p.proposedLocalPos[2] - orig.z,
          ];
        }
      }

      this.recomputeInverseBindMatrices();
      const check = validateHumanoidRig(this.instance.object3D);
      if (!check.valid) {
        throw new Error(check.errors.join('; '));
      }
      warnings.push(...check.warnings);
    } catch (err) {
      // Rollback to last valid skeleton
      this.appliedCorrections = previous;
      for (const [b, pos] of rollback.entries()) b.position.copy(pos);
      this.recomputeInverseBindMatrices();
      errors.push(err instanceof Error ? err.message : String(err));
    }

    return {
      classification: proposals.length > 0 ? 'structural' : 'surface',
      hasPendingRigChanges: false,
      valid: errors.length === 0,
      errors,
      warnings,
      proposals,
      appliedCorrections: { ...this.appliedCorrections },
    };
  }

  applySavedCorrections(corrections: Record<string, [number, number, number]>): RigAdaptationStatus {
    const proposals: RigJointProposal[] = [];
    for (const [boneName, delta] of Object.entries(corrections)) {
      const orig = this.originalLocalPositions.get(boneName);
      if (!orig) continue;
      const proposed: [number, number, number] = [orig.x + delta[0], orig.y + delta[1], orig.z + delta[2]];
      proposals.push({
        boneName,
        originalLocalPos: [orig.x, orig.y, orig.z],
        proposedLocalPos: proposed,
        originalWorldPos: [orig.x, orig.y, orig.z],
        proposedWorldPos: proposed,
        deltaMm: Math.hypot(...delta) * 1000,
      });
    }
    return this.applyProposals(proposals);
  }

  /**
   * Recomputes inverse bind matrices in canonical neutral bind pose.
   */
  recomputeInverseBindMatrices(): void {
    const ref = this.instance.bodyReference;
    if (!ref) throw Error('Missing canonical bind reference');
    const locals = new Map(ref.locals);
    const bindWorld = new Map(ref.bindWorld);
    const worlds = new Map<THREE.Object3D, THREE.Matrix4>();
    // Work in character space. Rebinding against the animated world pose bakes
    // camera placement, display scale and preset proportions into the skeleton.
    const position = (node: THREE.Object3D): THREE.Matrix4 => {
      const known = worlds.get(node);
      if (known) return known;
      const bind = ref.bindWorld.get(node)!;
      const parent = node.parent;
      const ancestor = parent && ref.bindWorld.get(parent);
      const local = ancestor ? ancestor.clone().invert().multiply(bind) : bind.clone();
      const delta = this.appliedCorrections[node.name];
      if (delta) {
        const adjusted = ref.locals.get(node)!.clone();
        const offset = new THREE.Vector3(...delta);
        if (
          !Number.isFinite(offset.lengthSq()) ||
          offset.length() > new THREE.Vector3().setFromMatrixPosition(local).length()
        )
          throw Error('Joint offset exceeds its parent link');
        for (const m of [adjusted, local]) m.setPosition(new THREE.Vector3().setFromMatrixPosition(m).add(offset));
        locals.set(node, adjusted);
      }
      const world = ancestor ? position(parent!).clone().multiply(local) : local;
      worlds.set(node, world);
      return world;
    };
    for (const bone of ref.bindWorld.keys()) bindWorld.set(bone, position(bone));
    for (const [mesh, originals] of this.originalBoneInverses) {
      mesh.skeleton.bones.forEach((bone, i) => {
        const old = ref.bindWorld.get(bone),
          next = bindWorld.get(bone);
        if (!old || !next) return;
        // Preserve the asset-specific inverse bind residual and the mesh bind.
        mesh.skeleton.boneInverses[i]!.copy(next).invert().multiply(old).multiply(originals[i]!);
      });
    }
    registerRigOverride(this.instance.object3D, { locals, bindWorld, originalInverses: this.originalBoneInverses });
    this.instance.object3D.updateMatrixWorld(true);
  }

  restoreOriginalRig(): void {
    registerRigOverride(this.instance.object3D, null);
    for (const bone of this.instance.allBones) {
      const orig = this.originalLocalPositions.get(bone.name);
      if (orig) bone.position.copy(orig);
    }
    this.appliedCorrections = {};
    this.instance.object3D.updateMatrixWorld(true);
    for (const [sk, origInverses] of this.originalBoneInverses.entries()) {
      for (let i = 0; i < origInverses.length && i < sk.skeleton.boneInverses.length; i++) {
        sk.skeleton.boneInverses[i]!.copy(origInverses[i]!);
      }
    }
  }

  getAppliedCorrections(): Record<string, [number, number, number]> {
    return { ...this.appliedCorrections };
  }
}
