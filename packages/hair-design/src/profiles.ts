/**
 * Reusable construction profiles derived from Morphora's approved authored hair assets.
 *
 * Measured baseline assets (zero Alex V1 usage):
 *   - AlexBody_Hair (male_base_v2.glb):     2,892 verts, 5,176 tris, 88 locks, medLen 0.139m, W/D 1.34
 *   - alex_swept.glb:                       2,892 verts, 5,176 tris, 88 locks, medLen 0.146m, W/D 1.47
 *   - anya_low_twins.glb:                   5,888 verts, 11,600 tris, 34 locks, medLen 0.232m, W/D 1.45
 *   - alex_eclipse_hair_v2.glb:             5,000 verts, 9,798 tris, 41 locks, medLen 0.119m, W/D 1.30
 *   - hair_gaara_v1.glb:                    6,080 verts, 11,930 tris, 48 locks, medLen 0.142m, W/D 1.27
 *   - hair_iris_v1.glb:                    32,990 verts, 65,568 tris, 103 locks, medLen 0.180m, W/D 1.64
 */
export interface InheritedHairProfile {
  id: 'rigidShort' | 'short' | 'medium' | 'long' | 'ponytail' | 'twins';
  /** Measured width-to-depth ratio of sculpted locks (controls cross-sectional fullness). */
  widthDepthRatio: number;
  /** Depth multiplier derived as 1 / widthDepthRatio (capped safely for clean ribbon edges). */
  depthFactor: number;
  /** Default bending stiffness [0..1] for elastic-rod rest curve relaxation. */
  stiffness: number;
  /** Default gravity weight [0..1] for static resting shape (never double-applied in HairAnimation). */
  gravity: number;
  /** Fraction of lock near the root that receives outward lift for natural volume. */
  rootElevation: number;
  /** Fraction of lock kept close to scalp before falling free. */
  hug: number;
  /** Reference source asset name for traceability. */
  sourceAsset: string;
}

export const INHERITED_HAIR_PROFILES: Record<InheritedHairProfile['id'], InheritedHairProfile> = {
  rigidShort: {
    id: 'rigidShort',
    widthDepthRatio: 1.27,
    depthFactor: 0.56,
    stiffness: 0.88,
    gravity: 0.18,
    rootElevation: 0.28,
    hug: 0.22,
    sourceAsset: 'submissions/alex-v2/hair_gaara_v1.glb',
  },
  short: {
    id: 'short',
    widthDepthRatio: 1.34,
    depthFactor: 0.5,
    stiffness: 0.56,
    gravity: 0.45,
    rootElevation: 0.18,
    hug: 0.42,
    sourceAsset: 'assets/hair/alex_swept.glb (AlexBody_Hair)',
  },
  medium: {
    id: 'medium',
    widthDepthRatio: 1.44,
    depthFactor: 0.46,
    stiffness: 0.38,
    gravity: 0.68,
    rootElevation: 0.12,
    hug: 0.48,
    sourceAsset: 'interpolated(AlexBody_Hair, hair_iris_v1.glb)',
  },
  long: {
    id: 'long',
    widthDepthRatio: 1.64,
    depthFactor: 0.42,
    stiffness: 0.22,
    gravity: 0.85,
    rootElevation: 0.08,
    hug: 0.52,
    sourceAsset: 'submissions/anya-v2/hair_iris_v1.glb',
  },
  ponytail: {
    id: 'ponytail',
    widthDepthRatio: 1.45,
    depthFactor: 0.46,
    stiffness: 0.28,
    gravity: 0.72,
    rootElevation: 0.14,
    hug: 0.58,
    sourceAsset: 'assets/hair/anya_low_twins.glb',
  },
  twins: {
    id: 'twins',
    widthDepthRatio: 1.45,
    depthFactor: 0.46,
    stiffness: 0.28,
    gravity: 0.72,
    rootElevation: 0.14,
    hug: 0.58,
    sourceAsset: 'assets/hair/anya_low_twins.glb',
  },
};

/** Selects the closest inherited construction profile from observed geometry without replacing the reference. */
export function selectInheritedProfile(opts: {
  relativeLength: number;
  hasTie: boolean;
  isTwin: boolean;
  rigid?: boolean;
}): InheritedHairProfile {
  if (opts.hasTie) return opts.isTwin ? INHERITED_HAIR_PROFILES.twins : INHERITED_HAIR_PROFILES.ponytail;
  if (opts.rigid && opts.relativeLength < 1.25) return INHERITED_HAIR_PROFILES.rigidShort;
  if (opts.relativeLength < 1.35) return INHERITED_HAIR_PROFILES.short;
  if (opts.relativeLength < 2.15) return INHERITED_HAIR_PROFILES.medium;
  return INHERITED_HAIR_PROFILES.long;
}
