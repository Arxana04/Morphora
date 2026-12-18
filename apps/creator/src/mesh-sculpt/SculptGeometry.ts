import * as THREE from 'three';
import { getTriangleIndices } from '../anatomy/deformedMesh';
import { TriangleBVH } from '../anatomy/spatial';
import type { BodyProvenanceInfo, SculptLayerData } from './types';

function fnv1aHashUpdate(hash: number, val: number): number {
  let h = hash ^ (val & 0xffffffff);
  h = Math.imul(h, 0x01000193);
  return h >>> 0;
}

export function computeTopologyFingerprint(
  vertexCount: number,
  indices: Uint32Array,
  positions: Float32Array,
): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  h1 = fnv1aHashUpdate(h1, vertexCount);
  h1 = fnv1aHashUpdate(h1, indices.length);
  const idxStep = Math.max(1, Math.floor(indices.length / 4096));
  for (let i = 0; i < indices.length; i += idxStep) {
    h1 = fnv1aHashUpdate(h1, indices[i]!);
  }
  const vStep = Math.max(1, Math.floor(vertexCount / 2048));
  for (let i = 0; i < vertexCount; i += vStep) {
    h2 = fnv1aHashUpdate(h2, Math.round(positions[i * 3]! * 10000));
    h2 = fnv1aHashUpdate(h2, Math.round(positions[i * 3 + 1]! * 10000));
    h2 = fnv1aHashUpdate(h2, Math.round(positions[i * 3 + 2]! * 10000));
  }
  return `topo_${vertexCount}_${indices.length}_${h1.toString(16)}_${h2.toString(16)}`;
}

export function detectBodyProvenance(assetId: string, assetVersion: string): BodyProvenanceInfo {
  if (assetId.startsWith('cast_')) {
    return {
      assetId, assetVersion, classification: 'reconstructed_preview',
      hasMissingAnatomy: false, missingRegionsNote: null,
      provenanceLabel: 'Experimental reconstruction · unreviewed fit and portrait seam',
      editableApproved: false,
    };
  }
  if (assetId === 'body_male_alex_v2') {
    return {
      assetId,
      assetVersion,
      classification: 'reconstructed_approved',
      hasMissingAnatomy: false,
      missingRegionsNote: null,
      provenanceLabel: 'Alex v2 Reconstructed Base Body (Complete)',
      editableApproved: true,
    };
  }
  if (assetId === 'body_female_anya_v2') {
    return {
      assetId,
      assetVersion,
      classification: 'reconstructed_approved',
      hasMissingAnatomy: false,
      missingRegionsNote: null,
      provenanceLabel: 'Anya v2 Reconstructed Base Body (Complete)',
      editableApproved: true,
    };
  }
  if (assetId === 'body_male_alex') {
    return {
      assetId,
      assetVersion,
      classification: 'incomplete_under_clothing',
      hasMissingAnatomy: true,
      missingRegionsNote:
        'Alex v1 base body omits upper torso geometry underneath the shirt. Removing clothing does not reveal a complete torso.',
      provenanceLabel: 'Alex v1 Original Asset (Incomplete Upper Torso)',
      editableApproved: true,
    };
  }
  if (assetId === 'body_female_anya') {
    return {
      assetId,
      assetVersion,
      classification: 'incomplete_under_clothing',
      hasMissingAnatomy: true,
      missingRegionsNote:
        'Anya v1 base body includes fused uniform mesh (`AnyaBodyMesh_1`) without separate underlying torso.',
      provenanceLabel: 'Anya v1 Original Asset (Fused Uniform)',
      editableApproved: true,
    };
  }
  return {
    assetId,
    assetVersion,
    classification: 'original_complete',
    hasMissingAnatomy: false,
    missingRegionsNote: null,
    provenanceLabel: `${assetId} v${assetVersion}`,
    editableApproved: true,
  };
}

/**
 * Isolates a character's body BufferGeometry for non-destructive sculpting,
 * maintaining immutable source buffers, seam-linked logical vertex maps,
 * topological adjacency, geodesic BFS queries, and localized normal updates.
 */
export class SculptGeometry {
  readonly mesh: THREE.Mesh;
  readonly rootObject: THREE.Object3D;
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly indices: Uint32Array;
  readonly sourceGeometry: THREE.BufferGeometry;
  readonly editableGeometry: THREE.BufferGeometry;

  /** Immutable original bind-pose vertex positions & normals (from GLB template, morphs = 0) */
  readonly originalBindPositions: Float32Array;
  readonly originalBindNormals: Float32Array;
  readonly originalUvs: Float32Array | null;

