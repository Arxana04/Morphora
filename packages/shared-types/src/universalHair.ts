import { z } from 'zod';
import { hairDesignSchema, type HairDesign } from './hair.ts';

const hexColorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
export const vec3TupleSchema = z.tuple([
  z.number().finite().min(-1.5).max(1.5),
  z.number().finite().min(-1.5).max(1.5),
  z.number().finite().min(-1.5).max(1.5),
]);
export type Vec3Tuple = z.infer<typeof vec3TupleSchema>;

export const uvTupleSchema = z.tuple([
  z.number().finite().min(-180).max(180),
  z.number().finite().min(-90).max(90),
]);

/** Persistent surface attachment using triangle ID and barycentric coordinates when available. */
export const surfaceAttachmentSchema = z.object({
  triangleIndex: z.number().int().min(0).optional(),
  barycentric: z.tuple([z.number().finite().min(0).max(1), z.number().finite().min(0).max(1), z.number().finite().min(0).max(1)]).optional(),
  /** Fallback spherical coordinate in head bind frame: azimuth (-180..180 deg, 0=front, +X=left), elevation (-90..90 deg). */
  azDeg: z.number().finite().min(-180).max(180),
  elDeg: z.number().finite().min(-90).max(90),
  /** Clearance offset along local scalp normal (metres). */
  clearance: z.number().finite().min(-0.02).max(0.08).default(0),
});
export type SurfaceAttachment = z.infer<typeof surfaceAttachmentSchema>;

export const exclusionZoneSchema = z.object({
  id: z.string().min(1).max(40),
  kind: z.enum(['eye', 'ear', 'face', 'custom']),
  centerAzDeg: z.number().finite().min(-180).max(180),
  centerElDeg: z.number().finite().min(-90).max(90),
  radiusAzDeg: z.number().finite().min(1).max(90),
  radiusElDeg: z.number().finite().min(1).max(90),
  strength: z.number().finite().min(0).max(1).default(1),
});
export type ExclusionZone = z.infer<typeof exclusionZoneSchema>;

export const scalpDefinitionSchema = z.object({
  canonicalFrame: z.literal('head_bind_m').default('head_bind_m'),
  defaultClearance: z.number().finite().min(-0.01).max(0.05).default(0.002),
  exclusions: z.array(exclusionZoneSchema).default([
    { id: 'face_front', kind: 'face', centerAzDeg: 0, centerElDeg: -10, radiusAzDeg: 42, radiusElDeg: 32, strength: 1 },
    { id: 'ear_left', kind: 'ear', centerAzDeg: 92, centerElDeg: -6, radiusAzDeg: 14, radiusElDeg: 14, strength: 0.9 },
    { id: 'ear_right', kind: 'ear', centerAzDeg: -92, centerElDeg: -6, radiusAzDeg: 14, radiusElDeg: 14, strength: 0.9 },
  ]),
});
export type ScalpDefinition = z.infer<typeof scalpDefinitionSchema>;

export const hairlineKinds = [
  'angular', 'mShaped', 'straight', 'rounded', 'widowsPeak', 'receding', 'irregular', 'undercut', 'asymmetric', 'custom',
] as const;
export const hairlineStopSchema = z.tuple([
  z.number().finite().min(0).max(180),
  z.number().finite().min(-75).max(80),
]);
export const hairlineDefinitionSchema = z.object({
  sharpness:z.number().min(0).max(1).optional(),
  irregularity:z.number().min(0).max(4).optional(),
  kind: z.enum(hairlineKinds).default('rounded'),
  /** Symmetric stops [absAzDeg, elDeg] ordered from 0 (front) to 180 (nape). */
  stops: z.array(hairlineStopSchema).min(2).max(24).optional(),
  /** Optional signed asymmetric offsets [signedAzDeg, deltaElDeg]. */
  asymmetry: z.array(z.tuple([z.number().finite().min(-180).max(180), z.number().finite().min(-40).max(40)])).max(16).optional(),
  /** Offset in degrees applied globally to hairline elevation. */
  elevationOffsetDeg: z.number().finite().min(-25).max(25).default(0),
});
export type HairlineDefinition = z.infer<typeof hairlineDefinitionSchema>;

