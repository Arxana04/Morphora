import * as THREE from 'three';
import type { CharacterInstance } from '@character-studio/character-assembler';
import type { SculptGeometry } from './SculptGeometry';

export interface AttachmentSyncReport {
  syncedObjects: string[];
  warnings: string[];
  withinLimits: boolean;
  corrections: Record<string, { position: [number, number, number]; scale: [number, number, number] }>;
}

// A replacement editor session can see the previous applied transforms.
// Keep one neutral baseline per actual object until its sculpt is removed.
const baselines = new WeakMap<THREE.Object3D, { position: THREE.Vector3; scale: THREE.Vector3 }>();

export function releaseAttachments(root: THREE.Object3D) {
  root.traverse(obj => {
    const base = baselines.get(obj);
    if (!base) return;
    obj.position.copy(base.position);
    obj.scale.copy(base.scale);
    baselines.delete(obj);
  });
}

/**
 * Synchronizes non-body attachments (rigid hair, sockets, eyes/facial bounds, accessories)
 * when underlying anatomy changes, and validates against head/facial attachment limits.
 */
export class AttachmentAdaptation {

  constructor(private readonly instance: CharacterInstance, private readonly geometry: SculptGeometry) {
    this.captureOriginals();
  }

  private captureOriginals(): void {
    this.instance.object3D.traverse((obj) => {
      if (obj === this.geometry.mesh) return;
      if (
        obj.name.startsWith('Attachment_') ||
        obj.name === 'AlexBody_Hair' ||
        obj.name === 'AnyaBody_Hair'
      ) {
        if (!baselines.has(obj)) baselines.set(obj, {
          position: obj.position.clone(),
          scale: obj.scale.clone(),
        });
      }
    });
  }

  /**
   * Adapts hair/attachment anchors to match skull/jaw/neck surface changes and checks limits.
   */
  synchronize(anatomicalParams: Record<string, number>): AttachmentSyncReport {
    const syncedObjects: string[] = [];
    const warnings: string[] = [];
    const corrections: Record<string, { position: [number, number, number]; scale: [number, number, number] }> = {};

    const headWidthMm = anatomicalParams.headWidth ?? 0;
    const headDepthMm = anatomicalParams.headDepth ?? 0;
    const earPosMm = anatomicalParams.earPosition ?? 0;
    const jawWidthMm = anatomicalParams.jawWidth ?? 0;
    const neckLenMm = anatomicalParams.neckLength ?? 0;

    // Measure actual crown / lateral skull displacement in bind space
    const pos = this.geometry.resolvedBindPositions;
    const orig = this.geometry.originalBindPositions;
    const headBone = this.instance.boneMap.Head;
    let maxHeadDx = 0;
    let maxHeadDy = 0;
    let maxHeadDz = 0;

    if (headBone) {
      this.geometry.mesh.updateWorldMatrix(true, false);
      const invMesh = new THREE.Matrix4().copy(this.geometry.mesh.matrixWorld).invert();
      const headBind = headBone.getWorldPosition(new THREE.Vector3()).applyMatrix4(invMesh);

      for (let i = 0; i < this.geometry.vertexCount; i += 2) {
        const y = orig[i * 3 + 1]!;
        if (y < headBind.y + 0.02) continue;
        const dx = pos[i * 3]! - orig[i * 3]!;
        const dy = pos[i * 3 + 1]! - orig[i * 3 + 1]!;
        const dz = pos[i * 3 + 2]! - orig[i * 3 + 2]!;
        if (Math.abs(dx) > Math.abs(maxHeadDx)) maxHeadDx = dx;
        if (Math.abs(dy) > Math.abs(maxHeadDy)) maxHeadDy = dy;
        if (Math.abs(dz) > Math.abs(maxHeadDz)) maxHeadDz = dz;
      }
    }

    // Check facial/head deformation limits (eye/jaw/skull limit = 30mm)
    let withinLimits = true;
    if (Math.abs(headWidthMm) > 22 || Math.abs(headDepthMm) > 22 || Math.abs(jawWidthMm) > 18) {
      warnings.push('Head/jaw adjustment is near attachment comfort limits; verify hair & eye alignment.');
    }
    if (Math.abs(maxHeadDx) > 0.035 || Math.abs(maxHeadDz) > 0.035) {
      withinLimits = false;
      warnings.push(
        `Skull deformation (${(Math.max(Math.abs(maxHeadDx), Math.abs(maxHeadDz)) * 1000).toFixed(1)} mm) exceeds 35 mm attachment limit; hair/eye alignment may drift.`,
      );
    }

    // Adapt rigid hair / socket attachments proportionally to skull expansion
    const sx = 1 + headWidthMm / 160;
    const sz = 1 + headDepthMm / 175;
    const sy = 1 + (maxHeadDy * 0.5);

    this.instance.object3D.traverse((obj) => {
      const base = baselines.get(obj);
      if (!base) return;
      if (obj.name === 'AlexBody_Hair' || obj.name === 'AnyaBody_Hair' || obj.name.startsWith('Attachment_hair')) {
        obj.scale.set(
          base.scale.x * THREE.MathUtils.clamp(sx, 0.82, 1.2),
          base.scale.y * THREE.MathUtils.clamp(sy, 0.88, 1.15),
          base.scale.z * THREE.MathUtils.clamp(sz, 0.82, 1.2),
        );
        obj.position.set(
          base.position.x,
          base.position.y + (neckLenMm / 1000) * 0.15,
          base.position.z,
        );
        syncedObjects.push(obj.name);
        corrections[obj.name] = {
          position: [obj.position.x, obj.position.y, obj.position.z],
          scale: [obj.scale.x, obj.scale.y, obj.scale.z],
        };
      } else if (obj.name.includes('ear')) {
        obj.position.set(
          base.position.x + Math.sign(base.position.x) * (headWidthMm / 2000),
          base.position.y + earPosMm / 1000,
          base.position.z,
        );
        syncedObjects.push(obj.name);
        corrections[obj.name] = {
          position: [obj.position.x, obj.position.y, obj.position.z],
          scale: [obj.scale.x, obj.scale.y, obj.scale.z],
        };
      }
    });

    // Ensure HairAnimation re-syncs if present (reset to resting state in sculpt mode)
    if (this.instance.hair) {
      this.instance.hair.reset();
    }

    return { syncedObjects, warnings, withinLimits, corrections };
  }

  restoreOriginals(): void {
    this.instance.object3D.traverse((obj) => {
      const base = baselines.get(obj);
      if (!base) return;
      obj.position.copy(base.position);
      obj.scale.copy(base.scale);
    });
  }
}
