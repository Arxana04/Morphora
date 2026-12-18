import * as THREE from 'three';
import type { SculptGeometry } from './SculptGeometry';
import type { SymmetrySettings } from './types';

/**
 * Bilateral symmetry correspondence builder & transfer engine.
 * Maps welded logical vertices across X = 0 without assuming matching vertex indices,
 * accounts for duplicated UV seam vertices via logical welding, and prevents centerline splitting.
 */
export class SculptSymmetry {
  readonly geometry: SculptGeometry;
  private toleranceMm: number;
  /** mirrorLogical[lid] = partner logical vertex id, or -1 if unmatched / centerline */
  private mirrorLogical: Int32Array;
  private centerlineLogical: Uint8Array;
  private centerlineThresholdM = 0.002; // 2 mm default centerline zone

  constructor(geometry: SculptGeometry, toleranceMm = 6.0) {
    this.geometry = geometry;
    this.toleranceMm = toleranceMm;
    this.mirrorLogical = new Int32Array(geometry.logicalCount).fill(-1);
    this.centerlineLogical = new Uint8Array(geometry.logicalCount);
    this.rebuildMap(toleranceMm);
  }

  setToleranceMm(toleranceMm: number): void {
    const clamped = Math.max(0.5, Math.min(25, toleranceMm));
    if (Math.abs(clamped - this.toleranceMm) > 0.05) {
      this.rebuildMap(clamped);
    }
  }

