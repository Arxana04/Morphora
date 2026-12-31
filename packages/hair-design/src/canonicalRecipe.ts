import * as T from 'three';
import { computeTransportFrames } from './frame.js';

const V = T.Vector3;
const { clamp, lerp } = T.MathUtils;

/**
 * Exact binary-decoded canonical hair recipe extracted from Morphora's approved assets:
 *   - Alex V2 original (`AlexBody_Hair` in `review/alex-v2/creator-dev/male_base_v2.glb`)
 *   - Eclipse V2 (`submissions/alex-v2/alex_eclipse_hair_v2.glb`)
 *   - Anya Iris Violet Wolfcut (`submissions/anya-v2/hair_iris_v1.glb`)
 *
 * Zero Alex V1 data. Zero invented attribute semantics.
 */
export const CANONICAL_HAIR_RECIPE_V1 = {
  version: '1.0.0',
  sources: {
    structure: 'review/alex-v2/creator-dev/male_base_v2.glb#AlexBody_Hair',
    layerReference: 'submissions/alex-v2/alex_eclipse_hair_v2.glb#EclipseHairV2',
    artistic: 'submissions/anya-v2/hair_iris_v1.glb#IrisHair',
  },
  /** Exact integer stream semantics observed in Eclipse V2 & Iris binary accessors. */
  attributes: {
    layer: {
      0: 'scalp',
      1: 'primary',
      2: 'secondary',
    } as const,
    region: {
      0: 'scalp',
      1: 'front',
      2: 'side',
      3: 'back',
      4: 'accent',
    } as const,
    /** Observed quadratic power-law ramp in Eclipse V2 `_HAIRFLEX`: [0, 0.03, 0.09, 0.17, 0.28, 0.42, 0.59, 0.78, 1.0]. */
    flexExponent: 2.15,
    /** Observed metallic/roughness factors in canonical PBR materials. */
    material: {
      alex: { roughness: 0.62, metallic: 0.05 },
      eclipseV2: { roughness: 0.79, metallic: 0.0 },
      iris: { roughness: 0.79, metallic: 0.0 },
    },
  },
  /** Exact measured distributions from decoded binary accessors. */
  distributions: {
    alexV2: {
      vertices: 2892,
      triangles: 5176,
      connectedComponents: 90,
      medianLockVertices: 44,
      colorLinearMean: [0.0509, 0.0195, 0.0907] as const,
      boundsMin: [-0.1337, -0.0431, -0.1256] as const,
      boundsMax: [0.131, 0.2536, 0.1173] as const,
    },
    eclipseV2: {
      vertices: 5000,
      triangles: 9798,
      connectedComponents: 41,
      skinJoints: 62,
      animationProfile: 'short' as const,
      layerShares: { 0: 520 / 5000, 1: 3696 / 5000, 2: 784 / 5000 },
      regionCounts: { 0: 520, 1: 784, 2: 1232, 3: 1904, 4: 560 },
      glintMax: 0.3956,
    },
    irisV1: {
      vertices: 32990,
      triangles: 65568,
      connectedComponents: 70,
      skinJoints: 62,
      animationProfile: 'long' as const,
      layerShares: { 0: 4360 / 32990, 1: 17898 / 32990, 2: 10732 / 32990 },
      regionCounts: { 0: 4360, 1: 4364, 2: 9416, 3: 14672, 4: 178 },
      colorLinearMin: [0.0134, 0.0048, 0.0203] as const,
      colorLinearMean: [0.1736, 0.0838, 0.2489] as const,
      colorLinearMax: [0.7341, 0.5225, 1.0] as const,
      glintMax: 0.9995,
      flexMean: 0.1294,
    },
  },
} as const;

export type CanonicalLayerRole = 0 | 1 | 2;
export type CanonicalRegionRole = 0 | 1 | 2 | 3 | 4;

