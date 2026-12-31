import {
  universalHairDesignSchema,
  type HairBundle,
  type HairRegion,
  type UniversalHairDesign,
} from '@character-studio/shared-types';
import { selectInheritedProfile } from './profiles.js';

export type ReferenceViewName = 'front' | 'back' | 'left' | 'right' | 'left45' | 'right45';

export interface ReferenceHairObservation {
  view: ReferenceViewName;
  /** Confidence score [0..1] for this view's segmentation/alignment. */
  confidence: number;
  /** Normalized bounding height of hair mass relative to head height [0..6]. */
  relativeLength?: number;
  /** Estimated width ratio relative to skull width [0.8..3]. */
  widthRatio?: number;
  /** Detected tie location in normalized head coordinates [azDeg, elDeg] if visible. */
  tieLocation?: { azDeg: number; elDeg: number; compact: boolean };
  /** Estimated parting offset [-1..1] (-1 right, 0 center, +1 left). */
  partingOffset?: number;
  /** Dominant hair palette extracted from segmented hair pixels. */
  colors?: { base: string; root?: string; tip?: string; highlight?: string };
  /** Visible fringe coverage fraction [0..1]. */
  fringeCoverage?: number;
  /** Dominant hair orientation from multiscale structure tensor [-90..90] degrees. */
  dominantFlowDeg?: number;
  /** Structure tensor coherence / anisotropy [0..1]. */
  flowCoherence?: number;
  /** Crown peak elevation above forehead normalized to hair height [0..1]. */
  crownLiftRatio?: number;
  /** Sideways/outward sweep ratio derived from mid-low vs upper silhouette width. */
  sideSweepRatio?: number;
  /** Estimated parting gap width relative to hair width [0..0.4]. */
  partingWidth?: number;
  /** Number of distinct lower silhouette nape peaks detected [1..8]. */
  napeTipCount?: number;
  /** Dominant highlight band orientation [-90..90] degrees (separated from strand boundaries). */
  highlightOrientationDeg?: number;
  /** Estimated off-center crown convergence from local flow analysis. */
  crownOrigin?: { azDeg: number; elDeg: number };
  /** Estimated silhouette edge points in normalized camera space (optional, for hull scoring). */
  silhouettePoints?: [number, number][];
}

export interface ReconstructionEnergyBreakdown {
  silhouette: number;
  landmarks: number;
  direction: number;
  volume: number;
  curvature: number;
  collision: number;
  regularization: number;
  total: number;
}

export interface ReconstructionResult {
  blueprint: UniversalHairDesign;
  /** Conservative combined confidence (never overstates structural accuracy from view count alone). */
  confidence: number;
  extractionConfidence: number;
  segmentationConfidence: number;
  structuralConfidence: number;
  /** Explicitly null until actual 6-angle rendered silhouette comparison is run. */
  resemblance: number | null;
  draft: boolean;
  warnings: string[];
  energy: ReconstructionEnergyBreakdown;
}

const DEFAULT_WEIGHTS = {
  silhouette: 0.3,
  landmarks: 0.2,
  direction: 0.12,
  volume: 0.15,
  curvature: 0.08,
  collision: 0.1,
  regularization: 0.05,
};

function weightedMean(values: { value: number; weight: number }[], fallback: number): number {
  let sum = 0, total = 0;
  for (const { value, weight } of values) {
    if (Number.isFinite(value) && weight > 0) {
      sum += value * weight;
      total += weight;
    }
  }
  return total > 0 ? sum / total : fallback;
}

/**
 * Multi-view structural Image → Hair reconstruction pipeline.
 * Produces an editable UniversalHairDesign blueprint (never a static prop or preset name),
 * together with normalized energy terms and explicit confidence reporting.
 */