export const partingKinds = [
  'none', 'center', 'left', 'right', 'diagonal', 'sweptBack', 'whorl', 'custom',
] as const;
export const partingDefinitionSchema = z.object({
  id: z.string().min(1).max(40),
  kind: z.enum(partingKinds),
  /** Ordered curve points [azDeg, elDeg] on the scalp surface. */
  curve: z.array(uvTupleSchema).min(1).max(16),
  /** Strength of flow divergence away from the parting (0..1). */
  strength: z.number().finite().min(0).max(1).default(0.7),
  /** Angular falloff radius in degrees. */
  falloffDeg: z.number().finite().min(5).max(90).default(30),
  /** For whorls: spin direction (-1..1). */
  swirl: z.number().finite().min(-1).max(1).default(0),
});
export type PartingDefinition = z.infer<typeof partingDefinitionSchema>;

export const defaultHairRegionIds = [
  'crown', 'frontFringe', 'leftTemple', 'rightTemple',
  'leftSide', 'rightSide', 'upperRear', 'lowerRear', 'nape',
] as const;

export const hairRegionSchema = z.object({
  id: z.string().min(1).max(40),
  label: z.string().min(1).max(60).optional(),
  /** Bounds on scalp surface [min, max] in degrees. Azimuth wraps around ±180. */
  azCenterDeg: z.number().finite().min(-180).max(180),
  azHalfSpanDeg: z.number().finite().min(5).max(180),
  elMinDeg: z.number().finite().min(-80).max(90),
  elMaxDeg: z.number().finite().min(-80).max(90),
  /** Desired 3D growth direction (projected onto local scalp tangent plane). */
  direction: vec3TupleSchema.default([0, -1, 0]),
  length: z.number().finite().min(0.005).max(1.2).default(0.09),
  width: z.number().finite().min(0.002).max(0.08).default(0.016),
  thickness: z.number().finite().min(0.0005).max(0.04).default(0.005),
  curvature: z.number().finite().min(-2).max(2).default(0.2),
  density: z.number().finite().min(0.1).max(3).default(1),
  layerDepth: z.number().finite().min(0).max(1).default(0.5),
  hug: z.number().finite().min(0).max(1).default(0.45),
  lift: z.number().finite().min(0).max(2).default(0.15),
  gravity: z.number().finite().min(0).max(2).default(0.6),
  bundleId: z.string().min(1).max(40).optional(),
});
export type HairRegion = z.infer<typeof hairRegionSchema>;

export const hairMassSchema = z.object({
  id: z.string().min(1).max(40),
  regionId: z.string().min(1).max(40).optional(),
  /** Centerline control points in metres (head bind frame). */
  centerline: z.array(vec3TupleSchema).min(2).max(12),
  /** Cross-sectional half-width and half-depth along the mass envelope (metres). */
  halfWidth: z.number().finite().min(0.005).max(0.35),
  halfDepth: z.number().finite().min(0.005).max(0.35),
  /** Whether to emit a continuous blended under-shell mesh for this mass. */
  renderShell: z.boolean().default(false),
  shellOffset: z.number().finite().min(-0.01).max(0.04).default(0.004),
  layerDepth: z.number().finite().min(0).max(1).default(0.2),
  /** Allowed protrusion distance for locks assigned to this mass (metres). */
  envelopeMargin: z.number().finite().min(0).max(0.08).default(0.018),
  colorRole: z.enum(['base', 'tip', 'accent', 'undercut']).default('base'),
});
export type HairMass = z.infer<typeof hairMassSchema>;

export const profileKnotSchema = z.object({
  t: z.number().finite().min(0).max(1),
  /** Half-width in metres. */
  w: z.number().finite().min(0.0001).max(0.09),
  /** Half-thickness (depth) in metres. */
  d: z.number().finite().min(0.0001).max(0.06),
  /** Twist angle around tangent (radians). */
  r: z.number().finite().min(-Math.PI * 4).max(Math.PI * 4).default(0),
  /** Crescent curvature offset (metres). Positive wraps inward toward scalp. */
  c: z.number().finite().min(-0.05).max(0.05).default(0),
});
export type ProfileKnot = z.infer<typeof profileKnotSchema>;