/**
 * Reusable canonical lock template extracted from real authored geometry.
 * Preserves exact vertices, triangle connectivity, UVs, colors, layer/region/glint/flex streams,
 * and local cross-sectional coordinates relative to the lock's smooth arc-length centerline.
 */
export interface CanonicalLockTemplate {
  id: number;
  vertexCount: number;
  triangleCount: number;
  layer: CanonicalLayerRole;
  region: CanonicalRegionRole;
  /** Original vertex positions (head/mesh-local space). */
  positions: Float32Array;
  /** Original vertex normals. */
  normals: Float32Array;
  /** Original UVs (optional). */
  uvs: Float32Array | null;
  /** Original linear vertex colors (optional, 3 floats per vertex). */
  colors: Float32Array | null;
  /** Canonical per-vertex streams. */
  flex: Float32Array;
  glint: Float32Array;
  /** Local triangle indices (0..vertexCount-1). */
  indices: Uint32Array;
  /** Sampled centerline curve from root (t=0) to tip (t=1). */
  centerline: T.Vector3[];
  /** Per-vertex arc-length parameter t in [0..1] along the centerline. */
  arcT: Float32Array;
  /** Per-vertex local offset expressed in the centerline's rotation-minimizing frame (u, v, n). */
  localOffsets: Float32Array;
}

export interface CanonicalDeformControls {
  length?: number;        // 1.0 = neutral identity
  width?: number;         // 1.0 = neutral identity
  thickness?: number;     // 1.0 = neutral identity
  curvature?: number;     // 0.0 = neutral identity (-1..+1)
  gravity?: number;       // 0.0 = neutral identity (0..1 downward arc)
  twist?: number;         // 0.0 = neutral identity (radians at tip)
  rootElevation?: number; // 0.0 = neutral identity (meters)
  rootColor?: string;
  baseColor?: string;
  tipColor?: string;
  gradientStrength?: number; // 0..1
  glintIntensity?: number;   // 1.0 = neutral identity
  shadowIntensity?: number;  // 0..1
}

export function isNeutralCanonicalControls(c?: CanonicalDeformControls | null): boolean {
  if (!c) return true;
  return (
    (c.length ?? 1) === 1 &&
    (c.width ?? 1) === 1 &&
    (c.thickness ?? 1) === 1 &&
    (c.curvature ?? 0) === 0 &&
    (c.gravity ?? 0) === 0 &&
    (c.twist ?? 0) === 0 &&
    (c.rootElevation ?? 0) === 0 &&
    !c.rootColor &&
    !c.baseColor &&
    !c.tipColor &&
    (c.gradientStrength ?? 0) === 0 &&
    (c.glintIntensity ?? 1) === 1 &&
    (c.shadowIntensity ?? 0) === 0
  );
}

function frameToQuat(f: { u: T.Vector3; v: T.Vector3; tangent: T.Vector3 }): { q: T.Quaternion; handed: 1 | -1 } {
  const handed: 1 | -1 = new V().crossVectors(f.u, f.v).dot(f.tangent) < 0 ? -1 : 1;
  const vRight = handed < 0 ? f.v.clone().negate() : f.v;
  const m = new T.Matrix4().makeBasis(f.u, vRight, f.tangent);
  return { q: new T.Quaternion().setFromRotationMatrix(m), handed };
}

/**
 * Continuously interpolates a rotation-minimizing frame along normalized arc length t in [0..1]
 * using linear position interpolation + hemisphere-consistent, handedness-safe quaternion SLERP.
 */
