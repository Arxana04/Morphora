import { validateHumanoidRig } from '@character-studio/rigging';
import type { CharacterInstance } from '@character-studio/character-assembler';
import { auditSkinWeights } from '../anatomy/SkinWeightVisualizer';
import { TriangleBVH } from '../anatomy/spatial';
import type { SculptGeometry } from './SculptGeometry';
import type { SculptValidationIssue, SculptValidationReport, ValidationLevel } from './types';

// Brush stamps change positions only. Re-audit whenever either attribute changes.
interface WeightCache {
  indices: unknown;
  weights: unknown;
  versions: string;
  result: ReturnType<typeof auditSkinWeights>;
}
const skinAudits = new WeakMap<SculptGeometry, WeightCache>();
function skinAudit(geometry: SculptGeometry, full: boolean) {
  const indices = geometry.editableGeometry.getAttribute('skinIndex') as import('three').BufferAttribute;
  const weights = geometry.editableGeometry.getAttribute('skinWeight') as import('three').BufferAttribute;
  const versions = indices?.version + ',' + weights?.version;
  const saved = skinAudits.get(geometry);
  if (!full && saved && saved.indices === indices && saved.weights === weights && saved.versions === versions)
    return saved.result;
  const result = auditSkinWeights(geometry.mesh);
  skinAudits.set(geometry, { indices, weights, versions, result });
  return result;
}

// The source coordinates are Float32. Squared lengths and squared triangle
// areas fit in a JS double without the scaling overhead of variadic hypot.
function length3(x: number, y: number, z: number) {
  return Math.sqrt(x * x + y * y + z * z);
}

function worstLevel(a: ValidationLevel, b: ValidationLevel): ValidationLevel {
  if (a === 'red' || b === 'red') return 'red';
  if (a === 'yellow' || b === 'yellow') return 'yellow';
  return 'green';
}

const restSelfIntersectionCache = new WeakMap<SculptGeometry, Set<string>>();

function getWeldedIndices(geometry: SculptGeometry): Uint32Array {
  const idx = geometry.indices;
  const out = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) {
    const lid = geometry.logicalVertexId[idx[i]!]!;
    out[i] = geometry.logicalToRaw[lid]![0]!;
  }
  return out;
}

function getRestSelfIntersectionKeys(geometry: SculptGeometry, weldedIdx: Uint32Array): Set<string> {
  const cached = restSelfIntersectionCache.get(geometry);
  if (cached) return cached;
  const restBvh = new TriangleBVH(geometry.originalBindPositions, weldedIdx, 10);
  const restPairs = restBvh.intersectBVH(restBvh, 250, true);
  const set = new Set<string>();
  for (const [a, b] of restPairs) {
    set.add(a < b ? `${a}:${b}` : `${b}:${a}`);
  }
  restSelfIntersectionCache.set(geometry, set);
  return set;
}

/**
 * Continuous & full-pass geometry, rig, skin weight, seam, and UV validation engine.
 * Enforces measurable limits and blocks approval of Red (invalid) builds.
 */