  /** Session-start bind-pose positions (including initial morphs & any previously applied sculpt) */
  readonly sessionStartBindPositions: Float32Array;
  readonly sessionStartBindNormals: Float32Array;

  /** Current base positions with active character morphs applied, BEFORE sculpt layers */
  readonly morphBasePositions: Float32Array;
  readonly morphBaseNormals: Float32Array;

  /** Current authoritative resolved bind-pose positions & normals */
  readonly resolvedBindPositions: Float32Array;
  readonly resolvedBindNormals: Float32Array;

  /** Seam welding: maps raw vertex index -> logical welded vertex ID */
  readonly logicalVertexId: Int32Array;
  readonly logicalCount: number;
  readonly logicalToRaw: number[][];
  readonly seamVertexMask: Uint8Array;

  /** Connected components (shell IDs per logical vertex) */
  readonly shellIdByLogical: Int32Array;
  readonly shellCount: number;

  /** Adjacency over raw vertices (includes seam-bridged neighbors for continuous smoothing/geodesic) */
  readonly logicalNeighbors: number[][];
  readonly vertTriangles: number[][];

  /** Cached rest edge lengths, double-areas, and unit face normals (in bind space) for distortion detection */
  readonly restTriEdgeLengths: Float32Array;
  readonly restTriDoubleAreas: Float32Array;
  readonly restTriFaceNormals: Float32Array;

  readonly topologyFingerprint: string;
  readonly originalGeometryFingerprint: string;

  private bvh: TriangleBVH | null = null;
  private bvhPositions: Float32Array | null = null;
  private bvhRevision = -1;

