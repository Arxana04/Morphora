import * as T from 'three';
import type { HairlineDefinition } from '@character-studio/shared-types';
import { direction, type HairField, type HairSurface } from './field.js';
import { evaluateHairline } from './scalp.js';

const V = T.Vector3;
const RAD = Math.PI / 180;

export interface BarycentricRootAttachment {
  triangleIndex: number;
  barycentric: [number, number, number];
  position: T.Vector3;
  normal: T.Vector3;
}

/**
 * Evaluates a persistent barycentric root attachment (Root = aA + bB + cC, a+b+c = 1)
 * directly from an evaluated HairSurface triangle mesh.
 */
export function evaluateBarycentricRoot(
  surface: HairSurface,
  triangleIndex: number,
  barycentric: [number, number, number],
  clearance = 0,
): BarycentricRootAttachment {
  const [a, b, c] = barycentric;
  const sum = a + b + c || 1;
  const wa = a / sum, wb = b / sum, wc = c / sum;
  const base = triangleIndex * 3;
  const i0 = surface.indices[base]! * 3;
  const i1 = surface.indices[base + 1]! * 3;
  const i2 = surface.indices[base + 2]! * 3;
  const p = surface.positions;

  const A = new V(p[i0]!, p[i0 + 1]!, p[i0 + 2]!);
  const B = new V(p[i1]!, p[i1 + 1]!, p[i1 + 2]!);
  const C = new V(p[i2]!, p[i2 + 1]!, p[i2 + 2]!);

  const normal = new V().subVectors(B, A).cross(new V().subVectors(C, A));
  if (normal.lengthSq() < 1e-12) normal.set(0, 1, 0);
  else normal.normalize();

  const position = new V()
    .addScaledVector(A, wa)
    .addScaledVector(B, wb)
    .addScaledVector(C, wc)
    .addScaledVector(normal, clearance);

  return { triangleIndex, barycentric: [wa, wb, wc], position, normal };
}

export interface UncoveredSample {
  azDeg: number;
  elDeg: number;
  region: 'crown' | 'front' | 'side' | 'rear';
}

export interface ScalpCoverageReport {
  /** Fraction of intended scalp sample area covered by evaluated hair geometry [0..1]. */
  coverageRatio: number;
  /** Number of scalp samples tested. */
  totalSamples: number;
  /** Number of scalp samples covered by evaluated hair geometry. */
  coveredSamples: number;
  /** Uncovered fraction by region name for diagnostics and reconstruction optimization. */
  uncoveredByRegion: Record<string, number>;
  /** Exact uncovered sample positions for corrective secondary fill passes. */
  uncoveredSamples: UncoveredSample[];
}

/**
 * Evaluates actual sculpted-lock scalp coverage Area(M ∩ C) / Area(M).
 * Pass `startVertex` to skip smooth under-cap / backing-mass vertices so a bare
 * helmet shell never satisfies the sculpted-lock coverage requirement.
 */
export function evaluateScalpCoverage(
  geometry: T.BufferGeometry,
  field: HairField,
  hairline: HairlineDefinition,
  startVertex = 0,
): ScalpCoverageReport {
  const pos = geometry.getAttribute('position');
  if (!pos || pos.count <= startVertex) {
    return { coverageRatio: 0, totalSamples: 0, coveredSamples: 0, uncoveredByRegion: {}, uncoveredSamples: [] };
  }

  // Deterministic coarse spatial grid of sculpted lock vertices
  const cell = 0.022;
  const grid = new Map<string, number[]>();
  const key = (x: number, y: number, z: number) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  const activeCount = pos.count - startVertex;
  const stepVert = Math.max(1, Math.floor(activeCount / 4000));
  for (let i = startVertex; i < pos.count; i += stepVert) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = key(x, y, z);
    let bucket = grid.get(k);
    if (!bucket) { bucket = []; grid.set(k, bucket); }
    bucket.push(i);
  }

  const maxDistSq = 0.024 * 0.024;
  let total = 0;
  let covered = 0;
  const regTotal: Record<string, number> = {};
  const regMiss: Record<string, number> = {};
  const uncoveredSamples: UncoveredSample[] = [];

  const azSteps = 24;
  const elSteps = 7;
  const samplePt = new V();
  for (let a = 0; a < azSteps; a++) {
    const azDeg = -180 + (a / azSteps) * 360;
    const azRad = azDeg * RAD;
    const lineDeg = evaluateHairline(hairline, azRad) / RAD;
    for (let e = 0; e < elSteps; e++) {
      const f = (e + 0.5) / elSteps;
      const elDeg = lineDeg + (84 - lineDeg) * f;
      const region: UncoveredSample['region'] = elDeg > 58 ? 'crown' : Math.abs(azDeg) < 52 ? 'front' : Math.abs(azDeg) < 118 ? 'side' : 'rear';
      field.scalp(direction(azRad, elDeg * RAD), 0.008, samplePt);

      const gx = Math.floor(samplePt.x / cell);
      const gy = Math.floor(samplePt.y / cell);
      const gz = Math.floor(samplePt.z / cell);
      let hit = false;
      outer: for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            const bucket = grid.get(`${gx + dx},${gy + dy},${gz + dz}`);
            if (!bucket) continue;
            for (const vi of bucket) {
              const vx = pos.getX(vi) - samplePt.x;
              const vy = pos.getY(vi) - samplePt.y;
              const vz = pos.getZ(vi) - samplePt.z;
              if (vx * vx + vy * vy + vz * vz <= maxDistSq) {
                hit = true;
                break outer;
              }
            }
          }
        }
      }

      total++;
      regTotal[region] = (regTotal[region] ?? 0) + 1;
      if (hit) covered++;
      else {
        regMiss[region] = (regMiss[region] ?? 0) + 1;
        uncoveredSamples.push({ azDeg, elDeg, region });
      }
    }
  }

  const uncoveredByRegion: Record<string, number> = {};
  for (const r of Object.keys(regTotal)) {
    uncoveredByRegion[r] = (regMiss[r] ?? 0) / regTotal[r]!;
  }
  return {
    coverageRatio: total > 0 ? covered / total : 0,
    totalSamples: total,
    coveredSamples: covered,
    uncoveredByRegion,
    uncoveredSamples,
  };
}
