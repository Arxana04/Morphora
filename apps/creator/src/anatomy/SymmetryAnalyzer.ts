import * as THREE from 'three';
import type { HumanoidBoneName } from '@character-studio/rigging';
import type { DeformedMeshData } from './deformedMesh';
import { TriangleBVH } from './spatial';
import type { SymmetryComparison } from './types';

function errorMmToColor(errMm: number, toleranceMm: number, out: THREE.Color): THREE.Color {
  if (errMm <= toleranceMm * 0.5) {
    out.setRGB(0.18, 0.72, 0.42); // within half tolerance -> calm green
  } else if (errMm <= toleranceMm) {
    const f = (errMm - toleranceMm * 0.5) / Math.max(0.01, toleranceMm * 0.5);
    out.setRGB(0.18 + 0.72 * f, 0.72 + 0.12 * f, 0.42 * (1 - f));
  } else if (errMm <= toleranceMm * 3) {
    const f = (errMm - toleranceMm) / Math.max(0.01, toleranceMm * 2);
    out.setRGB(0.95, 0.84 - 0.48 * f, 0.12);
  } else {
    out.setRGB(0.96, 0.18, 0.18); // severe asymmetry -> red
  }
  return out;
}

/**
 * Evaluates left-right anatomical symmetry relative to X = referencePlaneX
 * using mirrored BVH closest-surface queries (never mutates geometry).
 */
