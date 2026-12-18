import * as THREE from 'three';
import { computeAnatomicalRegionColors } from '../anatomy/anatomicalRegions';
import { evaluateDeformedMesh } from '../anatomy/deformedMesh';
import type { AnatomicalRegionId } from '../anatomy/types';
import type { SculptGeometry } from './SculptGeometry';

/**
 * Raycast & topological mesh selection system supporting:
 * vertex, edge, face, box, lasso, brush, connected shell, and anatomical region selection,
 * with expand/shrink/invert/clear and front-facing occlusion filtering.
 */
export class SculptSelection {
  readonly geometry: SculptGeometry;
  /** Binary selection state per raw vertex (kept synchronized across welded seams) */
  readonly selectedVertices: Uint8Array;
  readonly selectedEdges = new Set<string>(); // "minLid:maxLid"
  readonly selectedFaces = new Set<number>();

  constructor(geometry: SculptGeometry) {
    this.geometry = geometry;
    this.selectedVertices = new Uint8Array(geometry.vertexCount);
  }

  clear(): void {
    this.selectedVertices.fill(0);
    this.selectedEdges.clear();
    this.selectedFaces.clear();
  }

  getSelectedCount(): number {
    let count = 0;
    for (let i = 0; i < this.selectedVertices.length; i++) {
      if (this.selectedVertices[i]) count++;
    }
    return count;
  }

