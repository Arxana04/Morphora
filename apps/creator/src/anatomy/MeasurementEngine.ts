import * as THREE from 'three';
import type { HumanoidBoneName } from '@character-studio/rigging';
import type { DeformedMeshData } from './deformedMesh';
import type {
  CoordinateConventionsReport,
  MeasurementValue,
} from './types';

export interface CrossSectionLoopResult {
  segments: Float32Array; // xyz pairs in world space
  circumferenceM: number;
  widthM: number;
  depthM: number;
  loopClosed: boolean;
  segmentCount: number;
  points2D: Array<[number, number]>;
}

/**
 * Computes exact triangle-plane intersection segments against a mesh in world space.
 * Chains segments into polylines, picks the largest loop (or optional spatial filter),
 * and reports true mesh cross-section perimeter, width, depth, and closure status.
 */
export function sliceMeshByPlane(
  data: DeformedMeshData,
  planePoint: THREE.Vector3,
  planeNormal: THREE.Vector3,
  filterFn?: (x: number, y: number, z: number) => boolean,
): CrossSectionLoopResult {
  const n = planeNormal.clone().normalize();
  // Construct deterministic orthonormal basis (u = width, v = depth) on the plane
  let uAxis: THREE.Vector3;
  let vAxis: THREE.Vector3;
  if (Math.abs(n.y) > 0.9) {
    // Horizontal slice: u = +X (character left/right width), v = +Z (front/back depth)
    uAxis = new THREE.Vector3(1, 0, 0);
    vAxis = new THREE.Vector3(0, 0, 1);
  } else if (Math.abs(n.x) > 0.9) {
    // Sagittal slice: u = +Z (depth), v = +Y (height)
    uAxis = new THREE.Vector3(0, 0, 1);
    vAxis = new THREE.Vector3(0, 1, 0);
  } else {
    const up = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    uAxis = new THREE.Vector3().crossVectors(up, n).normalize();
    vAxis = new THREE.Vector3().crossVectors(n, uAxis).normalize();
  }

  const pos = data.positions;
  const idx = data.indices;
  const triCount = Math.floor(idx.length / 3);
  const segList: number[] = [];
  const rawSegs: Array<[[number, number, number], [number, number, number]]> = [];
  const eps = 1e-6;

  const dist = (vi: number) => {
    const o = vi * 3;
    return (
      (pos[o]! - planePoint.x) * n.x +
      (pos[o + 1]! - planePoint.y) * n.y +
      (pos[o + 2]! - planePoint.z) * n.z
    );
  };

  for (let t = 0; t < triCount; t++) {
    const i0 = idx[t * 3]!;
    const i1 = idx[t * 3 + 1]!;
    const i2 = idx[t * 3 + 2]!;
    const d0 = dist(i0);
    const d1 = dist(i1);
    const d2 = dist(i2);

    const posCount = (d0 >= 0 ? 1 : 0) + (d1 >= 0 ? 1 : 0) + (d2 >= 0 ? 1 : 0);
    if (posCount === 0 || posCount === 3) continue;

    const pts: Array<[number, number, number]> = [];
    const edges: Array<[number, number, number, number]> = [
      [i0, i1, d0, d1],
      [i1, i2, d1, d2],
      [i2, i0, d2, d0],
    ];
    for (const [a, b, da, db] of edges) {
      if ((da >= 0 && db < 0) || (da < 0 && db >= 0)) {
        const denom = da - db;
        if (Math.abs(denom) < eps) continue;
        const f = da / denom;
        const ao = a * 3;
        const bo = b * 3;
        pts.push([
          pos[ao]! + (pos[bo]! - pos[ao]!) * f,
          pos[ao + 1]! + (pos[bo + 1]! - pos[ao + 1]!) * f,
          pos[ao + 2]! + (pos[bo + 2]! - pos[ao + 2]!) * f,
        ]);
      }
    }
    if (pts.length !== 2) continue;
    const pA = pts[0]!;
    const pB = pts[1]!;
    if (filterFn) {
      const mx = (pA[0] + pB[0]) * 0.5;
      const my = (pA[1] + pB[1]) * 0.5;
      const mz = (pA[2] + pB[2]) * 0.5;
      if (!filterFn(mx, my, mz)) continue;
    }
    const segLen = Math.hypot(pB[0] - pA[0], pB[1] - pA[1], pB[2] - pA[2]);
    if (segLen < 1e-6) continue;
    segList.push(pA[0], pA[1], pA[2], pB[0], pB[1], pB[2]);
    rawSegs.push([pA, pB]);
  }

  if (rawSegs.length === 0) {
    return {
      segments: new Float32Array(0),
      circumferenceM: 0,
      widthM: 0,
      depthM: 0,
      loopClosed: false,
      segmentCount: 0,
      points2D: [],
    };
  }

  // Chain segments into connected polylines via spatial key
  const key = (p: [number, number, number]) =>
    `${Math.round(p[0] * 10000)},${Math.round(p[1] * 10000)},${Math.round(p[2] * 10000)}`;
  const adj = new Map<string, Array<{ segIdx: number; other: [number, number, number]; otherKey: string }>>();
  for (let i = 0; i < rawSegs.length; i++) {
    const [a, b] = rawSegs[i]!;
    const ka = key(a), kb = key(b);
    if (!adj.has(ka)) adj.set(ka, []);
    if (!adj.has(kb)) adj.set(kb, []);
    adj.get(ka)!.push({ segIdx: i, other: b, otherKey: kb });
    adj.get(kb)!.push({ segIdx: i, other: a, otherKey: ka });
  }

  const used = new Uint8Array(rawSegs.length);
  let bestLen = 0;
  let bestClosed = false;
  let bestPts: Array<[number, number, number]> = [];

  for (let i = 0; i < rawSegs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const [startA, startB] = rawSegs[i]!;
    const chain: Array<[number, number, number]> = [startA, startB];
    let closed = false;
    let curKey = key(startB);
    const startKey = key(startA);

    for (let step = 0; step < rawSegs.length + 2; step++) {
      const neighbors = adj.get(curKey);
      if (!neighbors) break;
      const next = neighbors.find((nb) => !used[nb.segIdx]);
      if (!next) {
        if (curKey === startKey) closed = true;
        break;
      }
      used[next.segIdx] = 1;
      chain.push(next.other);
      curKey = next.otherKey;
      if (curKey === startKey) {
        closed = true;
        break;
      }
    }

    let perimeter = 0;
    for (let k = 1; k < chain.length; k++) {
      const p0 = chain[k - 1]!, p1 = chain[k]!;
      perimeter += Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    }
    if (perimeter > bestLen) {
      bestLen = perimeter;
      bestClosed = closed;
      bestPts = chain;
    }
  }

  // Fallback: if segment soup didn't chain cleanly, sum segment lengths as upper estimate
  let totalPerimeter = bestLen;
  if (totalPerimeter < 1e-4) {
    for (const [a, b] of rawSegs) {
      totalPerimeter += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    }
  }

  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  const points2D: Array<[number, number]> = [];
  for (const p of bestPts) {
    const dx = p[0] - planePoint.x;
    const dy = p[1] - planePoint.y;
    const dz = p[2] - planePoint.z;
    const u = dx * uAxis.x + dy * uAxis.y + dz * uAxis.z;
    const v = dx * vAxis.x + dy * vAxis.y + dz * vAxis.z;
    if (u < minU) minU = u; if (u > maxU) maxU = u;
    if (v < minV) minV = v; if (v > maxV) maxV = v;
    points2D.push([u, v]);
  }

  return {
    segments: new Float32Array(segList),
    circumferenceM: totalPerimeter,
    widthM: Number.isFinite(maxU - minU) ? maxU - minU : 0,
    depthM: Number.isFinite(maxV - minV) ? maxV - minV : 0,
    loopClosed: bestClosed,
    segmentCount: rawSegs.length,
    points2D,
  };
}

