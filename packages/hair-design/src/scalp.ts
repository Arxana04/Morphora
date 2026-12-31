import * as T from 'three';
import type { HairlineDefinition, HairRegion, PartingDefinition, SurfaceAttachment } from '@character-studio/shared-types';
import { direction, type HairField, type HairSurface } from './field.js';

function evalBarycentric(
  surface: HairSurface,
  triangleIndex: number,
  barycentric: readonly [number, number, number],
  clearance: number,
  out: T.Vector3,
): { point: T.Vector3; normal: T.Vector3 } | null {
  const base = triangleIndex * 3;
  if (base < 0 || base + 2 >= surface.indices.length) return null;
  const [a, b, c] = barycentric;
  const sum = a + b + c;
  if (!Number.isFinite(sum) || sum <= 1e-8) return null;
  const wa = a / sum, wb = b / sum, wc = c / sum;
  const p = surface.positions;
  const i0 = surface.indices[base]! * 3;
  const i1 = surface.indices[base + 1]! * 3;
  const i2 = surface.indices[base + 2]! * 3;
  if (i0 + 2 >= p.length || i1 + 2 >= p.length || i2 + 2 >= p.length) return null;

  const A = new V(p[i0]!, p[i0 + 1]!, p[i0 + 2]!);
  const B = new V(p[i1]!, p[i1 + 1]!, p[i1 + 2]!);
  const C = new V(p[i2]!, p[i2 + 1]!, p[i2 + 2]!);
  const normal = new V().subVectors(B, A).cross(new V().subVectors(C, A));
  if (normal.lengthSq() < 1e-12) normal.set(0, 1, 0);
  else normal.normalize();
  out.set(0, 0, 0)
    .addScaledVector(A, wa)
    .addScaledVector(B, wb)
    .addScaledVector(C, wc)
    .addScaledVector(normal, clearance);
  return { point: out, normal };
}

const V = T.Vector3;
const { clamp, lerp, smoothstep } = T.MathUtils;
const RAD = Math.PI / 180;

const HAIRLINE_PRESETS: Record<string, [number, number][]> = {
  angular:[[0,32],[30,33],[46,35],[56,12],[68,5],[82,10],[112,-4],[146,-33],[180,-41]],
  mShaped:[[0,25],[25,38],[43,32],[58,13],[80,8],[112,-6],[146,-36],[180,-46]],
  straight: [[0, 32], [42, 32], [65, 18], [86, 4], [110, -8], [142, -38], [180, -46]],
  rounded: [[0, 31], [38, 30], [62, 17], [84, 4], [108, -6], [140, -38], [180, -48]],
  widowsPeak: [[0, 20], [16, 28], [38, 31], [62, 18], [84, 4], [108, -6], [140, -38], [180, -48]],
  receding: [[0, 33], [28, 36], [52, 40], [72, 20], [88, 6], [110, -6], [140, -38], [180, -48]],
  irregular: [[0, 29], [18, 33], [36, 28], [58, 19], [84, 5], [108, -7], [140, -39], [180, -47]],
  undercut: [[0, 31], [50, 26], [66, 21], [100, 17], [140, -1], [180, -11]],
  asymmetric: [[0, 30], [38, 30], [62, 17], [84, 4], [108, -6], [140, -38], [180, -48]],
};

/** Evaluates an editable hairline elevation (radians) at signed azimuth (radians). */
export function evaluateHairline(def: HairlineDefinition, azRad: number): number {
  const signedDeg = ((azRad / RAD + 540) % 360) - 180;
  const absDeg = Math.abs(signedDeg);
  const stops = def.stops && def.stops.length >= 2
    ? def.stops
    : (HAIRLINE_PRESETS[def.kind] ?? HAIRLINE_PRESETS.rounded!);

  let elDeg = stops[stops.length - 1]![1];
  if (absDeg <= stops[0]![0]) {
    elDeg = stops[0]![1];
  } else {
    for (let i = 1; i < stops.length; i++) {
      const [x0, y0] = stops[i - 1]!;
      const [x1, y1] = stops[i]!;
      if (absDeg <= x1) {
        elDeg = lerp(y0,y1,lerp(smoothstep(absDeg,x0,x1),(absDeg-x0)/Math.max(.001,x1-x0),def.sharpness??0));
        break;
      }
    }
  }

  if (def.asymmetry && def.asymmetry.length > 0) {
    for (const [atDeg, delta] of def.asymmetry) {
      const d = Math.abs(((signedDeg - atDeg + 540) % 360) - 180);
      elDeg += delta * (1 - smoothstep(d, 0, 36));
    }
  }
  elDeg+=(def.irregularity??0)*Math.sin(azRad*13)*Math.cos(azRad*7);
  return clamp((elDeg + (def.elevationOffsetDeg ?? 0)) * RAD, -75 * RAD, 82 * RAD);
}

/**
 * Resolves a persistent surface attachment onto the evaluated HairField.
 * Uses exact triangle + barycentric interpolation (Root = aA + bB + cC + clearance*N)
 * when valid triangle bindings are available, falling back to spherical projection.
 */
export function resolveAttachment(
  field: HairField,
  att: SurfaceAttachment,
  out = new V(),
): { point: T.Vector3; normal: T.Vector3 } {
  if (att.triangleIndex !== undefined && att.barycentric && field.surface) {
    const bary = evalBarycentric(field.surface, att.triangleIndex, att.barycentric, att.clearance ?? 0, out);
    if (bary) return bary;
  }
  const dir = direction(att.azDeg * RAD, att.elDeg * RAD);
  field.scalp(dir, att.clearance ?? 0, out);
  const normal = new V().subVectors(out, field.center).normalize();
  return { point: out, normal };
}

