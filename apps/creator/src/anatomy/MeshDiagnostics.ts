import * as THREE from 'three';
import type { DeformedMeshData } from './deformedMesh';
import { quantizeKey, TriangleBVH } from './spatial';
import type { MeshDiagnosticIssue, MeshStatsSummary } from './types';

function centroid(pos: Float32Array, verts: number[]): [number, number, number] | null {
  if (verts.length === 0) return null;
  let sx = 0, sy = 0, sz = 0;
  for (const vi of verts) {
    sx += pos[vi * 3]!;
    sy += pos[vi * 3 + 1]!;
    sz += pos[vi * 3 + 2]!;
  }
  return [sx / verts.length, sy / verts.length, sz / verts.length];
}

export function collectMeshStats(data: DeformedMeshData): MeshStatsSummary {
  const geo = data.mesh.geometry;
  let uvSetCount = 0;
  for (const key of Object.keys(geo.attributes)) {
    if (key === 'uv' || key.startsWith('uv')) uvSetCount++;
  }
  const skinned = data.mesh as THREE.SkinnedMesh;
  const boneCount = skinned.isSkinnedMesh && skinned.skeleton ? skinned.skeleton.bones.length : 0;
  const morphTargetCount = geo.morphAttributes.position?.length ?? 0;
  const hasQuadMeta = Boolean(
    geo.userData?.quadEdges || geo.userData?.quads || geo.getAttribute('_quadEdge'),
  );
  return {
    meshName: data.name,
    category: data.category,
    vertexCount: data.vertexCount,
    triangleCount: data.triangleCount,
    boneCount,
    morphTargetCount,
    uvSetCount,
    topologyLabel: hasQuadMeta ? 'Quad metadata detected' : 'Triangulated (glTF)',
    hasSkinning: data.hasSkinning,
    hasFaceZone: Boolean(geo.getAttribute('_facezone')),
  };
}

/**
 * Runs real on-demand geometry diagnostics on deformed mesh data.
 * Never modifies original geometry.
 */