  rebuildMap(toleranceMm: number): void {
    this.toleranceMm = toleranceMm;
    const tolM = toleranceMm / 1000;
    const tolSq = tolM * tolM;
    const pos = this.geometry.originalBindPositions;
    const lCount = this.geometry.logicalCount;

    this.mirrorLogical.fill(-1);
    this.centerlineLogical.fill(0);

    // Build spatial hash grid in bind space for fast O(N) mirror lookup
    const cellSize = Math.max(0.004, tolM);
    const grid = new Map<string, number[]>();
    const cellKey = (cx: number, cy: number, cz: number) => `${cx},${cy},${cz}`;

    for (let lid = 0; lid < lCount; lid++) {
      const r = this.geometry.logicalToRaw[lid]![0]!;
      const x = pos[r * 3]!;
      const y = pos[r * 3 + 1]!;
      const z = pos[r * 3 + 2]!;

      if (Math.abs(x) <= this.centerlineThresholdM) {
        this.centerlineLogical[lid] = 1;
      }

      const cx = Math.round(x / cellSize);
      const cy = Math.round(y / cellSize);
      const cz = Math.round(z / cellSize);
      const k = cellKey(cx, cy, cz);
      const bucket = grid.get(k);
      if (bucket) bucket.push(lid);
      else grid.set(k, [lid]);
    }

    for (let lid = 0; lid < lCount; lid++) {
      if (this.centerlineLogical[lid]) {
        this.mirrorLogical[lid] = lid;
        continue;
      }
      const r = this.geometry.logicalToRaw[lid]![0]!;
      const mx = -pos[r * 3]!;
      const my = pos[r * 3 + 1]!;
      const mz = pos[r * 3 + 2]!;

      const cx = Math.round(mx / cellSize);
      const cy = Math.round(my / cellSize);
      const cz = Math.round(mz / cellSize);

      let best = -1;
      let bestSq = tolSq;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            const bucket = grid.get(cellKey(cx + dx, cy + dy, cz + dz));
            if (!bucket) continue;
            for (const cand of bucket) {
              if (cand === lid) continue;
              const cr = this.geometry.logicalToRaw[cand]![0]!;
              const ddx = pos[cr * 3]! - mx;
              const ddy = pos[cr * 3 + 1]! - my;
              const ddz = pos[cr * 3 + 2]! - mz;
              const dSq = ddx * ddx + ddy * ddy + ddz * ddz;
              if (dSq < bestSq) {
                bestSq = dSq;
                best = cand;
              }
            }
          }
        }
      }
      this.mirrorLogical[lid] = best;
    }
  }

  getMirrorLogical(logicalId: number): number {
    return this.mirrorLogical[logicalId] ?? -1;
  }

  isCenterlineLogical(logicalId: number): boolean {
    return this.centerlineLogical[logicalId] === 1;
  }

  /**
   * Returns raw vertex indices matching the mirror of `rawVertexIndex`.
   */
  getMirrorRawVertices(rawVertexIndex: number): number[] {
    const lid = this.geometry.logicalVertexId[rawVertexIndex];
    if (lid === undefined) return [];
    const mLid = this.mirrorLogical[lid];
    if (mLid === undefined || mLid < 0) return [];
    return this.geometry.logicalToRaw[mLid] ?? [];
  }

  /**
   * Applies a set of logical-vertex bind-space deltas `(dx, dy, dz)` symmetrically,
   * preventing centerline splitting and double-strength application near X=0.
   * Returns all affected raw vertex indices.
   */
  applySymmetricDeltas(
    layerDeltas: Float32Array,
    logicalDeltaMap: Map<number, [number, number, number]>,
    settings: SymmetrySettings,
    maskWeights: Float32Array,
  ): number[] {
    const affectedRaw: number[] = [];

    if (!settings.enabled) {
      for (const [lid, [dx, dy, dz]] of logicalDeltaMap.entries()) {
        for (const r of this.geometry.logicalToRaw[lid]!) {
          const allow = 1 - (maskWeights[r] ?? 0);
          if (allow <= 1e-4) continue;
          layerDeltas[r * 3] = layerDeltas[r * 3]! + dx * allow;
          layerDeltas[r * 3 + 1] = layerDeltas[r * 3 + 1]! + dy * allow;
          layerDeltas[r * 3 + 2] = layerDeltas[r * 3 + 2]! + dz * allow;
          affectedRaw.push(r);
        }
      }
      return affectedRaw;
    }

    // Merge primary and mirrored deltas per logical vertex, keeping max/averaged influence
    // so overlapping brush radii near centerline do NOT double-apply!
    const combined = new Map<number, [number, number, number]>();

    for (const [lid, [dx, dy, dz]] of logicalDeltaMap.entries()) {
      const isCenter = this.isCenterlineLogical(lid);
      const effDx = isCenter && settings.centerlineLock ? 0 : dx;

      const prev = combined.get(lid);
      if (!prev) {
        combined.set(lid, [effDx, dy, dz]);
      } else {
        // Average/blend if hit from both primary and mirror side
        combined.set(lid, [(prev[0] + effDx) * 0.5, (prev[1] + dy) * 0.5, (prev[2] + dz) * 0.5]);
      }

      if (!isCenter) {
        const mLid = this.getMirrorLogical(lid);
        if (mLid >= 0 && mLid !== lid) {
          const mDx = -dx;
          const mPrev = combined.get(mLid);
          if (!mPrev) {
            combined.set(mLid, [mDx, dy, dz]);
          } else {
            combined.set(mLid, [(mPrev[0] + mDx) * 0.5, (mPrev[1] + dy) * 0.5, (mPrev[2] + dz) * 0.5]);
          }
        }
      }
    }

    for (const [lid, [dx, dy, dz]] of combined.entries()) {
      const isCenter = this.isCenterlineLogical(lid);
      for (const r of this.geometry.logicalToRaw[lid]!) {
        const allow = 1 - (maskWeights[r] ?? 0);
        if (allow <= 1e-4) continue;
        if (isCenter && settings.centerlineLock) {
          // Force centerline delta X to keep vertex on symmetry plane
          layerDeltas[r * 3] = -this.geometry.originalBindPositions[r * 3]!;
        } else {
          layerDeltas[r * 3] = layerDeltas[r * 3]! + dx * allow;
        }
        layerDeltas[r * 3 + 1] = layerDeltas[r * 3 + 1]! + dy * allow;
        layerDeltas[r * 3 + 2] = layerDeltas[r * 3 + 2]! + dz * allow;
        affectedRaw.push(r);
      }
    }

    return affectedRaw;
  }

  /**
   * Transfers layer deltas from Left->Right (+X -> -X), Right->Left (-X -> +X), or Averages both sides.
   */
  transferSymmetry(
    layerDeltas: Float32Array,
    mode: 'leftToRight' | 'rightToLeft' | 'average',
    maskWeights: Float32Array,
  ): number[] {
    const pos = this.geometry.originalBindPositions;
    const touched = new Set<number>();

    for (let lid = 0; lid < this.geometry.logicalCount; lid++) {
      const r = this.geometry.logicalToRaw[lid]![0]!;
      const x = pos[r * 3]!;
      if (this.centerlineLogical[lid]) {
        // Snap centerline delta X to 0 on average/transfer
        for (const rv of this.geometry.logicalToRaw[lid]!) {
          const allow = 1 - (maskWeights[rv] ?? 0);
          if (allow <= 1e-4) continue;
          layerDeltas[rv * 3] = layerDeltas[rv * 3]! * (1 - allow);
          touched.add(rv);
        }
        continue;
      }

      const mLid = this.mirrorLogical[lid];
      if (mLid === undefined || mLid < 0 || mLid === lid) continue;
      // Process each pair once (when lid < mLid)
      if (lid > mLid) continue;

      const mr = this.geometry.logicalToRaw[mLid]![0]!;
      const leftLid = x >= 0 ? lid : mLid;
      const rightLid = x >= 0 ? mLid : lid;
      const lRaw0 = this.geometry.logicalToRaw[leftLid]![0]!;
      const rRaw0 = this.geometry.logicalToRaw[rightLid]![0]!;

      const ldx = layerDeltas[lRaw0 * 3]!, ldy = layerDeltas[lRaw0 * 3 + 1]!, ldz = layerDeltas[lRaw0 * 3 + 2]!;
      const rdx = layerDeltas[rRaw0 * 3]!, rdy = layerDeltas[rRaw0 * 3 + 1]!, rdz = layerDeltas[rRaw0 * 3 + 2]!;

      let nextL: [number, number, number];
      let nextR: [number, number, number];

      if (mode === 'leftToRight') {
        nextL = [ldx, ldy, ldz];
        nextR = [-ldx, ldy, ldz];
      } else if (mode === 'rightToLeft') {
        nextL = [-rdx, rdy, rdz];
        nextR = [rdx, rdy, rdz];
      } else {
        const avgX = (ldx - rdx) * 0.5;
        const avgY = (ldy + rdy) * 0.5;
        const avgZ = (ldz + rdz) * 0.5;
        nextL = [avgX, avgY, avgZ];
        nextR = [-avgX, avgY, avgZ];
      }

      for (const rv of this.geometry.logicalToRaw[leftLid]!) {
        const allow = 1 - (maskWeights[rv] ?? 0);
        if (allow <= 1e-4) continue;
        layerDeltas[rv * 3] = THREE.MathUtils.lerp(layerDeltas[rv * 3]!, nextL[0], allow);
        layerDeltas[rv * 3 + 1] = THREE.MathUtils.lerp(layerDeltas[rv * 3 + 1]!, nextL[1], allow);
        layerDeltas[rv * 3 + 2] = THREE.MathUtils.lerp(layerDeltas[rv * 3 + 2]!, nextL[2], allow);
        touched.add(rv);
      }
      for (const rv of this.geometry.logicalToRaw[rightLid]!) {
        const allow = 1 - (maskWeights[rv] ?? 0);
        if (allow <= 1e-4) continue;
        layerDeltas[rv * 3] = THREE.MathUtils.lerp(layerDeltas[rv * 3]!, nextR[0], allow);
        layerDeltas[rv * 3 + 1] = THREE.MathUtils.lerp(layerDeltas[rv * 3 + 1]!, nextR[1], allow);
        layerDeltas[rv * 3 + 2] = THREE.MathUtils.lerp(layerDeltas[rv * 3 + 2]!, nextR[2], allow);
        touched.add(rv);
      }
      void mr;
    }

    return Array.from(touched);
  }

  /**
   * Computes per-vertex symmetry error color heatmap (green = symmetric, yellow/red = asymmetric).
   */
  buildSymmetryErrorColors(): Float32Array {
    const pos = this.geometry.resolvedBindPositions;
    const colors = new Float32Array(this.geometry.vertexCount * 3);
    const c = new THREE.Color();
    const tolMm = this.toleranceMm;

    for (let lid = 0; lid < this.geometry.logicalCount; lid++) {
      const r0 = this.geometry.logicalToRaw[lid]![0]!;
      const mLid = this.mirrorLogical[lid];
      let errMm = 0;
      if (mLid !== undefined && mLid >= 0) {
        const mr0 = this.geometry.logicalToRaw[mLid]![0]!;
        const dx = pos[r0 * 3]! + pos[mr0 * 3]!;
        const dy = pos[r0 * 3 + 1]! - pos[mr0 * 3 + 1]!;
        const dz = pos[r0 * 3 + 2]! - pos[mr0 * 3 + 2]!;
        errMm = Math.hypot(dx, dy, dz) * 1000;
      }
      if (errMm <= tolMm * 0.4) {
        c.setRGB(0.18, 0.72, 0.44);
      } else if (errMm <= tolMm) {
        c.setRGB(0.92, 0.82, 0.22);
      } else {
        c.setRGB(0.95, 0.22, 0.24);
      }
      for (const rv of this.geometry.logicalToRaw[lid]!) {
        colors[rv * 3] = c.r;
        colors[rv * 3 + 1] = c.g;
        colors[rv * 3 + 2] = c.b;
      }
    }
    return colors;
  }
}
