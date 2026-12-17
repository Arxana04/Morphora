import * as THREE from 'three';
import { auditSkinWeights } from '../anatomy/SkinWeightVisualizer';
import type { SkinWeightAuditSummary } from '../anatomy/types';
import type { SculptGeometry } from './SculptGeometry';
import type { SculptSymmetry } from './SculptSymmetry';

export interface SkinWeightCorrectionEntry {
  vertexIndex: number;
  indices: [number, number, number, number];
  weights: [number, number, number, number];
}

/**
 * Localized skin-weight inspection, normalization, smoothing, mirrored correction,
 * locked-bone protection, and weight painting for Sculpted characters.
 * Respects the 4-bone GPU influence limit and preserves original weights until adapted.
 */
export class SkinWeightAdaptation {
  readonly mesh: THREE.SkinnedMesh | null;
  readonly geometry: SculptGeometry;
  readonly symmetry: SculptSymmetry;
  readonly originalIndices: Uint16Array | null;
  readonly originalWeights: Float32Array | null;
  readonly lockedBones = new Set<string>();

  constructor(geometry: SculptGeometry, symmetry: SculptSymmetry) {
    this.geometry = geometry;
    this.symmetry = symmetry;
    const sk = geometry.mesh as THREE.SkinnedMesh;
    this.mesh = sk.isSkinnedMesh && sk.skeleton ? sk : null;

    if (this.mesh) {
      const si = geometry.sourceGeometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
      const sw = geometry.sourceGeometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
      if (si && sw) {
        this.originalIndices = new Uint16Array(geometry.vertexCount * 4);
        this.originalWeights = new Float32Array(geometry.vertexCount * 4);
        for (let i = 0; i < geometry.vertexCount; i++) {
          this.originalIndices[i * 4] = Math.round(si.getX(i));
          this.originalIndices[i * 4 + 1] = Math.round(si.getY(i));
          this.originalIndices[i * 4 + 2] = Math.round(si.getZ(i));
          this.originalIndices[i * 4 + 3] = Math.round(si.getW(i));
          this.originalWeights[i * 4] = sw.getX(i);
          this.originalWeights[i * 4 + 1] = sw.getY(i);
          this.originalWeights[i * 4 + 2] = sw.getZ(i);
          this.originalWeights[i * 4 + 3] = sw.getW(i);
        }
      } else {
        this.originalIndices = null;
        this.originalWeights = null;
      }
    } else {
      this.originalIndices = null;
      this.originalWeights = null;
    }
  }

  audit(): SkinWeightAuditSummary | null {
    if (!this.mesh) return null;
    return auditSkinWeights(this.mesh);
  }

  setBoneLocked(boneName: string, locked: boolean): void {
    if (locked) this.lockedBones.add(boneName);
    else this.lockedBones.delete(boneName);
  }