export function analyzeMeshDiagnostics(
  data: DeformedMeshData,
  options?: { hardEdgeAngleDeg?: number; skipSelfIntersection?: boolean },
): {
  issues: MeshDiagnosticIssue[];
  invertedFaceMask: Uint8Array;
  degenerateFaceMask: Uint8Array;
} {
  const issues: MeshDiagnosticIssue[] = [];
  const { positions: pos, indices: idx, vertexCount, triangleCount, name } = data;
  const invertedFaceMask = new Uint8Array(triangleCount);
  const degenerateFaceMask = new Uint8Array(triangleCount);
  const idPrefix = `${name}:`;

  // Build spatial weld map (accounts for intentional UV seams when checking topology)
  const weldTol = 1e-5;
  const weldMap = new Map<string, number>();
  const remap = new Int32Array(vertexCount);
  const rawPosCounts = new Map<string, number[]>();
  const referenced = new Uint8Array(vertexCount);

  for (let i = 0; i < vertexCount; i++) {
    const x = pos[i * 3]!, y = pos[i * 3 + 1]!, z = pos[i * 3 + 2]!;
    const key = quantizeKey(x, y, z, weldTol);
    const group = rawPosCounts.get(key);
    if (group) group.push(i);
    else rawPosCounts.set(key, [i]);

    let wId = weldMap.get(key);
    if (wId === undefined) {
      wId = i;
      weldMap.set(key, wId);
    }
    remap[i] = wId;
  }

  // 1. Duplicate vertices (distinguish UV/normal seam splits from true duplicates)
  const uv = data.mesh.geometry.getAttribute('uv');
  const norm = data.mesh.geometry.getAttribute('normal');
  const trueDupVerts: number[] = [];
  let seamSplits = 0;
  for (const group of rawPosCounts.values()) {
    if (group.length < 2) continue;
    let sameAttr = false;
    for (let a = 0; a < group.length; a++) {
      for (let b = a + 1; b < group.length; b++) {
        const va = group[a]!, vb = group[b]!;
        const uvSame = !uv || (Math.abs(uv.getX(va) - uv.getX(vb)) < 1e-4 && Math.abs(uv.getY(va) - uv.getY(vb)) < 1e-4);
        const nSame = !norm || (
          norm.getX(va) * norm.getX(vb) + norm.getY(va) * norm.getY(vb) + norm.getZ(va) * norm.getZ(vb) > 0.995
        );
        if (uvSame && nSame) {
          trueDupVerts.push(vb);
          sameAttr = true;
        }
      }
    }
    if (!sameAttr) seamSplits += group.length - 1;
  }
  if (trueDupVerts.length > 0) {
    issues.push({
      id: `${idPrefix}dup`,
      severity: trueDupVerts.length > 50 ? 'warning' : 'info',
      category: 'duplicateVertices',
      meshName: name,
      title: `${trueDupVerts.length} duplicate vertices (identical UV/normal)`,
      description: `Excluded ${seamSplits} expected UV/normal seam splits.`,
      count: trueDupVerts.length,
      focusPoint: centroid(pos, trueDupVerts.slice(0, 64)),
      vertexIndices: trueDupVerts.slice(0, 200),
      faceIndices: [],
      edgePairs: [],
    });
  } else if (seamSplits > 0) {
    issues.push({
      id: `${idPrefix}seam`,
      severity: 'info',
      category: 'duplicateVertices',
      meshName: name,
      title: `${seamSplits} intentional UV/normal seam splits`,
      description: 'Coincident vertex positions with distinct UVs or split normals (normal for glTF).',
      count: seamSplits,
      focusPoint: null,
      vertexIndices: [],
      faceIndices: [],
      edgePairs: [],
      intentionalCandidate: true,
    });
  }

  // 2. Degenerate faces & triangle stretching & edge adjacency
  const degenerateFaces: number[] = [];
  const stretchedFaces: number[] = [];
  const triNormals = new Float32Array(triangleCount * 3);
  const triCentroids = new Float32Array(triangleCount * 3);
  interface DirectedEdge { face: number; uOrig: number; vOrig: number; dirSign: number }
  const edgeMap = new Map<string, DirectedEdge[]>();
  const ufParent = Int32Array.from({ length: vertexCount }, (_, i) => i);
  const findUF = (x: number): number => {
    while (ufParent[x] !== x) {
      ufParent[x] = ufParent[ufParent[x]!]!;
      x = ufParent[x]!;
    }
    return x;
  };
  const unionUF = (a: number, b: number) => {
    const ra = findUF(a), rb = findUF(b);
    if (ra !== rb) ufParent[ra] = rb;
  };

  for (let t = 0; t < triangleCount; t++) {
    const i0 = idx[t * 3]!, i1 = idx[t * 3 + 1]!, i2 = idx[t * 3 + 2]!;
    referenced[i0] = 1; referenced[i1] = 1; referenced[i2] = 1;
    const w0 = remap[i0]!, w1 = remap[i1]!, w2 = remap[i2]!;
    unionUF(w0, w1); unionUF(w1, w2);

    const ax = pos[i0 * 3]!, ay = pos[i0 * 3 + 1]!, az = pos[i0 * 3 + 2]!;
    const bx = pos[i1 * 3]!, by = pos[i1 * 3 + 1]!, bz = pos[i1 * 3 + 2]!;
    const cx = pos[i2 * 3]!, cy = pos[i2 * 3 + 1]!, cz = pos[i2 * 3 + 2]!;

    triCentroids[t * 3] = (ax + bx + cx) / 3;
    triCentroids[t * 3 + 1] = (ay + by + cy) / 3;
    triCentroids[t * 3 + 2] = (az + bz + cz) / 3;

    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const e3x = cx - bx, e3y = cy - by, e3z = cz - bz;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const doubleArea = Math.hypot(nx, ny, nz);

    if (w0 === w1 || w1 === w2 || w2 === w0 || doubleArea < 1e-8) {
      degenerateFaceMask[t] = 1;
      degenerateFaces.push(t);
    } else {
      triNormals[t * 3] = nx / doubleArea;
      triNormals[t * 3 + 1] = ny / doubleArea;
      triNormals[t * 3 + 2] = nz / doubleArea;

      const l1 = Math.hypot(e1x, e1y, e1z);
      const l2 = Math.hypot(e2x, e2y, e2z);
      const l3 = Math.hypot(e3x, e3y, e3z);
      const minL = Math.min(l1, l2, l3);
      const maxL = Math.max(l1, l2, l3);
      const aspect = (maxL * (l1 + l2 + l3)) / Math.max(1e-12, 2 * doubleArea);
      if (minL > 1e-6 && aspect > 18) {
        stretchedFaces.push(t);
      }

      const edges: Array<[number, number, number, number]> = [
        [w0, w1, i0, i1],
        [w1, w2, i1, i2],
        [w2, w0, i2, i0],
      ];
      for (const [wu, wv, uOrig, vOrig] of edges) {
        const key = wu < wv ? `${wu}:${wv}` : `${wv}:${wu}`;
        const sign = wu < wv ? 1 : -1;
        const list = edgeMap.get(key);
        const rec = { face: t, uOrig, vOrig, dirSign: sign };
        if (list) list.push(rec);
        else edgeMap.set(key, [rec]);
      }
    }
  }

  if (degenerateFaces.length > 0) {
    const f0 = degenerateFaces[0]!;
    issues.push({
      id: `${idPrefix}degen`,
      severity: 'error',
      category: 'degenerateFaces',
      meshName: name,
      title: `${degenerateFaces.length} degenerate triangles`,
      description: 'Zero-area or collapsed triangles with duplicate indices or collinear vertices.',
      count: degenerateFaces.length,
      focusPoint: [triCentroids[f0 * 3]!, triCentroids[f0 * 3 + 1]!, triCentroids[f0 * 3 + 2]!],
      vertexIndices: [],
      faceIndices: degenerateFaces.slice(0, 200),
      edgePairs: [],
    });
  }

  if (stretchedFaces.length > 0) {
    const f0 = stretchedFaces[0]!;
    issues.push({
      id: `${idPrefix}stretch`,
      severity: 'warning',
      category: 'triangleStretching',
      meshName: name,
      title: `${stretchedFaces.length} highly stretched triangles (aspect > 18)`,
      description: 'Thin sliver triangles can cause shading ripples or texture distortion.',
      count: stretchedFaces.length,
      focusPoint: [triCentroids[f0 * 3]!, triCentroids[f0 * 3 + 1]!, triCentroids[f0 * 3 + 2]!],
      vertexIndices: [],
      faceIndices: stretchedFaces.slice(0, 200),
      edgePairs: [],
    });
  }

  // 3. Isolated / unreferenced vertices
  const isolated: number[] = [];
  for (let i = 0; i < vertexCount; i++) {
    if (!referenced[i]) isolated.push(i);
  }
  if (isolated.length > 0) {
    issues.push({
      id: `${idPrefix}isolated`,
      severity: 'warning',
      category: 'isolatedGeometry',
      meshName: name,
      title: `${isolated.length} isolated (unreferenced) vertices`,
      description: 'Vertices not belonging to any triangle.',
      count: isolated.length,
      focusPoint: centroid(pos, isolated.slice(0, 64)),
      vertexIndices: isolated.slice(0, 200),
      faceIndices: [],
      edgePairs: [],
    });
  }

  // 4. Non-manifold edges, open boundaries, inconsistent winding, abrupt curvature
  const nonManifoldPairs: Array<[number, number]> = [];
  const boundaryPairs: Array<[number, number]> = [];
  const windingBadFaces = new Set<number>();
  const abruptEdges: Array<[number, number]> = [];
  const cosCurv = Math.cos(THREE.MathUtils.degToRad(options?.hardEdgeAngleDeg ?? 68));

  for (const list of edgeMap.values()) {
    const first = list[0]!;
    if (list.length === 1) {
      boundaryPairs.push([first.uOrig, first.vOrig]);
    } else if (list.length === 2) {
      const second = list[1]!;
      // Inconsistent winding: both triangles traverse shared edge in the same direction
      if (first.dirSign === second.dirSign) {
        windingBadFaces.add(first.face);
        windingBadFaces.add(second.face);
      }
      const n0x = triNormals[first.face * 3]!, n0y = triNormals[first.face * 3 + 1]!, n0z = triNormals[first.face * 3 + 2]!;
      const n1x = triNormals[second.face * 3]!, n1y = triNormals[second.face * 3 + 1]!, n1z = triNormals[second.face * 3 + 2]!;
      const dot = n0x * n1x + n0y * n1y + n0z * n1z;
      if (dot < cosCurv) {
        abruptEdges.push([first.uOrig, first.vOrig]);
      }
    } else {
      nonManifoldPairs.push([first.uOrig, first.vOrig]);
    }
  }

  if (nonManifoldPairs.length > 0) {
    const e0 = nonManifoldPairs[0]!;
    issues.push({
      id: `${idPrefix}nonmanifold`,
      severity: 'error',
      category: 'nonManifoldEdges',
      meshName: name,
      title: `${nonManifoldPairs.length} non-manifold edges (>2 adjacent faces)`,
      description: 'Edges shared by 3 or more triangles disrupt normal calculation and slicing.',
      count: nonManifoldPairs.length,
      focusPoint: centroid(pos, [e0[0], e0[1]]),
      vertexIndices: [],
      faceIndices: [],
      edgePairs: nonManifoldPairs.slice(0, 200),
    });
  }

  if (boundaryPairs.length > 0) {
    const e0 = boundaryPairs[0]!;
    issues.push({
      id: `${idPrefix}boundary`,
      severity: 'info',
      category: 'openBoundaries',
      meshName: name,
      title: `${boundaryPairs.length} open boundary edges`,
      description:
        data.category === 'body'
          ? 'Open edges on body mesh (may be authored neck/arm/torso openings; affects penetration certainty).'
          : 'Expected on open garments (cuffs, hems, collars) and hair cards unless located mid-surface.',
      count: boundaryPairs.length,
      focusPoint: centroid(pos, [e0[0], e0[1]]),
      vertexIndices: [],
      faceIndices: [],
      edgePairs: boundaryPairs.slice(0, 200),
      intentionalCandidate: data.category !== 'body',
    });
  }

  if (abruptEdges.length > 0) {
    const e0 = abruptEdges[0]!;
    issues.push({
      id: `${idPrefix}curv`,
      severity: 'info',
      category: 'abruptCurvature',
      meshName: name,
      title: `${abruptEdges.length} sharp curvature edges (> ${options?.hardEdgeAngleDeg ?? 68}°)`,
      description: 'High dihedral angle between adjacent triangles (normal on folds/hems, inspect on skin).',
      count: abruptEdges.length,
      focusPoint: centroid(pos, [e0[0], e0[1]]),
      vertexIndices: [],
      faceIndices: [],
      edgePairs: abruptEdges.slice(0, 200),
    });
  }

  // 5. Inverted normals check: vertex-normal vs geometric face normal AND inconsistent winding
  let flippedVsGeo = 0;
  for (let t = 0; t < triangleCount; t++) {
    if (degenerateFaceMask[t]) continue;
    const i0 = idx[t * 3]!, i1 = idx[t * 3 + 1]!, i2 = idx[t * 3 + 2]!;
    const fx = triNormals[t * 3]!, fy = triNormals[t * 3 + 1]!, fz = triNormals[t * 3 + 2]!;
    const vnx = data.normals[i0 * 3]! + data.normals[i1 * 3]! + data.normals[i2 * 3]!;
    const vny = data.normals[i0 * 3 + 1]! + data.normals[i1 * 3 + 1]! + data.normals[i2 * 3 + 1]!;
    const vnz = data.normals[i0 * 3 + 2]! + data.normals[i1 * 3 + 2]! + data.normals[i2 * 3 + 2]!;
    if (fx * vnx + fy * vny + fz * vnz < -0.1) {
      invertedFaceMask[t] = 1;
      flippedVsGeo++;
    }
  }
  for (const wf of windingBadFaces) {
    invertedFaceMask[wf] = 1;
  }
  const invertedFaces: number[] = [];
  for (let t = 0; t < triangleCount; t++) {
    if (invertedFaceMask[t]) invertedFaces.push(t);
  }
  if (invertedFaces.length > 0) {
    const f0 = invertedFaces[0]!;
    issues.push({
      id: `${idPrefix}invnorm`,
      severity: invertedFaces.length > 10 ? 'error' : 'warning',
      category: 'invertedNormals',
      meshName: name,
      title: `${invertedFaces.length} inverted/inconsistent normal faces`,
      description: `${flippedVsGeo} disagree with vertex normals; ${windingBadFaces.size} share inconsistent edge winding.`,
      count: invertedFaces.length,
      focusPoint: [triCentroids[f0 * 3]!, triCentroids[f0 * 3 + 1]!, triCentroids[f0 * 3 + 2]!],
      vertexIndices: [],
      faceIndices: invertedFaces.slice(0, 200),
      edgePairs: [],
    });
  }

  // 6. Disconnected components
  const compCounts = new Map<number, number>();
  for (let i = 0; i < vertexCount; i++) {
    if (!referenced[i]) continue;
    const r = findUF(remap[i]!);
    compCounts.set(r, (compCounts.get(r) ?? 0) + 1);
  }
  if (compCounts.size > 1) {
    const sizes = Array.from(compCounts.values()).sort((a, b) => b - a);
    issues.push({
      id: `${idPrefix}components`,
      severity: data.category === 'body' && compCounts.size > 3 ? 'warning' : 'info',
      category: 'disconnectedComponents',
      meshName: name,
      title: `${compCounts.size} disconnected geometry shells`,
      description: `Largest shell: ${sizes[0]} verts; smallest: ${sizes[sizes.length - 1]} verts. Hair locks/buttons/cuffs are often intentional.`,
      count: compCounts.size,
      focusPoint: null,
      vertexIndices: [],
      faceIndices: [],
      edgePairs: [],
      intentionalCandidate: data.category === 'hair',
    });
  }

  // 7. Self-intersections via BVH (sampled/capped at 120 pairs for responsiveness)
  if (!options?.skipSelfIntersection && triangleCount > 0 && triangleCount <= 35000) {
    const bvh = new TriangleBVH(pos, idx);
    const selfPairs = bvh.intersectBVH(bvh, 120, true);
    if (selfPairs.length > 0) {
      const f0 = selfPairs[0]![0];
      issues.push({
        id: `${idPrefix}selfint`,
        severity: 'warning',
        category: 'selfIntersections',
        meshName: name,
        title: `${selfPairs.length}${selfPairs.length === 120 ? '+' : ''} self-intersecting triangle pairs`,
        description: 'Non-adjacent triangles overlapping in current pose (may occur inside folds/armpits).',
        count: selfPairs.length,
        focusPoint: [triCentroids[f0 * 3]!, triCentroids[f0 * 3 + 1]!, triCentroids[f0 * 3 + 2]!],
        vertexIndices: [],
        faceIndices: selfPairs.slice(0, 100).flatMap(([a, b]) => [a, b]),
        edgePairs: [],
      });
    }
  }

  return { issues, invertedFaceMask, degenerateFaceMask };
}