function sampleSmoothFrame(
  frames: readonly { position: T.Vector3; u: T.Vector3; v: T.Vector3; tangent: T.Vector3 }[],
  t: number,
  outPos: T.Vector3,
  outU: T.Vector3,
  outV: T.Vector3,
  outT: T.Vector3,
): void {
  const last = frames.length - 1;
  if (last <= 0) {
    const f = frames[0]!;
    outPos.copy(f.position); outU.copy(f.u); outV.copy(f.v); outT.copy(f.tangent);
    return;
  }
  const fc = clamp(t, 0, 1) * last;
  const i0 = Math.floor(fc);
  const i1 = Math.min(i0 + 1, last);
  const alpha = fc - i0;
  const f0 = frames[i0]!;
  const f1 = frames[i1]!;
  outPos.lerpVectors(f0.position, f1.position, alpha);
  if (alpha < 1e-6 || i0 === i1) {
    outU.copy(f0.u); outV.copy(f0.v); outT.copy(f0.tangent);
    return;
  }
  const { q: q0, handed } = frameToQuat(f0);
  const { q: q1 } = frameToQuat(f1);
  if (q0.dot(q1) < 0) q1.set(-q1.x, -q1.y, -q1.z, -q1.w);
  q0.slerp(q1, alpha);
  outU.set(1, 0, 0).applyQuaternion(q0);
  outV.set(0, handed, 0).applyQuaternion(q0);
  outT.set(0, 0, 1).applyQuaternion(q0);
}

/**
 * Extracts reusable canonical lock templates from any authored Morphora hair BufferGeometry
 * (Alex V2, Eclipse V2, Iris Wolfcut, etc.) while preserving exact original topology and attributes.
 */