  private constructor(
    mesh: THREE.Mesh,
    rootObject: THREE.Object3D,
    sourceGeometry: THREE.BufferGeometry,
    editableGeometry: THREE.BufferGeometry,
  ) {
    this.mesh = mesh;
    this.rootObject = rootObject;
    this.sourceGeometry = sourceGeometry;
    this.editableGeometry = editableGeometry;

    const posAttr = editableGeometry.getAttribute('position') as THREE.BufferAttribute;
    const normAttr = editableGeometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const uvAttr = editableGeometry.getAttribute('uv') as THREE.BufferAttribute | undefined;

    this.vertexCount = posAttr.count;
    this.indices = getTriangleIndices(editableGeometry);
    this.triangleCount = Math.floor(this.indices.length / 3);

    // Original immutable data comes from untouched sourceGeometry
    const srcPos = sourceGeometry.getAttribute('position') as THREE.BufferAttribute;
    const srcNorm = sourceGeometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    this.originalBindPositions = new Float32Array(this.vertexCount * 3);
    this.originalBindNormals = new Float32Array(this.vertexCount * 3);
    for (let i = 0; i < this.vertexCount; i++) {
      this.originalBindPositions[i * 3] = srcPos.getX(i);
      this.originalBindPositions[i * 3 + 1] = srcPos.getY(i);
      this.originalBindPositions[i * 3 + 2] = srcPos.getZ(i);
      if (srcNorm) {
        this.originalBindNormals[i * 3] = srcNorm.getX(i);
        this.originalBindNormals[i * 3 + 1] = srcNorm.getY(i);
        this.originalBindNormals[i * 3 + 2] = srcNorm.getZ(i);
      } else {
        this.originalBindNormals[i * 3 + 1] = 1;
      }
    }

    if (uvAttr) {
      this.originalUvs = new Float32Array(this.vertexCount * 2);
      for (let i = 0; i < this.vertexCount; i++) {
        this.originalUvs[i * 2] = uvAttr.getX(i);
        this.originalUvs[i * 2 + 1] = uvAttr.getY(i);
      }
    } else {
      this.originalUvs = null;
    }

    this.sessionStartBindPositions = new Float32Array(this.vertexCount * 3);
    this.sessionStartBindNormals = new Float32Array(this.vertexCount * 3);
    for (let i = 0; i < this.vertexCount; i++) {
      this.sessionStartBindPositions[i * 3] = posAttr.getX(i);
      this.sessionStartBindPositions[i * 3 + 1] = posAttr.getY(i);
      this.sessionStartBindPositions[i * 3 + 2] = posAttr.getZ(i);
      if (normAttr) {
        this.sessionStartBindNormals[i * 3] = normAttr.getX(i);
        this.sessionStartBindNormals[i * 3 + 1] = normAttr.getY(i);
        this.sessionStartBindNormals[i * 3 + 2] = normAttr.getZ(i);
      } else {
        this.sessionStartBindNormals[i * 3 + 1] = 1;
      }
    }

    this.morphBasePositions = new Float32Array(this.originalBindPositions);
    this.morphBaseNormals = new Float32Array(this.originalBindNormals);
    this.resolvedBindPositions = new Float32Array(this.sessionStartBindPositions);
    this.resolvedBindNormals = new Float32Array(this.sessionStartBindNormals);

    // Build seam-welded logical vertex map from original bind positions
    const weldMap = new Map<string, number>();
    const logicalVertexId = new Int32Array(this.vertexCount);
    const logicalToRaw: number[][] = [];
    const tol = 1e-5;

    for (let i = 0; i < this.vertexCount; i++) {
      const x = this.originalBindPositions[i * 3]!;
      const y = this.originalBindPositions[i * 3 + 1]!;
      const z = this.originalBindPositions[i * 3 + 2]!;
      const key = `${Math.round(x / tol)},${Math.round(y / tol)},${Math.round(z / tol)}`;
      let lid = weldMap.get(key);
      if (lid === undefined) {
        lid = logicalToRaw.length;
        weldMap.set(key, lid);
        logicalToRaw.push([i]);
      } else {
        logicalToRaw[lid]!.push(i);
      }
      logicalVertexId[i] = lid;
    }

    this.logicalVertexId = logicalVertexId;
    this.logicalCount = logicalToRaw.length;
    this.logicalToRaw = logicalToRaw;

    this.seamVertexMask = new Uint8Array(this.vertexCount);
    for (let lid = 0; lid < this.logicalCount; lid++) {
      const group = logicalToRaw[lid]!;
      if (group.length > 1) {
        for (const r of group) this.seamVertexMask[r] = 1;
      }
    }

    // Build logical adjacency & vertex-to-triangle incidence & Union-Find shells
    const nbrSets: Array<Set<number>> = Array.from({ length: this.logicalCount }, () => new Set<number>());
    const vertTris: number[][] = Array.from({ length: this.vertexCount }, () => []);
    const uf = Int32Array.from({ length: this.logicalCount }, (_, i) => i);
    const findUF = (x: number): number => {
      while (uf[x] !== x) {
        uf[x] = uf[uf[x]!]!;
        x = uf[x]!;
      }
      return x;
    };
    const unionUF = (a: number, b: number) => {
      const ra = findUF(a);
      const rb = findUF(b);
      if (ra !== rb) uf[ra] = rb;
    };

    this.restTriEdgeLengths = new Float32Array(this.triangleCount * 3);
    this.restTriDoubleAreas = new Float32Array(this.triangleCount);
    this.restTriFaceNormals = new Float32Array(this.triangleCount * 3);

    for (let t = 0; t < this.triangleCount; t++) {
      const i0 = this.indices[t * 3]!;
      const i1 = this.indices[t * 3 + 1]!;
      const i2 = this.indices[t * 3 + 2]!;
      vertTris[i0]!.push(t);
      vertTris[i1]!.push(t);
      vertTris[i2]!.push(t);

      const l0 = logicalVertexId[i0]!;
      const l1 = logicalVertexId[i1]!;
      const l2 = logicalVertexId[i2]!;

      if (l0 !== l1) {
        nbrSets[l0]!.add(l1);
        nbrSets[l1]!.add(l0);
        unionUF(l0, l1);
      }
      if (l1 !== l2) {
        nbrSets[l1]!.add(l2);
        nbrSets[l2]!.add(l1);
        unionUF(l1, l2);
      }
      if (l2 !== l0) {
        nbrSets[l2]!.add(l0);
        nbrSets[l0]!.add(l2);
        unionUF(l2, l0);
      }

      const d01 = Math.hypot(
        this.originalBindPositions[i1 * 3]! - this.originalBindPositions[i0 * 3]!,
        this.originalBindPositions[i1 * 3 + 1]! - this.originalBindPositions[i0 * 3 + 1]!,
        this.originalBindPositions[i1 * 3 + 2]! - this.originalBindPositions[i0 * 3 + 2]!,
      );
      const d12 = Math.hypot(
        this.originalBindPositions[i2 * 3]! - this.originalBindPositions[i1 * 3]!,
        this.originalBindPositions[i2 * 3 + 1]! - this.originalBindPositions[i1 * 3 + 1]!,
        this.originalBindPositions[i2 * 3 + 2]! - this.originalBindPositions[i1 * 3 + 2]!,
      );
      const d20 = Math.hypot(
        this.originalBindPositions[i0 * 3]! - this.originalBindPositions[i2 * 3]!,
        this.originalBindPositions[i0 * 3 + 1]! - this.originalBindPositions[i2 * 3 + 1]!,
        this.originalBindPositions[i0 * 3 + 2]! - this.originalBindPositions[i2 * 3 + 2]!,
      );
      this.restTriEdgeLengths[t * 3] = d01;
      this.restTriEdgeLengths[t * 3 + 1] = d12;
      this.restTriEdgeLengths[t * 3 + 2] = d20;

      const ax = this.originalBindPositions[i0 * 3]!, ay = this.originalBindPositions[i0 * 3 + 1]!, az = this.originalBindPositions[i0 * 3 + 2]!;
      const bx = this.originalBindPositions[i1 * 3]!, by = this.originalBindPositions[i1 * 3 + 1]!, bz = this.originalBindPositions[i1 * 3 + 2]!;
      const cx = this.originalBindPositions[i2 * 3]!, cy = this.originalBindPositions[i2 * 3 + 1]!, cz = this.originalBindPositions[i2 * 3 + 2]!;
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      const dblArea = Math.hypot(nx, ny, nz);
      this.restTriDoubleAreas[t] = dblArea;
      if (dblArea > 1e-10) {
        this.restTriFaceNormals[t * 3] = nx / dblArea;
        this.restTriFaceNormals[t * 3 + 1] = ny / dblArea;
        this.restTriFaceNormals[t * 3 + 2] = nz / dblArea;
      }
    }

    this.logicalNeighbors = nbrSets.map((s) => Array.from(s));
    this.vertTriangles = vertTris;

    const shellIdMap = new Map<number, number>();
    this.shellIdByLogical = new Int32Array(this.logicalCount);
    for (let lid = 0; lid < this.logicalCount; lid++) {
      const r = findUF(lid);
      let sid = shellIdMap.get(r);
      if (sid === undefined) {
        sid = shellIdMap.size;
        shellIdMap.set(r, sid);
      }
      this.shellIdByLogical[lid] = sid;
    }
    this.shellCount = shellIdMap.size;

    const fp = computeTopologyFingerprint(this.vertexCount, this.indices, this.originalBindPositions);
    this.topologyFingerprint = fp;
    this.originalGeometryFingerprint = fp;
  }