  /**
   * Normalizes skin weights across specified vertices (or all vertices if omitted),
   * respecting locked bone weights by scaling only unlocked influences when possible.
   */
  normalizeWeights(vertexIndices?: Iterable<number>): number {
    if (!this.mesh) return 0;
    const si = this.geometry.editableGeometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const sw = this.geometry.editableGeometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    if (!si || !sw) return 0;

    const bones = this.mesh.skeleton.bones;
    const targets = vertexIndices
      ? Array.from(vertexIndices)
      : Array.from({ length: this.geometry.vertexCount }, (_, i) => i);

    let updated = 0;
    for (const vi of targets) {
      if (vi < 0 || vi >= this.geometry.vertexCount) continue;
      const idx = [
        Math.round(si.getX(vi)),
        Math.round(si.getY(vi)),
        Math.round(si.getZ(vi)),
        Math.round(si.getW(vi)),
      ];
      const w = [
        Math.max(0, Number.isFinite(sw.getX(vi)) ? sw.getX(vi) : 0),
        Math.max(0, Number.isFinite(sw.getY(vi)) ? sw.getY(vi) : 0),
        Math.max(0, Number.isFinite(sw.getZ(vi)) ? sw.getZ(vi) : 0),
        Math.max(0, Number.isFinite(sw.getW(vi)) ? sw.getW(vi) : 0),
      ];

      let lockedSum = 0;
      let unlockedSum = 0;
      for (let k = 0; k < 4; k++) {
        const bName = bones[idx[k]!]?.name ?? '';
        if (this.lockedBones.has(bName)) lockedSum += w[k]!;
        else unlockedSum += w[k]!;
      }

      const total = lockedSum + unlockedSum;
      if (total < 1e-6) {
        // Fallback: assign weight 1.0 to first valid bone
        w[0] = 1;
        w[1] = w[2] = w[3] = 0;
      } else if (this.lockedBones.size > 0 && lockedSum < 1 && unlockedSum > 1e-6) {
        const targetUnlocked = Math.max(0, 1 - lockedSum);
        const scale = targetUnlocked / unlockedSum;
        for (let k = 0; k < 4; k++) {
          const bName = bones[idx[k]!]?.name ?? '';
          if (!this.lockedBones.has(bName)) w[k] = w[k]! * scale;
        }
      } else {
        for (let k = 0; k < 4; k++) w[k] = w[k]! / total;
      }

      sw.setXYZW(vi, w[0]!, w[1]!, w[2]!, w[3]!);
      updated++;
    }
    sw.needsUpdate = true;
    return updated;
  }