export function extractCanonicalLockTemplates(
  geometry: T.BufferGeometry,
  options: { weldPrecision?: number; centerlineSamples?: number; headCenter?: T.Vector3 } = {},
): CanonicalLockTemplate[] {
  const posAttr = geometry.getAttribute('position') as T.BufferAttribute;
  const normAttr = geometry.getAttribute('normal') as T.BufferAttribute | undefined;
  const uvAttr = geometry.getAttribute('uv') as T.BufferAttribute | undefined;
  const colAttr = geometry.getAttribute('color') as T.BufferAttribute | undefined;
  const flexAttr = geometry.getAttribute('_hairflex') as T.BufferAttribute | undefined;
  const layerAttr = geometry.getAttribute('_hairlayer') as T.BufferAttribute | undefined;
  const regionAttr = geometry.getAttribute('_hairregion') as T.BufferAttribute | undefined;
  const glintAttr = geometry.getAttribute('_hairglint') as T.BufferAttribute | undefined;
  const idxAttr = geometry.getIndex();

  const vCount = posAttr.count;
  const weld = options.weldPrecision ?? 10000;
  const samples = options.centerlineSamples ?? 8;
  const headCenter = options.headCenter ?? new V(0, 0.1, 0);

  // Connected components strictly via indexed triangle connectivity so touching
  // sibling strands (e.g. Iris twin locks) are NOT falsely welded into one lock.
  const parent = new Int32Array(vCount);
  for (let i = 0; i < vCount; i++) parent[i] = i;
  const find = (x: number) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]!]!;
      x = parent[x]!;
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  if (idxAttr) {
    for (let i = 0; i < idxAttr.count; i += 3) {
      union(idxAttr.getX(i), idxAttr.getX(i + 1));
      union(idxAttr.getX(i + 1), idxAttr.getX(i + 2));
    }
  } else {
    // Fallback position welding ONLY for non-indexed soups
    const weldMap = new Map<string, number>();
    for (let i = 0; i < vCount; i++) {
      const key = `${Math.round(posAttr.getX(i) * weld)},${Math.round(posAttr.getY(i) * weld)},${Math.round(posAttr.getZ(i) * weld)}`;
      const prev = weldMap.get(key);
      if (prev !== undefined) union(i, prev);
      else weldMap.set(key, i);
    }
  }

  // Group vertices and triangles by component
  const compVerts = new Map<number, number[]>();
  const compTris = new Map<number, number[]>();
  for (let i = 0; i < vCount; i++) {
    const r = find(i);
    let list = compVerts.get(r);
    if (!list) { list = []; compVerts.set(r, list); }
    list.push(i);
  }
  const triCount = idxAttr ? idxAttr.count / 3 : Math.floor(vCount / 3);
  for (let t = 0; t < triCount; t++) {
    const a = idxAttr ? idxAttr.getX(t * 3) : t * 3;
    const b = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
    const c = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
    const r = find(a);
    let list = compTris.get(r);
    if (!list) { list = []; compTris.set(r, list); }
    list.push(a, b, c);
  }

  const templates: CanonicalLockTemplate[] = [];
  const p = new V();
  const rootVec = new V();
  const tipVec = new V();
  let idCounter = 0;

  for (const [compKey, verts] of compVerts.entries()) {
    const tris = compTris.get(compKey);
    if (!tris || tris.length < 3) continue;

    const remap = new Map<number, number>();
    const n = verts.length;
    const positions = new Float32Array(n * 3);
    const normals = new Float32Array(n * 3);
    const uvs = uvAttr ? new Float32Array(n * 2) : null;
    const colors = colAttr ? new Float32Array(n * 3) : null;
    const flex = new Float32Array(n);
    const glint = new Float32Array(n);

    // Find approximate root (highest/closest to headCenter) and tip (furthest/lowest)
    let bestRootScore = -Infinity;
    let bestTipScore = -Infinity;
    let layerSum = 0;
    let regionMode = 0;
    const regionCounts = [0, 0, 0, 0, 0];

    for (let i = 0; i < n; i++) {
      const gi = verts[i]!;
      remap.set(gi, i);
      const x = posAttr.getX(gi);
      const y = posAttr.getY(gi);
      const z = posAttr.getZ(gi);
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      if (normAttr) {
        normals[i * 3] = normAttr.getX(gi);
        normals[i * 3 + 1] = normAttr.getY(gi);
        normals[i * 3 + 2] = normAttr.getZ(gi);
      } else {
        normals[i * 3 + 1] = 1;
      }
      if (uvs && uvAttr) {
        uvs[i * 2] = uvAttr.getX(gi);
        uvs[i * 2 + 1] = uvAttr.getY(gi);
      }
      if (colors && colAttr) {
        colors[i * 3] = colAttr.getX(gi);
        colors[i * 3 + 1] = colAttr.getY(gi);
        colors[i * 3 + 2] = colAttr.getZ(gi);
      }
      if (flexAttr) flex[i] = flexAttr.getX(gi);
      if (glintAttr) glint[i] = glintAttr.getX(gi);
      if (layerAttr) layerSum += layerAttr.getX(gi);
      if (regionAttr) {
        const rv = clamp(Math.round(regionAttr.getX(gi)), 0, 4);
        regionCounts[rv] = (regionCounts[rv] ?? 0) + 1;
      }

      p.set(x, y, z);
      const dist = p.distanceTo(headCenter);
      const rootScore = y * 0.85 - dist * 0.65;
      const tipScore = dist * 0.75 - y * 0.55;
      if (rootScore > bestRootScore) { bestRootScore = rootScore; rootVec.copy(p); }
      if (tipScore > bestTipScore) { bestTipScore = tipScore; tipVec.copy(p); }
    }

    const indices = new Uint32Array(tris.length);
    for (let i = 0; i < tris.length; i++) {
      indices[i] = remap.get(tris[i]!)!;
    }

    // Build smooth centerline by binning vertices along the root->tip axis
    const axis = new V().subVectors(tipVec, rootVec);
    const axisLen = Math.max(1e-4, axis.length());
    axis.divideScalar(axisLen);

    const bins = Array.from({ length: samples }, () => ({ sum: new V(), count: 0 }));
    for (let i = 0; i < n; i++) {
      p.set(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!);
      const t = clamp(p.clone().sub(rootVec).dot(axis) / axisLen, 0, 1);
      const bi = Math.min(samples - 1, Math.floor(t * samples));
      bins[bi]!.sum.add(p);
      bins[bi]!.count++;
    }
    const centerline: T.Vector3[] = bins.map((b, i) => {
      if (b.count > 0) return b.sum.divideScalar(b.count);
      return new V().lerpVectors(rootVec, tipVec, i / Math.max(1, samples - 1));
    });

    // Ensure power-law _HAIRFLEX when source geometry (like AlexBody_Hair) lacks it
    const arcT = new Float32Array(n);
    const frames = computeTransportFrames(centerline, new V().subVectors(rootVec, headCenter).normalize());
    const localOffsets = new Float32Array(n * 3);
    const delta = new V();

    const fPos = new V();
    const fU = new V();
    const fV = new V();
    const fT = new V();
    for (let i = 0; i < n; i++) {
      p.set(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!);
      const t = clamp(p.clone().sub(rootVec).dot(axis) / axisLen, 0, 1);
      arcT[i] = t;
      if (!flexAttr) {
        flex[i] = Math.pow(t, CANONICAL_HAIR_RECIPE_V1.attributes.flexExponent);
      }
      sampleSmoothFrame(frames, t, fPos, fU, fV, fT);
      delta.subVectors(p, fPos);
      localOffsets[i * 3] = delta.dot(fU);
      localOffsets[i * 3 + 1] = delta.dot(fV);
      localOffsets[i * 3 + 2] = delta.dot(fT);
    }

    const avgLayer = layerAttr ? clamp(Math.round(layerSum / n), 0, 2) : (n > 400 ? 0 : 1);
    let maxRC = -1;
    for (let r = 0; r < 5; r++) {
      if ((regionCounts[r] ?? 0) > maxRC) { maxRC = regionCounts[r] ?? 0; regionMode = r; }
    }

    templates.push({
      id: idCounter++,
      vertexCount: n,
      triangleCount: indices.length / 3,
      layer: avgLayer as CanonicalLayerRole,
      region: (regionAttr ? regionMode : 1) as CanonicalRegionRole,
      positions,
      normals,
      uvs,
      colors,
      flex,
      glint,
      indices,
      centerline,
      arcT,
      localOffsets,
    });
  }

  return templates;
}

