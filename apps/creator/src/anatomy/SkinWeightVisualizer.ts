import * as THREE from 'three';
import { getTriangleIndices } from './deformedMesh';
import type { SkinWeightAuditSummary, SkinWeightMode } from './types';

export interface VertexWeightDetail {
  vertexIndex: number;
  sum: number;
  influences: Array<{ boneIndex: number; boneName: string; weight: number }>;
  hasExtraSlot: boolean;
}

/**
 * Evaluates exact 5-stop skin-weight heatmap color:
 *   0.00 -> dark blue
 *   0.25 -> cyan
 *   0.50 -> green
 *   0.75 -> yellow
 *   1.00 -> red
 */
export function weightToHeatmapColor(t: number, out: THREE.Color): THREE.Color {
  const v = Math.min(1, Math.max(0, t));
  if (v <= 0.25) {
    const f = v / 0.25;
    out.setRGB(0.06 * (1 - f), 0.14 + 0.76 * f, 0.55 + 0.45 * f);
  } else if (v <= 0.5) {
    const f = (v - 0.25) / 0.25;
    out.setRGB(0.1 * f, 0.9 - 0.05 * f, 1.0 - 0.85 * f);
  } else if (v <= 0.75) {
    const f = (v - 0.5) / 0.25;
    out.setRGB(0.1 + 0.88 * f, 0.85 + 0.05 * f, 0.15 * (1 - f));
  } else {
    const f = (v - 0.75) / 0.25;
    out.setRGB(0.98, 0.9 * (1 - f) + 0.08 * f, 0.05);
  }
  return out;
}

export function inspectVertexWeights(mesh: THREE.Mesh, vertexIndex: number): VertexWeightDetail | null {
  const skinned = mesh as THREE.SkinnedMesh;
  if (!skinned.isSkinnedMesh || !skinned.skeleton) return null;
  const si = mesh.geometry.getAttribute('skinIndex');
  const sw = mesh.geometry.getAttribute('skinWeight');
  if (!si || !sw || vertexIndex < 0 || vertexIndex >= sw.count) return null;

  const bones = skinned.skeleton.bones;
  const influences: VertexWeightDetail['influences'] = [];
  const raw: Array<[number, number]> = [
    [Math.round(si.getX(vertexIndex)), sw.getX(vertexIndex)],
    [Math.round(si.getY(vertexIndex)), sw.getY(vertexIndex)],
    [Math.round(si.getZ(vertexIndex)), sw.getZ(vertexIndex)],
    [Math.round(si.getW(vertexIndex)), sw.getW(vertexIndex)],
  ];
  let sum = 0;
  for (const [bi, w] of raw) {
    sum += w;
    if (w > 1e-6) {
      influences.push({
        boneIndex: bi,
        boneName: bones[bi]?.name ?? `Bone#${bi}`,
        weight: w,
      });
    }
  }
  const hasExtraSlot = Boolean(mesh.geometry.getAttribute('skinIndex1') && mesh.geometry.getAttribute('skinWeight1'));
  influences.sort((a, b) => b.weight - a.weight);
  return { vertexIndex, sum, influences, hasExtraSlot };
}

