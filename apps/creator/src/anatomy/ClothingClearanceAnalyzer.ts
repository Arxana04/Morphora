import * as THREE from 'three';
import type { HumanoidBoneName } from '@character-studio/rigging';
import type { DeformedMeshData } from './deformedMesh';
import { isClothingCategory } from './deformedMesh';
import { sliceMeshByPlane } from './MeasurementEngine';
import { countBoundaryEdges, TriangleBVH } from './spatial';
import type { ClothingThresholdConfig, GarmentClearanceReport } from './types';

/**
 * 6-band clothing clearance color scale:
 *   Red:    confirmed penetration (< 0 mm)
 *   Orange: < tightMm (default 2 mm)
 *   Yellow: tightMm .. snugMm (default 2–5 mm)
 *   Green:  snugMm .. regularMm (default 5–15 mm)
 *   Cyan:   regularMm .. looseMm (default 15–30 mm)
 *   Blue:   > looseMm (default > 30 mm)
 */
export function clearanceMmToColor(
  clearanceMm: number,
  uncertain: boolean,
  thresholds: ClothingThresholdConfig,
  out: THREE.Color,
): THREE.Color {
  if (clearanceMm < 0) {
    // Confirmed penetration = pure red; uncertain penetration on open mesh = magenta-tinted red
    if (uncertain) out.setRGB(0.95, 0.22, 0.56);
    else out.setRGB(0.96, 0.12, 0.12);
  } else if (clearanceMm < thresholds.tightMm) {
    out.setRGB(0.98, 0.50, 0.10);
  } else if (clearanceMm < thresholds.snugMm) {
    out.setRGB(0.96, 0.88, 0.18);
  } else if (clearanceMm < thresholds.regularMm) {
    out.setRGB(0.18, 0.82, 0.42);
  } else if (clearanceMm < thresholds.looseMm) {
    out.setRGB(0.18, 0.84, 0.94);
  } else {
    out.setRGB(0.20, 0.42, 0.96);
  }
  return out;
}