  /**
   * Creates an isolated SculptGeometry for `mesh`.
   * If `mesh.geometry` has already been isolated previously, preserves the original reference stored on userData.
   */
  static isolateFromMesh(mesh: THREE.Mesh, rootObject: THREE.Object3D): SculptGeometry {
    let sourceGeo = mesh.userData.__sculptSourceGeometry as THREE.BufferGeometry | undefined;
    if (!sourceGeo) {
      sourceGeo = mesh.geometry;
      mesh.userData.__sculptSourceGeometry = sourceGeo;
    }
    let editableGeo: THREE.BufferGeometry;
    if (mesh.userData.__sculptIsolatedGeometry === mesh.geometry) {
      editableGeo = mesh.geometry;
    } else {
      editableGeo = sourceGeo.clone();
      mesh.userData.__sculptIsolatedGeometry = editableGeo;
      mesh.geometry = editableGeo;
    }
    const posAttr = editableGeo.getAttribute('position') as THREE.BufferAttribute;
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const normAttr = editableGeo.getAttribute('normal') as THREE.BufferAttribute | undefined;
    normAttr?.setUsage(THREE.DynamicDrawUsage);

    return new SculptGeometry(mesh, rootObject, sourceGeo, editableGeo);
  }

  /**
   * Computes current morph-adjusted base positions (before sculpt layers) in bind space,
   * without baking active morphs into the sculpt deltas.
   */
  refreshMorphBase(): void {
    this.morphBasePositions.set(this.originalBindPositions);
    this.morphBaseNormals.set(this.originalBindNormals);

    const morphPosAttrs = this.editableGeometry.morphAttributes.position as THREE.BufferAttribute[] | undefined;
    const morphNormAttrs = this.editableGeometry.morphAttributes.normal as THREE.BufferAttribute[] | undefined;
    const influences = this.mesh.morphTargetInfluences;
    if (!morphPosAttrs || !influences) return;

    const relative = Boolean(this.editableGeometry.morphTargetsRelative);
    let activeSum = 0;
    const active: Array<{ idx: number; w: number }> = [];
    for (let i = 0; i < morphPosAttrs.length; i++) {
      const w = influences[i] ?? 0;
      if (Math.abs(w) > 1e-6) {
        active.push({ idx: i, w });
        activeSum += w;
      }
    }
    if (active.length === 0) return;

    if (!relative) {
      const baseScale = 1 - activeSum;
      for (let i = 0; i < this.vertexCount * 3; i++) {
        this.morphBasePositions[i] = this.morphBasePositions[i]! * baseScale;
        this.morphBaseNormals[i] = this.morphBaseNormals[i]! * baseScale;
      }
    }
    for (const { idx, w } of active) {
      const mp = morphPosAttrs[idx];
      if (mp) {
        for (let i = 0; i < this.vertexCount; i++) {
          this.morphBasePositions[i * 3] = this.morphBasePositions[i * 3]! + mp.getX(i) * w;
          this.morphBasePositions[i * 3 + 1] = this.morphBasePositions[i * 3 + 1]! + mp.getY(i) * w;
          this.morphBasePositions[i * 3 + 2] = this.morphBasePositions[i * 3 + 2]! + mp.getZ(i) * w;
        }
      }
      const mn = morphNormAttrs?.[idx];
      if (mn) {
        for (let i = 0; i < this.vertexCount; i++) {
          this.morphBaseNormals[i * 3] = this.morphBaseNormals[i * 3]! + mn.getX(i) * w;
          this.morphBaseNormals[i * 3 + 1] = this.morphBaseNormals[i * 3 + 1]! + mn.getY(i) * w;
          this.morphBaseNormals[i * 3 + 2] = this.morphBaseNormals[i * 3 + 2]! + mn.getZ(i) * w;
        }
      }
    }
  }

