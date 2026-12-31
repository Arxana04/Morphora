import * as T from 'three';
import type { HairMass } from '@character-studio/shared-types';
import { computeTransportFrames, sampleCenterline } from './frame.js';

const V = T.Vector3;

export interface EvaluatedMass {
  def: HairMass;
  frames: ReturnType<typeof computeTransportFrames>;
}

export function evaluateMasses(masses: readonly HairMass[]): EvaluatedMass[] {
  return masses.map((def) => {
    const pts = sampleCenterline(def.centerline, 'catmullRom', 16);
    const frames = computeTransportFrames(pts);
    return { def, frames };
  });
}

/**
 * Softly constrains a lock centerline point toward its assigned hair mass envelope,
 * preventing tentacle-like uncontrolled spreading while allowing intentional protrusions.
 */
export function constrainPointToMass(point: T.Vector3, mass: EvaluatedMass, strength = 0.65): T.Vector3 {
  let bestDistSq = Infinity;
  let bestFrame = mass.frames[0]!;
  for (const f of mass.frames) {
    const dSq = point.distanceToSquared(f.position);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestFrame = f;
    }
  }
  const rel = new V().subVectors(point, bestFrame.position);
  const rx = rel.dot(bestFrame.u) / Math.max(0.005, mass.def.halfWidth + mass.def.envelopeMargin);
  const ry = rel.dot(bestFrame.v) / Math.max(0.005, mass.def.halfDepth + mass.def.envelopeMargin);
  const norm = Math.hypot(rx, ry);
  if (norm <= 1) return point;

  const scale = 1 / norm;
  const clamped = bestFrame.position.clone()
    .addScaledVector(bestFrame.u, rx * scale * (mass.def.halfWidth + mass.def.envelopeMargin))
    .addScaledVector(bestFrame.v, ry * scale * (mass.def.halfDepth + mass.def.envelopeMargin))
    .addScaledVector(bestFrame.tangent, rel.dot(bestFrame.tangent));
  return point.lerp(clamped, strength);
}
