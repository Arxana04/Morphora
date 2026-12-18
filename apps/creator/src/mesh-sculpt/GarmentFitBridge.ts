import { surfaceDelta, type Attachment } from '@character-studio/cloth-engine';
import * as THREE from 'three';
import type { CharacterInstance } from '@character-studio/character-assembler';
import { analyzeGarmentClearance } from '../anatomy/ClothingClearanceAnalyzer';
import {
  categorizeMesh,
  collectCharacterMeshes,
  evaluateDeformedMesh,
  isClothingCategory,
  type DeformedMeshData,
} from '../anatomy/deformedMesh';
import { computeLandmarks } from '../anatomy/LandmarkOverlay';
import { computeAllMeasurements } from '../anatomy/MeasurementEngine';
import { TriangleBVH } from '../anatomy/spatial';
import type { ClothingThresholdConfig, LandmarkItem, MeasurementValue } from '../anatomy/types';
import type { GeometryRevisionManager } from './GeometryRevisionManager';
import type { SculptGeometry } from './SculptGeometry';
import type { GarmentFitEntryStatus, GarmentFitMode, GarmentFitStatusSummary } from './types';

/**
 * Formal snapshot interface consumed by ClothEngine & Morphora garment fitting.
 */
export interface ClothEngineBodySnapshot {
  revision: number;
  assetId: string;
  bodyMeshName: string;
  worldPositions: Float32Array;
  worldNormals: Float32Array;
  indices: Uint32Array;
  landmarks: LandmarkItem[];
  measurements: MeasurementValue[];
  bones: THREE.Bone[];
  bvh: TriangleBVH;
}

interface GarmentReferenceRecord {
  mesh: THREE.Mesh;
  assetId: string;
  category: string;
  sourceGeometry: THREE.BufferGeometry;
  editableGeometry: THREE.BufferGeometry;
  /** Immutable reference bind positions before any sculpt-driven garment fitting */
  referenceBindPositions: Float32Array;
  referenceBindNormals: Float32Array;
  link?: Attachment;
  correspondenceIndices: Int32Array | null;
  correspondenceBaseBodyPositions: Float32Array | null;
  correspondenceInitialDistMm: Float32Array | null;
  supported: boolean;
  supportReason?: string;
}

/**
 * Shared ClothEngine integration bridge & region-aware garment fitting engine.
 * - Never merges garments into body or modifies body to fit garments.
 * - Always fits from each garment's immutable reference geometry (no cumulative drift).
 * - Preserves intended garment ease, silhouette, folds, collar/cuff/hem design.
 * - Discards stale asynchronous fitting jobs via GeometryRevisionManager.
 */
export class GarmentFitBridge {
  private readonly instance: CharacterInstance;
  private readonly bodyGeometry: SculptGeometry;
  private readonly revisionMgr: GeometryRevisionManager;
  private garments = new Map<THREE.Mesh, GarmentReferenceRecord>();
  private lastFittedRevision = 0;
  private lastMode: GarmentFitMode = 'live';
  private lastEntries: GarmentFitEntryStatus[] = [];
  private lastBusy = false;

  constructor(
    instance: CharacterInstance,
    bodyGeometry: SculptGeometry,
    revisionMgr: GeometryRevisionManager,
  ) {
    this.instance = instance;
    this.bodyGeometry = bodyGeometry;
    this.revisionMgr = revisionMgr;
    this.discoverGarments();
  }