  /**
   * Re-evaluates resolved bind positions from `originalBindPositions` + active sculpt layers,
   * writes them into `editableGeometry` position buffer, and recomputes normals.
   */
  applyLayers(layers: readonly SculptLayerData[], dirtyLogicalIndices?: Iterable<number>): void {
    const posAttr = this.editableGeometry.getAttribute('position') as THREE.BufferAttribute;

    if (dirtyLogicalIndices) {
      const rawDirty: number[] = [];
      for (const lid of dirtyLogicalIndices) {
        const rawList = this.logicalToRaw[lid];
        if (!rawList) continue;
        for (const vi of rawList) {
          let x = this.originalBindPositions[vi * 3]!;
          let y = this.originalBindPositions[vi * 3 + 1]!;
          let z = this.originalBindPositions[vi * 3 + 2]!;
          for (const layer of layers) {
            if (!layer.visible || !layer.enabled || Math.abs(layer.strength) < 1e-6) continue;
            x += layer.deltas[vi * 3]! * layer.strength;
            y += layer.deltas[vi * 3 + 1]! * layer.strength;
            z += layer.deltas[vi * 3 + 2]! * layer.strength;
          }
          this.resolvedBindPositions[vi * 3] = x;
          this.resolvedBindPositions[vi * 3 + 1] = y;
          this.resolvedBindPositions[vi * 3 + 2] = z;
          posAttr.setXYZ(vi, x, y, z);
          rawDirty.push(vi);
        }
      }
      posAttr.needsUpdate = true;
      this.recomputeNormalsForVertices(rawDirty);
    } else {
      this.resolvedBindPositions.set(this.originalBindPositions);
      for (const layer of layers) {
        if (!layer.visible || !layer.enabled || Math.abs(layer.strength) < 1e-6) continue;
        const s = layer.strength;
        const d = layer.deltas;
        for (let i = 0; i < this.vertexCount * 3; i++) {
          this.resolvedBindPositions[i] = this.resolvedBindPositions[i]! + d[i]! * s;
        }
      }
      for (let i = 0; i < this.vertexCount; i++) {
        posAttr.setXYZ(
          i,
          this.resolvedBindPositions[i * 3]!,
          this.resolvedBindPositions[i * 3 + 1]!,
          this.resolvedBindPositions[i * 3 + 2]!,
        );
      }
      posAttr.needsUpdate = true;
      this.recomputeAllNormals();
    }

    this.editableGeometry.computeBoundingBox();
    this.editableGeometry.computeBoundingSphere();
  }