export function analyzeGarmentClearance(params: {
  body: DeformedMeshData;
  garments: DeformedMeshData[];
  boneMap: Partial<Record<HumanoidBoneName, THREE.Bone>>;
  thresholds: ClothingThresholdConfig;
}): {
  reports: GarmentClearanceReport[];
  heatmapByMesh: Map<THREE.Mesh, Float32Array>;
} {
  const { body, garments, boneMap, thresholds } = params;
  const bodyBvh = new TriangleBVH(body.positions, body.indices);
  const bodyTopo = countBoundaryEdges(body.positions, body.indices);
  const bodyMeshOpen = bodyTopo.boundaryEdges > 0;

  // Build BVHs for all garments to check garment-to-garment intersections
  const garmentBvhs = new Map<string, TriangleBVH>();
  for (const g of garments) {
    garmentBvhs.set(g.name, new TriangleBVH(g.positions, g.indices));
  }

  const bp = (n: HumanoidBoneName) => boneMap[n]?.getWorldPosition(new THREE.Vector3()) ?? null;
  const neck = bp('Neck');
  const lSh = bp('LeftUpperArm');
  const rSh = bp('RightUpperArm');
  const lEl = bp('LeftLowerArm');
  const lWr = bp('LeftHand');
  const upperChest = bp('UpperChest');
  const chest = bp('Chest');
  const spine = bp('Spine');
  const hips = bp('Hips');

  const reports: GarmentClearanceReport[] = [];
  const heatmapByMesh = new Map<THREE.Mesh, Float32Array>();

  const tmpColor = new THREE.Color();

  for (const garment of garments) {
    if (!isClothingCategory(garment.category) && garment.category !== 'hair') continue;

    const n = garment.vertexCount;
    const clearances = new Float32Array(n);
    const uncertainArr = new Uint8Array(n);
    const colors = new Float32Array(n * 3);

    const bands = {
      penetration: 0,
      underTight: 0,
      tightToSnug: 0,
      snugToRegular: 0,
      regularToLoose: 0,
      overLoose: 0,
    };

    let minMm = Infinity;
    let maxMm = -Infinity;
    let sumMm = 0;
    let penCount = 0;
    let uncertPenCount = 0;

    // Region accumulators
    const regionBins = new Map<string, { sum: number; min: number; max: number; count: number; pen: number }>();
    const recordRegion = (label: string, mm: number, isPen: boolean) => {
      let b = regionBins.get(label);
      if (!b) {
        b = { sum: 0, min: Infinity, max: -Infinity, count: 0, pen: 0 };
        regionBins.set(label, b);
      }
      b.sum += mm;
      if (mm < b.min) b.min = mm;
      if (mm > b.max) b.max = mm;
      b.count++;
      if (isPen) b.pen++;
    };

    const torsoXLim = lSh ? Math.abs(lSh.x) * 0.85 : 0.14;
    const chestY = upperChest && chest ? (upperChest.y + chest.y) * 0.5 : body.bounds.max.y * 0.72;
    const waistY = spine ? spine.y + ((hips?.y ?? spine.y - 0.08) - spine.y) * 0.25 : body.bounds.max.y * 0.6;
    const shY = lSh?.y ?? body.bounds.max.y * 0.79;
    const neckY = neck?.y ?? body.bounds.max.y * 0.84;

    for (let i = 0; i < n; i++) {
      const gx = garment.positions[i * 3]!;
      const gy = garment.positions[i * 3 + 1]!;
      const gz = garment.positions[i * 3 + 2]!;
      const hit = bodyBvh.closestPoint(gx, gy, gz, 0.25 * 0.25);
      let mm = 250;
      let isUncertain = false;

      if (hit) {
        const vx = gx - hit.x;
        const vy = gy - hit.y;
        const vz = gz - hit.z;
        const dot = vx * hit.nx + vy * hit.ny + vz * hit.nz;
        let inside = dot < 0;

        // Cross-check with ray parity if near surface (< 25mm) on watertight or suspicious points
        if (Math.abs(hit.distance) < 0.025 && dot < 0) {
          if (bodyMeshOpen) {
            isUncertain = true;
          } else {
            const hitsA = bodyBvh.countRayHits(gx, gy, gz, 1, 0.13, 0.07);
            const hitsB = bodyBvh.countRayHits(gx, gy, gz, -0.21, 0.09, 1);
            if ((hitsA % 2 === 1) !== (hitsB % 2 === 1)) {
              isUncertain = true;
            } else {
              inside = hitsA % 2 === 1;
            }
          }
        }
        mm = (inside ? -1 : 1) * hit.distance * 1000;
      }

      clearances[i] = mm;
      uncertainArr[i] = isUncertain ? 1 : 0;
      if (mm < minMm) minMm = mm;
      if (mm > maxMm) maxMm = mm;
      sumMm += mm;

      const isPen = mm < 0;
      if (isPen) {
        penCount++;
        if (isUncertain) uncertPenCount++;
        bands.penetration++;
      } else if (mm < thresholds.tightMm) {
        bands.underTight++;
      } else if (mm < thresholds.snugMm) {
        bands.tightToSnug++;
      } else if (mm < thresholds.regularMm) {
        bands.snugToRegular++;
      } else if (mm < thresholds.looseMm) {
        bands.regularToLoose++;
      } else {
        bands.overLoose++;
      }

      // Bucket into anatomical clothing fit zones
      if (neck && Math.hypot(gx - neck.x, gy - neck.y, gz - neck.z) < 0.1) {
        recordRegion('Collar / Neck', mm, isPen);
      }
      if (lSh && Math.hypot(gx - lSh.x, gy - lSh.y, gz - lSh.z) < 0.08) {
        recordRegion('Shoulder bulk (L)', mm, isPen);
      }
      if (rSh && Math.hypot(gx - rSh.x, gy - rSh.y, gz - rSh.z) < 0.08) {
        recordRegion('Shoulder bulk (R)', mm, isPen);
      }
      if (lSh && gx > lSh.x * 0.5 && gy < shY && gy > shY - 0.13) {
        recordRegion('Armpit (L)', mm, isPen);
      }
      if (rSh && gx < rSh.x * 0.5 && gy < shY && gy > shY - 0.13) {
        recordRegion('Armpit (R)', mm, isPen);
      }
      if (Math.abs(gx) < torsoXLim && Math.abs(gy - chestY) < 0.055) {
        recordRegion('Chest', mm, isPen);
      }
      if (Math.abs(gx) < torsoXLim && Math.abs(gy - waistY) < 0.055) {
        recordRegion('Waist', mm, isPen);
      }
      if (gy < garment.bounds.min.y + 0.04) {
        recordRegion('Hem', mm, isPen);
      }
      if (Math.abs(gx) < 0.18 && gy > neckY - 0.05) {
        recordRegion('Upper collar', mm, isPen);
      }

      clearanceMmToColor(mm, isUncertain, thresholds, tmpColor);
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }

    heatmapByMesh.set(garment.mesh, colors);

    const regionMean = (label: string) => {
      const b = regionBins.get(label);
      return b && b.count > 0 ? Number((b.sum / b.count).toFixed(2)) : null;
    };

    // Sleeve width & length measurements from actual garment slice / extent
    let sleeveWidthCm: number | null = null;
    let sleeveLengthCm: number | null = null;
    if (lSh && lEl && isClothingCategory(garment.category)) {
      const dir = lEl.clone().sub(lSh).normalize();
      const mid = lSh.clone().lerp(lEl, 0.45);
      const sl = sliceMeshByPlane(garment, mid, dir, (x, y, z) => x > lSh.x * 0.65 && Math.hypot(x - mid.x, y - mid.y, z - mid.z) < 0.14);
      if (sl.segmentCount >= 4) sleeveWidthCm = Number((sl.widthM * 100).toFixed(2));
      let maxAlong = 0;
      for (let i = 0; i < n; i++) {
        const gx = garment.positions[i * 3]! - lSh.x;
        const gy = garment.positions[i * 3 + 1]! - lSh.y;
        const gz = garment.positions[i * 3 + 2]! - lSh.z;
        if (garment.positions[i * 3]! < lSh.x * 0.8) continue;
        const proj = gx * dir.x + gy * dir.y + gz * dir.z;
        if (proj > maxAlong && proj < 0.75) maxAlong = proj;
      }
      if (maxAlong > 0.08) sleeveLengthCm = Number((maxAlong * 100).toFixed(2));
      else if (lWr && maxAlong > 0.02) sleeveLengthCm = Number((maxAlong * 100).toFixed(2));
    }

    // Garment-to-garment BVH collisions
    const gBvh = garmentBvhs.get(garment.name)!;
    const garmentCollisions: GarmentClearanceReport['garmentCollisions'] = [];
    for (const other of garments) {
      if (other.name === garment.name) continue;
      if (other.category === garment.category) continue;
      const oBvh = garmentBvhs.get(other.name);
      if (!oBvh) continue;
      const pairs = gBvh.intersectBVH(oBvh, 80, false);
      if (pairs.length > 0) {
        const t0 = pairs[0]![0];
        const i0 = garment.indices[t0 * 3]!;
        garmentCollisions.push({
          otherMeshName: other.name,
          intersectingTrianglePairs: pairs.length,
          samplePoint: [
            garment.positions[i0 * 3]!,
            garment.positions[i0 * 3 + 1]!,
            garment.positions[i0 * 3 + 2]!,
          ],
        });
      }
    }

    reports.push({
      garmentName: garment.name,
      category: garment.category,
      bodyMeshName: body.name,
      bodyMeshOpen,
      vertexCount: n,
      penetrationCount: penCount,
      uncertainPenetrationCount: uncertPenCount,
      minClearanceMm: Number.isFinite(minMm) ? Number(minMm.toFixed(2)) : 0,
      maxClearanceMm: Number.isFinite(maxMm) ? Number(maxMm.toFixed(2)) : 0,
      meanClearanceMm: Number((n > 0 ? sumMm / n : 0).toFixed(2)),
      bands,
      regions: Array.from(regionBins.entries()).map(([label, b]) => ({
        label,
        minMm: Number(b.min.toFixed(2)),
        meanMm: Number((b.sum / b.count).toFixed(2)),
        maxMm: Number(b.max.toFixed(2)),
        penetrationCount: b.pen,
        confidence: bodyMeshOpen && b.pen > 0 ? 'estimated' : 'derived',
      })),
      measurements: {
        shoulderBulkMm: regionMean('Shoulder bulk (L)') ?? regionMean('Shoulder bulk (R)'),
        armpitClearanceMm: regionMean('Armpit (L)') ?? regionMean('Armpit (R)'),
        collarFitMm: regionMean('Collar / Neck'),
        sleeveWidthCm,
        sleeveLengthCm,
        chestClearanceMm: regionMean('Chest'),
        waistClearanceMm: regionMean('Waist'),
        hemHeightCm: Number((garment.bounds.min.y * 100).toFixed(2)),
      },
      garmentCollisions,
      vertexClearancesMm: clearances,
      vertexUncertain: uncertainArr,
      vertexPositions: garment.positions,
      thresholds: { ...thresholds },
    });
  }

  return { reports, heatmapByMesh };
}