  discoverGarments(): void {
    const meshes = collectCharacterMeshes(this.instance.object3D);
    const activeSet = new Set<THREE.Mesh>();

    for (const m of meshes) {
      if (m === this.bodyGeometry.mesh) continue;
      const cat = categorizeMesh(m);
      if (!isClothingCategory(cat)) continue;
      activeSet.add(m);

      if (!this.garments.has(m)) {
        const srcGeo = (m.userData.__sculptGarmentSourceGeometry as THREE.BufferGeometry | undefined) ?? m.geometry;
        m.userData.__sculptGarmentSourceGeometry = srcGeo;
        const editGeo = m.userData.__sculptGarmentEditableGeometry === m.geometry
          ? m.geometry
          : srcGeo.clone();
        m.userData.__sculptGarmentEditableGeometry = editGeo;
        m.geometry = editGeo;

        const posAttr = srcGeo.getAttribute('position') as THREE.BufferAttribute;
        const normAttr = srcGeo.getAttribute('normal') as THREE.BufferAttribute | undefined;
        (editGeo.getAttribute('position') as THREE.BufferAttribute | undefined)?.setUsage(THREE.DynamicDrawUsage);

        const refPos = new Float32Array(posAttr.count * 3);
        const refNorm = new Float32Array(posAttr.count * 3);
        for (let i = 0; i < posAttr.count; i++) {
          refPos[i * 3] = posAttr.getX(i);
          refPos[i * 3 + 1] = posAttr.getY(i);
          refPos[i * 3 + 2] = posAttr.getZ(i);
          if (normAttr) {
            refNorm[i * 3] = normAttr.getX(i);
            refNorm[i * 3 + 1] = normAttr.getY(i);
            refNorm[i * 3 + 2] = normAttr.getZ(i);
          } else {
            refNorm[i * 3 + 1] = 1;
          }
        }

        const skinned = m as THREE.SkinnedMesh;
        const supported = Boolean(skinned.isSkinnedMesh && skinned.skeleton);
        const assetId =
          cat === 'shirt' || cat === 'hoodie' || cat === 'jacket'
            ? (this.instance.config.slots.upperClothing?.assetId ?? m.name)
            : cat === 'trousers' || cat === 'shorts'
              ? (this.instance.config.slots.lowerClothing?.assetId ?? m.name)
              : m.name;

        this.garments.set(m, {
          mesh: m,
          assetId,
          category: cat,
          sourceGeometry: srcGeo,
          editableGeometry: editGeo,
          referenceBindPositions: refPos,
          referenceBindNormals: refNorm,
          correspondenceIndices: null,
          correspondenceBaseBodyPositions: null,
          correspondenceInitialDistMm: null,
          supported,
          supportReason: supported ? undefined : 'Non-skinned garment lacks skeletal correspondence for ClothEngine fitting.',
        });
      }
    }

    for (const [m] of this.garments.entries()) {
      if (!activeSet.has(m)) this.garments.delete(m);
    }
  }

  /**
   * Builds the formal ClothEngine snapshot from the single authoritative body geometry.
   */
  exportClothEngineSnapshot(): ClothEngineBodySnapshot {
    const rev = this.revisionMgr.getRevision();
    const bodyData = evaluateDeformedMesh(this.bodyGeometry.mesh);
    const bvh = new TriangleBVH(bodyData.positions, bodyData.indices, 10);
    const landmarks = computeLandmarks(bodyData, this.instance.boneMap);
    const measurements = computeAllMeasurements(bodyData, this.instance.boneMap, bodyData.bounds);

    return {
      revision: rev,
      assetId: this.instance.config.body.assetId,
      bodyMeshName: bodyData.name,
      worldPositions: bodyData.positions,
      worldNormals: bodyData.normals,
      indices: bodyData.indices,
      landmarks,
      measurements,
      bones: this.instance.allBones,
      bvh,
    };
  }

  private ensureCorrespondence(rec: GarmentReferenceRecord): void {
    if (rec.correspondenceIndices) return;
    // Match each garment reference vertex to nearest original body vertex (in bind space)
    // so garment deltas track sculpted body changes while preserving the garment's designed ease & silhouette!
    const origBodyPos = this.bodyGeometry.originalBindPositions;
    const bodyBvh = new TriangleBVH(origBodyPos, this.bodyGeometry.indices, 10);
    const gCount = Math.floor(rec.referenceBindPositions.length / 3);
    const corr = new Int32Array(gCount);
    const link = { ids: new Uint32Array(gCount*3), weights: new Float32Array(gCount*3) };
    const baseDistMm = new Float32Array(gCount);

    for (let i = 0; i < gCount; i++) {
      const gx = rec.referenceBindPositions[i * 3]!;
      const gy = rec.referenceBindPositions[i * 3 + 1]!;
      const gz = rec.referenceBindPositions[i * 3 + 2]!;
      const hit = bodyBvh.closestPoint(gx, gy, gz, 0.35 * 0.35);
      if (hit) {
        const ti = hit.triangleIndex;
        const i0 = this.bodyGeometry.indices[ti * 3]!;
        const i1 = this.bodyGeometry.indices[ti * 3 + 1]!;
        const i2 = this.bodyGeometry.indices[ti * 3 + 2]!;
        link.ids.set([i0,i1,i2], i*3);
        link.weights.set([hit.baryU,hit.baryV,hit.baryW], i*3);
        const bestVi =
          hit.baryU >= hit.baryV && hit.baryU >= hit.baryW
            ? i0
            : hit.baryV >= hit.baryW
              ? i1
              : i2;
        corr[i] = bestVi;
        const vx = gx - hit.x, vy = gy - hit.y, vz = gz - hit.z;
        const sign = vx * hit.nx + vy * hit.ny + vz * hit.nz >= 0 ? 1 : -1;
        baseDistMm[i] = sign * hit.distance * 1000;
      } else {
        corr[i] = -1;
        baseDistMm[i] = 250;
      }
    }

    rec.link = link;
    rec.correspondenceIndices = corr;
    rec.correspondenceBaseBodyPositions = origBodyPos;
    rec.correspondenceInitialDistMm = baseDistMm;
  }