  /**
   * Recomputes smooth seam-welded vertex normals for only triangles touching `rawVertices` + 1-ring.
   */
  recomputeNormalsForVertices(rawVertices: Iterable<number>): void {
    const normAttr = this.editableGeometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    if (!normAttr) return;

    const dirtyLogical = new Set<number>();
    const dirtyTris = new Set<number>();

    for (const vi of rawVertices) {
      const lid = this.logicalVertexId[vi];
      if (lid === undefined) continue;
      dirtyLogical.add(lid);
      for (const nb of this.logicalNeighbors[lid] ?? []) dirtyLogical.add(nb);
    }
    for (const lid of dirtyLogical) {
      for (const r of this.logicalToRaw[lid] ?? []) {
        for (const t of this.vertTriangles[r] ?? []) dirtyTris.add(t);
      }
    }

    const accumX = new Map<number, number>();
    const accumY = new Map<number, number>();
    const accumZ = new Map<number, number>();
    for (const lid of dirtyLogical) {
      accumX.set(lid, 0);
      accumY.set(lid, 0);
      accumZ.set(lid, 0);
    }

    const p = this.resolvedBindPositions;
    for (const t of dirtyTris) {
      const i0 = this.indices[t * 3]!;
      const i1 = this.indices[t * 3 + 1]!;
      const i2 = this.indices[t * 3 + 2]!;
      const ax = p[i0 * 3]!, ay = p[i0 * 3 + 1]!, az = p[i0 * 3 + 2]!;
      const bx = p[i1 * 3]!, by = p[i1 * 3 + 1]!, bz = p[i1 * 3 + 2]!;
      const cx = p[i2 * 3]!, cy = p[i2 * 3 + 1]!, cz = p[i2 * 3 + 2]!;
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;

      for (const vi of [i0, i1, i2]) {
        const lid = this.logicalVertexId[vi]!;
        if (!accumX.has(lid)) continue;
        accumX.set(lid, accumX.get(lid)! + nx);
        accumY.set(lid, accumY.get(lid)! + ny);
        accumZ.set(lid, accumZ.get(lid)! + nz);
      }
    }

    for (const lid of dirtyLogical) {
      const sx = accumX.get(lid) ?? 0;
      const sy = accumY.get(lid) ?? 0;
      const sz = accumZ.get(lid) ?? 0;
      const len = Math.hypot(sx, sy, sz);
      const nx = len > 1e-10 ? sx / len : 0;
      const ny = len > 1e-10 ? sy / len : 1;
      const nz = len > 1e-10 ? sz / len : 0;
      for (const r of this.logicalToRaw[lid] ?? []) {
        this.resolvedBindNormals[r * 3] = nx;
        this.resolvedBindNormals[r * 3 + 1] = ny;
        this.resolvedBindNormals[r * 3 + 2] = nz;
        normAttr.setXYZ(r, nx, ny, nz);
      }
    }
    normAttr.needsUpdate = true;
  }

  recomputeAllNormals(): void {
    const normAttr = this.editableGeometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    if (!normAttr) return;

    const accum = new Float32Array(this.logicalCount * 3);
    const p = this.resolvedBindPositions;
    for (let t = 0; t < this.triangleCount; t++) {
      const i0 = this.indices[t * 3]!;
      const i1 = this.indices[t * 3 + 1]!;
      const i2 = this.indices[t * 3 + 2]!;
      const ax = p[i0 * 3]!, ay = p[i0 * 3 + 1]!, az = p[i0 * 3 + 2]!;
      const bx = p[i1 * 3]!, by = p[i1 * 3 + 1]!, bz = p[i1 * 3 + 2]!;
      const cx = p[i2 * 3]!, cy = p[i2 * 3 + 1]!, cz = p[i2 * 3 + 2]!;
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;

      for (const vi of [i0, i1, i2]) {
        const lid = this.logicalVertexId[vi]!;
        accum[lid * 3] = accum[lid * 3]! + nx;
        accum[lid * 3 + 1] = accum[lid * 3 + 1]! + ny;
        accum[lid * 3 + 2] = accum[lid * 3 + 2]! + nz;
      }
    }

    for (let lid = 0; lid < this.logicalCount; lid++) {
      const sx = accum[lid * 3]!;
      const sy = accum[lid * 3 + 1]!;
      const sz = accum[lid * 3 + 2]!;
      const len = Math.hypot(sx, sy, sz);
      const nx = len > 1e-10 ? sx / len : 0;
      const ny = len > 1e-10 ? sy / len : 1;
      const nz = len > 1e-10 ? sz / len : 0;
      for (const r of this.logicalToRaw[lid]!) {
        this.resolvedBindNormals[r * 3] = nx;
        this.resolvedBindNormals[r * 3 + 1] = ny;
        this.resolvedBindNormals[r * 3 + 2] = nz;
        normAttr.setXYZ(r, nx, ny, nz);
      }
    }
    normAttr.needsUpdate = true;
  }