export const lockCrossSectionSchema = z.object({
  knots: z.array(profileKnotSchema).min(2).max(16),
  /** Radial sides around the closed cross-section (6..16, default 8). */
  sides: z.number().int().min(6).max(16).default(8),
  /** Sharpness of the side ridges (0 = rounded ellipse, 1 = crisp anime ribbon edge). */
  edgeSharpness: z.number().finite().min(0).max(1).default(0.25),
  /** Asymmetric left/right edge fullness (-0.45..0.45) for organic sculpted leaf-like bangs. */
  asymmetry: z.number().finite().min(-0.45).max(0.45).optional(),
});
export type LockCrossSection = z.infer<typeof lockCrossSectionSchema>;

export const curlParamsSchema = z.object({
  amplitude: z.number().finite().min(0).max(0.05).default(0),
  pitch: z.number().finite().min(0.02).max(0.35).default(0.12),
  start: z.number().finite().min(0).max(0.95).default(0.25),
  phase: z.number().finite().min(-Math.PI * 4).max(Math.PI * 4).default(0),
  /** Aspect ratio of V vs U amplitude (0 = flat wave, 1 = spiral curl). */
  roundness: z.number().finite().min(0).max(1).default(0.72),
});
export type CurlParams = z.infer<typeof curlParamsSchema>;

export const tipStyles = ['tapered', 'rounded', 'blunt', 'hooked', 'split'] as const;
export type TipStyle = (typeof tipStyles)[number];

export const lockTiers = ['primary', 'secondary', 'decorative'] as const;
export type LockTier = (typeof lockTiers)[number];

export const hairLockDefinitionSchema = z.object({
  id: z.string().min(1).max(60),
  parentId: z.string().min(1).max(60).optional(),
  regionId: z.string().min(1).max(40).optional(),
  massId: z.string().min(1).max(40).optional(),
  bundleId: z.string().min(1).max(40).optional(),
  tier: z.enum(lockTiers).default('primary'),
  curveType: z.enum(['bezier', 'catmullRom']).default('catmullRom'),
  /** Optional persistent scalp root attachment; overrides first control point onto scalp when set. */
  root: surfaceAttachmentSchema.optional(),
  /** Centerline control points in metres in head bind frame. */
  controlPoints: z.array(vec3TupleSchema).min(2).max(24),
  crossSection: lockCrossSectionSchema,
  tipStyle: z.enum(tipStyles).default('tapered'),
  curl: curlParamsSchema.optional(),
  /** Fraction of arc length anchored (0..1) for animation flex weights. */
  anchor: z.number().finite().min(0).max(1).default(0.15),
  colorRole: z.enum(['base', 'tip', 'accent', 'undercut']).default('base'),
  /** Custom hex override for intentional accent locks. */
  colorOverride: hexColorSchema.optional(),
  shadeWeight: z.number().finite().min(0).max(1).default(0.5),
  layerDepth: z.number().finite().min(0).max(1).default(0.5),
  mirror: z.boolean().default(false),
  /** Optional manual segment override; otherwise adaptive sampling is used. */
  segments: z.number().int().min(4).max(48).optional(),
});
export type HairLockDefinition = z.infer<typeof hairLockDefinitionSchema>;

export const bundleKinds = [
  'ponytail', 'twinTails', 'lowTie', 'highTie', 'sidePonytail', 'bun', 'braid', 'custom',
] as const;
export type BundleKind = (typeof bundleKinds)[number];

export const hairBundleSchema = z.object({
  id: z.string().min(1).max(40),
  kind: z.enum(bundleKinds),
  /** Attachment point on scalp surface. */
  attachment: surfaceAttachmentSchema,
  /** Primary outgoing axis at the tie (unit-ish vector). */
  axis: vec3TupleSchema,
  tieRadius: z.number().finite().min(0.005).max(0.06).default(0.017),
  /** Whether to emit a visible hair tie ring/band mesh. */
  showTieBand: z.boolean().default(true),
  tieColor: hexColorSchema.optional(),
  /** Shared bundle centerline control points in metres (head bind frame). */
  centerline: z.array(vec3TupleSchema).min(2).max(16),
  /** Envelope radii [t, halfWidth, halfDepth] along the bundle. */
  envelope: z.array(z.tuple([
    z.number().finite().min(0).max(1),
    z.number().finite().min(0.001).max(0.2),
    z.number().finite().min(0.001).max(0.2),
  ])).min(2).max(12),
  compression: z.number().finite().min(0).max(1).default(0.65),
  expansion: z.number().finite().min(0).max(2).default(1.2),
  twist: z.number().finite().min(-Math.PI * 2).max(Math.PI * 2).default(0),
  tipSeparation: z.number().finite().min(0).max(1).default(0.35),
  tipFlick: z.number().finite().min(-1).max(1).default(0.15),
  gravity: z.number().finite().min(0).max(2).default(0.5),
  /** Number of primary/outer generated locks inside this bundle. */
  primaryLockCount: z.number().int().min(0).max(48).default(10),
  outerLockCount: z.number().int().min(0).max(48).default(8),
  lockWidthScale: z.number().finite().min(0.2).max(3).default(1),
  lockThicknessScale: z.number().finite().min(0.2).max(3).default(1),
  /** For braids: strand count and crossing pitch (metres). */
  braidStrands: z.number().int().min(2).max(5).default(3),
  braidPitch: z.number().finite().min(0.02).max(0.2).default(0.055),
  /** For buns: wrap turns around the core volume. */
  bunTurns: z.number().finite().min(0.5).max(4).default(1.75),
  curl: curlParamsSchema.optional(),
  tipStyle: z.enum(tipStyles).default('tapered'),
  mirror: z.boolean().default(false),
});
export type HairBundle = z.infer<typeof hairBundleSchema>;