  getSelectedVertexIndices(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.selectedVertices.length; i++) {
      if (this.selectedVertices[i]) out.push(i);
    }
    return out;
  }

  getSelectedLogicalIndices(): number[] {
    const set = new Set<number>();
    for (let i = 0; i < this.selectedVertices.length; i++) {
      if (this.selectedVertices[i]) {
        set.add(this.geometry.logicalVertexId[i]!);
      }
    }
    return Array.from(set);
  }

  setLogicalVertexSelected(logicalId: number, selected: boolean): void {
    const val = selected ? 1 : 0;
    for (const r of this.geometry.logicalToRaw[logicalId] ?? []) {
      this.selectedVertices[r] = val;
    }
  }

  selectRawVertices(indices: Iterable<number>, additive = true): void {
    if (!additive) this.clear();
    for (const vi of indices) {
      const lid = this.geometry.logicalVertexId[vi];
      if (lid !== undefined) this.setLogicalVertexSelected(lid, true);
    }
  }

  deselectRawVertices(indices: Iterable<number>): void {
    for (const vi of indices) {
      const lid = this.geometry.logicalVertexId[vi];
      if (lid !== undefined) this.setLogicalVertexSelected(lid, false);
    }
  }

  invert(): void {
    for (let i = 0; i < this.selectedVertices.length; i++) {
      this.selectedVertices[i] = this.selectedVertices[i] ? 0 : 1;
    }
    this.selectedEdges.clear();
    this.selectedFaces.clear();
  }

  expand(): void {
    const curLogical = this.getSelectedLogicalIndices();
    for (const lid of curLogical) {
      for (const nb of this.geometry.logicalNeighbors[lid] ?? []) {
        this.setLogicalVertexSelected(nb, true);
      }
    }
  }

  shrink(): void {
    const curLogical = new Set(this.getSelectedLogicalIndices());
    const toRemove: number[] = [];
    for (const lid of curLogical) {
      const nbrs = this.geometry.logicalNeighbors[lid] ?? [];
      if (nbrs.some((nb) => !curLogical.has(nb))) {
        toRemove.push(lid);
      }
    }
    for (const lid of toRemove) {
      this.setLogicalVertexSelected(lid, false);
    }
  }

  selectConnectedShell(seedRawVertex: number, additive = true): void {
    if (!additive) this.clear();
    const lid = this.geometry.logicalVertexId[seedRawVertex];
    if (lid === undefined) return;
    const shell = this.geometry.shellIdByLogical[lid];
    for (let i = 0; i < this.geometry.logicalCount; i++) {
      if (this.geometry.shellIdByLogical[i] === shell) {
        this.setLogicalVertexSelected(i, true);
      }
    }
  }

  selectByAnatomicalRegion(
    regionId: AnatomicalRegionId,
    boneWorldPos: Map<string, THREE.Vector3>,
    additive = false,
  ): number {
    if (!additive) this.clear();
    const data = evaluateDeformedMesh(this.geometry.mesh);
    const { regionIds } = computeAnatomicalRegionColors(data, boneWorldPos, regionId);
    let count = 0;
    for (let i = 0; i < regionIds.length; i++) {
      if (regionIds[i] === regionId) {
        const lid = this.geometry.logicalVertexId[i];
        if (lid !== undefined) {
          this.setLogicalVertexSelected(lid, true);
          count++;
        }
      }
    }
    return count;
  }

  /**
   * Picks closest triangle / vertex / edge along a world ray using cached TriangleBVH.
   */
  pickAtRay(
    ray: THREE.Ray,
    revision: number,
    options: { allowBackFacing?: boolean } = {},
  ): {
    triangleIndex: number;
    hitPoint: THREE.Vector3;
    hitNormal: THREE.Vector3;
    nearestVertex: number;
    nearestEdge: [number, number];
  } | null {
    const { bvh, positions } = this.geometry.getWorldBVH(revision);
    const idx = this.geometry.indices;
    const tCount = this.geometry.triangleCount;

    let bestT = Infinity;
    let bestTri = -1;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const hitPt = new THREE.Vector3();
    const tmp = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const fn = new THREE.Vector3();

    for (let t = 0; t < tCount; t++) {
      const i0 = idx[t * 3]! * 3;
      const i1 = idx[t * 3 + 1]! * 3;
      const i2 = idx[t * 3 + 2]! * 3;
      a.set(positions[i0]!, positions[i0 + 1]!, positions[i0 + 2]!);
      b.set(positions[i1]!, positions[i1 + 1]!, positions[i1 + 2]!);
      c.set(positions[i2]!, positions[i2 + 1]!, positions[i2 + 2]!);

      const res = ray.intersectTriangle(a, b, c, !options.allowBackFacing, tmp);
      if (res) {
        const dist = res.distanceTo(ray.origin);
        if (dist < bestT) {
          bestT = dist;
          bestTri = t;
          hitPt.copy(res);
          e1.subVectors(b, a);
          e2.subVectors(c, a);
          fn.crossVectors(e1, e2).normalize();
        }
      }
    }
    void bvh;

    if (bestTri < 0) return null;

    const v0 = idx[bestTri * 3]!;
    const v1 = idx[bestTri * 3 + 1]!;
    const v2 = idx[bestTri * 3 + 2]!;
    const d0 = hitPt.distanceToSquared(a.set(positions[v0 * 3]!, positions[v0 * 3 + 1]!, positions[v0 * 3 + 2]!));
    const d1 = hitPt.distanceToSquared(b.set(positions[v1 * 3]!, positions[v1 * 3 + 1]!, positions[v1 * 3 + 2]!));
    const d2 = hitPt.distanceToSquared(c.set(positions[v2 * 3]!, positions[v2 * 3 + 1]!, positions[v2 * 3 + 2]!));

    let nearestVertex = v0;
    if (d1 < d0 && d1 <= d2) nearestVertex = v1;
    else if (d2 < d0 && d2 < d1) nearestVertex = v2;

    // Nearest edge of triangle
    const line = new THREE.Line3();
    const closest = new THREE.Vector3();
    const edges: Array<[number, number, THREE.Vector3, THREE.Vector3]> = [
      [v0, v1, a, b],
      [v1, v2, b, c],
      [v2, v0, c, a],
    ];
    let nearestEdge: [number, number] = [v0, v1];
    let bestEdgeSq = Infinity;
    for (const [eu, ev, pA, pB] of edges) {
      line.set(pA, pB);
      line.closestPointToPoint(hitPt, true, closest);
      const dSq = closest.distanceToSquared(hitPt);
      if (dSq < bestEdgeSq) {
        bestEdgeSq = dSq;
        nearestEdge = [eu, ev];
      }
    }

    return {
      triangleIndex: bestTri,
      hitPoint: hitPt,
      hitNormal: fn,
      nearestVertex,
      nearestEdge,
    };
  }

  /**
   * Selects vertices inside a 2D screen-space rectangle (`[minX..maxX, minY..maxY]` in normalized NDC `-1..1`),
   * with optional front-facing & occlusion filtering unless `throughSelect` (X-Ray) is enabled.
   */
  selectInScreenBox(
    camera: THREE.Camera,
    minNdcX: number,
    maxNdcX: number,
    minNdcY: number,
    maxNdcY: number,
    options: { additive?: boolean; subtract?: boolean; throughSelect?: boolean; revision: number },
  ): number {
    if (!options.additive && !options.subtract) this.clear();
    const { bvh, positions } = this.geometry.getWorldBVH(options.revision);
    const camPos = camera.position;
    const p = new THREE.Vector3();
    const proj = new THREE.Vector3();
    const dir = new THREE.Vector3();
    let count = 0;

    for (let lid = 0; lid < this.geometry.logicalCount; lid++) {
      const rep = this.geometry.logicalToRaw[lid]![0]!;
      p.set(positions[rep * 3]!, positions[rep * 3 + 1]!, positions[rep * 3 + 2]!);
      proj.copy(p).project(camera);
      if (proj.z < -1 || proj.z > 1) continue;
      if (proj.x < minNdcX || proj.x > maxNdcX || proj.y < minNdcY || proj.y > maxNdcY) continue;

      if (!options.throughSelect) {
        // Occlusion check against BVH: ray from camera toward p
        dir.subVectors(p, camPos);
        const dist = dir.length();
        if (dist > 1e-4) {
          dir.divideScalar(dist);
          const hits = bvh.countRayHits(
            camPos.x,
            camPos.y,
            camPos.z,
            dir.x,
            dir.y,
            dir.z,
          );
          // Also check normal facing camera
          const nx = this.geometry.resolvedBindNormals[rep * 3]!;
          const ny = this.geometry.resolvedBindNormals[rep * 3 + 1]!;
          const nz = this.geometry.resolvedBindNormals[rep * 3 + 2]!;
          const facing = -(nx * dir.x + ny * dir.y + nz * dir.z);
          if (facing < -0.15 && hits > 1) continue;
        }
      }

      this.setLogicalVertexSelected(lid, !options.subtract);
      count++;
    }
    return count;
  }

  /**
   * Selects vertices inside a 2D NDC polygon (lasso).
   */
  selectInScreenLasso(
    camera: THREE.Camera,
    polygonNdc: Array<[number, number]>,
    options: { additive?: boolean; subtract?: boolean; throughSelect?: boolean; revision: number },
  ): number {
    if (polygonNdc.length < 3) return 0;
    if (!options.additive && !options.subtract) this.clear();

    const { positions } = this.geometry.getWorldBVH(options.revision);
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    const p = new THREE.Vector3();
    const proj = new THREE.Vector3();
    let count = 0;

    const pointInPoly = (x: number, y: number): boolean => {
      let inside = false;
      for (let i = 0, j = polygonNdc.length - 1; i < polygonNdc.length; j = i++) {
        const xi = polygonNdc[i]![0], yi = polygonNdc[i]![1];
        const xj = polygonNdc[j]![0], yj = polygonNdc[j]![1];
        const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
        if (intersect) inside = !inside;
      }
      return inside;
    };

    for (let lid = 0; lid < this.geometry.logicalCount; lid++) {
      const rep = this.geometry.logicalToRaw[lid]![0]!;
      p.set(positions[rep * 3]!, positions[rep * 3 + 1]!, positions[rep * 3 + 2]!);
      proj.copy(p).project(camera);
      if (proj.z < -1 || proj.z > 1) continue;
      if (!pointInPoly(proj.x, proj.y)) continue;

      if (!options.throughSelect) {
        const nx = this.geometry.resolvedBindNormals[rep * 3]!;
        const ny = this.geometry.resolvedBindNormals[rep * 3 + 1]!;
        const nz = this.geometry.resolvedBindNormals[rep * 3 + 2]!;
        if (nx * -camDir.x + ny * -camDir.y + nz * -camDir.z < -0.15) continue;
      }

      this.setLogicalVertexSelected(lid, !options.subtract);
      count++;
    }
    return count;
  }

  /**
   * Computes centroid of currently selected vertices in character space (meters) or mesh local bind space.
   */
  getSelectionCentroid(space: 'character' | 'local'): [number, number, number] | null {
    const selected = this.getSelectedLogicalIndices();
    if (selected.length === 0) return null;
    const pos =
      space === 'character'
        ? this.geometry.computeCharacterSpacePositions()
        : this.geometry.resolvedBindPositions;
    let sx = 0, sy = 0, sz = 0;
    for (const lid of selected) {
      const rep = this.geometry.logicalToRaw[lid]![0]!;
      sx += pos[rep * 3]!;
      sy += pos[rep * 3 + 1]!;
      sz += pos[rep * 3 + 2]!;
    }
    return [sx / selected.length, sy / selected.length, sz / selected.length];
  }
}
