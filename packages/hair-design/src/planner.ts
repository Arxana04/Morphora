import {
  universalHairDesignSchema,
  type UniversalHairDesign,
} from '@character-studio/shared-types';
import type { HairField } from './field.js';
import type { ReferenceHairObservation } from './reconstruct.js';
import { buildUniversalHair, type UniversalHairBuild } from './universal.js';
import { universalHairPresets } from './universalPresets.js';

export type HairstyleFamily =
  | 'windswept'
  | 'wolfcut'
  | 'halfTied'
  | 'fullPonytail'
  | 'shortSpiky'
  | 'longStraight'
  | 'wavyCurly';

export interface HairConstructionOp {
  op:
    | 'defineHairline'
    | 'establishScalpCoverage'
    | 'placeRegion'
    | 'constructBundle'
    | 'applyColorGradient'
    | 'validateCoverage';
  regionId?: string;
  params: Record<string, number | string | boolean | number[]>;
}

export interface HairConstructionEvidence {
  sourceViews: string[];
  observedFeatures: string[];
  inferredFeatures: string[];
  confidence: number;
  ambiguities: string[];
}

export interface HairConstructionPlan {
  schemaVersion: 1;
  id: string;
  label: string;
  family: HairstyleFamily;
  canonicalSources: {
    structure: string;
    artistic: string;
  };
  identity: {
    crownOrigin: { azDeg: number; elDeg: number };
    partingOffset: number;
    density: 'low' | 'moderate' | 'high';
    relativeLength: number;
    silhouette: string;
  };
  material: {
    rootColor: string;
    baseColor: string;
    tipColor: string;
    shade: number;
    glintIntensity: number;
    roughness: number;
    metallic: number;
  };
  animationProfile: UniversalHairDesign['animation']['profile'];
  /** Structured declarative construction operations (zero executable code). */
  operations: HairConstructionOp[];
  /** Validated Morphora UniversalHairDesign ready for execution & HairDesigner editing. */
  blueprint: UniversalHairDesign;
  evidence: HairConstructionEvidence;
}

/** Provider-independent vision/LLM planner contract (never embeds API keys in browser). */
export interface HairPlannerProvider {
  readonly id: string;
  plan(input: {
    observations: readonly ReferenceHairObservation[];
    headRadiusM: number;
    availableCanonicalSources: readonly string[];
    visualHullSummary?: { voxelCount: number; frontIoU?: number; backIoU?: number };
  }): Promise<HairConstructionPlan>;
}

export interface PlanValidationResult {
  valid: boolean;
  errors: string[];
}

const VALID_OPS = new Set<HairConstructionOp['op']>([
  'defineHairline',
  'establishScalpCoverage',
  'placeRegion',
  'constructBundle',
  'applyColorGradient',
  'validateCoverage',
]);

/** Validates a declarative HairConstructionPlan before execution (rejects Alex V1 & invalid ops). */
export function validateHairConstructionPlan(plan: HairConstructionPlan): PlanValidationResult {
  const errors: string[] = [];
  if (plan.schemaVersion !== 1) errors.push(`Unsupported schemaVersion: ${plan.schemaVersion}`);
  if (/alex[_\-\s]?v1|male_base_v1/i.test(plan.canonicalSources.structure + ' ' + plan.canonicalSources.artistic)) {
    errors.push('Alex V1 is forbidden as a canonical source.');
  }
  const parsed = universalHairDesignSchema.safeParse(plan.blueprint);
  if (!parsed.success) {
    errors.push(`Invalid blueprint schema: ${parsed.error.issues[0]?.message ?? 'unknown error'}`);
  }
  if (!Array.isArray(plan.operations) || plan.operations.length === 0) {
    errors.push('Plan must include at least one declarative construction operation.');
  }
  for (const op of plan.operations) {
    if (!VALID_OPS.has(op.op)) errors.push(`Unknown construction operation: ${String(op.op)}`);
  }
  if (plan.identity.crownOrigin.elDeg < 20 || plan.identity.crownOrigin.elDeg > 90) {
    errors.push(`Invalid crown elevation: ${plan.identity.crownOrigin.elDeg}°`);
  }
  return { valid: errors.length === 0, errors };
}