export const hairMaterialDefinitionSchema = z.object({
  baseColor: hexColorSchema.default('#2B2438'),
  rootColor: hexColorSchema.optional(),
  tipColor: hexColorSchema.default('#5B4B8A'),
  accentColor: hexColorSchema.default('#8A63D2'),
  undercutColor: hexColorSchema.optional(),
  highlightColor: hexColorSchema.optional(),
  tipBlend: z.number().finite().min(0).max(1).default(0.35),
  shade: z.number().finite().min(0).max(1).default(0.6),
  highlightIntensity: z.number().finite().min(0).max(1).default(0.35),
  highlightWidth: z.number().finite().min(0.05).max(1).default(0.25),
  highlightDirection: z.number().finite().min(-1).max(1).default(0),
  outlineThickness: z.number().finite().min(0).max(3).default(1),
  outlineColor: hexColorSchema.optional(),
});
export type HairMaterialDefinition = z.infer<typeof hairMaterialDefinitionSchema>;

export const hairAnimationDefinitionSchema = z.object({
  profile: z.enum(['rigidShort', 'short', 'medium', 'long', 'ponytail', 'twins', 'braid', 'bun', 'decorative']).default('short'),
  stiffness: z.number().finite().min(0.25).max(4).default(1),
  damping: z.number().finite().min(0.25).max(4).default(1),
  gravity: z.number().finite().min(0).max(2).default(1),
  wind: z.number().finite().min(0).max(2).default(1),
  inertia: z.number().finite().min(0).max(2).default(1),
  bundleCohesion: z.number().finite().min(0).max(1).default(0.75),
});
export type HairAnimationDefinition = z.infer<typeof hairAnimationDefinitionSchema>;

export const hairFittingDefinitionSchema = z.object({
  adaptToHead: z.boolean().default(true),
  scalpClearance: z.number().finite().min(0).max(0.03).default(0.002),
  faceClearance: z.number().finite().min(0).max(0.03).default(0.004),
  torsoClearance: z.number().finite().min(0).max(0.05).default(0.01),
  preserveBangsCoverage: z.boolean().default(true),
});
export type HairFittingDefinition = z.infer<typeof hairFittingDefinitionSchema>;