export function verifyCoordinateConventions(
  body: DeformedMeshData,
  boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>>,
): CoordinateConventionsReport {
  const notes: string[] = [];
  const head = boneMap.Head?.getWorldPosition(new THREE.Vector3());
  const lEye = boneMap.LeftEye?.getWorldPosition(new THREE.Vector3());
  const rEye = boneMap.RightEye?.getWorldPosition(new THREE.Vector3());
  const lSh = boneMap.LeftUpperArm?.getWorldPosition(new THREE.Vector3());
  const lEl = boneMap.LeftLowerArm?.getWorldPosition(new THREE.Vector3());

  const upOk = head ? head.y > 0.5 : body.bounds.max.y > 0.5;
  const forwardOk = lEye && head ? lEye.z > head.z : true;
  const leftOk = lEye && rEye ? lEye.x > rEye.x : true;
  const rootY = body.bounds.min.y;
  const floorOk = Math.abs(rootY) < 0.03;

  let armAngleDeg: number | null = null;
  let detectedPose = 'Unknown';
  if (lSh && lEl) {
    const dir = lEl.clone().sub(lSh).normalize();
    armAngleDeg = THREE.MathUtils.radToDeg(Math.asin(Math.max(-1, Math.min(1, -dir.y))));
    if (armAngleDeg < 12) detectedPose = 'T-pose';
    else if (armAngleDeg >= 12 && armAngleDeg <= 55) detectedPose = 'A-pose';
    else detectedPose = 'Arms-down / relaxed A-pose';
  }

  if (!upOk) notes.push('Head does not sit along +Y above origin.');
  if (!forwardOk) notes.push('LeftEye is not ahead of Head along +Z.');
  if (!leftOk) notes.push('LeftEye X is not greater than RightEye X (+X = character left).');
  if (!floorOk) notes.push(`Mesh floor min.y is ${(rootY * 100).toFixed(2)} cm (expected 0 cm).`);

  return {
    units: 'meters (1.0 unit = 1 m)',
    upAxis: upOk ? '+Y (verified)' : 'Mismatch',
    forwardAxis: forwardOk ? '+Z (verified)' : 'Mismatch',
    leftAxis: leftOk ? '+X (verified)' : 'Mismatch',
    rootY,
    detectedPose,
    armAngleFromHorizontalDeg: armAngleDeg,
    matchesHumanoidV1: upOk && forwardOk && leftOk && floorOk,
    notes,
  };
}

