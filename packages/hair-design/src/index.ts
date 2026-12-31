export {searchLocks} from './lockSearch.js';
export {croppedDesign} from './cropped.js';
export {traceHairline} from './scalp.js';
export {hairlineDistances} from './hairProjection.js';
export {transferHair,improvesHair} from './transfer.js';
import * as T from 'three';
import type { HairDesign } from '@character-studio/shared-types';
import { direction, HairField, type HairSurface } from './field.js';
import { clippedLine, growHair, hairline, massLift, napeLine, undercutLine, type GrownLock, type HairTie } from './grow.js';

export { HairField, direction, type HairSurface } from './field.js';
export { growHair, hairline, undercutLine, type GrownLock, type Growth } from './grow.js';
export { curlPath } from './curl.js';
export {
  evalCubicBezier,
  sampleCenterline,
  relaxRestingCurve,
  applyUniversalCurl,
  computeTransportFrames,
  evaluateProfile,
  sculptedProfileKnots,
  type TransportedFrame,
  type ProfileValues,
  type RestingCurveOptions,
} from './frame.js';
export { evaluateHairline, resolveAttachment, projectToTangent, evaluateGrowthTangent } from './scalp.js';
export { evaluateMasses, constrainPointToMass, type EvaluatedMass } from './mass.js';
export { buildBundleLocks, type BundleTieBand, type GeneratedBundle } from './bundle.js';
export {
  createUniversalMesher,
  finalizeGeometry,
  stylizedMassNormal,
  sweepUniversalLock,
  countFlippedArea,
  type UniversalMesher,
} from './universalLock.js';
export { buildUniversalHair, applyUniversalHairControl, type UniversalHairBuild } from './universal.js';
export { evaluateBarycentricRoot, evaluateScalpCoverage, type BarycentricRootAttachment, type ScalpCoverageReport } from './scalpFlow.js';
export { createGabyBenchmarkBlueprint, universalHairPresets } from './universalPresets.js';
export {
  regeneratePhotoHair, reconstructHairFromViews,
  type ReferenceViewName,
  type ReferenceHairObservation,
  type ReconstructionEnergyBreakdown,
  type ReconstructionResult,
} from './reconstruct.js';
export { applyAuthoredHairEdit, restoreAuthoredHair } from './adaptAuthored.js';
export { INHERITED_HAIR_PROFILES, selectInheritedProfile, type InheritedHairProfile } from './profiles.js';
export { buildFromHairTemplate, LUFFY_HAIR_TEMPLATE, type HairTemplateConfig } from './template.js';
export {
  CANONICAL_HAIR_RECIPE_V1,
  isNeutralCanonicalControls,
  extractCanonicalLockTemplates,
  deformCanonicalLockTemplate,
  reconstructFromCanonicalRecipe,
  type CanonicalLayerRole,
  type CanonicalRegionRole,
  type CanonicalLockTemplate,
  type CanonicalDeformControls,
} from './canonicalRecipe.js';
export {
  analyzeHairFlow,
  type FlowVectorSample,
  type HairFlowAnalysis,
  type RegionalFlowSummary,
} from './flowAnalysis.js';
export {
  planHairConstruction, planForDesign, executeDesign,
  validateHairConstructionPlan,
  executeHairConstructionPlan,
  refineHairConstructionPlan,
  exportHairBlueprint,
  importHairBlueprint,
  type HairstyleFamily,
  type HairConstructionOp,
  type HairConstructionEvidence,
  type HairConstructionPlan,
  type HairPlannerProvider,
  type PlanValidationResult,
  type RefinementIterationRecord,
  type RefinementResult,
} from './planner.js';

const V = T.Vector3;
const { clamp, lerp, smoothstep } = T.MathUtils;
const SIDES = 8;
const CEL_HEADROOM = 0.66;
/** A mass faces the light as a whole, where the cel shader adds its gloss to the 1.23. This undoes both. */
const MASS_GAIN = 0.53;
/** Cool multiply for painted hair shadows, linear. */
const shadow = new T.Color(0.44, 0.37, 0.6);
const ring = Array.from({ length: SIDES }, (_, i) => {
  const a = (i / SIDES) * 2 * Math.PI;
  return [Math.cos(a), Math.sin(a)] as const;
});