// Persist the declarative plan alongside its authoritative editable geometry.
// Storing a second copy of the blueprint would make edits ambiguous on reload.
export const constructionSchema = z.object({
  schemaVersion:z.literal(1),
  family:z.enum(['shortLayered','shortSpiky','longStraight','layeredLong','wolfcut','windswept','wavyCurly','halfTied','fullPonytail','twinTails','braid','bun','asymmetric','custom']),
  canonicalSources:z.object({structure:z.string(),artistic:z.string()}),
  identity:z.object({
    crownOrigin:z.object({azDeg:z.number().finite(),elDeg:z.number().min(20).max(90)}),
    partingOffset:z.number().finite(),density:z.enum(['low','moderate','high']),relativeLength:z.number().finite(),silhouette:z.string(),
  }),
  recipes:z.array(z.object({region:z.string(),source:z.string(),revision:z.string(),sha256:z.string().length(64)})).max(64),
  evidence:z.object({
    sourceViews:z.array(z.string()),observedFeatures:z.array(z.string()),inferredFeatures:z.array(z.string()),
    confidence:z.number().min(0).max(1),ambiguities:z.array(z.string()),
  }),
  observations:z.array(z.object({
    view:z.enum(['front','back','left','right','left45','right45']),
    ambiguousTie:z.boolean().optional(),tieLocation:z.object({count:z.union([z.literal(1),z.literal(2)]).optional(),azDeg:z.number(),elDeg:z.number(),compact:z.boolean()}).optional(),
    crownOrigin:z.object({azDeg:z.number(),elDeg:z.number()}).optional(),
    onHead:z.boolean().optional(),
    shape:z.object({
      crown:z.number(),reach:z.number(),jagged:z.number(),area:z.number(),overSkin:z.number(),
      skinBoundary:z.array(z.number().nullable()).length(33).optional(),
      fringe:z.array(z.number().nullable()).max(64),drop:z.tuple([z.number(),z.number()]),
      tails:z.tuple([z.boolean(),z.boolean()]),lowTails:z.boolean(),tail:z.object({tie:z.number(),length:z.number()}).optional(),
    }).optional(),
    panel:z.object({x:z.number(),y:z.number(),width:z.number(),height:z.number()}).optional(),
    cropped:z.boolean().optional(),recognized:hairDesignSchema.optional(),
    goggles:z.object({x:z.number().min(-1).max(1),y:z.number().min(-2).max(0),roll:z.number().finite()}).optional(),
    confidence:z.number().min(0).max(1),source:z.string().optional(),
    outline:z.array(z.tuple([z.number().finite(),z.number().finite()])).max(128),
    measurements:z.record(z.string(),z.number().finite()),
    mask:z.string().regex(/^[a-f0-9]{2304}$/).optional(),
  })).max(6),
  operations:z.array(z.object({
    op:z.enum(['defineHairline','establishScalpCoverage','placeRegion','constructBundle','applyColorGradient','validateCoverage']),
    regionId:z.string().optional(),
    params:z.record(z.string(),z.union([z.string(),z.boolean(),z.number().finite(),z.array(z.number().finite())])),
  })).min(1).max(128),
});

export const universalHairDesignSchema = z.object({
  referenceLine:hairlineDefinitionSchema.optional(),
  cropFit:z.object({sourceCount:z.number().int().min(0).max(512).optional(),lift:z.number().min(.005).max(.05),width:z.number().min(.5).max(1.5)}).optional(),
  construction:constructionSchema.optional(),
  transfer:z.object({
    source:hairDesignSchema,
    rest:z.array(z.object({points:z.array(vec3TupleSchema).min(2).max(8),width:z.number().positive(),anchor:z.number().min(0).max(1).optional()})).max(512),
  }).optional(),
  comparison:z.object({
    selected:z.string(),space:z.enum(['bind projection','mounted projection','studio']),
    candidates:z.array(z.object({name:z.string(),error:z.number(),views:z.record(z.string(),z.number()),boundary:z.record(z.string(),z.number()).optional(),reason:z.string().optional()})).max(64),
  }).optional(),
  version: z.literal(2),
  id: z.string().min(1).max(80),
  label: z.string().min(1).max(80).optional(),
  canonicalFrame: z.literal('head_bind_m').default('head_bind_m'),
  seed: z.number().int().min(0).max(999999).default(7),
  /** Whether to generate an under-cap shell so partings never expose bare scalp. */
  renderScalpCap: z.boolean().default(true),
  scalpCapOffset: z.number().finite().min(-0.005).max(0.03).default(0.004),
  /** Whether to generate a smooth mass body shell covering the cranium down to hairline. */
  reconstruction: z.object({
    solver:z.literal(3), views:z.array(z.string()).max(6), resolution:z.number().int().min(16).max(128),
    source:z.array(z.string()).max(6), verified:z.literal(false),
    scores:z.array(z.number().min(0).max(1)).max(6).optional(),
  }).optional(),
  renderCrownTufts: z.boolean().optional(),
  renderCrownMass: z.boolean().default(true),
  crownMassThickness: z.number().finite().min(0.002).max(0.035).default(0.011),
  scalp: scalpDefinitionSchema.default({}),
  hairline: hairlineDefinitionSchema.default({}),
  partings: z.array(partingDefinitionSchema).max(8).default([]),
  regions: z.array(hairRegionSchema).max(24).default([]),
  masses: z.array(hairMassSchema).max(24).default([]),
  bundles: z.array(hairBundleSchema).max(12).default([]),
  locks: z.array(hairLockDefinitionSchema).max(512).default([]),
  material: hairMaterialDefinitionSchema.default({}),
  animation: hairAnimationDefinitionSchema.default({}),
  fitting: hairFittingDefinitionSchema.default({}),
}).refine(d=>d.transfer ? !d.bundles.length && !d.regions.length : d.locks.length<=240,'Invalid lock budget or duplicate procedural layers');
export type UniversalHairDesign = z.infer<typeof universalHairDesignSchema>;