/** Angular distance (degrees) accounting for ±180 wraparound. */
function azDistDeg(a: number, b: number): number {
  return Math.abs(((a - b + 540) % 360) - 180);
}

/** Projects a desired 3D direction onto the local scalp tangent plane: T = normalize(D - dot(D,N)*N). */
export function projectToTangent(desired: T.Vector3, normal: T.Vector3, out = new V()): T.Vector3 {
  out.copy(desired).addScaledVector(normal, -desired.dot(normal));
  if (out.lengthSq() < 1e-8) {
    // Fallback tangent pointing downward along the skull
    out.set(0, -1, 0).addScaledVector(normal, normal.y);
    if (out.lengthSq() < 1e-8) out.set(1, 0, 0).addScaledVector(normal, -normal.x);
  }
  return out.normalize();
}

/**
 * Evaluates a continuous blended growth direction field over the scalp,
 * combining regional desired directions and parting curve divergence.
 */
export function evaluateGrowthTangent(
  azDeg: number,
  elDeg: number,
  normal: T.Vector3,
  regions: readonly HairRegion[],
  partings: readonly PartingDefinition[],
): T.Vector3 {
  const sum = new V();
  let totalW = 0;

  for (const r of regions) {
    const dAz = azDistDeg(azDeg, r.azCenterDeg) / Math.max(1, r.azHalfSpanDeg);
    const elMid = 0.5 * (r.elMinDeg + r.elMaxDeg);
    const elHalf = Math.max(1, 0.5 * (r.elMaxDeg - r.elMinDeg));
    const dEl = Math.abs(elDeg - elMid) / elHalf;
    const dist = Math.hypot(dAz, dEl);
    const w = Math.max(0, 1 - smoothstep(dist, 0.4, 1.35));
    if (w > 1e-4) {
      sum.addScaledVector(new V(r.direction[0], r.direction[1], r.direction[2]).normalize(), w);
      totalW += w;
    }
  }

  const baseDir = totalW > 1e-4 ? sum.divideScalar(totalW).normalize() : new V(0, -1, 0);
  const tangent = projectToTangent(baseDir, normal);

  // Apply parting curves (push tangent away from parting line, or swirl around whorls)
  for (const part of partings) {
    if (part.kind === 'none' || part.curve.length === 0) continue;
    let bestD = Infinity;
    let bestPt = part.curve[0]!;
    for (const pt of part.curve) {
      const d = Math.hypot(azDistDeg(azDeg, pt[0]), elDeg - pt[1]);
      if (d < bestD) {
        bestD = d;
        bestPt = pt;
      }
    }
    const falloff = (1 - smoothstep(bestD, 0, part.falloffDeg)) * part.strength;
    if (falloff <= 1e-4) continue;

    if (part.kind === 'whorl') {
      const ref = direction(bestPt[0] * RAD, bestPt[1] * RAD);
      const here = direction(azDeg * RAD, elDeg * RAD);
      const radial = here.sub(ref);
      const swirl = new V().crossVectors(normal, radial).multiplyScalar(part.swirl || 1);
      if (swirl.lengthSq() > 1e-6) {
        tangent.lerp(swirl.normalize(), falloff * 0.75).normalize();
      }
    } else if (part.kind === 'sweptBack') {
      const back = projectToTangent(new V(0, -0.25, -1), normal);
      tangent.lerp(back, falloff * 0.8).normalize();
    } else {
      const dSigned = ((azDeg - bestPt[0] + 540) % 360) - 180;
      const side = dSigned >= 0 ? 1 : -1;
      const left = new V(0, 1, 0).cross(normal);
      if (left.lengthSq() > 1e-6) {
        left.normalize().multiplyScalar(side);
        tangent.lerp(left, falloff * 0.55).normalize();
      }
    }
  }

  return projectToTangent(tangent, normal);
}

/** Invert the eye-relative frontal projection, keeping occluded samples unknown. */
export function traceHairline(samples:readonly (number|null)[]):HairlineDefinition|undefined{
  const median=(a:number[])=>a.sort((x,y)=>x-y)[a.length>>1];
  const at=(i:number)=>median(samples.slice(Math.max(0,i-1),i+2).filter((x):x is number=>x!==null));
  const middle=samples.slice(7,26).filter((x):x is number=>x!==null);
  if(samples.length!==33||middle.length<12||middle.filter(x=>x<.39).length>3)return;
  const mid=median([...middle])!;
  const level=(i:number)=>Math.asin(clamp(((at(i)??mid)-.21)/.96,.1,.88))/RAD;
  const center=level(16),shoulder=(level(8)+level(24))/2;
  const corners=[-1,1].map(sign=>{
    for(let j=9;j<=16;j++){
      const low=at(16+j*sign);
      if(low!=null&&low<mid-.16)return j;
    }
    return null;
  });
  const edge=clamp(Math.asin(clamp(((corners[0]??13)+(corners[1]??13))*.025/.8,0,.9))/RAD,39,60);
  const difference=(level(24)-level(8))/2;
  const kind=Math.abs(difference)>5?'asymmetric':shoulder-center>10?'widowsPeak':
    corners.some(c=>c!==null)||Math.abs(shoulder-center)<4?'angular':'rounded';
  return {kind,elevationOffsetDeg:0,sharpness:.8,irregularity:.65,
    stops:[[0,center-Math.max(0,shoulder-center)],[13,shoulder],[edge-10,shoulder+1],[edge-4,7],[66,-19],[81,-6],[105,-9],[137,-31],[180,-42]],
    asymmetry:[[-39,-difference],[39,difference]]};
}