/**
 * Normal of a smooth ball around the head. Tufts that share it are lit as one
 * mass instead of one by one. Its elevation is squeezed into the range that the
 * studio's high key light reaches from every side, so the crown is never
 * darker than the sides. The shade along the lower edge is painted instead.
 */
function massNormal(field: HairField, at: T.Vector3, out: T.Vector3) {
  out.subVectors(at, field.center).normalize();
  const el = lerp(30, 60, smoothstep(Math.asin(clamp(out.y, -1, 1)), -0.61, 0.7)) * (Math.PI / 180);
  const flat = Math.hypot(out.x, out.z);
  if (flat < 1e-6) return out.set(0, 1, 0);
  return out.set((out.x / flat) * Math.cos(el), Math.sin(el), (out.z / flat) * Math.cos(el));
}

class Mesher {
  position: number[] = [];
  normal: number[] = [];
  color: number[] = [];
  uv: number[] = [];
  flex: number[] = [];
  index: number[] = [];
  get count() {
    return this.position.length / 3;
  }
  vertex(p: T.Vector3, n: T.Vector3, c: T.Color, u: number, v: number, flex: number) {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.color.push(c.r, c.g, c.b);
    this.uv.push(u, v);
    this.flex.push(flex);
  }
  build() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.color, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    // HairAnimation reads this to give each lock its own spring chain.
    g.setAttribute('_hairflex', new T.Float32BufferAttribute(this.flex, 1));
    g.setIndex(this.index);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** Closed, flattened sweep with a slight crescent so broad locks wrap the head. */
function sweep(out: Mesher, lock: GrownLock, field: HairField, palette: Palette, rows: number, seed: number) {
  const curve = new T.CatmullRomCurve3(lock.path, false, 'centripetal');
  const path = curve.getSpacedPoints(rows - 1);
  const base = out.count;
  const rail = new V(), tangent = new V(), outward = new V(), wish = new V(), up = new V();
  const p = new V(), n = new V(), own = new V(), face = new V(), c = new T.Color(), ink = new T.Color(), dim = new T.Color();
  const tilt = seed < 0.5 ? -1 : 1;
  const start = lock.undercut ? palette.undercut : lock.accent ? palette.accent : palette.base;
  const plain = lock.accent || lock.undercut;
  for (let j = 0; j < rows; j++) {
    const t = j / (rows - 1);
    const at = path[j]!;
    tangent.subVectors(path[Math.min(rows - 1, j + 1)]!, path[Math.max(0, j - 1)]!).normalize();
    outward.subVectors(at, field.center);
    outward.y *= 1 - smoothstep(field.center.y - at.y, 0.03, 0.12);
    outward.normalize();
    wish.crossVectors(tangent, outward);
    // A lock pointing straight out has no preferred roll. Carry the previous one.
    const certain = smoothstep(wish.length(), 0.12, 0.5);
    if (j === 0) {
      rail.copy(wish.lengthSq() > 1e-8 ? wish : up.set(1, 0, 0));
    } else {
      rail.addScaledVector(tangent, -rail.dot(tangent)).normalize();
      wish.normalize();
      if (wish.dot(rail) < 0) wish.negate();
      rail.lerp(wish, 0.55 * certain);
    }
    rail.addScaledVector(tangent, -rail.dot(tangent));
    if (rail.lengthSq() < 1e-10) rail.set(1, 0, 0).addScaledVector(tangent, -tangent.x);
    rail.normalize();
    // rail × tangent keeps one winding for the whole lock and faces away from the head.
    if(lock.twist)rail.applyAxisAngle(tangent,lock.twist*t);
    up.crossVectors(rail, tangent).normalize();

    const root = lock.root ?? 0.62;
    const swell = root + (1 - root) * smoothstep(t, 0, 0.28);
    const { shade, thickness, taper: taperPref } = palette;
    const defaultTaper = lock.blunt ? (shade ? lerp(1, 0.5, smoothstep(t, 0.82, 1)) : lerp(1, 0.6, smoothstep(t, 0.92, 1))) : Math.pow(1 - smoothstep(t, lock.full ?? 0.35, 1.02), 0.8);
    const bluntTaper = lerp(1, 0.58, smoothstep(t, 0.84, 1));
    const sharpTaper = Math.pow(1 - smoothstep(t, lock.full ?? 0.3, 1.0), 0.92);
    const taper = taperPref !== undefined ? lerp(bluntTaper, sharpTaper, taperPref) : defaultTaper;
    const { mass } = lock;
    const ribbon = mass === undefined || lock.blunt;
    const half = Math.max(0.0002, lock.width * (ribbon ? swell * taper : claw(t)) + (lock.tip ?? 0) * t ** 6);
    // Tufts are full in depth too, or the silhouette would show ribbons edge on.
    // Calibrated against approved authored hair assets (W/D 1.27..1.64) when painted shading / thickness is active.
    const thickScale = (thickness ?? 1)*(lock.depthScale??1);
    const ribbonDepth = shade > 0 || thickness !== undefined
      ? Math.max(0.0002, Math.min(half * 0.48, 0.0085))
      : Math.max(0.00015, Math.min(half * 0.36, 0.0052));
    const depth = (ribbon ? ribbonDepth : half * lerp(0.34, 0.82, smoothstep(t, 0.05, 0.5))) * thickScale;
    const crescent = ribbon ? half * 0.24 : 0;
    // Painted shade replaces the tip blend on the lit part of a mass.
    const reach = plain ? 0 : palette.reach * (mass === undefined ? 1 : lerp(1, mass, Math.min(1, 1.5 * shade)));
    c.copy(start).lerp(palette.tip, reach * smoothstep(t, 1 - 0.85 * palette.reach, 1));
    c.multiplyScalar(mass === undefined ? lerp(0.8, 1, smoothstep(t, 0, 0.3)) * (0.965 + 0.07 * seed) : 1);
    if (shade) {
      if (!plain && mass === undefined) c.lerp(palette.tip, shade * palette.reach * smoothstep(t, 0.95 - 0.7 * palette.reach, 0.95));
      // The cel shader brightens hair by 1.23, which clips pale colors to flat white.
      if (mass === undefined) c.multiplyScalar(lerp(1, Math.min(1, CEL_HEADROOM / Math.max(c.r, c.g, c.b)), shade));
      else c.multiplyScalar(lerp(1, MASS_GAIN, Math.min(1, 1.5 * shade)));
    }
    const flex = lock.anchor >= 1 ? 0 : clamp((t - lock.anchor) / (1 - lock.anchor), 0, 1);
    for (let m = 0; m < SIDES; m++) {
      const [x, y] = ring[m]!;
      p.copy(at).addScaledVector(rail, x * half).addScaledVector(up, y * depth - x * x * crescent);
      n.copy(rail).multiplyScalar(x * lerp(depth / half, 0.8, shade)).addScaledVector(up, y + 0.0001).normalize();
      if (mass !== undefined) {
        // Rose under the lower tufts and on the underside of the ones that stand out.
        const under = smoothstep(-n.y, 0.3, 0.75) * smoothstep(t, 0.15, 0.45);
        const fold = seed > 0.45 ? smoothstep(x * tilt, 0.3, 0.8) * smoothstep(t, 0.3, 0.55) : 0;
        const dark = Math.min(1, 1.5 * shade) * Math.max(smoothstep(mass, 0.5, 1), lerp(0.7, 0.9, mass) * under, 0.85 * fold);
        ink.copy(c).lerp(massShade(c, palette, dim), plain ? 0 : dark);
        face.copy(n);
        n.lerp(massNormal(field, p, own), lerp(1, 0.45, smoothstep(t, 0.3, 0.9))).normalize();
        // Never past the horizon of the real surface, or faces would read as inside out.
        n.addScaledVector(face, Math.max(0, 0.4 - n.dot(face))).normalize();
        out.vertex(p, n, ink, seed + x * 0.09, t, flex);
        continue;
      }
      // Painted shadow: under neighbouring locks at the root except on the lit crown, down one side of each lock, and low on the head.
      const dark = Math.min(1, 1.5 * shade) * Math.min(1, (1 - smoothstep(t, 0.1, 0.55)) * (0.35 + 0.65 * seed) * (1 - 0.85 * smoothstep(at.y - field.center.y, 0.01, 0.07)) + 0.85 * smoothstep(x * tilt, 0.1, 0.75)
        + 0.45 * smoothstep(field.center.y - at.y, 0, 0.09));
      ink.copy(c).lerp(dim.copy(c).multiply(shadow), dark);
      // Cut decides the highlight streaks in the cel shader from uv.x.
      out.vertex(p, n, ink, seed + x * 0.09, t, flex);
    }
  }
  for (let j = 0; j < rows - 1; j++) for (let m = 0; m < SIDES; m++) {
    const a = base + j * SIDES + m, b = base + j * SIDES + ((m + 1) % SIDES);
    out.index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
  }
  const end = base + (rows - 1) * SIDES;
  for (let m = 1; m < SIDES - 1; m++) {
    out.index.push(base, base + m, base + m + 1);
    out.index.push(end, end + m + 1, end + m);
  }
}

/**
 * Half width of a tuft along its length. The taper is Humanoit's (MIT): fuller than a cone, still a fine point.
 * The narrow root sinks into the mass, so the outline only shows around the free end.
 */
function claw(t: number) {
  const a = 1 - t;
  return a * (1.44 - 0.44 * a) * lerp(0.4, 1, smoothstep(t, 0, 0.4));
}

/** Shade of a mass: the tip color as far as the design blends toward it. */
function massShade(c: T.Color, palette: Palette, out: T.Color) {
  const own = new T.Color();
  return out.copy(c).multiply(shadow).lerp(own.copy(palette.tip).multiplyScalar(MASS_GAIN), 0.5 + 0.5 * palette.reach);
}

/** The body of a tousled cut. It is continuous, so no lock needs a visible root. */
function body(out: Mesher, field: HairField, design: HairDesign, palette: Palette) {
  const columns = 64, rows = 18, base = out.count;
  const p = new V(), n = new V(), c = palette.base.clone(), dim = new T.Color(), ink = new T.Color();
  c.multiplyScalar(lerp(1, MASS_GAIN, Math.min(1, 1.5 * palette.shade)));
  massShade(c, palette, dim);
  const line = design.undercutColor ? undercutLine : hairline;
  for (let r = 0; r <= rows; r++) for (let a = 0; a <= columns; a++) {
    const az = (a / columns) * 2 * Math.PI;
    const el = lerp(Math.PI / 2, line(az), r / rows);
    field.scalp(direction(az, el, n), r === rows ? -0.002 : massLift(design, az, el), p);
    ink.copy(c).lerp(dim, Math.max(0.3, Math.min(1, 1.5 * palette.shade)) * smoothstep(r / rows, 0.8, 0.94));
    // uv.x breaks the cel shader's glint into short strokes. A low uv.y keeps its ink lines off.
    out.vertex(p, massNormal(field, p, n), ink, (a / columns) * 6, 0.25 * (r / rows), 0);
  }
  for (let r = 0; r < rows; r++) for (let a = 0; a < columns; a++) {
    const i = base + r * (columns + 1) + a, d = i + columns + 1;
    if (r) out.index.push(i, d, i + 1);
    out.index.push(i + 1, d, d + 1);
  }
}

/** Smooth clipped hair from the main mass down to the nape. */
function clipped(out: Mesher, field: HairField, color: T.Color) {
  const columns = 100, rows = 14, base = out.count;
  const p = new V(), n = new V(), from = new V(), low = new V();
  for (let r = 0; r <= rows; r++) for (let a = 0; a <= columns; a++) {
    const az = (a / columns) * 2 * Math.PI;
    const angle = Math.abs(((az * 180 / Math.PI + 540) % 360) - 180);
    const lift = r === rows ? 0 : 0.0022;
    const top = undercutLine(az) + 0.06, v = r / rows;
    // Elevation cannot address the neck, so the edge behind the ears is a height.
    field.close(az, lerp(top, clippedLine(az), v), lift, low);
    if (angle > 110) {
      field.scalp(direction(az, top, n), 0, from);
      field.nape(az, lerp(from.y, field.center.y + napeLine(az), v), lift, p);
      p.lerpVectors(low, p, smoothstep(angle, 110, 116));
    } else p.copy(low);
    out.vertex(p, massNormal(field, p, n), color, 0.08, 0.1, 0);
  }
  for (let r = 0; r < rows; r++) for (let a = 0; a < columns; a++) {
    const i = base + r * (columns + 1) + a, d = i + columns + 1;
    out.index.push(i, d, i + 1, i + 1, d, d + 1);
  }
}

/** Thin shell under the locks so parting lines show hair, never bare scalp. */
function cap(out: Mesher, field: HairField, color: T.Color, shade: number, line: (az: number) => number) {
  const columns = 40, rows = 9;
  const base = out.count;
  const p = new V(), n = new V();
  const c = color.clone().multiplyScalar(0.72);
  c.lerp(c.clone().multiply(shadow), shade);
  for (let r = 0; r <= rows; r++) for (let a = 0; a <= columns; a++) {
    const az = (a / columns) * 2 * Math.PI;
    const el = lerp(Math.PI / 2, line(az), r / rows);
    direction(az, el, n);
    field.scalp(n, r === rows ? -0.002 : 0.0035, p);
    out.vertex(p, n, c, a / columns, r / rows, 0);
  }
  for (let r = 0; r < rows; r++) for (let a = 0; a < columns; a++) {
    const i = base + r * (columns + 1) + a, d = i + columns + 1;
    if (r) out.index.push(i, d, i + 1);
    out.index.push(i + 1, d, d + 1);
  }
}

function band(out: Mesher, tie: HairTie, palette: Palette) {
  const base = out.count, around = 18, tube = 6;
  const u = new V(0, 0, 1).cross(tie.axis);
  if (u.lengthSq() < 0.01) u.set(1, 0, 0);
  u.normalize();
  const w = new V().crossVectors(tie.axis, u);
  const p = new V(), n = new V(), spoke = new V();
  for (let i = 0; i < around; i++) for (let k = 0; k < tube; k++) {
    const a = (i / around) * 2 * Math.PI, b = (k / tube) * 2 * Math.PI;
    spoke.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a));
    n.copy(spoke).multiplyScalar(Math.cos(b)).addScaledVector(tie.axis, Math.sin(b));
    p.copy(tie.center).addScaledVector(spoke, tie.radius).addScaledVector(n, 0.0048);
    out.vertex(p, n, palette.accent, 0.5, 0.5, 0);
  }
  for (let i = 0; i < around; i++) for (let k = 0; k < tube; k++) {
    const a = base + i * tube + k, b = base + i * tube + ((k + 1) % tube);
    const c = base + ((i + 1) % around) * tube + k, d = base + ((i + 1) % around) * tube + ((k + 1) % tube);
    out.index.push(a, c, b, b, c, d);
  }
}