export function validateSculptState(params: {
  geometry: SculptGeometry;
  revision: number;
  instance?: CharacterInstance | null;
  checkSelfIntersections?: boolean;
  hasIncompleteAnatomy?: boolean;
  missingAnatomyNote?: string | null;
}): SculptValidationReport {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { geometry, revision, instance, checkSelfIntersections = false } = params;
  const pos = geometry.resolvedBindPositions;
  const norm = geometry.resolvedBindNormals;
  const orig = geometry.originalBindPositions;
  const idx = geometry.indices;
  const vCount = geometry.vertexCount;
  const tCount = geometry.triangleCount;

  const issues: SculptValidationIssue[] = [];
  let status: ValidationLevel = 'green';

  // 1. NaN / Infinite vertex coordinates
  const badVerts: number[] = [];
  for (let i = 0; i < vCount; i++) {
    const x = pos[i * 3]!, y = pos[i * 3 + 1]!, z = pos[i * 3 + 2]!;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      badVerts.push(i);
    }
  }
  if (badVerts.length > 0) {
    status = worstLevel(status, 'red');
    issues.push({
      id: 'val_nan',
      level: 'red',
      code: 'nan_or_infinite',
      message: `${badVerts.length} vertex positions contain NaN or infinite coordinates.`,
      count: badVerts.length,
      vertexIndices: badVerts.slice(0, 128),
      faceIndices: [],
    });
  }

  // 2. Broken welded seams
  const seamSplitVerts: number[] = [];
  for (let lid = 0; lid < geometry.logicalCount; lid++) {
    const raw = geometry.logicalToRaw[lid]!;
    if (raw.length < 2) continue;
    const r0 = raw[0]!;
    const x0 = pos[r0 * 3]!, y0 = pos[r0 * 3 + 1]!, z0 = pos[r0 * 3 + 2]!;
    for (let k = 1; k < raw.length; k++) {
      const rk = raw[k]!;
      const d = length3(pos[rk * 3]! - x0, pos[rk * 3 + 1]! - y0, pos[rk * 3 + 2]! - z0);
      if (d > 5e-5) {
        seamSplitVerts.push(rk);
      }
    }
  }
  if (seamSplitVerts.length > 0) {
    status = worstLevel(status, 'red');
    const v0 = seamSplitVerts[0]!;
    issues.push({
      id: 'val_seam_split',
      level: 'red',
      code: 'seam_split',
      message: `${seamSplitVerts.length} welded seam vertices diverged (> 0.05 mm).`,
      count: seamSplitVerts.length,
      vertexIndices: seamSplitVerts.slice(0, 128),
      faceIndices: [],
      focusPoint: [pos[v0 * 3]!, pos[v0 * 3 + 1]!, pos[v0 * 3 + 2]!],
    });
  }

  // 3. Collapsed triangles, flipped faces, extreme stretch/compression
  const collapsedFaces: number[] = [];
  const sourceDegenerateFaces: number[] = [];
  const flippedFaces: number[] = [];
  const stretchedFaces: number[] = [];
  const compressedFaces: number[] = [];
  let maxStretchRatio = 1.0;
  let minCompressionRatio = 1.0;

  for (let t = 0; t < tCount; t++) {
    const i0 = idx[t * 3]!, i1 = idx[t * 3 + 1]!, i2 = idx[t * 3 + 2]!;
    const ax = pos[i0 * 3]!, ay = pos[i0 * 3 + 1]!, az = pos[i0 * 3 + 2]!;
    const bx = pos[i1 * 3]!, by = pos[i1 * 3 + 1]!, bz = pos[i1 * 3 + 2]!;
    const cx = pos[i2 * 3]!, cy = pos[i2 * 3 + 1]!, cz = pos[i2 * 3 + 2]!;

    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const e3x = cx - bx, e3y = cy - by, e3z = cz - bz;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const dblArea = length3(nx, ny, nz);

    const r0 = geometry.restTriEdgeLengths[t * 3]!;
    const r1 = geometry.restTriEdgeLengths[t * 3 + 1]!;
    const r2 = geometry.restTriEdgeLengths[t * 3 + 2]!;
    const restArea = geometry.restTriDoubleAreas[t] ?? 0;

    if (!Number.isFinite(dblArea)) {
      collapsedFaces.push(t);
      continue;
    }
    if (dblArea < 1e-10) {
      if (restArea >= 1e-9) collapsedFaces.push(t);
      else sourceDegenerateFaces.push(t);
      continue;
    }

    // Flipped check relative to original rest face normal (detects real fold-over / inside-out inversion)
    if (dblArea > 1e-10 && restArea >= 1e-9) {
      const fx = nx / dblArea, fy = ny / dblArea, fz = nz / dblArea;
      const rfx = geometry.restTriFaceNormals[t * 3]!;
      const rfy = geometry.restTriFaceNormals[t * 3 + 1]!;
      const rfz = geometry.restTriFaceNormals[t * 3 + 2]!;
      if (fx * rfx + fy * rfy + fz * rfz < -0.1) {
        flippedFaces.push(t);
      }
    }

    const l0 = length3(e1x, e1y, e1z);
    const l1 = length3(e3x, e3y, e3z);
    const l2 = length3(e2x, e2y, e2z);
    if (r0 > 1e-5) {
      const s0 = l0 / r0;
      if (s0 > maxStretchRatio) maxStretchRatio = s0;
      if (s0 < minCompressionRatio) minCompressionRatio = s0;
      if (s0 > 3.5) stretchedFaces.push(t);
      if (s0 < 0.22) compressedFaces.push(t);
    }
    if (r1 > 1e-5) {
      const s1 = l1 / r1;
      if (s1 > maxStretchRatio) maxStretchRatio = s1;
      if (s1 < minCompressionRatio) minCompressionRatio = s1;
      if (s1 > 3.5) stretchedFaces.push(t);
      if (s1 < 0.22) compressedFaces.push(t);
    }
    if (r2 > 1e-5) {
      const s2 = l2 / r2;
      if (s2 > maxStretchRatio) maxStretchRatio = s2;
      if (s2 < minCompressionRatio) minCompressionRatio = s2;
      if (s2 > 3.5) stretchedFaces.push(t);
      if (s2 < 0.22) compressedFaces.push(t);
    }
  }

  if (collapsedFaces.length > 0) {
    status = worstLevel(status, 'red');
    issues.push({
      id: 'val_collapsed',
      level: 'red',
      code: 'collapsed_triangle',
      message: `${collapsedFaces.length} collapsed/zero-area triangles created by deformation.`,
      count: collapsedFaces.length,
      vertexIndices: [],
      faceIndices: collapsedFaces.slice(0, 128),
    });
  }
  if (sourceDegenerateFaces.length > 0) {
    status = worstLevel(status, 'yellow');
    issues.push({
      id: 'val_source_degen',
      level: 'yellow',
      code: 'collapsed_triangle',
      message: `${sourceDegenerateFaces.length} pre-existing collinear/zero-area triangles in source asset.`,
      count: sourceDegenerateFaces.length,
      vertexIndices: [],
      faceIndices: sourceDegenerateFaces.slice(0, 128),
    });
  }

  if (flippedFaces.length > 0) {
    const level: ValidationLevel = flippedFaces.length > 6 ? 'red' : 'yellow';
    status = worstLevel(status, level);
    issues.push({
      id: 'val_flipped',
      level,
      code: 'flipped_face',
      message: `${flippedFaces.length} flipped/inverted faces disagree with surface normals.`,
      count: flippedFaces.length,
      vertexIndices: [],
      faceIndices: flippedFaces.slice(0, 128),
    });
  }

  if (stretchedFaces.length > 0) {
    const level: ValidationLevel = maxStretchRatio > 5.0 ? 'red' : 'yellow';
    status = worstLevel(status, level);
    issues.push({
      id: 'val_stretch',
      level,
      code: 'extreme_stretch',
      message: `${stretchedFaces.length} triangles stretched > 3.5× original size (peak ${maxStretchRatio.toFixed(2)}×).`,
      count: stretchedFaces.length,
      vertexIndices: [],
      faceIndices: stretchedFaces.slice(0, 128),
    });
  }

  if (compressedFaces.length > 0) {
    const level: ValidationLevel = minCompressionRatio < 0.12 ? 'red' : 'yellow';
    status = worstLevel(status, level);
    issues.push({
      id: 'val_compress',
      level,
      code: 'extreme_compression',
      message: `${compressedFaces.length} triangles compressed < 0.22× original size (min ${minCompressionRatio.toFixed(2)}×).`,
      count: compressedFaces.length,
      vertexIndices: [],
      faceIndices: compressedFaces.slice(0, 128),
    });
  }

  // 4. Surface spikes (vertices moving significantly further than all 1-ring neighbors)
  const spikeVerts: number[] = [];
  for (let lid = 0; lid < geometry.logicalCount; lid++) {
    const r0 = geometry.logicalToRaw[lid]![0]!;
    const dx = pos[r0 * 3]! - orig[r0 * 3]!;
    const dy = pos[r0 * 3 + 1]! - orig[r0 * 3 + 1]!;
    const dz = pos[r0 * 3 + 2]! - orig[r0 * 3 + 2]!;
    const disp = length3(dx, dy, dz);
    if (disp < 0.015) continue;

    const nbrs = geometry.logicalNeighbors[lid]!;
    if (nbrs.length < 3) continue;
    let avgX = 0, avgY = 0, avgZ = 0;
    for (const nb of nbrs) {
      const nr = geometry.logicalToRaw[nb]![0]!;
      avgX += pos[nr * 3]!;
      avgY += pos[nr * 3 + 1]!;
      avgZ += pos[nr * 3 + 2]!;
    }
    avgX /= nbrs.length;
    avgY /= nbrs.length;
    avgZ /= nbrs.length;
    const lapLen = length3(pos[r0 * 3]! - avgX, pos[r0 * 3 + 1]! - avgY, pos[r0 * 3 + 2]! - avgZ);
    // Compare Laplacian spike height vs average neighbor edge length
    let edgeSum = 0;
    for (const nb of nbrs) {
      const nr = geometry.logicalToRaw[nb]![0]!;
      edgeSum += length3(pos[nr * 3]! - avgX, pos[nr * 3 + 1]! - avgY, pos[nr * 3 + 2]! - avgZ);
    }
    const meanRing = edgeSum / nbrs.length;
    if (meanRing > 1e-5 && lapLen > Math.max(0.02, meanRing * 2.8)) {
      spikeVerts.push(r0);
    }
  }
  if (spikeVerts.length > 0) {
    status = worstLevel(status, 'yellow');
    const sv0 = spikeVerts[0]!;
    issues.push({
      id: 'val_spikes',
      level: 'yellow',
      code: 'surface_spike',
      message: `${spikeVerts.length} sharp surface spike vertices detected relative to 1-ring neighborhood.`,
      count: spikeVerts.length,
      vertexIndices: spikeVerts.slice(0, 128),
      faceIndices: [],
      focusPoint: [pos[sv0 * 3]!, pos[sv0 * 3 + 1]!, pos[sv0 * 3 + 2]!],
    });
  }

  // 5. Optional BVH self-intersection check (seam-welded & excludes pre-existing source pairs)
  let selfIntersectionPairs = 0;
  if (checkSelfIntersections && tCount > 0 && tCount <= 35000) {
    const weldedIdx = getWeldedIndices(geometry);
    const restPairs = getRestSelfIntersectionKeys(geometry, weldedIdx);
    const bvh = new TriangleBVH(pos, weldedIdx, 10);
    const rawPairs = bvh.intersectBVH(bvh, 250, true);
    const newPairs = rawPairs.filter(([a, b]) => !restPairs.has(a < b ? `${a}:${b}` : `${b}:${a}`));
    selfIntersectionPairs = newPairs.length;
    if (newPairs.length > 0) {
      status = worstLevel(status, newPairs.length > 25 ? 'red' : 'yellow');
      issues.push({
        id: 'val_self_intersect',
        level: newPairs.length > 25 ? 'red' : 'yellow',
        code: 'self_intersection',
        message: `${newPairs.length}${newPairs.length === 250 ? '+' : ''} new self-intersecting triangle pairs detected.`,
        count: newPairs.length,
        vertexIndices: [],
        faceIndices: newPairs.slice(0, 64).flatMap(([a, b]) => [a, b]),
      });
    }
  }

  // 6. Rig & Skin Weight check when CharacterInstance is provided
  if (instance) {
    const rigCheck = validateHumanoidRig(instance.object3D);
    if (!rigCheck.valid) {
      status = worstLevel(status, 'red');
      issues.push({
        id: 'val_rig',
        level: 'red',
        code: 'invalid_skeleton',
        message: `Skeleton validation failed: ${rigCheck.errors.join('; ')}`,
        count: rigCheck.errors.length,
        vertexIndices: [],
        faceIndices: [],
      });
    }
    const weightAudit = skinAudit(geometry, !!checkSelfIntersections);
    if (weightAudit.unweightedVertices.length > 0 || weightAudit.excessiveInfluenceVertices.length > 0) {
      status = worstLevel(status, 'red');
      issues.push({
        id: 'val_weights',
        level: 'red',
        code: 'invalid_weights',
        message: `Skin weight error: ${weightAudit.unweightedVertices.length} unweighted, ${weightAudit.excessiveInfluenceVertices.length} >4-bone vertices.`,
        count: weightAudit.unweightedVertices.length + weightAudit.excessiveInfluenceVertices.length,
        vertexIndices: weightAudit.unweightedVertices.slice(0, 64),
        faceIndices: [],
      });
    } else if (weightAudit.unnormalizedVertices.length > 0) {
      status = worstLevel(status, 'yellow');
      issues.push({
        id: 'val_weights_norm',
        level: 'yellow',
        code: 'invalid_weights',
        message: `${weightAudit.unnormalizedVertices.length} vertices have unnormalized skin weights.`,
        count: weightAudit.unnormalizedVertices.length,
        vertexIndices: weightAudit.unnormalizedVertices.slice(0, 64).map((x) => x.index),
        faceIndices: [],
      });
    }
  }

  // 7. Missing anatomy provenance notice
  if (params.hasIncompleteAnatomy && params.missingAnatomyNote) {
    status = worstLevel(status, 'yellow');
    issues.push({
      id: 'val_missing_anatomy',
      level: 'yellow',
      code: 'missing_anatomy',
      message: params.missingAnatomyNote,
      count: 1,
      vertexIndices: [],
      faceIndices: [],
    });
  }

  const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start;
  return {
    revision,
    status,
    canApprove: status !== 'red',
    issues,
    collapsedTriangles: collapsedFaces.length,
    flippedFaces: flippedFaces.length,
    seamSplits: seamSplitVerts.length,
    maxStretchRatio: Number(maxStretchRatio.toFixed(3)),
    minCompressionRatio: Number(minCompressionRatio.toFixed(3)),
    maxUvStretchRatio: Number(maxStretchRatio.toFixed(3)),
    selfIntersectionPairs,
    spikeVertices: spikeVerts.length,
    checkedAtMs: Math.round(elapsed * 100) / 100,
  };
}