export function reconstructHairFromViews(
  observations: readonly ReferenceHairObservation[],
  options: { id?: string; label?: string; seed?: number } = {},
): ReconstructionResult {
  const warnings: string[] = [];
  if (observations.length === 0) {
    warnings.push('No reference observations provided; returning reviewable neutral draft.');
  }

  const totalConf = observations.reduce((a, o) => a + Math.max(0, o.confidence), 0);
  const avgConf = observations.length > 0 ? totalConf / observations.length : 0;

  // Estimate structural parameters with confidence weighting
  const relLength = weightedMean(
    observations.filter((o) => o.relativeLength !== undefined).map((o) => ({ value: o.relativeLength!, weight: o.confidence })),
    1.15,
  );
  const widthRatio = weightedMean(
    observations.filter((o) => o.widthRatio !== undefined).map((o) => ({ value: o.widthRatio!, weight: o.confidence })),
    1.18,
  );
  const partOffset = weightedMean(
    observations.filter((o) => o.partingOffset !== undefined).map((o) => ({ value: o.partingOffset!, weight: o.confidence })),
    0,
  );
  const fringeCov = weightedMean(
    observations.filter((o) => o.fringeCoverage !== undefined).map((o) => ({ value: o.fringeCoverage!, weight: o.confidence })),
    0.55,
  );

  // Pick highest-confidence color extraction
  const colorObs = [...observations]
    .filter((o) => o.colors?.base)
    .sort((a, b) => b.confidence - a.confidence)[0]?.colors;

  const baseColor = colorObs?.base ?? '#2B2438';
  const rootColor = colorObs?.root ?? baseColor;
  const tipColor = colorObs?.tip ?? baseColor;
  const highlightColor = colorObs?.highlight;

  // Detect tie / bundle structure from views
  const tieObs = [...observations]
    .filter((o) => o.tieLocation)
    .sort((a, b) => b.confidence - a.confidence)[0];

  const bundles: HairBundle[] = [];
  if (tieObs?.tieLocation) {
    const { azDeg, elDeg, compact } = tieObs.tieLocation;
    const isTwin = Math.abs(Math.abs(azDeg) - 128) < 28;
    const lenM = Math.max(0.08, Math.min(0.65, relLength * (compact ? 0.14 : 0.28)));
    const rad = Math.PI / 180;
    const x = Math.sin(azDeg * rad) * 0.095;
    const z = Math.cos(azDeg * rad) * 0.095;
    const y = 0.09 + Math.sin(elDeg * rad) * 0.085;
    bundles.push({
      id: 'reconstructed_bundle',
      kind: isTwin ? 'twinTails' : (elDeg > 20 ? 'highTie' : 'ponytail'),
      attachment: { azDeg: isTwin ? Math.abs(azDeg) : azDeg, elDeg, clearance: 0.013 },
      axis: [Math.sin(azDeg * rad) * 0.4, 0.2, Math.cos(azDeg * rad)],
      tieRadius: 0.017,
      showTieBand: true,
      centerline: [
        [isTwin ? Math.abs(x) : x, y, z],
        [isTwin ? Math.abs(x) * 1.4 : x * 1.2, y + (compact ? 0.022 : 0.012), z - (compact ? 0.056 : 0.05)],
        [isTwin ? Math.abs(x) * 1.5 : x * 1.1, y - lenM * (compact ? 0.35 : 0.6), z - (compact ? 0.088 : 0.075)],
        [isTwin ? Math.abs(x) * 1.35 : x, y - lenM * (compact ? 0.72 : 1.0), z - (compact ? 0.068 : 0.055)],
      ],
      envelope: [
        [0, 0.018, 0.016],
        [0.26, 0.056 * widthRatio * 0.85, 0.04],
        [0.65, 0.058 * widthRatio * 0.85, 0.042],
        [1, 0.018, 0.014],
      ],
      compression: 0.72,
      expansion: 1.24,
      twist: 0,
      tipSeparation: compact ? 0.42 : 0.3,
      tipFlick: compact ? 0.16 : 0.12,
      gravity: compact ? 0.28 : 0.62,
      primaryLockCount: compact ? 12 : 12,
      outerLockCount: compact ? 10 : 6,
      lockWidthScale: 1.2,
      lockThicknessScale: 1.15,
      braidStrands: 3,
      braidPitch: 0.055,
      bunTurns: 1.75,
      tipStyle: 'tapered',
      mirror: isTwin,
    });
  }

  // Select calibrated construction profile from Morphora's approved authored hair assets (no preset replacement).
  const isTwinTie = !!tieObs?.tieLocation && Math.abs(Math.abs(tieObs.tieLocation.azDeg) - 128) < 28;
  const inherited = selectInheritedProfile({
    relativeLength: relLength,
    hasTie: !!tieObs?.tieLocation,
    isTwin: isTwinTie,
    rigid: !tieObs && relLength < 1.15 && widthRatio > 1.26,
  });

  // Regional structural layout scaled to measured volume & calibrated authored cross-section fullness
  const sideLen = Math.max(0.06, Math.min(0.55, relLength * 0.14));
  const rearLen = Math.max(0.05, Math.min(0.65, relLength * (tieObs?.tieLocation?.compact ? 0.08 : 0.18)));
  const fringeW = 0.021;
  const fringeD = fringeW * inherited.depthFactor;
  const regions: HairRegion[] = [
    {
      id: 'frontFringe',
      azCenterDeg: partOffset * 16,
      azHalfSpanDeg: 48,
      elMinDeg: 38,
      elMaxDeg: 64,
      direction: [0, -0.94, 0.32],
      length: Math.max(0.085, 0.085 + fringeCov * 0.055),
      width: fringeW,
      thickness: fringeD,
      curvature: 0.18,
      density: 1.0,
      layerDepth: 0.3,
      hug: Math.max(0.5, inherited.hug),
      lift: inherited.rootElevation * 0.45,
      gravity: inherited.gravity,
    },
    {
      id: 'leftSide',
      azCenterDeg: 74,
      azHalfSpanDeg: 32,
      elMinDeg: -8,
      elMaxDeg: 55,
      direction: [0.1, -0.98, 0.12],
      length: sideLen,
      width: 0.0175,
      thickness: 0.0175 * inherited.depthFactor,
      curvature: 0.12,
      density: 1.05,
      layerDepth: 0.45,
      hug: inherited.hug,
      lift: inherited.rootElevation * 0.55,
      gravity: inherited.gravity,
    },
    {
      id: 'rightSide',
      azCenterDeg: -74,
      azHalfSpanDeg: 32,
      elMinDeg: -8,
      elMaxDeg: 55,
      direction: [-0.1, -0.98, 0.12],
      length: sideLen,
      width: 0.0175,
      thickness: 0.0175 * inherited.depthFactor,
      curvature: 0.12,
      density: 1.05,
      layerDepth: 0.45,
      hug: inherited.hug,
      lift: inherited.rootElevation * 0.55,
      gravity: inherited.gravity,
    },
    {
      id: 'upperRear',
      azCenterDeg: 180,
      azHalfSpanDeg: 74,
      elMinDeg: -35,
      elMaxDeg: 62,
      direction: [0, -0.92, -0.35],
      length: rearLen,
      width: 0.019,
      thickness: 0.019 * inherited.depthFactor,
      curvature: 0.12,
      density: tieObs ? 0.9 : 1.25,
      layerDepth: 0.55,
      hug: Math.max(0.48, inherited.hug),
      lift: inherited.rootElevation * 0.4,
      gravity: inherited.gravity,
    },
  ];

  const blueprint = universalHairDesignSchema.parse({
    version: 2,
    id: options.id ?? 'reconstructed_hair_v2',
    label: options.label ?? 'Reconstructed Hair Draft',
    seed: options.seed ?? 17,
    renderScalpCap: true,
    renderCrownMass: true,
    crownMassThickness: Math.max(0.007, Math.min(0.022, 0.009 * widthRatio)),
    hairline: { kind: 'rounded' },
    partings: [{
      id: 'reconstructed_part',
      kind: Math.abs(partOffset) < 0.12 ? 'center' : partOffset > 0 ? 'left' : 'right',
      curve: [[partOffset * 32, 68], [partOffset * 20, 42]],
      strength: 0.5,
      falloffDeg: 30,
      swirl: 0,
    }],
    regions,
    masses: [],
    bundles,
    locks: [],
    material: {
      baseColor,
      rootColor,
      tipColor,
      accentColor: tipColor,
      ...(highlightColor && { highlightColor }),
      tipBlend: 0.28,
      shade: 0.68,
    },
    animation: {
      profile: bundles.length > 0 ? (bundles[0]!.kind === 'twinTails' ? 'twins' : 'ponytail') : (relLength > 2.2 ? 'long' : relLength > 1.35 ? 'medium' : 'short'),
    },
  });

  // Compute normalized objective energy terms (lower is better; explicit uncertainty when views missing)
  const viewCoverage = Math.min(1, observations.length / 6);
  const silhouette = 1 - Math.min(1, avgConf * 0.72 + viewCoverage * 0.2);
  const landmarks = tieObs ? 1 - Math.min(1, tieObs.confidence * 0.85) : 0.35;
  const direction = 1 - Math.min(1, avgConf * 0.8);
  const volume = 1 - Math.min(1, viewCoverage * 0.65 + avgConf * 0.25);
  const curvature = 0.28 * (1 - avgConf * 0.5);
  const collision = 0.04;
  const regularization = 0.08;
  const total =
    DEFAULT_WEIGHTS.silhouette * silhouette +
    DEFAULT_WEIGHTS.landmarks * landmarks +
    DEFAULT_WEIGHTS.direction * direction +
    DEFAULT_WEIGHTS.volume * volume +
    DEFAULT_WEIGHTS.curvature * curvature +
    DEFAULT_WEIGHTS.collision * collision +
    DEFAULT_WEIGHTS.regularization * regularization;

  // Separate confidence dimensions honestly — recognizing 6 views never implies 95% 3D resemblance.
  const extractionConfidence = Math.min(0.85, viewCoverage * 0.78);
  const segmentationConfidence = Math.min(0.82, avgConf * 0.85);
  const structuralConfidence = Math.min(0.72, 0.38 + viewCoverage * 0.24 + (tieObs ? 0.1 : 0));
  const conservativeConfidence = Math.min(extractionConfidence, segmentationConfidence, structuralConfidence);

  const draft = conservativeConfidence < 0.55 || observations.length < 3;
  if (draft) {
    warnings.push('Confidence or view coverage is insufficient for automatic approval; returned as editable draft.');
  }

  return {
    blueprint,
    confidence: conservativeConfidence,
    extractionConfidence,
    segmentationConfidence,
    structuralConfidence,
    resemblance: null,
    draft,
    warnings,
    energy: { silhouette, landmarks, direction, volume, curvature, collision, regularization, total },
  };
}