interface Palette {
  base: T.Color;
  tip: T.Color;
  accent: T.Color;
  undercut: T.Color;
  reach: number;
  shade: number;
  thickness?: number;
  taper?: number;
}

export interface HairBuild {
  geometry: T.BufferGeometry;
  /** Motion preset understood by HairAnimation. */
  profile: 'rigidShort' | 'short' | 'medium' | 'long' | 'ponytail';
  locks: number;
  triangles: number;
}

/** Builds render geometry in the head joint's bind frame. Deterministic for a given design and field. */
export function buildHair(design: HairDesign, field: HairField, growth=growHair(design,field)): HairBuild {
  const { locks, ties } = growth;
  const palette: Palette = {
    base: new T.Color(design.baseColor),
    tip: new T.Color(design.tipColor),
    accent: new T.Color(design.accentColor),
    undercut: new T.Color(design.undercutColor ?? design.baseColor).multiplyScalar(MASS_GAIN),
    reach: design.tipBlend,
    shade: design.shade ?? 0,
    ...(design.thickness !== undefined && { thickness: design.thickness }),
    ...(design.taper !== undefined && { taper: design.taper }),
  };
  const out = new Mesher();
  if (design.style === 'tousled') body(out, field, design, palette);
  else if (design.style !== 'custom' || locks.length) cap(out, field, palette.base, palette.shade, design.undercutColor ? undercutLine : hairline);
  if (design.undercutColor && design.style !== 'custom') clipped(out, field, palette.undercut);
  locks.forEach((lock, i) => {
    let length = 0;
    for (let k = 1; k < lock.path.length; k++) length += lock.path[k]!.distanceTo(lock.path[k - 1]!);
    const rows = design.curlRadius > 0 ? 24 : clamp(Math.round(7 + length * 26), 9, 20);
    sweep(out, lock, field, palette, rows, (i * 0.61803399) % 1);
  });
  for (const tie of ties) band(out, tie, palette);
  const longest = Math.max(design.style === 'custom' ? 0 : design.sideLength, design.style === 'custom' ? 0 : design.backLength);
  const profile = ties.length ? 'ponytail' : longest > 28 ? 'long' : longest > 14 ? 'medium' : 'short';
  return { geometry: out.build(), profile, locks: locks.length, triangles: out.index.length / 3 };
}