/**
 * Generates vertex-color highlight array for inverted-normal or degenerate-triangle modes.
 */
export function buildDiagnosticFaceColors(
  data: DeformedMeshData,
  mask: Uint8Array,
  highlightHex: string,
): Float32Array {
  const colors = new Float32Array(data.vertexCount * 3);
  const base = new THREE.Color('#4c5268');
  const hot = new THREE.Color(highlightHex);
  for (let i = 0; i < data.vertexCount; i++) {
    colors[i * 3] = base.r;
    colors[i * 3 + 1] = base.g;
    colors[i * 3 + 2] = base.b;
  }
  for (let t = 0; t < data.triangleCount; t++) {
    if (!mask[t]) continue;
    for (let k = 0; k < 3; k++) {
      const vi = data.indices[t * 3 + k]!;
      colors[vi * 3] = hot.r;
      colors[vi * 3 + 1] = hot.g;
      colors[vi * 3 + 2] = hot.b;
    }
  }
  return colors;
}

/**
 * Builds world/local-space vertex normal, face normal, and hard-edge LineSegments overlays.
 */
export function buildNormalVectorSegments(
  data: DeformedMeshData,
  rootInverse: THREE.Matrix4,
  options: {
    vertexNormals: boolean;
    faceNormals: boolean;
    hardEdges: boolean;
    hardEdgeAngleDeg: number;
    length: number;
  },
): {
  vertexNormalSegs: Float32Array;
  faceNormalSegs: Float32Array;
  hardEdgeSegs: Float32Array;
} {
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const end = new THREE.Vector3();
  const normInv = new THREE.Matrix3().getNormalMatrix(rootInverse);

  const vArr: number[] = [];
  if (options.vertexNormals) {
    const stride = data.vertexCount > 6000 ? 2 : 1;
    for (let i = 0; i < data.vertexCount; i += stride) {
      const o = i * 3;
      p.set(data.positions[o]!, data.positions[o + 1]!, data.positions[o + 2]!).applyMatrix4(rootInverse);
      n.set(data.normals[o]!, data.normals[o + 1]!, data.normals[o + 2]!).applyMatrix3(normInv).normalize();
      end.copy(p).addScaledVector(n, options.length);
      vArr.push(p.x, p.y, p.z, end.x, end.y, end.z);
    }
  }

  const fArr: number[] = [];
  const triNormals: Float32Array | null = (options.faceNormals || options.hardEdges)
    ? new Float32Array(data.triangleCount * 3)
    : null;

  if (triNormals) {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    for (let t = 0; t < data.triangleCount; t++) {
      const i0 = data.indices[t * 3]! * 3;
      const i1 = data.indices[t * 3 + 1]! * 3;
      const i2 = data.indices[t * 3 + 2]! * 3;
      a.set(data.positions[i0]!, data.positions[i0 + 1]!, data.positions[i0 + 2]!);
      b.set(data.positions[i1]!, data.positions[i1 + 1]!, data.positions[i1 + 2]!);
      c.set(data.positions[i2]!, data.positions[i2 + 1]!, data.positions[i2 + 2]!);
      e1.subVectors(b, a);
      e2.subVectors(c, a);
      n.crossVectors(e1, e2).normalize();
      triNormals[t * 3] = n.x;
      triNormals[t * 3 + 1] = n.y;
      triNormals[t * 3 + 2] = n.z;

      if (options.faceNormals && (data.triangleCount <= 10000 || t % 2 === 0)) {
        p.copy(a).add(b).add(c).multiplyScalar(1 / 3).applyMatrix4(rootInverse);
        const nl = n.clone().applyMatrix3(normInv).normalize();
        end.copy(p).addScaledVector(nl, options.length * 1.1);
        fArr.push(p.x, p.y, p.z, end.x, end.y, end.z);
      }
    }
  }

  const hArr: number[] = [];
  if (options.hardEdges && triNormals) {
    const cosThresh = Math.cos(THREE.MathUtils.degToRad(options.hardEdgeAngleDeg));
    const edgeToFace = new Map<string, number>();
    for (let t = 0; t < data.triangleCount; t++) {
      const i0 = data.indices[t * 3]!, i1 = data.indices[t * 3 + 1]!, i2 = data.indices[t * 3 + 2]!;
      const pairs: Array<[number, number]> = [[i0, i1], [i1, i2], [i2, i0]];
      for (const [u, v] of pairs) {
        const key = u < v ? `${u}:${v}` : `${v}:${u}`;
        const prev = edgeToFace.get(key);
        if (prev === undefined) {
          edgeToFace.set(key, t);
        } else {
          const dot =
            triNormals[prev * 3]! * triNormals[t * 3]! +
            triNormals[prev * 3 + 1]! * triNormals[t * 3 + 1]! +
            triNormals[prev * 3 + 2]! * triNormals[t * 3 + 2]!;
          if (dot < cosThresh) {
            const pa = new THREE.Vector3(
              data.positions[u * 3]!, data.positions[u * 3 + 1]!, data.positions[u * 3 + 2]!,
            ).applyMatrix4(rootInverse);
            const pb = new THREE.Vector3(
              data.positions[v * 3]!, data.positions[v * 3 + 1]!, data.positions[v * 3 + 2]!,
            ).applyMatrix4(rootInverse);
            hArr.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z);
          }
        }
      }
    }
  }

  return {
    vertexNormalSegs: new Float32Array(vArr),
    faceNormalSegs: new Float32Array(fArr),
    hardEdgeSegs: new Float32Array(hArr),
  };
}
