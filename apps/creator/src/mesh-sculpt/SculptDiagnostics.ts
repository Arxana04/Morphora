import type { SculptGeometry } from './SculptGeometry';

export interface SculptPerformanceMetrics {
  lastStrokeMs: number;
  lastNormalUpdateMs: number;
  lastValidationMs: number;
  lastGarmentFitMs: number;
  totalDeformedVertices: number;
  maxDisplacementMm: number;
  meanDisplacementMm: number;
}

/**
 * Measures real vertex displacement statistics and operation timings.
 */
export function computeSculptDisplacementStats(geometry: SculptGeometry): {
  deformedVertexCount: number;
  maxDisplacementMm: number;
  meanDisplacementMm: number;
} {
  const orig = geometry.originalBindPositions;
  const curr = geometry.resolvedBindPositions;
  const charScale = geometry.getCharacterScale();
  let deformed = 0;
  let maxMm = 0;
  let sumMm = 0;

  for (let i = 0; i < geometry.vertexCount; i++) {
    const dx = (curr[i * 3]! - orig[i * 3]!) * charScale;
    const dy = (curr[i * 3 + 1]! - orig[i * 3 + 1]!) * charScale;
    const dz = (curr[i * 3 + 2]! - orig[i * 3 + 2]!) * charScale;
    const mm = Math.hypot(dx, dy, dz) * 1000;
    if (mm > 0.01) {
      deformed++;
      sumMm += mm;
      if (mm > maxMm) maxMm = mm;
    }
  }

  return {
    deformedVertexCount: deformed,
    maxDisplacementMm: Number(maxMm.toFixed(2)),
    meanDisplacementMm: Number((deformed > 0 ? sumMm / deformed : 0).toFixed(2)),
  };
}