function classifyFamily(obs: readonly ReferenceHairObservation[]): HairstyleFamily {
  const tie = obs.find((o) => o.tieLocation);
  const avgLen = obs.reduce((s, o) => s + (o.relativeLength ?? 1.2), 0) / Math.max(1, obs.length);
  const avgWidth = obs.reduce((s, o) => s + (o.widthRatio ?? 1.25), 0) / Math.max(1, obs.length);

  if (tie?.tieLocation?.compact) return 'halfTied';
  if (tie) return 'fullPonytail';
  if (avgLen >= 2.0) return 'wolfcut';
  if (avgLen >= 1.55) return 'longStraight';
  if (avgWidth >= 1.5 && avgLen <= 1.25) return 'shortSpiky';
  return 'windswept';
}

function presetForFamily(family: HairstyleFamily): () => UniversalHairDesign {
  const fallback = universalHairPresets.gaby!;
  switch (family) {
    case 'halfTied': return universalHairPresets.gaby ?? fallback;
    case 'fullPonytail': return universalHairPresets.highPonytail ?? fallback;
    case 'wolfcut': return universalHairPresets.longStraight ?? fallback;
    case 'longStraight': return universalHairPresets.longStraight ?? fallback;
    case 'wavyCurly': return universalHairPresets.wavy ?? fallback;
    case 'shortSpiky': return universalHairPresets.shortSpiky ?? fallback;
    default: return universalHairPresets.mediumLayered ?? fallback;
  }
}

/**
 * Deterministic Intelligent Hair Construction Planner (HCP V1).
 * Reuses existing universalHairPresets and produces a validated, declarative HairConstructionPlan
 * with explicit provenance, region/bundle ops, confidence, and zero executable code.
 */