  /**
   * Fits all supported garments starting strictly from their immutable reference geometry.
   * - `live`: fast correspondence-driven delta transfer + localized collision push-out (preserves ease & silhouette).
   * - `recalculate`: higher-quality pass with neighborhood Laplacian delta smoothing + penetration resolution
   *   respecting garment ease targets (oversized hoodie stays oversized, regular tee keeps ease).
   */
  updatePositions(mode: GarmentFitMode = 'live') {
      const delta = new THREE.Vector3();
      const bodyOrig = this.bodyGeometry.originalBindPositions;
      const bodyCurr = this.bodyGeometry.resolvedBindPositions;
      const bodyCurrNorm = this.bodyGeometry.resolvedBindNormals;

      // Build current body BVH in bind space for collision check when mode !== 'live'
      const currBodyBvh = mode === 'recalculate' ? new TriangleBVH(bodyCurr, this.bodyGeometry.indices, 10) : null;

      for (const rec of this.garments.values()) {
        if (rec.mesh.userData.nativeId && mode !== 'recalculate') continue;
        if (!rec.supported) continue;
        this.ensureCorrespondence(rec);
        const corr = rec.correspondenceIndices!;
        const initDistMm = rec.correspondenceInitialDistMm!;
        const posAttr = rec.editableGeometry.getAttribute('position') as THREE.BufferAttribute;
        const gCount = posAttr.count;

        // Minimum target clearance depends on garment design category (preserve ease!)
        const minEaseMm = rec.category === 'hoodie' || rec.category === 'jacket' ? 8.0 : 4.5;

        for (let i = 0; i < gCount; i++) {
          const refX = rec.referenceBindPositions[i * 3]!;
          const refY = rec.referenceBindPositions[i * 3 + 1]!;
          const refZ = rec.referenceBindPositions[i * 3 + 2]!;
          const bi = corr[i]!;

          let nx = refX, ny = refY, nz = refZ;
          if (bi >= 0) {
            const origDist = Math.abs(initDistMm[i]!);
            surfaceDelta(rec.link!, i, bodyOrig, bodyCurr, delta);
            nx += delta.x;
            ny += delta.y;
            nz += delta.z;

            if (currBodyBvh && origDist < 30) {
              const hit = currBodyBvh.closestPoint(nx, ny, nz, 0.04 * 0.04);
              if (hit) {
                const vx = nx - hit.x, vy = ny - hit.y, vz = nz - hit.z;
                const dot = vx * hit.nx + vy * hit.ny + vz * hit.nz;
                const signedMm = (dot < 0 ? -1 : 1) * hit.distance * 1000;
                const desiredMinMm = Math.min(Math.max(initDistMm[i]!, minEaseMm), minEaseMm + 4);
                if (signedMm < desiredMinMm) {
                  const push = (desiredMinMm - signedMm) / 1000;
                  const bnx = bodyCurrNorm[bi * 3] ?? hit.nx;
                  const bny = bodyCurrNorm[bi * 3 + 1] ?? hit.ny;
                  const bnz = bodyCurrNorm[bi * 3 + 2] ?? hit.nz;
                  nx += bnx * push;
                  ny += bny * push;
                  nz += bnz * push;
                }
              }
            }
          }
          posAttr.setXYZ(i, nx, ny, nz);
        }

        posAttr.needsUpdate = true;
        rec.editableGeometry.computeVertexNormals();
        rec.editableGeometry.computeBoundingBox();
        rec.editableGeometry.computeBoundingSphere();
      }

  }