  /**
   * Returns current scale factor between bind space and character editing space (rootObject local space).
   */
  getCharacterScale(): number {
    this.rootObject.updateMatrixWorld(true);
    return Math.max(0.1, this.rootObject.scale.x);
  }

  /**
   * Evaluates current positions in character editing space (rootObject local space, meters, Y=0 floor, +Y up, +Z forward, +X left)
   * with active morphs applied, for raycasting & brush distance queries.
   */
  computeCharacterSpacePositions(out?: Float32Array): Float32Array {
    const target = out && out.length === this.vertexCount * 3 ? out : new Float32Array(this.vertexCount * 3);
    this.mesh.updateWorldMatrix(true, false);
    this.rootObject.updateMatrixWorld(true);
    const rootInv = new THREE.Matrix4().copy(this.rootObject.matrixWorld).invert();
    const localToChar = new THREE.Matrix4().multiplyMatrices(rootInv, this.mesh.matrixWorld);

    const morphPosAttrs = this.editableGeometry.morphAttributes.position as THREE.BufferAttribute[] | undefined;
    const influences = this.mesh.morphTargetInfluences;
    const relative = Boolean(this.editableGeometry.morphTargetsRelative);
    const active: Array<{ idx: number; w: number }> = [];
    let sumW = 0;
    if (morphPosAttrs && influences) {
      for (let i = 0; i < morphPosAttrs.length; i++) {
        const w = influences[i] ?? 0;
        if (Math.abs(w) > 1e-6) {
          active.push({ idx: i, w });
          sumW += w;
        }
      }
    }

    const v = new THREE.Vector3();
    for (let i = 0; i < this.vertexCount; i++) {
      let x = this.resolvedBindPositions[i * 3]!;
      let y = this.resolvedBindPositions[i * 3 + 1]!;
      let z = this.resolvedBindPositions[i * 3 + 2]!;
      if (active.length > 0 && morphPosAttrs) {
        if (!relative) {
          const bs = 1 - sumW;
          x *= bs;
          y *= bs;
          z *= bs;
        }
        for (const { idx, w } of active) {
          const mp = morphPosAttrs[idx];
          if (mp) {
            x += mp.getX(i) * w;
            y += mp.getY(i) * w;
            z += mp.getZ(i) * w;
          }
        }
      }
      v.set(x, y, z).applyMatrix4(localToChar);
      target[i * 3] = v.x;
      target[i * 3 + 1] = v.y;
      target[i * 3 + 2] = v.z;
    }
    return target;
  }

  /**
   * Returns a cached TriangleBVH in world space (rebuilt when `revision` changes).
   */
  getWorldBVH(revision: number, worldPositions?: Float32Array): { bvh: TriangleBVH; positions: Float32Array } {
    if (this.bvh && this.bvhPositions && this.bvhRevision === revision) {
      return { bvh: this.bvh, positions: this.bvhPositions };
    }
    const pos = worldPositions ?? this.computeWorldSpacePositions();
    this.bvhPositions = pos;
    this.bvh = new TriangleBVH(pos, this.indices, 10);
    this.bvhRevision = revision;
    return { bvh: this.bvh, positions: pos };
  }

  invalidateBVH(): void {
    this.bvhRevision = -1;
  }

  computeWorldSpacePositions(out?: Float32Array): Float32Array {
    const target = out && out.length === this.vertexCount * 3 ? out : new Float32Array(this.vertexCount * 3);
    this.mesh.updateWorldMatrix(true, false);
    const mw = this.mesh.matrixWorld;
    const morphPosAttrs = this.editableGeometry.morphAttributes.position as THREE.BufferAttribute[] | undefined;
    const influences = this.mesh.morphTargetInfluences;
    const relative = Boolean(this.editableGeometry.morphTargetsRelative);
    const active: Array<{ idx: number; w: number }> = [];
    let sumW = 0;
    if (morphPosAttrs && influences) {
      for (let i = 0; i < morphPosAttrs.length; i++) {
        const w = influences[i] ?? 0;
        if (Math.abs(w) > 1e-6) {
          active.push({ idx: i, w });
          sumW += w;
        }
      }
    }

    const v = new THREE.Vector3();
    for (let i = 0; i < this.vertexCount; i++) {
      let x = this.resolvedBindPositions[i * 3]!;
      let y = this.resolvedBindPositions[i * 3 + 1]!;
      let z = this.resolvedBindPositions[i * 3 + 2]!;
      if (active.length > 0 && morphPosAttrs) {
        if (!relative) {
          const bs = 1 - sumW;
          x *= bs;
          y *= bs;
          z *= bs;
        }
        for (const { idx, w } of active) {
          const mp = morphPosAttrs[idx];
          if (mp) {
            x += mp.getX(i) * w;
            y += mp.getY(i) * w;
            z += mp.getZ(i) * w;
          }
        }
      }
      v.set(x, y, z).applyMatrix4(mw);
      target[i * 3] = v.x;
      target[i * 3 + 1] = v.y;
      target[i * 3 + 2] = v.z;
    }
    return target;
  }