/**
 * Reads the surfaces around the head in its rest frame. `rest` gives each bone's
 * rest-pose matrix with the current proportions, so the result follows body
 * builds and never depends on the animation frame that happens to be showing.
 */
export function hairSurface(meshes: readonly T.SkinnedMesh[], head: T.Object3D, rest: (bone: T.Object3D) => T.Matrix4): HairSurface {
  const positions: number[] = [], indices: number[] = [], mask: number[] = [];
  const toHead = rest(head).clone().invert();
  const p = new V(), q = new V(), d = new V();
  const inHead = (bone: T.Object3D | null | undefined): boolean => {
    for (let node = bone; node; node = node.parent ?? null) if (node === head) return true;
    return false;
  };
  for (const mesh of meshes) {
    const g = mesh.geometry;
    const pos = g.getAttribute('position'), skin = g.getAttribute('skinIndex'), weight = g.getAttribute('skinWeight');
    if (!pos || !skin || !weight) continue;
    const own = mesh.skeleton.bones.map(inHead);
    const joints = mesh.skeleton.bones.map((bone, i) => toHead.clone().multiply(rest(bone))
      .multiply(mesh.skeleton.boneInverses[i]!).multiply(mesh.bindMatrix));
    const morphs = g.morphTargetsRelative ? (g.morphAttributes.position ?? [])
      .map((data, m) => ({ data, f: mesh.morphTargetInfluences?.[m] ?? 0 })).filter(({ f }) => f) : [];
    const base = positions.length / 3;
    const share = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      for (const { data, f } of morphs) p.addScaledVector(d.fromBufferAttribute(data, i), f);
      q.setScalar(0);
      let total = 0;
      for (let k = 0; k < 4; k++) {
        const w = weight.getComponent(i, k), j = skin.getComponent(i, k);
        if (!w || !joints[j]) continue;
        q.addScaledVector(d.copy(p).applyMatrix4(joints[j]), w);
        total += w;
        if (own[j]) share[i]! += w;
      }
      if (total) q.divideScalar(total);
      positions.push(q.x, q.y, q.z);
    }
    const count = g.index ? g.index.count : pos.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const tri = [0, 1, 2].map((k) => (g.index ? g.index.getX(i + k) : i + k));
      indices.push(...tri.map((v) => v + base));
      mask.push(tri.every((v) => share[v]! > 0.5) ? 1 : 0);
    }
  }
  return { positions, indices, head: mask };
}
export { projectHair, silhouetteOverlap, yawDegrees } from './hairProjection.js';
export { buildHull, projectHull, type Hull } from './occupancy.js';
export { reconstructionGuard } from './reconstructionGuard.js';

export { hairCatalog } from './hairCatalog.js';