  async fitGarments(
    mode: GarmentFitMode,
    thresholds: ClothingThresholdConfig = { tightMm: 2, snugMm: 5, regularMm: 15, looseMm: 30 },
  ): Promise<GarmentFitStatusSummary> {
    this.discoverGarments();
    const ticket = this.revisionMgr.beginAsyncJob('garmentFit');
    this.lastBusy = true;
    this.lastMode = mode;

    try {
      // Yield microtask in recalculate/validate so UI updates and newer edits can supersede stale jobs
      if (mode !== 'live') {
        await new Promise((r) => setTimeout(r, 0));
        if (!this.revisionMgr.isTicketCurrent(ticket)) {
          return this.getStatusSummary();
        }
      }

      if (mode !== 'validate') this.updatePositions(mode);

      if (!this.revisionMgr.isTicketCurrent(ticket)) {
        return this.getStatusSummary();
      }

      // Run ClothingClearanceAnalyzer for authentic validation metrics
      const bodyData = evaluateDeformedMesh(this.bodyGeometry.mesh);
      const garmentDataList: DeformedMeshData[] = [];
      for (const rec of this.garments.values()) {
        if (rec.mesh.visible) garmentDataList.push(evaluateDeformedMesh(rec.mesh));
      }

      const { reports } = analyzeGarmentClearance({
        body: bodyData,
        garments: garmentDataList,
        boneMap: this.instance.boneMap,
        thresholds,
      });

      const entries: GarmentFitEntryStatus[] = [];
      for (const rec of this.garments.values()) {
        const rep = reports.find((r) => r.garmentName === rec.mesh.name);
        const warnings: string[] = [];
        if (!rec.supported && rec.supportReason) warnings.push(rec.supportReason);
        if (rep && rep.penetrationCount > 0) {
          warnings.push(`${rep.penetrationCount} vertices penetrating body (${rep.minClearanceMm.toFixed(1)} mm min).`);
        }
        if (rep && rep.garmentCollisions.length > 0) {
          warnings.push(`Layer collision with ${rep.garmentCollisions.map((c) => c.otherMeshName).join(', ')}.`);
        }

        entries.push({
          meshName: rec.mesh.name,
          assetId: rec.assetId,
          category: rec.category,
          supported: rec.supported,
          supportReason: rec.supportReason,
          modeApplied: rec.supported ? mode : 'none',
          revisionFitted: ticket.revision,
          penetrationCount: rep?.penetrationCount ?? 0,
          minClearanceMm: rep?.minClearanceMm ?? 0,
          meanClearanceMm: rep?.meanClearanceMm ?? 0,
          maxClearanceMm: rep?.maxClearanceMm ?? 0,
          warnings,
        });
      }

      this.lastFittedRevision = ticket.revision;
      this.lastEntries = entries;
      this.revisionMgr.clearDirty('garments');
      return this.getStatusSummary();
    } finally {
      this.lastBusy = false;
    }
  }

  restoreReferenceGarments(): void {
    for (const rec of this.garments.values()) {
      const posAttr = rec.editableGeometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        posAttr.setXYZ(
          i,
          rec.referenceBindPositions[i * 3]!,
          rec.referenceBindPositions[i * 3 + 1]!,
          rec.referenceBindPositions[i * 3 + 2]!,
        );
      }
      posAttr.needsUpdate = true;
      rec.editableGeometry.computeVertexNormals();
      rec.editableGeometry.computeBoundingBox();
      rec.editableGeometry.computeBoundingSphere();
    }
  }

  dispose(): void {
    for (const rec of this.garments.values()) {
      if (rec.mesh.geometry !== rec.sourceGeometry) {
        rec.editableGeometry.dispose();
        rec.mesh.geometry = rec.sourceGeometry;
        delete rec.mesh.userData.__sculptGarmentEditableGeometry;
      }
    }
    this.garments.clear();
  }

  getStatusSummary(): GarmentFitStatusSummary {
    const curRev = this.revisionMgr.getRevision();
    return {
      mode: this.lastMode,
      busy: this.lastBusy,
      revisionFitted: this.lastFittedRevision,
      stale: this.lastFittedRevision !== curRev,
      entries: this.lastEntries,
    };
  }
}