export function analyzeSymmetry(params: {
  body: DeformedMeshData;
  allMeshes: DeformedMeshData[];
  boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>>;
  toleranceMm: number;
  evaluatedPose: 'neutral' | 'current';
}): {
  result: SymmetryComparison;
  heatmapColors: Float32Array;
} {
  const { body, allMeshes, boneMap, toleranceMm, evaluatedPose } = params;
  const referencePlaneX = boneMap.Root?.getWorldPosition(new THREE.Vector3()).x ?? 0;

  const warnings: string[] = [];
  if (evaluatedPose === 'current') {
    warnings.push('Character is currently animated/posed. Structural symmetry is most accurate in neutral A-pose.');
  }

  const excludedMeshes = allMeshes
    .filter((m) => m.category === 'hair' || m.category === 'accessories' || m.category === 'shirt' || m.category === 'hoodie' || m.category === 'jacket')
    .map((m) => m.name);

  const bvh = new TriangleBVH(body.positions, body.indices);
  const colors = new Float32Array(body.vertexCount * 3);
  const c = new THREE.Color();

  let maxErrMm = 0;
  let sumErrMm = 0;
  let withinTol = 0;
  let compared = 0;

  for (let i = 0; i < body.vertexCount; i++) {
    const x = body.positions[i * 3]!;
    const y = body.positions[i * 3 + 1]!;
    const z = body.positions[i * 3 + 2]!;
    const mx = 2 * referencePlaneX - x;
    const hit = bvh.closestPoint(mx, y, z, 0.25 * 0.25);
    const errMm = hit ? hit.distance * 1000 : 250;
    compared++;
    sumErrMm += errMm;
    if (errMm > maxErrMm) maxErrMm = errMm;
    if (errMm <= toleranceMm) withinTol++;

    errorMmToColor(errMm, toleranceMm, c);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  const bp = (n: HumanoidBoneName) => boneMap[n]?.getWorldPosition(new THREE.Vector3()) ?? null;
  const lSh = bp('LeftUpperArm'), rSh = bp('RightUpperArm');
  const lEl = bp('LeftLowerArm'), rEl = bp('RightLowerArm');
  const lWr = bp('LeftHand'), rWr = bp('RightHand');
  const lHip = bp('LeftUpperLeg'), rHip = bp('RightUpperLeg');
  const lKnee = bp('LeftLowerLeg'), rKnee = bp('RightLowerLeg');
  const lAnkle = bp('LeftFoot'), rAnkle = bp('RightFoot');
  const lEye = bp('LeftEye'), rEye = bp('RightEye');
  const head = bp('Head'), jaw = bp('Jaw');

  const metrics: SymmetryComparison['metrics'] = [];

  if (lSh && rSh) {
    metrics.push({
      id: 'shoulder_height',
      label: 'Shoulder height diff',
      leftValueMm: Number((lSh.y * 1000).toFixed(1)),
      rightValueMm: Number((rSh.y * 1000).toFixed(1)),
      diffMm: Number((Math.abs(lSh.y - rSh.y) * 1000).toFixed(2)),
      confidence: 'exact',
    });
  }

  if (lSh && lEl && lWr && rSh && rEl && rWr) {
    const lArm = (lSh.distanceTo(lEl) + lEl.distanceTo(lWr)) * 1000;
    const rArm = (rSh.distanceTo(rEl) + rEl.distanceTo(rWr)) * 1000;
    metrics.push({
      id: 'arm_length',
      label: 'Arm length diff',
      leftValueMm: Number(lArm.toFixed(1)),
      rightValueMm: Number(rArm.toFixed(1)),
      diffMm: Number(Math.abs(lArm - rArm).toFixed(2)),
      confidence: 'exact',
    });
  }

  if (lHip && rHip) {
    metrics.push({
      id: 'hip_alignment',
      label: 'Hip height alignment',
      leftValueMm: Number((lHip.y * 1000).toFixed(1)),
      rightValueMm: Number((rHip.y * 1000).toFixed(1)),
      diffMm: Number((Math.abs(lHip.y - rHip.y) * 1000).toFixed(2)),
      confidence: 'exact',
    });
  }

  if (lHip && lKnee && lAnkle && rHip && rKnee && rAnkle) {
    const lLeg = (lHip.distanceTo(lKnee) + lKnee.distanceTo(lAnkle)) * 1000;
    const rLeg = (rHip.distanceTo(rKnee) + rKnee.distanceTo(rAnkle)) * 1000;
    metrics.push({
      id: 'leg_length',
      label: 'Leg length diff',
      leftValueMm: Number(lLeg.toFixed(1)),
      rightValueMm: Number(rLeg.toFixed(1)),
      diffMm: Number(Math.abs(lLeg - rLeg).toFixed(2)),
      confidence: 'exact',
    });
  }

  if (lEye && rEye) {
    metrics.push({
      id: 'eye_alignment',
      label: 'Eye height alignment',
      leftValueMm: Number((lEye.y * 1000).toFixed(1)),
      rightValueMm: Number((rEye.y * 1000).toFixed(1)),
      diffMm: Number((Math.abs(lEye.y - rEye.y) * 1000).toFixed(2)),
      confidence: 'exact',
    });
  }

  // Ear alignment (surface lateral extremes around eye height)
  const eyeY = lEye?.y ?? (head?.y ?? 1.35) + 0.075;
  let lEarX = -Infinity, rEarX = Infinity;
  let lEarY = 0, rEarY = 0;
  for (let i = 0; i < body.vertexCount; i++) {
    const x = body.positions[i * 3]!;
    const y = body.positions[i * 3 + 1]!;
    const z = body.positions[i * 3 + 2]!;
    if (y < eyeY - 0.05 || y > eyeY + 0.025 || Math.abs(z - (head?.z ?? 0)) > 0.06) continue;
    if (x > 0.04 && x > lEarX) { lEarX = x; lEarY = y; }
    if (x < -0.04 && x < rEarX) { rEarX = x; rEarY = y; }
  }
  if (Number.isFinite(lEarX) && Number.isFinite(rEarX)) {
    metrics.push({
      id: 'ear_alignment',
      label: 'Ear alignment diff (Y)',
      leftValueMm: Number((lEarY * 1000).toFixed(1)),
      rightValueMm: Number((rEarY * 1000).toFixed(1)),
      diffMm: Number((Math.abs(lEarY - rEarY) * 1000).toFixed(2)),
      confidence: 'estimated',
      note: 'Derived from lateral head surface extremes (no authored ear bone).',
    });
  }

  // Jaw asymmetry (left vs right widest jaw surface distance from X=0)
  const jawY = jaw?.y ?? eyeY - 0.06;
  let lJawX = 0, rJawX = 0;
  for (let i = 0; i < body.vertexCount; i++) {
    const x = body.positions[i * 3]!;
    const y = body.positions[i * 3 + 1]!;
    const z = body.positions[i * 3 + 2]!;
    if (y < jawY - 0.025 || y > eyeY - 0.02 || z < (head?.z ?? 0) - 0.01) continue;
    if (x > lJawX) lJawX = x;
    if (-x > rJawX) rJawX = -x;
  }
  if (lJawX > 0.01 && rJawX > 0.01) {
    metrics.push({
      id: 'jaw_asymmetry',
      label: 'Jaw lateral asymmetry',
      leftValueMm: Number((lJawX * 1000).toFixed(1)),
      rightValueMm: Number((rJawX * 1000).toFixed(1)),
      diffMm: Number((Math.abs(lJawX - rJawX) * 1000).toFixed(2)),
      confidence: 'estimated',
    });
  }

  return {
    result: {
      toleranceMm,
      referencePlaneX,
      evaluatedPose,
      warnings,
      overallMaxErrorMm: Number(maxErrMm.toFixed(2)),
      overallMeanErrorMm: Number((compared > 0 ? sumErrMm / compared : 0).toFixed(2)),
      withinTolerancePct: Number((compared > 0 ? (withinTol / compared) * 100 : 100).toFixed(1)),
      mirroredVertexCount: compared,
      metrics,
      excludedMeshes,
    },
    heatmapColors: colors,
  };
}