export function auditSkinWeights(mesh: THREE.Mesh, abruptDeltaThreshold = 0.48): SkinWeightAuditSummary {
  const skinned = mesh as THREE.SkinnedMesh;
  const geo = mesh.geometry;
  const posAttr = geo.getAttribute('position');
  const vertexCount = posAttr ? posAttr.count : 0;

  if (!skinned.isSkinnedMesh || !skinned.skeleton) {
    return {
      meshName: mesh.name || mesh.uuid.slice(0, 8),
      boneNames: [],
      vertexCount,
      unweightedVertices: [],
      unnormalizedVertices: [],
      excessiveInfluenceVertices: [],
      abruptTransitionEdges: [],
      boneInfluenceCounts: [],
    };
  }

  const si = geo.getAttribute('skinIndex');
  const sw = geo.getAttribute('skinWeight');
  const si1 = geo.getAttribute('skinIndex1');
  const sw1 = geo.getAttribute('skinWeight1');
  const bones = skinned.skeleton.bones;
  const boneNames = bones.map((b) => b.name);

  if (!si || !sw) {
    return {
      meshName: mesh.name || mesh.uuid.slice(0, 8),
      boneNames,
      vertexCount,
      unweightedVertices: Array.from({ length: vertexCount }, (_, i) => i),
      unnormalizedVertices: [],
      excessiveInfluenceVertices: [],
      abruptTransitionEdges: [],
      boneInfluenceCounts: [],
    };
  }

  const boneVerts = new Int32Array(bones.length);
  const boneTotalW = new Float64Array(bones.length);
  const unweightedVertices: number[] = [];
  const unnormalizedVertices: SkinWeightAuditSummary['unnormalizedVertices'] = [];
  const excessiveInfluenceVertices: SkinWeightAuditSummary['excessiveInfluenceVertices'] = [];

  for (let i = 0; i < vertexCount; i++) {
    const ws = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)];
    const bis = [Math.round(si.getX(i)), Math.round(si.getY(i)), Math.round(si.getZ(i)), Math.round(si.getW(i))];

    let sum = 0;
    let nonZero = 0;
    for (let k = 0; k < 4; k++) {
      const w = ws[k]!;
      const bi = bis[k]!;
      sum += w;
      if (w > 1e-4) {
        nonZero++;
        if (bi >= 0 && bi < bones.length) {
          boneVerts[bi] = (boneVerts[bi] ?? 0) + 1;
          boneTotalW[bi] = (boneTotalW[bi] ?? 0) + w;
        }
      }
    }

    if (si1 && sw1) {
      const extraWs = [sw1.getX(i), sw1.getY(i), sw1.getZ(i), sw1.getW(i)];
      for (const ew of extraWs) {
        sum += ew;
        if (ew > 1e-4) nonZero++;
      }
    }

    if (sum < 0.001) unweightedVertices.push(i);
    if (Math.abs(sum - 1) > 0.015) unnormalizedVertices.push({ index: i, sum });
    if (nonZero > 4) {
      excessiveInfluenceVertices.push({
        index: i,
        count: nonZero,
        detail: `Vertex has ${nonZero} non-zero bone influences (exceeds 4-bone GPU limit).`,
      });
    } else if (nonZero === 4) {
      // Also record 4-influence vertices when checking? No, keep strict >4 for true excess; report in UI note.
    }
  }

  // Check abrupt weight transitions along mesh edges
  const indices = getTriangleIndices(geo);
  const visitedEdges = new Set<string>();
  const abruptTransitionEdges: SkinWeightAuditSummary['abruptTransitionEdges'] = [];
  const triCount = Math.floor(indices.length / 3);

  const boneWeightVector = (vIdx: number): Map<number, number> => {
    const map = new Map<number, number>();
    for (let k = 0; k < 4; k++) {
      const w = k === 0 ? sw.getX(vIdx) : k === 1 ? sw.getY(vIdx) : k === 2 ? sw.getZ(vIdx) : sw.getW(vIdx);
      if (w < 1e-4) continue;
      const bi = Math.round(k === 0 ? si.getX(vIdx) : k === 1 ? si.getY(vIdx) : k === 2 ? si.getZ(vIdx) : si.getW(vIdx));
      map.set(bi, (map.get(bi) ?? 0) + w);
    }
    return map;
  };

  for (let t = 0; t < triCount && abruptTransitionEdges.length < 200; t++) {
    const a = indices[t * 3]!;
    const b = indices[t * 3 + 1]!;
    const c = indices[t * 3 + 2]!;
    const pairs: Array<[number, number]> = [[a, b], [b, c], [c, a]];
    for (const [u, v] of pairs) {
      const key = u < v ? `${u}:${v}` : `${v}:${u}`;
      if (visitedEdges.has(key)) continue;
      visitedEdges.add(key);

      const wu = boneWeightVector(u);
      const wv = boneWeightVector(v);
      const allKeys = new Set([...wu.keys(), ...wv.keys()]);
      let diffSq = 0;
      for (const bk of allKeys) {
        const d = (wu.get(bk) ?? 0) - (wv.get(bk) ?? 0);
        diffSq += d * d;
      }
      const delta = Math.sqrt(diffSq);
      if (delta >= abruptDeltaThreshold) {
        abruptTransitionEdges.push({ a: u, b: v, delta });
      }
    }
  }

  const boneInfluenceCounts = boneNames
    .map((boneName, i) => ({
      boneName,
      vertexCount: boneVerts[i] ?? 0,
      totalWeight: boneTotalW[i] ?? 0,
    }))
    .filter((entry) => entry.vertexCount > 0)
    .sort((a, b) => b.totalWeight - a.totalWeight);

  return {
    meshName: mesh.name || mesh.uuid.slice(0, 8),
    boneNames,
    vertexCount,
    unweightedVertices,
    unnormalizedVertices,
    excessiveInfluenceVertices,
    abruptTransitionEdges,
    boneInfluenceCounts,
  };
}