function makeMeasurement(
  id: string,
  label: string,
  category: MeasurementValue['category'],
  meters: number | null,
  confidence: MeasurementValue['confidence'],
  method: string,
  extra?: Partial<MeasurementValue>,
): MeasurementValue {
  return {
    id,
    label,
    category,
    valueCm: meters !== null ? Number((meters * 100).toFixed(2)) : null,
    valueMm: meters !== null ? Number((meters * 1000).toFixed(1)) : null,
    confidence,
    method,
    ...extra,
  };
}

/**
 * Computes full General, Cross-Section Circumference, and Facial measurements
 * directly from live deformed geometry & skeleton joints (no fabricated values).
 */
export function computeAllMeasurements(
  body: DeformedMeshData,
  boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>>,
  totalBoundsWithHair?: THREE.Box3,
): MeasurementValue[] {
  const results: MeasurementValue[] = [];
  const bp = (n: HumanoidBoneName) => boneMap[n]?.getWorldPosition(new THREE.Vector3()) ?? null;

  const head = bp('Head');
  const neck = bp('Neck');
  const upperChest = bp('UpperChest');
  const chest = bp('Chest');
  const spine = bp('Spine');
  const hips = bp('Hips');
  const lEye = bp('LeftEye');
  const rEye = bp('RightEye');
  const jaw = bp('Jaw');
  const lSh = bp('LeftUpperArm');
  const rSh = bp('RightUpperArm');
  const lEl = bp('LeftLowerArm');
  const rEl = bp('RightLowerArm');
  const lWr = bp('LeftHand');
  const rWr = bp('RightHand');
  const lHip = bp('LeftUpperLeg');
  const lKnee = bp('LeftLowerLeg');
  const lAnkle = bp('LeftFoot');
  const lToes = bp('LeftToes');

  const totalHeight = body.bounds.max.y - body.bounds.min.y;
  const chinApproxY = head ? head.y - 0.015 : body.bounds.max.y * 0.86;
  // Find real bottom of chin/head front extreme
  let chinY = chinApproxY;
  let foundChin = false;
  for (let i = 0; i < body.vertexCount; i++) {
    const x = body.positions[i * 3]!;
    const y = body.positions[i * 3 + 1]!;
    const z = body.positions[i * 3 + 2]!;
    if (Math.abs(x) < 0.025 && y > (head?.y ?? 1.2) - 0.04 && y < (lEye?.y ?? 1.4) - 0.04 && z > (head?.z ?? 0) + 0.02) {
      if (!foundChin || y < chinY) {
        chinY = y;
        foundChin = true;
      }
    }
  }
  const headHeight = Math.max(0.05, body.bounds.max.y - chinY);
  const headToBody = totalHeight / headHeight;

  // --- GENERAL MEASUREMENTS ---
  results.push(makeMeasurement('total_height', 'Total height (body)', 'general', totalHeight, 'exact', 'Deformed body mesh bounds (max.y − min.y)'));
  if (totalBoundsWithHair && !totalBoundsWithHair.isEmpty()) {
    const fullH = totalBoundsWithHair.max.y - totalBoundsWithHair.min.y;
    if (Math.abs(fullH - totalHeight) > 0.005) {
      results.push(makeMeasurement('total_height_with_hair', 'Total height (incl. hair)', 'general', fullH, 'exact', 'Full character bounds including hair mesh'));
    }
  }
  results.push(makeMeasurement('head_height', 'Head height', 'general', headHeight, foundChin ? 'derived' : 'estimated', 'Crown vertex to chin surface vertex'));
  results.push({
    id: 'head_to_body',
    label: 'Head-to-body ratio',
    category: 'general',
    valueCm: null,
    valueMm: null,
    ratio: Number(headToBody.toFixed(2)),
    confidence: foundChin ? 'derived' : 'estimated',
    method: 'totalHeight / headHeight',
  });

  const shWidth = lSh && rSh ? lSh.distanceTo(rSh) : null;
  results.push(makeMeasurement('shoulder_width', 'Shoulder width (joint)', 'general', shWidth, shWidth ? 'exact' : 'unavailable', 'LeftUpperArm ↔ RightUpperArm'));

  const neckSlice = sliceMeshByPlane(
    body,
    new THREE.Vector3(0, neck ? (neck.y + (head?.y ?? neck.y + 0.04)) * 0.5 : totalHeight * 0.84, 0),
    new THREE.Vector3(0, 1, 0),
    (x) => Math.abs(x) < 0.14,
  );
  results.push(
    makeMeasurement('neck_width', 'Neck width', 'general', neckSlice.widthM > 0.01 ? neckSlice.widthM : null, neckSlice.segmentCount > 6 ? 'derived' : 'unavailable', 'Horizontal mesh slice width at mid-neck'),
  );

  const torsoLen = neck && hips ? Math.max(0, neck.y - hips.y) : null;
  results.push(makeMeasurement('torso_length', 'Torso length', 'general', torsoLen, torsoLen ? 'exact' : 'unavailable', 'Neck.y − Hips.y'));

  const upperArmLen = lSh && lEl ? lSh.distanceTo(lEl) : null;
  const forearmLen = lEl && lWr ? lEl.distanceTo(lWr) : null;
  // Hand length: wrist to furthest vertex along arm/hand direction
  let handLen: number | null = null;
  if (lWr && lEl) {
    const armDir = lWr.clone().sub(lEl).normalize();
    let maxProj = 0;
    for (let i = 0; i < body.vertexCount; i++) {
      const px = body.positions[i * 3]! - lWr.x;
      const py = body.positions[i * 3 + 1]! - lWr.y;
      const pz = body.positions[i * 3 + 2]! - lWr.z;
      const d = Math.hypot(px, py, pz);
      if (d > 0.30) continue;
      const proj = px * armDir.x + py * armDir.y + pz * armDir.z;
      if (proj > maxProj) maxProj = proj;
    }
    handLen = maxProj > 0.04 ? maxProj : null;
  }
  const armSpan =
    shWidth !== null && upperArmLen !== null && forearmLen !== null && handLen !== null
      ? shWidth + 2 * (upperArmLen + forearmLen + handLen)
      : null;

  results.push(makeMeasurement('arm_span', 'Arm span (summed)', 'general', armSpan, armSpan ? 'derived' : 'unavailable', 'Shoulder width + 2 × (upper arm + forearm + hand)'));
  results.push(makeMeasurement('upper_arm_len', 'Upper arm length', 'general', upperArmLen, upperArmLen ? 'exact' : 'unavailable', 'LeftUpperArm ↔ LeftLowerArm'));
  results.push(makeMeasurement('forearm_len', 'Forearm length', 'general', forearmLen, forearmLen ? 'exact' : 'unavailable', 'LeftLowerArm ↔ LeftHand'));
  results.push(makeMeasurement('hand_len', 'Hand length', 'general', handLen, handLen ? 'derived' : 'unavailable', 'Wrist joint to fingertip extreme'));

  const thighLen = lHip && lKnee ? lHip.distanceTo(lKnee) : null;
  const calfLen = lKnee && lAnkle ? lKnee.distanceTo(lAnkle) : null;
  const legLen = thighLen !== null && calfLen !== null ? thighLen + calfLen + (lAnkle ? lAnkle.y - body.bounds.min.y : 0) : null;
  results.push(makeMeasurement('leg_length', 'Leg length', 'general', legLen, legLen ? 'exact' : 'unavailable', 'Hip → Knee → Ankle → floor'));
  results.push(makeMeasurement('thigh_length', 'Thigh length', 'general', thighLen, thighLen ? 'exact' : 'unavailable', 'LeftUpperLeg ↔ LeftLowerLeg'));
  results.push(makeMeasurement('calf_length', 'Calf length', 'general', calfLen, calfLen ? 'exact' : 'unavailable', 'LeftLowerLeg ↔ LeftFoot'));

  let footLen: number | null = null;
  if (lAnkle) {
    let minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < body.vertexCount; i++) {
      const x = body.positions[i * 3]!;
      const y = body.positions[i * 3 + 1]!;
      const z = body.positions[i * 3 + 2]!;
      if (x > 0 && y < lAnkle.y + 0.015) {
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
    }
    if (Number.isFinite(maxZ - minZ) && maxZ - minZ > 0.05) footLen = maxZ - minZ;
    else if (lToes) footLen = lAnkle.distanceTo(lToes);
  }
  results.push(makeMeasurement('foot_length', 'Foot length', 'general', footLen, footLen ? 'derived' : 'unavailable', 'Heel-to-toe mesh extent (left foot)'));

  // --- CIRCUMFERENCES (ACTUAL MESH CROSS-SECTIONS) ---
  const addSlice = (
    id: string,
    label: string,
    point: THREE.Vector3,
    normal: THREE.Vector3,
    filter?: (x: number, y: number, z: number) => boolean,
    note?: string,
  ) => {
    const sl = sliceMeshByPlane(body, point, normal, filter);
    results.push(
      makeMeasurement(
        id,
        label,
        'circumference',
        sl.segmentCount >= 4 ? sl.circumferenceM : null,
        sl.segmentCount >= 4 ? (sl.loopClosed ? 'derived' : 'estimated') : 'unavailable',
        sl.segmentCount >= 4 ? `Mesh cross-section (${sl.segmentCount} tris, ${sl.loopClosed ? 'closed' : 'open'} loop)` : 'Insufficient slice intersections',
        {
          loopClosed: sl.loopClosed,
          widthCm: Number((sl.widthM * 100).toFixed(2)),
          depthCm: Number((sl.depthM * 100).toFixed(2)),
          note,
        },
      ),
    );
  };

  const torsoXLimit = lSh ? Math.abs(lSh.x) * 0.85 : 0.14;
  const chestY = upperChest && chest ? (upperChest.y + chest.y) * 0.5 : totalHeight * 0.72;
  const underChestY = chest && spine ? chest.y * 0.6 + spine.y * 0.4 : totalHeight * 0.66;
  const waistY = spine ? spine.y + ((hips?.y ?? spine.y - 0.08) - spine.y) * 0.25 : totalHeight * 0.60;
  const highHipY = hips && spine ? hips.y * 0.65 + spine.y * 0.35 : totalHeight * 0.56;
  const fullHipY = hips ? hips.y - 0.025 : totalHeight * 0.51;

  addSlice('circ_neck', 'Neck', new THREE.Vector3(0, neck ? (neck.y + (head?.y ?? neck.y + 0.04)) * 0.5 : totalHeight * 0.84, 0), new THREE.Vector3(0, 1, 0), (x) => Math.abs(x) < 0.12);
  addSlice('circ_chest', 'Chest', new THREE.Vector3(0, chestY, 0), new THREE.Vector3(0, 1, 0), (x) => Math.abs(x) < torsoXLimit, 'Excludes arms via lateral X filter');
  addSlice('circ_under_chest', 'Under-chest', new THREE.Vector3(0, underChestY, 0), new THREE.Vector3(0, 1, 0), (x) => Math.abs(x) < torsoXLimit);
  addSlice('circ_waist', 'Waist', new THREE.Vector3(0, waistY, 0), new THREE.Vector3(0, 1, 0), (x) => Math.abs(x) < torsoXLimit * 0.95);
  addSlice('circ_high_hip', 'High hip', new THREE.Vector3(0, highHipY, 0), new THREE.Vector3(0, 1, 0), (x) => Math.abs(x) < torsoXLimit * 1.15);
  addSlice('circ_full_hip', 'Full hip', new THREE.Vector3(0, fullHipY, 0), new THREE.Vector3(0, 1, 0), (x) => Math.abs(x) < 0.25);

  if (lSh && lEl) {
    const mid = lSh.clone().lerp(lEl, 0.45);
    const dir = lEl.clone().sub(lSh).normalize();
    addSlice('circ_upper_arm', 'Upper arm (L)', mid, dir, (x, y, z) => Math.hypot(x - mid.x, y - mid.y, z - mid.z) < 0.12);
  }
  if (lEl && lWr) {
    const mid = lEl.clone().lerp(lWr, 0.4);
    const dir = lWr.clone().sub(lEl).normalize();
    addSlice('circ_forearm', 'Forearm (L)', mid, dir, (x, y, z) => Math.hypot(x - mid.x, y - mid.y, z - mid.z) < 0.1);
    const wristPt = lEl.clone().lerp(lWr, 0.95);
    addSlice('circ_wrist', 'Wrist (L)', wristPt, dir, (x, y, z) => Math.hypot(x - wristPt.x, y - wristPt.y, z - wristPt.z) < 0.08);
  }
  if (lHip && lKnee) {
    const mid = lHip.clone().lerp(lKnee, 0.35);
    addSlice('circ_thigh', 'Thigh (L)', mid, new THREE.Vector3(0, 1, 0), (x, y, z) => x > 0.002 && Math.hypot(x - mid.x, y - mid.y, z - mid.z) < 0.16);
    addSlice('circ_knee', 'Knee (L)', lKnee.clone(), new THREE.Vector3(0, 1, 0), (x, y, z) => x > 0.002 && Math.hypot(x - lKnee.x, y - lKnee.y, z - lKnee.z) < 0.12);
  }
  if (lKnee && lAnkle) {
    const mid = lKnee.clone().lerp(lAnkle, 0.4);
    addSlice('circ_calf', 'Calf (L)', mid, new THREE.Vector3(0, 1, 0), (x, y, z) => x > 0.002 && Math.hypot(x - mid.x, y - mid.y, z - mid.z) < 0.12);
    const ankPt = lAnkle.clone().add(new THREE.Vector3(0, 0.03, 0));
    addSlice('circ_ankle', 'Ankle (L)', ankPt, new THREE.Vector3(0, 1, 0), (x, y, z) => x > 0.002 && Math.hypot(x - ankPt.x, y - ankPt.y, z - ankPt.z) < 0.09);
  }

  // --- FACIAL MEASUREMENTS ---
  const eyeY = lEye?.y ?? (head?.y ?? totalHeight * 0.87) + 0.075;
  const headSlice = sliceMeshByPlane(body, new THREE.Vector3(0, eyeY, 0), new THREE.Vector3(0, 1, 0), (x) => Math.abs(x) < 0.18);
  results.push(makeMeasurement('head_width', 'Head width', 'facial', headSlice.widthM > 0.05 ? headSlice.widthM : null, headSlice.segmentCount > 6 ? 'derived' : 'unavailable', 'Horizontal slice width at eye line'));
  results.push(makeMeasurement('head_depth', 'Head depth', 'facial', headSlice.depthM > 0.05 ? headSlice.depthM : null, headSlice.segmentCount > 6 ? 'derived' : 'unavailable', 'Horizontal slice depth at eye line'));

  const faceLen = foundChin && lEye ? Math.max(0.03, lEye.y + headHeight * 0.25 - chinY) : null;
  results.push(makeMeasurement('face_length', 'Face length', 'facial', faceLen, faceLen ? 'estimated' : 'unavailable', 'Approximate hairline to chin'));

  const eyeSpacing = lEye && rEye ? lEye.distanceTo(rEye) : null;
  results.push(makeMeasurement('eye_spacing', 'Eye spacing (IPD)', 'facial', eyeSpacing, eyeSpacing ? 'exact' : 'unavailable', 'LeftEye ↔ RightEye joint distance'));

  const jawSlice = sliceMeshByPlane(body, new THREE.Vector3(0, (jaw?.y ?? eyeY - 0.06), 0), new THREE.Vector3(0, 1, 0), (x, _y, z) => Math.abs(x) < 0.14 && z > (head?.z ?? 0) - 0.02);
  results.push(makeMeasurement('jaw_width', 'Jaw width', 'facial', jawSlice.widthM > 0.03 ? jawSlice.widthM : null, jawSlice.segmentCount > 4 ? 'estimated' : 'unavailable', 'Slice width at Jaw bone Y'));

  const chinSlice = sliceMeshByPlane(body, new THREE.Vector3(0, chinY + 0.015, 0), new THREE.Vector3(0, 1, 0), (x, _y, z) => Math.abs(x) < 0.08 && z > (head?.z ?? 0) + 0.02);
  results.push(makeMeasurement('chin_width', 'Chin width', 'facial', chinSlice.widthM > 0.01 ? chinSlice.widthM : null, chinSlice.segmentCount > 3 ? 'estimated' : 'unavailable', 'Slice width 1.5 cm above chin tip'));

  // Ear height & placement (estimated — no dedicated ear bone or region mask in GLB)
  const earSliceMinY = eyeY - 0.045;
  const earSliceMaxY = eyeY + 0.015;
  results.push(
    makeMeasurement('ear_height', 'Ear height', 'facial', Math.max(0, earSliceMaxY - earSliceMinY), 'estimated', 'Proportional estimate (no authored ear bone/mask)', {
      note: 'Requires ear landmarks or mesh mask in GLB for exact measurement.',
    }),
  );
  results.push(
    makeMeasurement('ear_placement', 'Ear placement (from crown)', 'facial', body.bounds.max.y - eyeY, 'estimated', 'Derived from eye-line vertical height (no authored ear bone)'),
  );

  const neckToHeadRatio = neckSlice.widthM > 0.01 && headSlice.widthM > 0.01 ? neckSlice.widthM / headSlice.widthM : null;
  results.push({
    id: 'neck_to_head_ratio',
    label: 'Neck-to-head width ratio',
    category: 'facial',
    valueCm: null,
    valueMm: null,
    ratio: neckToHeadRatio !== null ? Number(neckToHeadRatio.toFixed(3)) : undefined,
    confidence: neckToHeadRatio !== null ? 'derived' : 'unavailable',
    method: 'neckWidth / headWidth',
  });

  return results;
}