  /**
   * Collects logical vertices within `radiusWorld` of `seedRawVertex` using surface-connected geodesic BFS
   * (when `connectedOnly` is true) so brushes on the arm never bleed onto the nearby torso.
   */
  collectLogicalVerticesWithinRadius(
    seedRawVertex: number,
    centerWorld: THREE.Vector3,
    radiusWorld: number,
    worldPositions: Float32Array,
    connectedOnly: boolean,
  ): Array<{ logicalId: number; geodesicDist: number; euclideanDist: number }> {
    const results: Array<{ logicalId: number; geodesicDist: number; euclideanDist: number }> = [];
    const rSq = radiusWorld * radiusWorld;

    if (!connectedOnly) {
      for (let lid = 0; lid < this.logicalCount; lid++) {
        const rep = this.logicalToRaw[lid]![0]!;
        const dx = worldPositions[rep * 3]! - centerWorld.x;
        const dy = worldPositions[rep * 3 + 1]! - centerWorld.y;
        const dz = worldPositions[rep * 3 + 2]! - centerWorld.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq <= rSq) {
          const d = Math.sqrt(dSq);
          results.push({ logicalId: lid, geodesicDist: d, euclideanDist: d });
        }
      }
      return results;
    }

    const seedLid = this.logicalVertexId[seedRawVertex];
    if (seedLid === undefined) return results;

    const visited = new Map<number, number>();
    const queue: Array<{ lid: number; gDist: number }> = [];

    const seedRep = this.logicalToRaw[seedLid]![0]!;
    const sdx = worldPositions[seedRep * 3]! - centerWorld.x;
    const sdy = worldPositions[seedRep * 3 + 1]! - centerWorld.y;
    const sdz = worldPositions[seedRep * 3 + 2]! - centerWorld.z;
    const seedEuc = Math.hypot(sdx, sdy, sdz);

    visited.set(seedLid, seedEuc);
    queue.push({ lid: seedLid, gDist: seedEuc });

    let head = 0;
    const maxGeo = radiusWorld * 1.45; // allow mild surface curvature while blocking across-gap jumps
    while (head < queue.length) {
      const cur = queue[head++]!;
      const curRep = this.logicalToRaw[cur.lid]![0]!;
      const cx = worldPositions[curRep * 3]!;
      const cy = worldPositions[curRep * 3 + 1]!;
      const cz = worldPositions[curRep * 3 + 2]!;

      const euc = Math.hypot(cx - centerWorld.x, cy - centerWorld.y, cz - centerWorld.z);
      if (euc <= radiusWorld) {
        results.push({
          logicalId: cur.lid,
          geodesicDist: Math.min(radiusWorld, Math.max(euc, cur.gDist)),
          euclideanDist: euc,
        });
      }

      for (const nbLid of this.logicalNeighbors[cur.lid]!) {
        const nbRep = this.logicalToRaw[nbLid]![0]!;
        const nx = worldPositions[nbRep * 3]!;
        const ny = worldPositions[nbRep * 3 + 1]!;
        const nz = worldPositions[nbRep * 3 + 2]!;
        const edgeLen = Math.hypot(nx - cx, ny - cy, nz - cz);
        const nextGeo = cur.gDist + edgeLen;
        if (nextGeo > maxGeo) continue;
        const nbEucSq = (nx - centerWorld.x) ** 2 + (ny - centerWorld.y) ** 2 + (nz - centerWorld.z) ** 2;
        if (nbEucSq > rSq * 1.35) continue;

        const prevBest = visited.get(nbLid);
        if (prevBest === undefined || nextGeo < prevBest) {
          visited.set(nbLid, nextGeo);
          queue.push({ lid: nbLid, gDist: nextGeo });
        }
      }
    }

    return results;
  }

  /**
   * Restores the original template geometry onto `mesh` when discarding changes.
   */
  restoreOriginalGeometryToMesh(): void {
    if (this.mesh.geometry !== this.sourceGeometry) {
      this.editableGeometry.dispose();
      this.mesh.geometry = this.sourceGeometry;
      delete this.mesh.userData.__sculptIsolatedGeometry;
    }
  }
}