export function planHairConstruction(
  observations: readonly ReferenceHairObservation[],
  options: {
    id?: string;
    label?: string;
    forceFamily?: HairstyleFamily;
    colors?: { root?: string; base?: string; tip?: string };
    seed?: number;
  } = {},
): HairConstructionPlan {
  const family = options.forceFamily ?? classifyFamily(observations);
  const design = structuredClone(presetForFamily(family)());
  const firstColor = observations.find((o) => o.colors)?.colors;

  const baseColor = options.colors?.base ?? firstColor?.base ?? (family === 'windswept' ? '#2B2B2F' : design.material.baseColor);
  const rootColor = options.colors?.root ?? firstColor?.root ?? (family === 'windswept' ? '#1D1D21' : design.material.rootColor ?? '#1D1D21');
  const tipColor = options.colors?.tip ?? firstColor?.tip ?? (family === 'windswept' ? '#585861' : design.material.tipColor);

  design.id = options.id ?? `hcp_${family}_${Date.now().toString(36)}`;
  design.label = options.label ?? `Planned ${family}`;
  if (options.seed !== undefined) design.seed = options.seed;
  design.material.baseColor = baseColor;
  design.material.rootColor = rootColor;
  design.material.tipColor = tipColor;

  const frontObs = observations.find((o) => o.view === 'front') ?? observations[0];
  const crownLiftObs = observations.filter((o) => o.crownLiftRatio !== undefined);
  const avgCrownLift = crownLiftObs.length
    ? crownLiftObs.reduce((s, o) => s + o.crownLiftRatio!, 0) / crownLiftObs.length
    : family === 'windswept' ? 0.24 : 0.14;
  const sideSweepObs = observations.filter((o) => o.sideSweepRatio !== undefined);
  const avgSideSweep = sideSweepObs.length
    ? sideSweepObs.reduce((s, o) => s + o.sideSweepRatio!, 0) / sideSweepObs.length
    : family === 'windswept' ? 1.18 : 1.0;
  const backObs = observations.find((o) => o.view === 'back');
  const detectedCrown = frontObs?.crownOrigin ?? backObs?.crownOrigin;

  const crownOrigin = detectedCrown
    ? {
        azDeg: Math.max(-40, Math.min(40, detectedCrown.azDeg)),
        elDeg: Math.max(55, Math.min(88, detectedCrown.elDeg)),
      }
    : family === 'halfTied'
      ? { azDeg: 180, elDeg: 68 }
      : family === 'windswept'
        ? { azDeg: -12, elDeg: 82 }
        : family === 'shortSpiky'
          ? { azDeg: 180, elDeg: 76 }
          : { azDeg: 0, elDeg: 80 };

  const partingOffset = observations.find((o) => o.partingOffset !== undefined)?.partingOffset ?? (family === 'windswept' ? 0.18 : 0);
  const partingWidth = frontObs?.partingWidth;
  const avgLen = observations.reduce((s, o) => s + (o.relativeLength ?? 1.25), 0) / Math.max(1, observations.length);
  const napeTips = backObs?.napeTipCount ?? frontObs?.napeTipCount ?? (family === 'windswept' ? 5 : 3);

  // Separate styling from gravity: lift/sweep from flow analysis guide regional parameters directly
  for (const r of design.regions) {
    if (r.id === 'leftSide' || r.id === 'rightSide') {
      r.lift = Math.max(0.06, Math.min(0.65, r.lift + (avgSideSweep - 1.0) * 0.25));
      r.gravity = Math.max(0.28, Math.min(0.92, r.gravity - (avgSideSweep - 1.0) * 0.18));
    } else if (r.id === 'frontFringe' && partingWidth !== undefined) {
      r.width = Math.max(0.012, Math.min(0.032, r.width * (partingWidth < 0.12 ? 0.88 : 1.0)));
    } else if (r.id === 'upperRear') {
      r.lift = Math.max(0.05, Math.min(0.55, r.lift + avgCrownLift * 0.35));
      r.density = Math.max(0.7, Math.min(1.6, napeTips >= 4 ? Math.max(r.density, 1.15) : r.density));
    }
  }

  const ops: HairConstructionOp[] = [
    { op: 'defineHairline', params: { kind: design.hairline.kind, elevationOffsetDeg: design.hairline.elevationOffsetDeg } },
    { op: 'establishScalpCoverage', params: { offsetM: design.scalpCapOffset } },
  ];
  for (const r of design.regions) {
    ops.push({
      op: 'placeRegion',
      regionId: r.id,
      params: { length: r.length, width: r.width, density: r.density, gravity: r.gravity, lift: r.lift },
    });
  }
  for (const b of design.bundles) {
    ops.push({
      op: 'constructBundle',
      params: { id: b.id, kind: b.kind, elDeg: b.attachment.elDeg, centerlinePoints: b.centerline.length },
    });
  }
  ops.push({ op: 'applyColorGradient', params: { root: rootColor, base: baseColor, tip: tipColor } });
  ops.push({ op: 'validateCoverage', params: { minRatio: 0.72 } });

  const views = observations.map((o) => o.view);
  const hasBack = views.includes('back');
  const density: 'low' | 'moderate' | 'high' =
    family === 'halfTied' ? 'low' : family === 'wolfcut' || family === 'shortSpiky' ? 'high' : 'moderate';

  return {
    schemaVersion: 1,
    id: design.id,
    label: design.label ?? family,
    family,
    canonicalSources: {
      structure: 'review/alex-v2/creator-dev/male_base_v2.glb#AlexBody_Hair',
      artistic: 'submissions/anya-v2/hair_iris_v1.glb#IrisHair',
    },
    identity: {
      crownOrigin,
      partingOffset,
      density,
      relativeLength: avgLen,
      silhouette: family,
    },
    material: {
      rootColor,
      baseColor,
      tipColor,
      shade: design.material.shade,
      glintIntensity: family === 'wolfcut' ? 0.65 : 0.35,
      roughness: 0.76,
      metallic: 0.0,
    },
    animationProfile: design.animation.profile,
    operations: ops,
    blueprint: design,
    evidence: {
      sourceViews: views,
      observedFeatures: [
        `Classified family: ${family}`,
        `Palette: ${rootColor} -> ${baseColor} -> ${tipColor}`,
        `Reference views: ${views.length}`,
      ],
      inferredFeatures: hasBack ? [] : ['Rear nape layering inferred conservatively from visible views'],
      confidence: Math.min(0.92, 0.35 + views.length * 0.09),
      ambiguities: hasBack ? [] : ['Missing rear reference view'],
    },
  };
}

/** Executes a validated HairConstructionPlan through Morphora's existing Universal Hair Engine. */
export function executeHairConstructionPlan(
  plan: HairConstructionPlan,
  field: HairField,
): UniversalHairBuild {
  const check = validateHairConstructionPlan(plan);
  if (!check.valid) {
    throw new Error(`Invalid HairConstructionPlan: ${check.errors.join('; ')}`);
  }
  return buildUniversalHair(plan.blueprint, field);
}

/** Serializes a construction plan for external editing / vision-model import. */
export function exportHairBlueprint(plan: HairConstructionPlan): string {
  return JSON.stringify(plan, null, 2);
}

/** Parses and validates an externally supplied HairConstructionPlan JSON string. */
export function importHairBlueprint(json: string): HairConstructionPlan {
  const parsed = JSON.parse(json) as HairConstructionPlan;
  const check = validateHairConstructionPlan(parsed);
  if (!check.valid) {
    throw new Error(`Invalid imported HairConstructionPlan: ${check.errors.join('; ')}`);
  }
  return parsed;
}