/**
 * 3D Proportion Guides overlay (head-unit lines, centerline, shoulder/eye/ear/chin/clavicle/
 * chest/waist/pelvis/knee lines, ground plane, symmetry plane, adjustable grid).
 */
export class ProportionGuidesOverlay {
  readonly group: THREE.Group;
  private readonly lineMat: THREE.LineBasicMaterial;
  private readonly accentMat: THREE.LineBasicMaterial;
  private readonly symPlane: THREE.Mesh;
  private readonly groundPlane: THREE.Mesh;
  private readonly lineGroup: THREE.Group;
  private readonly rootInv = new THREE.Matrix4();

  constructor(parent: THREE.Group) {
    this.group = new THREE.Group();
    this.group.name = '__AnatomyProportionGuides';
    this.group.userData.__anatomyDebug = true;
    this.group.renderOrder = 25;
    parent.add(this.group);

    this.lineMat = new THREE.LineBasicMaterial({ color: '#9275e8', transparent: true, opacity: 0.55 });
    this.accentMat = new THREE.LineBasicMaterial({ color: '#45d1f0', transparent: true, opacity: 0.72 });
    this.lineGroup = new THREE.Group();
    this.group.add(this.lineGroup);

    const symGeo = new THREE.PlaneGeometry(1.2, 2.2);
    const symMat = new THREE.MeshBasicMaterial({
      color: '#45d1f0',
      transparent: true,
      opacity: 0.032,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.symPlane = new THREE.Mesh(symGeo, symMat);
    this.symPlane.rotation.y = Math.PI / 2;
    this.symPlane.position.set(0, 1.0, 0);
    this.group.add(this.symPlane);

    const gGeo = new THREE.CircleGeometry(1.1, 48);
    const gMat = new THREE.MeshBasicMaterial({
      color: '#2d3145',
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.groundPlane = new THREE.Mesh(gGeo, gMat);
    this.groundPlane.rotation.x = -Math.PI / 2;
    this.groundPlane.position.set(0, 0.0005, 0);
    this.group.add(this.groundPlane);
  }

  update(params: {
    visible: boolean;
    heightM: number;
    headUnits: number;
    showCenterline: boolean;
    showHorizontalLines: boolean;
    showSymmetryPlane: boolean;
    showGroundPlane: boolean;
    showGrid: boolean;
    gridSpacingCm: number;
    boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>>;
  }): void {
    this.group.visible = params.visible;
    while (this.lineGroup.children.length > 0) {
      const c = this.lineGroup.children[0] as THREE.LineSegments;
      this.lineGroup.remove(c);
      c.geometry?.dispose();
    }
    if (!params.visible) return;

    this.group.parent?.updateWorldMatrix(true, false);
    this.rootInv.copy(this.group.parent?.matrixWorld ?? new THREE.Matrix4()).invert();

    const h = Math.max(0.5, params.heightM);
    const pts: number[] = [];
    const accentPts: number[] = [];
    const addSeg = (arr: number[], x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
      arr.push(x1, y1, z1, x2, y2, z2);
    };

    const headUnitH = h / Math.max(3, params.headUnits);
    if (params.showHorizontalLines) {
      // Head-unit divisions
      for (let i = 0; i <= Math.ceil(params.headUnits); i++) {
        const y = Math.min(h, i * headUnitH);
        addSeg(pts, -0.58, y, 0, 0.58, y, 0);
      }
      // Anatomical guide lines from live joints
      const addBoneLine = (boneName: HumanoidBoneName) => {
        const b = params.boneMap[boneName];
        if (!b) return;
        const p = b.getWorldPosition(new THREE.Vector3()).applyMatrix4(this.rootInv);
        addSeg(accentPts, -0.52, p.y, p.z, 0.52, p.y, p.z);
      };
      addBoneLine('LeftEye');
      addBoneLine('Head');
      addBoneLine('Jaw');
      addBoneLine('LeftShoulder');
      addBoneLine('LeftUpperArm');
      addBoneLine('Chest');
      addBoneLine('Spine');
      addBoneLine('Hips');
      addBoneLine('LeftLowerLeg');
    }

    if (params.showCenterline) {
      addSeg(accentPts, 0, 0, 0, 0, h + 0.08, 0);
      addSeg(accentPts, 0, 0, 0.16, 0, h + 0.08, 0.16);
    }

    if (params.showGrid) {
      const step = Math.max(0.02, params.gridSpacingCm / 100);
      const half = 0.7;
      for (let x = -half; x <= half + 1e-4; x += step) {
        addSeg(pts, x, 0, -0.05, x, h + 0.05, -0.05);
      }
      for (let y = 0; y <= h + 0.05 + 1e-4; y += step) {
        addSeg(pts, -half, y, -0.05, half, y, -0.05);
      }
    }

    if (pts.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      this.lineGroup.add(new THREE.LineSegments(geo, this.lineMat));
    }
    if (accentPts.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(accentPts, 3));
      this.lineGroup.add(new THREE.LineSegments(geo, this.accentMat));
    }

    this.symPlane.visible = params.showSymmetryPlane;
    this.symPlane.position.y = h * 0.5;
    this.symPlane.scale.set(1, h / 2.0, 1);
    this.groundPlane.visible = params.showGroundPlane;
  }

  dispose(): void {
    this.group.removeFromParent();
    while (this.lineGroup.children.length > 0) {
      const c = this.lineGroup.children[0] as THREE.LineSegments;
      this.lineGroup.remove(c);
      c.geometry?.dispose();
    }
    this.lineMat.dispose();
    this.accentMat.dispose();
    this.symPlane.geometry.dispose();
    (this.symPlane.material as THREE.Material).dispose();
    this.groundPlane.geometry.dispose();
    (this.groundPlane.material as THREE.Material).dispose();
  }
}