export function buildSkinWeightColors(
  mesh: THREE.Mesh,
  mode: SkinWeightMode,
  selectedBoneName: string | null,
  audit: SkinWeightAuditSummary | null,
): Float32Array {
  const skinned = mesh as THREE.SkinnedMesh;
  const geo = mesh.geometry;
  const vertexCount = geo.getAttribute('position')?.count ?? 0;
  const colors = new Float32Array(vertexCount * 3);
  const c = new THREE.Color();

  if (!skinned.isSkinnedMesh || !skinned.skeleton) {
    // Non-skinned rigid mesh: show neutral slate blue
    for (let i = 0; i < vertexCount; i++) {
      colors[i * 3] = 0.08;
      colors[i * 3 + 1] = 0.16;
      colors[i * 3 + 2] = 0.42;
    }
    return colors;
  }

  const si = geo.getAttribute('skinIndex');
  const sw = geo.getAttribute('skinWeight');
  if (!si || !sw) return colors;

  if (mode === 'boneInfluence') {
    const boneIdx = selectedBoneName
      ? skinned.skeleton.bones.findIndex((b) => b.name === selectedBoneName)
      : -1;
    for (let i = 0; i < vertexCount; i++) {
      let influence = 0;
      if (boneIdx >= 0) {
        if (Math.round(si.getX(i)) === boneIdx) influence += sw.getX(i);
        if (Math.round(si.getY(i)) === boneIdx) influence += sw.getY(i);
        if (Math.round(si.getZ(i)) === boneIdx) influence += sw.getZ(i);
        if (Math.round(si.getW(i)) === boneIdx) influence += sw.getW(i);
      }
      weightToHeatmapColor(influence, c);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    return colors;
  }

  const badSet = new Set<number>();
  if (mode === 'unweighted' && audit) {
    for (const v of audit.unweightedVertices) badSet.add(v);
  } else if (mode === 'unnormalized' && audit) {
    for (const item of audit.unnormalizedVertices) badSet.add(item.index);
  } else if (mode === 'excessInfluences' && audit) {
    for (const item of audit.excessiveInfluenceVertices) badSet.add(item.index);
  } else if (mode === 'abruptTransitions' && audit) {
    for (const edge of audit.abruptTransitionEdges) {
      badSet.add(edge.a);
      badSet.add(edge.b);
    }
  }

  for (let i = 0; i < vertexCount; i++) {
    if (badSet.has(i)) {
      colors[i * 3] = 0.98;
      colors[i * 3 + 1] = 0.12;
      colors[i * 3 + 2] = 0.12;
    } else if (mode === 'excessInfluences') {
      let nz = 0;
      if (sw.getX(i) > 1e-4) nz++;
      if (sw.getY(i) > 1e-4) nz++;
      if (sw.getZ(i) > 1e-4) nz++;
      if (sw.getW(i) > 1e-4) nz++;
      weightToHeatmapColor(Math.min(0.75, nz / 4 * 0.7), c);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    } else {
      // Base calm dark blue-slate
      colors[i * 3] = 0.08;
      colors[i * 3 + 1] = 0.16;
      colors[i * 3 + 2] = 0.42;
    }
  }
  return colors;
}