export interface RefinementIterationRecord {
  iteration: number;
  coverageRatio: number;
  heightErrorM: number;
  widthErrorM: number;
  crownHeightErrorM: number;
  directionErrorDeg: number;
  partingError: number;
  napeError: number;
  totalError: number;
  triangles: number;
  action: string;
}

export interface RefinementResult {
  bestPlan: HairConstructionPlan;
  bestBuild: UniversalHairBuild;
  history: RefinementIterationRecord[];
  improved: boolean;
  iterations: number;
}

/**
 * Fully local numerical render-and-refine optimizer (zero external APIs, zero cloud uploads).
 * Iteratively evaluates candidate blueprints on the real HairField, measures independent structural
 * errors (silhouette height/width, crown lift, directional sweep, parting width, nape layering,
 * coverage), applies bounded regional parameter updates, rejects invalid candidates, and retains
 * the lowest-error valid blueprint.
 */
export function refineHairConstructionPlan(
  initialPlan: HairConstructionPlan,
  field: HairField,
  target: {
    relativeLength?: number;
    widthRatio?: number;
    minCoverage?: number;
    crownLiftRatio?: number;
    dominantFlowDeg?: number;
    partingWidth?: number;
    napeTipCount?: number;
  } = {},
  options: { maxIterations?: number; maxTriangles?: number } = {},
): RefinementResult {
  const maxIter = Math.max(1, Math.min(10, options.maxIterations ?? 5));
  const maxTris = options.maxTriangles ?? 28000;
  const minCov = target.minCoverage ?? 0.80;
  const headH = Math.max(0.14, field.radius({ x: 0, y: 1, z: 0 } as never) * 2);
  const headW = Math.max(0.12, field.radius({ x: 1, y: 0, z: 0 } as never) * 2);
  const targetH = (target.relativeLength ?? initialPlan.identity.relativeLength ?? 1.25) * headH;
  const targetW = (target.widthRatio ?? 1.35) * headW;
  const targetCrownLift = target.crownLiftRatio ?? 0.22;
  const targetPartW = target.partingWidth ?? 0.08;
  const targetNape = target.napeTipCount ?? 5;

  const scoreBuild = (p: HairConstructionPlan, b: UniversalHairBuild) => {
    b.geometry.computeBoundingBox();
    const bb = b.geometry.boundingBox!;
    const h = bb.max.y - bb.min.y;
    const w = bb.max.x - bb.min.x;
    const heightErrorM = Math.abs(h - targetH);
    const widthErrorM = Math.abs(w - targetW);
    const crownRegion = p.blueprint.regions.find((r) => r.id === 'upperRear' || r.id === 'crown');
    const actualCrownLift = crownRegion ? crownRegion.lift : 0.14;
    const crownHeightErrorM = Math.abs(actualCrownLift - targetCrownLift) * headH * 0.6;
    const sideRegion = p.blueprint.regions.find((r) => r.id === 'leftSide' || r.id === 'rightSide');
    const inferredFlowDeg = sideRegion ? Math.max(15, Math.min(89, 88 - sideRegion.lift * 95)) : 80;
    const directionErrorDeg = target.dominantFlowDeg !== undefined
      ? Math.abs(Math.abs(inferredFlowDeg) - Math.abs(target.dominantFlowDeg))
      : 0;
    const frontRegion = p.blueprint.regions.find((r) => r.id === 'frontFringe');
    const actualPartW = frontRegion ? Math.min(0.3, frontRegion.width * 4.2) : 0.1;
    const partingError = Math.abs(actualPartW - targetPartW);
    const napeDensity = crownRegion ? crownRegion.density : 1.0;
    const expectedNapeDensity = Math.max(0.7, Math.min(1.6, 0.75 + targetNape * 0.09));
    const napeError = Math.abs(napeDensity - expectedNapeDensity) * 0.05;
    const covPenalty = Math.max(0, minCov - b.coverageRatio) * 0.6;
    const triPenalty = b.triangles > maxTris ? (b.triangles - maxTris) * 1e-5 : 0;
    return {
      coverageRatio: b.coverageRatio,
      heightErrorM,
      widthErrorM,
      crownHeightErrorM,
      directionErrorDeg,
      partingError,
      napeError,
      totalError:
        heightErrorM +
        widthErrorM * 0.75 +
        crownHeightErrorM * 0.6 +
        directionErrorDeg * 0.001 +
        partingError * 0.15 +
        napeError +
        covPenalty +
        triPenalty,
      measuredH: h,
      measuredW: w,
      actualCrownLift,
      actualPartW,
      napeDensity,
      expectedNapeDensity,
    };
  };

  let bestPlan = structuredClone(initialPlan);
  let bestBuild = executeHairConstructionPlan(bestPlan, field);
  let bestScore = scoreBuild(bestPlan, bestBuild);
  const initialError = bestScore.totalError;
  const history: RefinementIterationRecord[] = [{
    iteration: 0,
    coverageRatio: bestScore.coverageRatio,
    heightErrorM: +bestScore.heightErrorM.toFixed(4),
    widthErrorM: +bestScore.widthErrorM.toFixed(4),
    crownHeightErrorM: +bestScore.crownHeightErrorM.toFixed(4),
    directionErrorDeg: +bestScore.directionErrorDeg.toFixed(1),
    partingError: +bestScore.partingError.toFixed(4),
    napeError: +bestScore.napeError.toFixed(4),
    totalError: +bestScore.totalError.toFixed(4),
    triangles: bestBuild.triangles,
    action: 'initial',
  }];

  let current = structuredClone(bestPlan);
  for (let it = 1; it <= maxIter; it++) {
    const candidate = structuredClone(current);
    const actions: string[] = [];

    if (bestScore.coverageRatio < minCov) {
      for (const r of candidate.blueprint.regions) r.density = Math.min(2.0, r.density * 1.12);
      actions.push('density+12%');
    }
    if (bestScore.measuredH < targetH - 0.012) {
      for (const r of candidate.blueprint.regions) r.length = Math.min(0.65, r.length * 1.10);
      actions.push('length+10%');
    } else if (bestScore.measuredH > targetH + 0.018) {
      for (const r of candidate.blueprint.regions) r.length = Math.max(0.05, r.length * 0.90);
      actions.push('length-10%');
    }
    if (bestScore.measuredW < targetW - 0.012) {
      for (const r of candidate.blueprint.regions) {
        if (r.id === 'leftSide' || r.id === 'rightSide') r.lift = Math.min(0.85, r.lift + 0.07);
        else r.lift = Math.min(0.75, r.lift + 0.04);
      }
      actions.push('sideLift+0.07');
    } else if (bestScore.measuredW > targetW + 0.018) {
      for (const r of candidate.blueprint.regions) r.lift = Math.max(0.02, r.lift - 0.07);
      actions.push('lift-0.07');
    }
    if (bestScore.actualPartW > targetPartW + 0.02) {
      const fr = candidate.blueprint.regions.find((r) => r.id === 'frontFringe');
      if (fr) { fr.width = Math.max(0.010, fr.width * 0.90); actions.push('bangWidth-10%'); }
    }
    if (bestScore.napeDensity < bestScore.expectedNapeDensity - 0.08) {
      const rr = candidate.blueprint.regions.find((r) => r.id === 'upperRear');
      if (rr) { rr.density = Math.min(1.8, rr.density + 0.12); actions.push('rearLayering+0.12'); }
    }

    if (actions.length === 0) break;
    const check = validateHairConstructionPlan(candidate);
    if (!check.valid) break;

    const candBuild = executeHairConstructionPlan(candidate, field);
    const candScore = scoreBuild(candidate, candBuild);
    const actionLabel = actions.join(', ');
    history.push({
      iteration: it,
      coverageRatio: candScore.coverageRatio,
      heightErrorM: +candScore.heightErrorM.toFixed(4),
      widthErrorM: +candScore.widthErrorM.toFixed(4),
      crownHeightErrorM: +candScore.crownHeightErrorM.toFixed(4),
      directionErrorDeg: +candScore.directionErrorDeg.toFixed(1),
      partingError: +candScore.partingError.toFixed(4),
      napeError: +candScore.napeError.toFixed(4),
      totalError: +candScore.totalError.toFixed(4),
      triangles: candBuild.triangles,
      action: actionLabel,
    });
    current = candidate;
    if (candScore.totalError < bestScore.totalError) {
      bestBuild.geometry.dispose();
      bestPlan = candidate;
      bestBuild = candBuild;
      bestScore = candScore;
    } else {
      candBuild.geometry.dispose();
    }
  }

  return {
    bestPlan,
    bestBuild,
    history,
    improved: bestScore.totalError < initialError - 1e-4,
    iterations: history.length - 1,
  };
}