  /**
   * Locally smooths skin weights across 1-ring welded neighbors for `vertexIndices`.
   */
  smoothWeights(vertexIndices: Iterable<number>, strength = 0.5): number {
    if (!this.mesh) return 0;
    const si = this.geometry.editableGeometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const sw = this.geometry.editableGeometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    if (!si || !sw) return 0;

    const bones = this.mesh.skeleton.bones;
    const lidSet = new Set<number>();
    for (const vi of vertexIndices) {
      const lid = this.geometry.logicalVertexId[vi];
      if (lid !== undefined) lidSet.add(lid);
    }

    const readMap = (vi: number): Map<number, number> => {
      const m = new Map<number, number>();
      const idx = [Math.round(si.getX(vi)), Math.round(si.getY(vi)), Math.round(si.getZ(vi)), Math.round(si.getW(vi))];
      const w = [sw.getX(vi), sw.getY(vi), sw.getZ(vi), sw.getW(vi)];
      for (let k = 0; k < 4; k++) {
        if (w[k]! > 1e-5 && idx[k]! >= 0 && idx[k]! < bones.length) {
          m.set(idx[k]!, (m.get(idx[k]!) ?? 0) + w[k]!);
        }
      }
      return m;
    };

    const nextByLid = new Map<number, Array<[number, number]>>();
    const alpha = Math.max(0.05, Math.min(0.95, strength));

    for (const lid of lidSet) {
      const rep = this.geometry.logicalToRaw[lid]![0]!;
      const cur = readMap(rep);
      const nbrs = this.geometry.logicalNeighbors[lid]!;
      if (nbrs.length === 0) continue;

      const avg = new Map<number, number>();
      for (const nb of nbrs) {
        const nr = this.geometry.logicalToRaw[nb]![0]!;
        const nm = readMap(nr);
        for (const [bi, w] of nm.entries()) {
          avg.set(bi, (avg.get(bi) ?? 0) + w / nbrs.length);
        }
      }

      const blended = new Map<number, number>();
      const allKeys = new Set([...cur.keys(), ...avg.keys()]);
      for (const bi of allKeys) {
        const bName = bones[bi]?.name ?? '';
        if (this.lockedBones.has(bName)) {
          const cw = cur.get(bi) ?? 0;
          if (cw > 1e-5) blended.set(bi, cw);
        } else {
          const w = THREE.MathUtils.lerp(cur.get(bi) ?? 0, avg.get(bi) ?? 0, alpha);
          if (w > 1e-4) blended.set(bi, w);
        }
      }

      // Keep top 4 influences and normalize
      const sorted = Array.from(blended.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const sum = sorted.reduce((acc, e) => acc + e[1], 0);
      if (sum > 1e-6) {
        nextByLid.set(lid, sorted.map(([bi, w]) => [bi, w / sum]));
      }
    }

    let updated = 0;
    for (const [lid, entries] of nextByLid.entries()) {
      const i0 = entries[0]?.[0] ?? 0, w0 = entries[0]?.[1] ?? 0;
      const i1 = entries[1]?.[0] ?? 0, w1 = entries[1]?.[1] ?? 0;
      const i2 = entries[2]?.[0] ?? 0, w2 = entries[2]?.[1] ?? 0;
      const i3 = entries[3]?.[0] ?? 0, w3 = entries[3]?.[1] ?? 0;
      for (const r of this.geometry.logicalToRaw[lid]!) {
        si.setXYZW(r, i0, i1, i2, i3);
        sw.setXYZW(r, w0, w1, w2, w3);
        updated++;
      }
    }
    si.needsUpdate = true;
    sw.needsUpdate = true;
    return updated;
  }

  /**
   * Paints bone weight onto `vertexIndices` for `boneName`, normalizing remaining influences.
   */
  paintBoneWeight(
    vertexIndices: Iterable<number>,
    boneName: string,
    targetWeight: number,
    blendFactor = 0.5,
    mirror = false,
  ): number {
    if (!this.mesh || this.lockedBones.has(boneName)) return 0;
    const bones = this.mesh.skeleton.bones;
    const boneIdx = bones.findIndex((b) => b.name === boneName);
    if (boneIdx < 0) return 0;

    const si = this.geometry.editableGeometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const sw = this.geometry.editableGeometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    if (!si || !sw) return 0;

    const mirrorBoneName = boneName.startsWith('Left')
      ? 'Right' + boneName.slice(4)
      : boneName.startsWith('Right')
        ? 'Left' + boneName.slice(5)
        : boneName;
    const mirrorBoneIdx = bones.findIndex((b) => b.name === mirrorBoneName);

    const applyToLid = (lid: number, bIdx: number) => {
      const rep = this.geometry.logicalToRaw[lid]![0]!;
      const idx = [Math.round(si.getX(rep)), Math.round(si.getY(rep)), Math.round(si.getZ(rep)), Math.round(si.getW(rep))];
      const w = [sw.getX(rep), sw.getY(rep), sw.getZ(rep), sw.getW(rep)];
      const map = new Map<number, number>();
      for (let k = 0; k < 4; k++) {
        if (w[k]! > 1e-5) map.set(idx[k]!, (map.get(idx[k]!) ?? 0) + w[k]!);
      }
      const prev = map.get(bIdx) ?? 0;
      const nextB = THREE.MathUtils.clamp(THREE.MathUtils.lerp(prev, targetWeight, blendFactor), 0, 1);
      map.set(bIdx, nextB);

      let othersSum = 0;
      for (const [k, v] of map.entries()) {
        if (k !== bIdx) othersSum += v;
      }
      const remain = Math.max(0, 1 - nextB);
      if (othersSum > 1e-6) {
        for (const [k, v] of map.entries()) {
          if (k !== bIdx) map.set(k, (v / othersSum) * remain);
        }
      }
      const top4 = Array.from(map.entries()).filter(([, v]) => v > 1e-5).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const total = top4.reduce((a, e) => a + e[1], 0) || 1;
      for (const r of this.geometry.logicalToRaw[lid]!) {
        si.setXYZW(r, top4[0]?.[0] ?? 0, top4[1]?.[0] ?? 0, top4[2]?.[0] ?? 0, top4[3]?.[0] ?? 0);
        sw.setXYZW(r, (top4[0]?.[1] ?? 0) / total, (top4[1]?.[1] ?? 0) / total, (top4[2]?.[1] ?? 0) / total, (top4[3]?.[1] ?? 0) / total);
      }
    };

    const touchedLids = new Set<number>();
    for (const vi of vertexIndices) {
      const lid = this.geometry.logicalVertexId[vi];
      if (lid !== undefined) touchedLids.add(lid);
    }

    for (const lid of touchedLids) {
      applyToLid(lid, boneIdx);
      if (mirror && mirrorBoneIdx >= 0) {
        const mLid = this.symmetry.getMirrorLogical(lid);
        if (mLid >= 0 && mLid !== lid) applyToLid(mLid, mirrorBoneIdx);
      }
    }
    si.needsUpdate = true;
    sw.needsUpdate = true;
    return touchedLids.size;
  }

  /**
   * Restores original untouched skin weights from the source asset.
   */
  restoreOriginalWeights(): void {
    if (!this.mesh || !this.originalIndices || !this.originalWeights) return;
    const si = this.geometry.editableGeometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const sw = this.geometry.editableGeometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    if (!si || !sw) return;

    for (let i = 0; i < this.geometry.vertexCount; i++) {
      si.setXYZW(i, this.originalIndices[i * 4]!, this.originalIndices[i * 4 + 1]!, this.originalIndices[i * 4 + 2]!, this.originalIndices[i * 4 + 3]!);
      sw.setXYZW(i, this.originalWeights[i * 4]!, this.originalWeights[i * 4 + 1]!, this.originalWeights[i * 4 + 2]!, this.originalWeights[i * 4 + 3]!);
    }
    si.needsUpdate = true;
    sw.needsUpdate = true;
  }

  serializeModifiedWeights(): SkinWeightCorrectionEntry[] {
    if (!this.mesh || !this.originalIndices || !this.originalWeights) return [];
    const si = this.geometry.editableGeometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const sw = this.geometry.editableGeometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    if (!si || !sw) return [];

    const out: SkinWeightCorrectionEntry[] = [];
    for (let i = 0; i < this.geometry.vertexCount; i++) {
      const i0 = Math.round(si.getX(i)), i1 = Math.round(si.getY(i)), i2 = Math.round(si.getZ(i)), i3 = Math.round(si.getW(i));
      const w0 = sw.getX(i), w1 = sw.getY(i), w2 = sw.getZ(i), w3 = sw.getW(i);
      const changed =
        i0 !== this.originalIndices[i * 4] ||
        i1 !== this.originalIndices[i * 4 + 1] ||
        i2 !== this.originalIndices[i * 4 + 2] ||
        i3 !== this.originalIndices[i * 4 + 3] ||
        Math.abs(w0 - this.originalWeights[i * 4]!) > 1e-4 ||
        Math.abs(w1 - this.originalWeights[i * 4 + 1]!) > 1e-4 ||
        Math.abs(w2 - this.originalWeights[i * 4 + 2]!) > 1e-4 ||
        Math.abs(w3 - this.originalWeights[i * 4 + 3]!) > 1e-4;
      if (changed) {
        out.push({ vertexIndex: i, indices: [i0, i1, i2, i3], weights: [w0, w1, w2, w3] });
      }
    }
    return out;
  }

  applySerializedWeights(entries: SkinWeightCorrectionEntry[]): void {
    if (!this.mesh || entries.length === 0) return;
    const si = this.geometry.editableGeometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const sw = this.geometry.editableGeometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    if (!si || !sw) return;

    const count = this.mesh.skeleton.bones.length;
    if (
      new Set(entries.map((e) => e.vertexIndex)).size !== entries.length ||
      entries.some(
        (e) =>
          !Number.isInteger(e.vertexIndex) ||
          e.vertexIndex < 0 ||
          e.vertexIndex >= this.geometry.vertexCount ||
          e.indices.length !== 4 ||
          e.weights.length !== 4 ||
          e.indices.some((i) => !Number.isInteger(i) || i < 0 || i >= count) ||
          e.weights.some((w) => !Number.isFinite(w) || w < 0) ||
          Math.abs(e.weights.reduce((a, b) => a + b, 0) - 1) > 1e-4,
      )
    )
      throw Error('Invalid skin correction');
    for (const e of entries) {
      si.setXYZW(e.vertexIndex, e.indices[0], e.indices[1], e.indices[2], e.indices[3]);
      sw.setXYZW(e.vertexIndex, e.weights[0], e.weights[1], e.weights[2], e.weights[3]);
    }
    si.needsUpdate = true;
    sw.needsUpdate = true;
  }
}