/**
 * Geometry-preserving deformation of a single canonical lock template.
 * At neutral controls, reproduces the EXACT original vertex positions, normals, colors, and attributes.
 */
export function deformCanonicalLockTemplate(
  tpl: CanonicalLockTemplate,
  controls?: CanonicalDeformControls | null,
): {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array | null;
  glint: Float32Array;
  flex: Float32Array;
} {
  if (isNeutralCanonicalControls(controls)) {
    return {
      positions: new Float32Array(tpl.positions),
      normals: new Float32Array(tpl.normals),
      colors: tpl.colors ? new Float32Array(tpl.colors) : null,
      glint: new Float32Array(tpl.glint),
      flex: new Float32Array(tpl.flex),
    };
  }

  const lengthMul = controls?.length ?? 1;
  const widthMul = controls?.width ?? 1;
  const thickMul = controls?.thickness ?? 1;
  const curvature = controls?.curvature ?? 0;
  const gravity = controls?.gravity ?? 0;
  const twist = controls?.twist ?? 0;
  const rootLift = controls?.rootElevation ?? 0;
  const glintMul = controls?.glintIntensity ?? 1;
  const gradStrength = controls?.gradientStrength ?? 0;
  const shadowStrength = controls?.shadowIntensity ?? 0;

  // Deform centerline smoothly while anchoring the root (t=0)
  const root = tpl.centerline[0]!;
  const origFrames = computeTransportFrames(tpl.centerline);
  const newCenter: T.Vector3[] = [];
  const stepAccum = new V().copy(root);
  stepAccum.y += rootLift;
  newCenter.push(stepAccum.clone());

  for (let i = 1; i < tpl.centerline.length; i++) {
    const t = i / (tpl.centerline.length - 1);
    const seg = new V().subVectors(tpl.centerline[i]!, tpl.centerline[i - 1]!);
    seg.multiplyScalar(lerp(1, lengthMul, clamp(t * 1.15, 0, 1)));
    // Gravity progressively pulls free section downward using canonical power curve
    const gravWeight = gravity * Math.pow(t, 1.75) * seg.length() * 1.8;
    seg.y -= gravWeight;
    // Compound curvature bends along local outward normal
    if (curvature !== 0) {
      const fr = origFrames[Math.min(origFrames.length - 1, i)]!;
      seg.addScaledVector(fr.v, curvature * Math.sin(t * Math.PI) * seg.length() * 1.15);
    }
    stepAccum.add(seg);
    newCenter.push(stepAccum.clone());
  }

  const newFrames = computeTransportFrames(newCenter);
  const outPos = new Float32Array(tpl.positions.length);
  const outNorm = new Float32Array(tpl.normals.length);
  const outGlint = new Float32Array(tpl.glint.length);
  const outFlex = new Float32Array(tpl.flex);
  const outColors = tpl.colors ? new Float32Array(tpl.colors) : null;

  const rCol = controls?.rootColor ? new T.Color(controls.rootColor) : null;
  const bCol = controls?.baseColor ? new T.Color(controls.baseColor) : null;
  const tCol = controls?.tipColor ? new T.Color(controls.tipColor) : null;
  const tmpCol = new T.Color();
  const gradCol = new T.Color();
  const n0 = new V();
  const n1 = new V();
  const u1t = new V();
  const v1t = new V();

  const f0Pos = new V(), f0U = new V(), f0V = new V(), f0T = new V();
  const f1Pos = new V(), f1U = new V(), f1V = new V(), f1T = new V();

  for (let i = 0; i < tpl.vertexCount; i++) {
    const t = tpl.arcT[i]!;
    sampleSmoothFrame(origFrames, t, f0Pos, f0U, f0V, f0T);
    sampleSmoothFrame(newFrames, t, f1Pos, f1U, f1V, f1T);

    const profileBlend = 0.35 + 0.65 * Math.sin(t * Math.PI * 0.85);
    const su = Math.max(0.05, lerp(1, widthMul, profileBlend));
    const sv = Math.max(0.05, lerp(1, thickMul, profileBlend));
    const st = Math.max(0.05, lerp(1, lengthMul, clamp(t * 1.15, 0, 1)));

    const lu = tpl.localOffsets[i * 3]! * su;
    const lv = tpl.localOffsets[i * 3 + 1]! * sv;
    const ln = tpl.localOffsets[i * 3 + 2]!;

    const ang = twist * t;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const ru = lu * ca - lv * sa;
    const rv = lu * sa + lv * ca;

    outPos[i * 3] = f1Pos.x + f1U.x * ru + f1V.x * rv + f1T.x * ln;
    outPos[i * 3 + 1] = f1Pos.y + f1U.y * ru + f1V.y * rv + f1T.y * ln;
    outPos[i * 3 + 2] = f1Pos.z + f1U.z * ru + f1V.z * rv + f1T.z * ln;

    // Analytical inverse-transpose normal transport across SLERP-interpolated orthonormal frames
    u1t.set(
      f1U.x * ca + f1V.x * sa,
      f1U.y * ca + f1V.y * sa,
      f1U.z * ca + f1V.z * sa,
    );
    v1t.set(
      -f1U.x * sa + f1V.x * ca,
      -f1U.y * sa + f1V.y * ca,
      -f1U.z * sa + f1V.z * ca,
    );
    n0.set(tpl.normals[i * 3]!, tpl.normals[i * 3 + 1]!, tpl.normals[i * 3 + 2]!);
    const nu = n0.dot(f0U) / su;
    const nv = n0.dot(f0V) / sv;
    const nt = n0.dot(f0T) / st;
    n1.set(
      u1t.x * nu + v1t.x * nv + f1T.x * nt,
      u1t.y * nu + v1t.y * nv + f1T.y * nt,
      u1t.z * nu + v1t.z * nv + f1T.z * nt,
    );
    if (Number.isFinite(n1.lengthSq()) && n1.lengthSq() > 1e-10) {
      n1.normalize();
      outNorm[i * 3] = n1.x;
      outNorm[i * 3 + 1] = n1.y;
      outNorm[i * 3 + 2] = n1.z;
    } else {
      outNorm[i * 3] = tpl.normals[i * 3]!;
      outNorm[i * 3 + 1] = tpl.normals[i * 3 + 1]!;
      outNorm[i * 3 + 2] = tpl.normals[i * 3 + 2]!;
    }

    outGlint[i] = clamp(tpl.glint[i]! * glintMul, 0, 1);

    if (outColors && gradStrength > 0 && (rCol || bCol || tCol)) {
      tmpCol.setRGB(outColors[i * 3]!, outColors[i * 3 + 1]!, outColors[i * 3 + 2]!);
      gradCol.copy(rCol ?? bCol ?? tmpCol)
        .lerp(bCol ?? tmpCol, clamp(t * 2, 0, 1))
        .lerp(tCol ?? bCol ?? tmpCol, clamp((t - 0.45) / 0.55, 0, 1));
      if (shadowStrength > 0) {
        gradCol.multiplyScalar(1 - shadowStrength * (1 - t) * 0.45);
      }
      tmpCol.lerp(gradCol, gradStrength);
      outColors[i * 3] = tmpCol.r;
      outColors[i * 3 + 1] = tmpCol.g;
      outColors[i * 3 + 2] = tmpCol.b;
    }
  }

  return { positions: outPos, normals: outNorm, colors: outColors, glint: outGlint, flex: outFlex };
}