export function validateUniversalHairDesign(raw: unknown): UniversalHairDesign {
  return universalHairDesignSchema.parse(raw);
}

/**
 * Non-destructively migrates a V1 HairDesign configuration to a V2 UniversalHairDesign blueprint.
 * Existing V1 designs continue to render identically through buildHair().
 */
export function migrateHairDesignToUniversal(v1: HairDesign, id = `migrated_${v1.style}`): UniversalHairDesign {
  const cm = 0.01;
  const frontL = v1.frontLength * cm;
  const sideL = v1.sideLength * cm;
  const backL = v1.backLength * cm;
  const halfW = 0.015 * v1.lockWidth;
  const halfD = Math.min(halfW * 0.36, 0.0055);
  const tied = v1.style === 'ponytail' || v1.style === 'twinTails';

  const makeKnots = (wScale = 1, dScale = 1) => [
    { t: 0, w: halfW * wScale * 0.65, d: halfD * dScale * 0.7, r: 0, c: halfW * wScale * 0.16 },
    { t: 0.35, w: halfW * wScale, d: halfD * dScale, r: 0, c: halfW * wScale * 0.22 },
    { t: 0.75, w: halfW * wScale * 0.62, d: halfD * dScale * 0.75, r: 0, c: halfW * wScale * 0.12 },
    { t: 1, w: 0.0005, d: 0.0004, r: 0, c: 0 },
  ];

  const bundles: HairBundle[] = [];
  if (v1.style === 'ponytail') {
    const tieEl = -22 + 84 * v1.tieHeight;
    bundles.push({
      id: 'main_ponytail',
      kind: 'ponytail',
      attachment: { azDeg: 180, elDeg: tieEl, clearance: 0.012 + 0.01 * v1.volume },
      axis: [0, 0.15, -1],
      tieRadius: 0.017,
      showTieBand: true,
      centerline: [[0, 0.13, -0.1], [0, 0.1, -0.17], [0, 0.1 - backL * 0.5, -0.18], [0, 0.1 - backL, -0.14]],
      envelope: [[0, 0.015, 0.015], [0.25, 0.032, 0.028], [0.7, 0.028, 0.024], [1, 0.008, 0.008]],
      compression: 0.7,
      expansion: 1.25,
      twist: 0,
      tipSeparation: 0.35,
      tipFlick: 0.15 + v1.spike * 0.3,
      gravity: 0.65,
      primaryLockCount: Math.max(6, Math.round(10 * v1.density)),
      outerLockCount: Math.max(4, Math.round(8 * v1.density)),
      lockWidthScale: v1.lockWidth,
      lockThicknessScale: 1,
      braidStrands: 3,
      braidPitch: 0.055,
      bunTurns: 1.75,
      tipStyle: 'tapered',
      mirror: false,
    });
  } else if (v1.style === 'twinTails') {
    const tieEl = -20 + 72 * v1.tieHeight;
    bundles.push({
      id: 'twin_tail',
      kind: 'twinTails',
      attachment: { azDeg: 128, elDeg: tieEl, clearance: 0.012 + 0.01 * v1.volume },
      axis: [0.65, 0.15, -0.65],
      tieRadius: 0.016,
      showTieBand: true,
      centerline: [[0.09, 0.11, -0.07], [0.15, 0.09, -0.09], [0.17, 0.09 - backL * 0.5, -0.08], [0.14, 0.09 - backL, -0.05]],
      envelope: [[0, 0.014, 0.014], [0.3, 0.03, 0.025], [0.75, 0.025, 0.022], [1, 0.007, 0.007]],
      compression: 0.7,
      expansion: 1.2,
      twist: 0,
      tipSeparation: 0.35,
      tipFlick: 0.12 + v1.spike * 0.25,
      gravity: 0.6,
      primaryLockCount: Math.max(6, Math.round(8 * v1.density)),
      outerLockCount: Math.max(4, Math.round(6 * v1.density)),
      lockWidthScale: v1.lockWidth,
      lockThicknessScale: 1,
      braidStrands: 3,
      braidPitch: 0.055,
      bunTurns: 1.75,
      tipStyle: 'tapered',
      mirror: true,
    });
  }

  return universalHairDesignSchema.parse({
    version: 2,
    id,
    label: id,
    canonicalFrame: 'head_bind_m',
    seed: v1.seed,
    renderScalpCap: true,
    renderCrownMass: v1.style === 'tousled' || tied,
    crownMassThickness: 0.007 + 0.012 * v1.volume,
    hairline: { kind: v1.undercutColor ? 'undercut' : 'rounded', elevationOffsetDeg: 0 },
    partings: [{
      id: 'main_part',
      kind: v1.part === 0 ? 'center' : v1.part > 0 ? 'left' : 'right',
      curve: [[v1.part * 35, 72], [v1.part * 20, 42]],
      strength: 0.65,
      falloffDeg: 32,
      swirl: 0,
    }],
    regions: [
      { id: 'frontFringe', azCenterDeg: 0, azHalfSpanDeg: 52, elMinDeg: 25, elMaxDeg: 75, direction: [0, -0.9, 0.4], length: frontL, width: halfW, thickness: halfD, density: v1.density, hug: 0.4, lift: 0.1 + v1.volume * 0.15, gravity: 0.6 },
      { id: 'leftSide', azCenterDeg: 75, azHalfSpanDeg: 35, elMinDeg: -10, elMaxDeg: 65, direction: [0.15, -0.95, 0.15], length: sideL, width: halfW, thickness: halfD, density: v1.density, hug: 0.45, lift: 0.1 + v1.spike * 0.5, gravity: 0.7 },
      { id: 'rightSide', azCenterDeg: -75, azHalfSpanDeg: 35, elMinDeg: -10, elMaxDeg: 65, direction: [-0.15, -0.95, 0.15], length: sideL, width: halfW, thickness: halfD, density: v1.density, hug: 0.45, lift: 0.1 + v1.spike * 0.5, gravity: 0.7 },
      { id: 'upperRear', azCenterDeg: 180, azHalfSpanDeg: 75, elMinDeg: 10, elMaxDeg: 75, direction: [0, -0.8, -0.45], length: backL, width: halfW, thickness: halfD, density: v1.density, hug: 0.45, lift: 0.1 + v1.spike * 0.5, gravity: 0.75 },
      { id: 'nape', azCenterDeg: 180, azHalfSpanDeg: 65, elMinDeg: -48, elMaxDeg: 15, direction: [0, -0.98, -0.1], length: Math.min(backL, 0.12), width: halfW * 0.85, thickness: halfD * 0.85, density: v1.density, hug: 0.65, lift: 0.05, gravity: 0.85 },
    ],
    masses: [],
    bundles,
    locks: v1.locks.map((l, i) => ({
      id: l.name ? `${l.name}_${i}` : `migrated_lock_${i}`,
      tier: 'primary' as const,
      curveType: 'catmullRom' as const,
      controlPoints: l.points.map(([x, y, z]) => [x * cm, y * cm, z * cm] as Vec3Tuple),
      crossSection: { knots: makeKnots((l.width * cm * 0.5) / halfW, 1), sides: 8, edgeSharpness: 0.25 },
      tipStyle: 'tapered' as const,
      anchor: 0.15,
      colorRole: l.accent ? 'accent' as const : 'base' as const,
      mirror: !!l.mirror,
    })),
    material: {
      baseColor: v1.baseColor,
      tipColor: v1.tipColor,
      accentColor: v1.accentColor,
      ...(v1.undercutColor && { undercutColor: v1.undercutColor }),
      tipBlend: v1.tipBlend,
      shade: v1.shade ?? 0.6,
    },
    animation: {
      profile: v1.style === 'twinTails' ? 'twins' : tied ? 'ponytail' : v1.backLength > 28 ? 'long' : v1.backLength > 14 ? 'medium' : 'short',
    },
  });
}