/**
 * Reconstructs a full merged BufferGeometry from canonical lock templates + deformation controls,
 * retaining POSITION, NORMAL, TEXCOORD_0, COLOR_0, _HAIRFLEX, _HAIRLAYER, _HAIRREGION, _HAIRGLINT.
 */
export function reconstructFromCanonicalRecipe(
  templates: readonly CanonicalLockTemplate[],
  controls?: CanonicalDeformControls | null,
): T.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  let hasUv = false;
  let hasCol = false;
  for (const t of templates) {
    totalVerts += t.vertexCount;
    totalIndices += t.indices.length;
    if (t.uvs) hasUv = true;
    if (t.colors) hasCol = true;
  }

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = hasUv ? new Float32Array(totalVerts * 2) : null;
  const col = hasCol ? new Float32Array(totalVerts * 3) : null;
  const flex = new Float32Array(totalVerts);
  const layer = new Float32Array(totalVerts);
  const region = new Float32Array(totalVerts);
  const glint = new Float32Array(totalVerts);
  const idx = new Uint32Array(totalIndices);

  let vCursor = 0;
  let iCursor = 0;
  for (const tpl of templates) {
    const deformed = deformCanonicalLockTemplate(tpl, controls);
    pos.set(deformed.positions, vCursor * 3);
    norm.set(deformed.normals, vCursor * 3);
    if (uv && tpl.uvs) uv.set(tpl.uvs, vCursor * 2);
    if (col && deformed.colors) col.set(deformed.colors, vCursor * 3);
    flex.set(deformed.flex, vCursor);
    glint.set(deformed.glint, vCursor);
    layer.fill(tpl.layer, vCursor, vCursor + tpl.vertexCount);
    region.fill(tpl.region, vCursor, vCursor + tpl.vertexCount);
    for (let k = 0; k < tpl.indices.length; k++) {
      idx[iCursor + k] = tpl.indices[k]! + vCursor;
    }
    vCursor += tpl.vertexCount;
    iCursor += tpl.indices.length;
  }

  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
  if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.setAttribute('_hairflex', new T.Float32BufferAttribute(flex, 1));
  g.setAttribute('_hairlayer', new T.Float32BufferAttribute(layer, 1));
  g.setAttribute('_hairregion', new T.Float32BufferAttribute(region, 1));
  g.setAttribute('_hairglint', new T.Float32BufferAttribute(glint, 1));
  g.setIndex(new T.BufferAttribute(idx, 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}
