import { authoredHairEditSchema, hairDesignSchema } from './hair.ts';
import { universalHairDesignSchema } from './universalHair.ts';
import { faceDesignSchema } from './face.ts';
import { outfitDesignSchema } from './outfit.ts';
import { isAdultTemplate } from './bodies.ts';
import { poseClipSchema, poseSchema } from './pose.ts';
import { z } from 'zod';
export const headCuts = [
  'original',
  'oval',
  'round',
  'square',
  'heart',
  'diamond',
  'oblong',
  'softAngular',
  'sharpAngular',
  'vShaped',
  'broad',
] as const;
export const facialGroups = {
  'Skull & Forehead': [
    'width',
    'height',
    'depth',
    'foreheadHeight',
    'foreheadCurve',
    'templeWidth',
    'skullCurve',
  ],
  'Jaw & Chin': [
    'jawWidth',
    'jawAngle',
    'jawCurve',
    'jawDepth',
    'chinWidth',
    'chinHeight',
    'chinProjection',
    'chinRoundness',
    'chinSharpness',
  ],
  Cheeks: ['cheekHeight', 'cheekVolume'],
  Eyes: ['eyeSpacing', 'eyeSize', 'eyeTilt', 'eyeDepth'],
  Eyelids: ['lidHeight'],
  Eyebrows: ['browHeight'],
  Nose: ['noseWidth', 'noseHeight', 'noseDepth'],
  'Mouth & Lips': ['mouthWidth', 'lipFullness'],
  Ears: ['earSize'],
} as const;
export const headSchema = z.object({
  assetId: z.enum(headCuts),
  assetVersion: z.literal('1.0.0'),
  sculpt: z
    .record(
      z.string().refine((k) =>
        Object.values(facialGroups)
          .flat()
          .some((v) => v === k),
      ),
      z.number().finite().min(-1).max(1),
    )
    .default({}),
});
export type HeadSelection = z.infer<typeof headSchema>;


export const SCHEMA_VERSION = 1 as const;
export const ASSET_LIBRARY_VERSION = '1.0.0' as const;
export const RIG_VERSION = 'humanoid_v1' as const;

export const SECURITY_LIMITS = {
  maxJsonBytes: 1024 * 1024, // 1 MB
  maxGlbBytes: 50 * 1024 * 1024, // 50 MB
  maxTriangles: 250_000,
  maxTextureDimension: 4096,
  maxCharacterNameLength: 64,
  minHeightMeters: 1.3,
  maxHeightMeters: 2.2,
  minMorphValue: 0,
  maxMorphValue: 1,
  minProportionMultiplier: 0.75,
  maxProportionMultiplier: 1.3,
  maxHeadSizeMultiplier: 2,
} as const;

export const GenderSchema = z.enum(['male', 'female']);
export type Gender = z.infer<typeof GenderSchema>;

export const AssetCategorySchema = z.enum([
  'body',
  'face',
  'hair',
  'eyes',
  'skin',
  'upperClothing',
  'lowerClothing',
  'footwear',
  'accessories',
  'weapons',
  'animations',
  'physics',
  'materials',
]);
export type AssetCategory = z.infer<typeof AssetCategorySchema>;

export const AssetSlotSchema = z.enum([
  'body',
  'face',
  'hair',
  'eyes',
  'upperClothing',
  'lowerClothing',
  'footwear',
  'accessories',
  'weapon',
]);
export type AssetSlot = z.infer<typeof AssetSlotSchema>;

export const BodyMorphKeySchema = z.enum([
  'bodyMass',
  'muscularity',
  'shoulderWidth',
  'chestWidth',
  'waistWidth',
  'hipWidth',
  'neckThickness',
  'shoulderSlope',
  'torsoDepth',
  'chestContour',
  'waistDefinition',
]);
export type BodyMorphKey = z.infer<typeof BodyMorphKeySchema>;

export const BODY_MORPH_DEFINITIONS: ReadonlyArray<{
  key: BodyMorphKey;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  description: string;
}> = [
  {
    key: 'bodyMass',
    label: 'Body Mass',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.35,
    description: 'Overall anatomical soft-tissue and frame fullness.',
  },
  {
    key: 'muscularity',
    label: 'Muscularity',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.35,
    description: 'Defined pectoral, deltoid, arm, and thigh muscle volume.',
  },
  {
    key: 'shoulderWidth',
    label: 'Shoulder Width',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.5,
    description: 'Lateral clavicle and deltoid span.',
  },
  {
    key: 'chestWidth',
    label: 'Chest Width',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.5,
    description: 'Upper ribcage breadth and depth.',
  },
  {
    key: 'waistWidth',
    label: 'Waist Width',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.45,
    description: 'Midsection taper and core breadth.',
  },
  {
    key: 'hipWidth',
    label: 'Hip Width',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.45,
    description: 'Pelvic breadth and upper-thigh contour.',
  },
  {
    key: 'neckThickness',
    label: 'Neck Thickness',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.4,
    description: 'Radial sternocleidomastoid and trapezius volume (requires asset morph target).',
  },
];

// Preserve saved morph keys while giving Anya her own targets and ranges.
const anyaMorph = (key: BodyMorphKey, label: string, defaultValue: number, description: string) =>
  ({ key, label, min: 0, max: 1, step: 0.01, defaultValue, description });

export const ANYA_MORPH_DEFINITIONS: typeof BODY_MORPH_DEFINITIONS = [
  anyaMorph('shoulderWidth', 'Shoulder Width', 0.36, 'Clavicle span and shoulder joint spacing.'),
  anyaMorph('shoulderSlope', 'Shoulder Slope', 0.3, 'Downward slope from neck to upper arm.'),
  anyaMorph('chestWidth', 'Ribcage Width', 0.38, 'Side-to-side breadth of the upper ribs.'),
  anyaMorph('torsoDepth', 'Torso Depth', 0.35, 'Front-to-back depth of the torso.'),
  anyaMorph('chestContour', 'Chest Contour', 0.35, 'Curvature across the front of the chest.'),
  anyaMorph('waistDefinition', 'Waist Definition', 0.35, 'Taper between the ribs and pelvis.'),
  anyaMorph('waistWidth', 'Waist Width', 0.28, 'Overall breadth of the midsection.'),
  anyaMorph('hipWidth', 'Hip Width', 0.42, 'Pelvic breadth and upper thigh transition.'),
  anyaMorph('bodyMass', 'Body Softness', 0.24, 'Soft tissue around the torso, hips and limbs.'),
  anyaMorph('muscularity', 'Muscle Definition', 0.26, 'Definition of the limbs and upper back.'),
  anyaMorph('neckThickness', 'Neck Thickness', 0.4, 'Neck circumference below the jaw.'),
];

export function bodyMorphDefinitions(assetId: string) {
  return assetId === 'body_female_anya_v2' || isAdultTemplate(assetId) ? ANYA_MORPH_DEFINITIONS : BODY_MORPH_DEFINITIONS;
}

// Presets describe the saved shape. Each revision explicitly declares which
// channels it can realize. Inactive saved values survive a V1 round trip.
export const ANYA_SHOULDER_OFFSETS = { width: 0.010, slope: -0.008 };
const legacyKeys = BODY_MORPH_DEFINITIONS.map(d => d.key).filter(key => key !== 'neckThickness');
const alexKeys = BODY_MORPH_DEFINITIONS.map(d => d.key);
const anyaKeys = ANYA_MORPH_DEFINITIONS.map(d => d.key);
const legacyClothes = {
  crew_tee: legacyKeys, academy_shirt: legacyKeys, charcoal: legacyKeys,
  gakuran: legacyKeys, hoodie: legacyKeys, trousers: legacyKeys,
};
export const BODY_REVISIONS = {
  body_male_alex: { gender: 'male', version: '1.0.0', keys: legacyKeys, slots: legacyClothes },
  body_female_anya: { gender: 'female', version: '1.0.0', keys: legacyKeys, slots: {} },
  body_male_alex_v2: {
    gender: 'male', version: '2.0.0', keys: alexKeys,
    slots: { ...legacyClothes, crew_tee: alexKeys, gakuran: alexKeys, hoodie: alexKeys, shorts: alexKeys },
  },
  body_female_anya_v2: {
    gender: 'female', version: '2.0.0', keys: anyaKeys, shoulders: ANYA_SHOULDER_OFFSETS,
    slots: {
      crew_tee: anyaKeys, hoodie: anyaKeys,
      shorts: [...legacyKeys, 'neckThickness', 'waistDefinition'],
      anya_low_twins: ['bodyMass', 'chestWidth', 'torsoDepth', 'chestContour'],
    },
  },
} as const;

export const BodyProportionKeySchema = z.enum([
  'torsoProportion',
  'armProportion',
  'legProportion',
  'neckProportion',
  'headSize',
  'handSize',
  'footSize',
]);
export type BodyProportionKey = z.infer<typeof BodyProportionKeySchema>;

export const BODY_PROPORTION_DEFINITIONS: ReadonlyArray<{
  key: BodyProportionKey;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  description: string;
}> = [
  {
    key: 'torsoProportion',
    label: 'Torso Length',
    min: 0.85,
    max: 1.15,
    step: 0.01,
    defaultValue: 1.0,
    description: 'Skeletal spine and chest segment scale.',
  },
  {
    key: 'armProportion',
    label: 'Arm Length',
    min: 0.85,
    max: 1.15,
    step: 0.01,
    defaultValue: 1.0,
    description: 'Upper and lower arm skeletal segment scale.',
  },
  {
    key: 'legProportion',
    label: 'Leg Length',
    min: 0.85,
    max: 1.15,
    step: 0.01,
    defaultValue: 1.0,
    description: 'Thigh and shin skeletal segment scale.',
  },
  {
    key: 'neckProportion',
    label: 'Neck Length',
    min: 0.85,
    max: 1.2,
    step: 0.01,
    defaultValue: 1.0,
    description: 'Cervical spine segment scale.',
  },
  {
    key: 'headSize',
    label: 'Head Size',
    min: 0.85,
    max: 2,
    step: 0.01,
    defaultValue: 1.0,
    description: 'Uniform head scale, hair included. Drawn characters often have much larger heads.',
  },
  {
    key: 'handSize',
    label: 'Hand Size',
    min: 0.8,
    max: 1.25,
    step: 0.01,
    defaultValue: 1.0,
    description: 'Uniform wrist/hand bone scale.',
  },
  {
    key: 'footSize',
    label: 'Foot Size',
    min: 0.8,
    max: 1.25,
    step: 0.01,
    defaultValue: 1.0,
    description: 'Uniform ankle/foot bone scale.',
  },
];

export const BodyPresetIdSchema = z.enum([
  'male_slim',
  'male_lean',
  'male_athletic',
  'male_muscular',
  'male_heavy',
  'female_petite',
  'female_slim',
  'female_athletic',
  'female_strong',
  'female_full_bodied',
]);
export type BodyPresetId = z.infer<typeof BodyPresetIdSchema>;

export interface BodyPresetDefinition {
  id: BodyPresetId;
  gender: Gender;
  name: string;
  description: string;
  defaultAssetId: string;
  defaultHeight: number;
  morphs: Partial<Record<BodyMorphKey, number>>;
  proportions: Record<BodyProportionKey, number>;
}

const DEFAULT_PROPORTIONS: Record<BodyProportionKey, number> = {
  torsoProportion: 1.0,
  armProportion: 1.0,
  legProportion: 1.0,
  neckProportion: 1.0,
  headSize: 1.0,
  handSize: 1.0,
  footSize: 1.0,
};

export const BODY_PRESETS: ReadonlyArray<BodyPresetDefinition> = [
  // Male presets (male_lean uses Alex's exact 1.70m base proportions with 0 morph offset)
  {
    id: 'male_slim',
    gender: 'male',
    name: 'Slim',
    description: 'Narrow frame, minimal muscular definition.',
    defaultAssetId: 'body_male_alex',
    defaultHeight: 1.67,
    morphs: {
      bodyMass: 0,
      muscularity: 0,
      shoulderWidth: 0,
      chestWidth: 0,
      waistWidth: 0,
      hipWidth: 0,
    },
    proportions: { ...DEFAULT_PROPORTIONS, torsoProportion: 0.98, armProportion: 0.98, legProportion: 0.98 },
  },
  {
    id: 'male_lean',
    gender: 'male',
    name: 'Lean',
    description: 'Base Alex proportions — balanced youthful frame (170 cm).',
    defaultAssetId: 'body_male_alex',
    defaultHeight: 1.7,
    morphs: {
      bodyMass: 0,
      muscularity: 0,
      shoulderWidth: 0,
      chestWidth: 0,
      waistWidth: 0,
      hipWidth: 0,
    },
    proportions: { ...DEFAULT_PROPORTIONS },
  },
  {
    id: 'male_athletic',
    gender: 'male',
    name: 'Athletic',
    description: 'Defined physique and moderately broad shoulders.',
    defaultAssetId: 'body_male_alex',
    defaultHeight: 1.75,
    morphs: {
      bodyMass: 0.18,
      muscularity: 0.48,
      shoulderWidth: 0.38,
      chestWidth: 0.35,
      waistWidth: 0.1,
      hipWidth: 0.15,
    },
    proportions: { ...DEFAULT_PROPORTIONS },
  },
  {
    id: 'male_muscular',
    gender: 'male',
    name: 'Muscular',
    description: 'Stronger physique and larger muscle volume.',
    defaultAssetId: 'body_male_alex',
    defaultHeight: 1.8,
    morphs: {
      bodyMass: 0.45,
      muscularity: 0.92,
      shoulderWidth: 0.78,
      chestWidth: 0.72,
      waistWidth: 0.25,
      hipWidth: 0.32,
    },
    proportions: { ...DEFAULT_PROPORTIONS, torsoProportion: 1.02 },
  },
  {
    id: 'male_heavy',
    gender: 'male',
    name: 'Heavy',
    description: 'Broader frame and greater body mass.',
    defaultAssetId: 'body_male_alex',
    defaultHeight: 1.78,
    morphs: {
      bodyMass: 0.88,
      muscularity: 0.35,
      shoulderWidth: 0.65,
      chestWidth: 0.75,
      waistWidth: 0.85,
      hipWidth: 0.75,
    },
    proportions: { ...DEFAULT_PROPORTIONS },
  },
  // Female presets
  {
    id: 'female_petite',
    gender: 'female',
    name: 'Petite',
    description: 'Compact frame and smaller overall proportions.',
    defaultAssetId: 'body_female_anya',
    defaultHeight: 1.56,
    morphs: {
      bodyMass: 0.14,
      muscularity: 0.15,
      shoulderWidth: 0.24,
      chestWidth: 0.26,
      waistWidth: 0.2,
      hipWidth: 0.28,
      shoulderSlope: 0.32,
      torsoDepth: 0.22,
      chestContour: 0.25,
      waistDefinition: 0.3,
      neckThickness: 0.4,
    },
    proportions: { ...DEFAULT_PROPORTIONS, handSize: 0.95, footSize: 0.94 },
  },
  {
    id: 'female_slim',
    gender: 'female',
    name: 'Slim',
    description: 'Lean silhouette and moderate proportions.',
    defaultAssetId: 'body_female_anya',
    defaultHeight: 1.64,
    morphs: {
      bodyMass: 0.24,
      muscularity: 0.26,
      shoulderWidth: 0.36,
      chestWidth: 0.38,
      waistWidth: 0.28,
      hipWidth: 0.42,
      shoulderSlope: 0.3,
      torsoDepth: 0.35,
      chestContour: 0.35,
      waistDefinition: 0.35,
      neckThickness: 0.4,
    },
    proportions: { ...DEFAULT_PROPORTIONS },
  },
  {
    id: 'female_athletic',
    gender: 'female',
    name: 'Athletic',
    description: 'Balanced, physically active physique.',
    defaultAssetId: 'body_female_anya',
    defaultHeight: 1.68,
    morphs: {
      bodyMass: 0.38,
      muscularity: 0.62,
      shoulderWidth: 0.56,
      chestWidth: 0.54,
      waistWidth: 0.38,
      hipWidth: 0.52,
      shoulderSlope: 0.18,
      torsoDepth: 0.45,
      chestContour: 0.35,
      waistDefinition: 0.38,
      neckThickness: 0.4,
    },
    proportions: { ...DEFAULT_PROPORTIONS },
  },
  {
    id: 'female_strong',
    gender: 'female',
    name: 'Strong',
    description: 'Developed muscularity and broader frame.',
    defaultAssetId: 'body_female_anya',
    defaultHeight: 1.72,
    morphs: {
      bodyMass: 0.55,
      muscularity: 0.88,
      shoulderWidth: 0.74,
      chestWidth: 0.68,
      waistWidth: 0.48,
      hipWidth: 0.62,
      shoulderSlope: 0.12,
      torsoDepth: 0.56,
      chestContour: 0.4,
      waistDefinition: 0.3,
      neckThickness: 0.4,
    },
    proportions: { ...DEFAULT_PROPORTIONS },
  },
  {
    id: 'female_full_bodied',
    gender: 'female',
    name: 'Full-bodied',
    description: 'Fuller natural body proportions.',
    defaultAssetId: 'body_female_anya',
    defaultHeight: 1.66,
    morphs: {
      bodyMass: 0.86,
      muscularity: 0.3,
      shoulderWidth: 0.64,
      chestWidth: 0.78,
      waistWidth: 0.72,
      hipWidth: 0.9,
      shoulderSlope: 0.36,
      torsoDepth: 0.65,
      chestContour: 0.52,
      waistDefinition: 0.2,
      neckThickness: 0.4,
    },
    proportions: { ...DEFAULT_PROPORTIONS },
  },
];

export const HexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be a 6-digit hex string like #D8BCAB');

export const RigidTransformSchema = z.object({
  position: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
  rotation: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
  scale: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
});
export type RigidTransform = z.infer<typeof RigidTransformSchema>;

export const EquippedSlotRefSchema = z.object({
  hairContact:z.object({x:z.number().min(-1).max(1),y:z.number().min(-2).max(0),roll:z.number().finite()}).optional(),
  assetId: z.string().min(1).max(128),
  assetVersion: z.string().min(1).max(32),
  socket: z.string().min(1).max(64).optional(),
  transform: RigidTransformSchema.optional(),
});
export type EquippedSlotRef = z.infer<typeof EquippedSlotRefSchema>;

/** Limits a proportion is held to. Heads may grow much further than limbs. */
export const proportionLimits = (key: BodyProportionKey): [number, number] => [SECURITY_LIMITS.minProportionMultiplier, key === 'headSize' ? SECURITY_LIMITS.maxHeadSizeMultiplier : SECURITY_LIMITS.maxProportionMultiplier];

const ProportionValueSchema = z
  .number()
  .finite()
  .min(SECURITY_LIMITS.minProportionMultiplier)
  .max(SECURITY_LIMITS.maxProportionMultiplier);

/** How the character is shaded. A missing value means 'anime', so older saves look the same. */
export const CharacterLookSchema = z.enum(['anime', 'realistic']);
export type CharacterLook = z.infer<typeof CharacterLookSchema>;

export const CharacterConfigV1Schema = z.object({
  schemaVersion: z.literal(1),
  assetLibraryVersion: z.string().min(1).max(32),
  characterId: z.string().min(1).max(64),
  name: z
    .string()
    .trim()
    .min(1, 'Character name is required')
    .max(SECURITY_LIMITS.maxCharacterNameLength),
  gender: GenderSchema,
  body: z.object({
    assetId: z.string().min(1).max(128),
    assetVersion: z.string().min(1).max(32),
    preset: BodyPresetIdSchema,
    height: z
      .number()
      .finite()
      .min(SECURITY_LIMITS.minHeightMeters)
      .max(SECURITY_LIMITS.maxHeightMeters),
    morphs: z.record(
      z.string().min(1).max(64),
      z.number().finite().min(SECURITY_LIMITS.minMorphValue).max(SECURITY_LIMITS.maxMorphValue),
    ),
    proportions: z
      .object({
        torsoProportion: ProportionValueSchema,
        armProportion: ProportionValueSchema,
        legProportion: ProportionValueSchema,
        neckProportion: ProportionValueSchema,
        // Characters saved before this setting existed have the usual head.
        headSize: z.number().finite().min(SECURITY_LIMITS.minProportionMultiplier).max(SECURITY_LIMITS.maxHeadSizeMultiplier).default(1),
        handSize: ProportionValueSchema,
        footSize: ProportionValueSchema,
      })
      .default(DEFAULT_PROPORTIONS),
  }),
  rig: z.object({
    version: z.literal(RIG_VERSION),
  }),
  appearance: z.object({
    alexEyes: z.literal('composed').optional(),
    look: CharacterLookSchema.optional(),
    skinTone: HexColorSchema,
    /** Editable generated hair. Replaces the body's own hair while set. */
    hairDesign: hairDesignSchema.optional(),
    universalHairDesign: universalHairDesignSchema.optional(),
    authoredHairEdit: authoredHairEditSchema.optional(),
    /** Face shape on the V2 bodies. Absent or all zero is the authored face. */
    faceDesign: faceDesignSchema.optional(),
    /** Generated clothing. Each piece replaces its wardrobe slot while set. */
    outfitDesign: outfitDesignSchema.optional(),
  }),
  slots: z.object({
    head: headSchema.optional(),
    face: EquippedSlotRefSchema.nullable(),
    hair: EquippedSlotRefSchema.nullable(),
    eyes: EquippedSlotRefSchema.nullable(),
    upperClothing: EquippedSlotRefSchema.nullable(),
    lowerClothing: EquippedSlotRefSchema.nullable(),
    footwear: EquippedSlotRefSchema.nullable(),
    accessories: z.array(EquippedSlotRefSchema).max(16),
    weapon: EquippedSlotRefSchema.nullable(),
  }),
  physics: z.object({
    profile: z.string().nullable(),
  }),
  animation: z.object({
    profile: z.string().nullable(),
  }),
  /** Joints and face held away from rest. */
  pose: poseSchema.optional(),
  /** Hand-made animation. */
  poseClip: poseClipSchema.optional(),
});

export type CharacterConfig = z.infer<typeof CharacterConfigV1Schema>;
export const CharacterConfigSchema = CharacterConfigV1Schema;

export const AssetMetadataSchema = z.object({
  accessoryGroup: z.enum(["Hands","Neck","Face","Belt","Head","Wrists","Back"]).optional(),
  wardrobeLayer: z.union([z.literal(2), z.literal(3)]).optional(),
  compatibleBodies: z.array(z.string().min(1).max(164)).optional(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  id: z.string().min(1).max(128),
  version: z.string().min(1).max(32),
  name: z.string().min(1).max(128),
  category: AssetCategorySchema,
  gender: z.array(GenderSchema).min(1),
  modelUrl: z.string().min(1).max(512),
  thumbnailUrl: z.string().max(512).optional(),
  rigVersion: z.literal(RIG_VERSION),
  attachmentType: z.enum(['skinned', 'rigid']),
  defaultSocket: z.string().max(64).optional(),
  compatibleBodyPresets: z.array(BodyPresetIdSchema),
  supportedMorphs: z.array(z.string().max(64)),
  defaultMorphs: z.record(z.string(), z.number().finite().min(0).max(1)),
  supportedProportions: z.array(BodyProportionKeySchema).default([
    'torsoProportion',
    'armProportion',
    'legProportion',
    'neckProportion',
    'headSize',
    'handSize',
    'footSize',
  ]),
  boneMapping: z.record(z.string(), z.string()).optional(),
  assetQuality: z.enum(['production', 'temporary_dev']),
  limitations: z.array(z.string()).default([]),
  license: z.object({
    type: z.string().min(1).max(64),
    source: z.string().min(1).max(128),
  }),
  status: z.enum(['available', 'missing', 'deprecated']),
});
export type AssetMetadata = z.infer<typeof AssetMetadataSchema>;

export const AssetRegistryManifestSchema = z.object({
  libraryVersion: z.string().min(1),
  rigVersion: z.literal(RIG_VERSION),
  assets: z.array(AssetMetadataSchema),
});
export type AssetRegistryManifest = z.infer<typeof AssetRegistryManifestSchema>;

export interface SavedCharacterRecord {
  id: string;
  updatedAt: string;
  config: CharacterConfig;
}

export interface CharacterRenderStats {
  fps: number;
  triangles: number;
  drawCalls: number;
  meshes: number;
  materials: number;
  bones: number;
  estimatedTextureBytes: number;
}

export interface AssetCapabilities {
  assetId: string;
  assetVersion: string;
  assetQuality: 'production' | 'temporary_dev';
  limitations: string[];
  rigValid: boolean;
  rigErrors: string[];
  rigWarnings: string[];
  discoveredMorphs: string[];
  supportedMorphs: string[];
  unsupportedMorphs: string[];
  supportedProportions: BodyProportionKey[];
  triangleCount: number;
  meshCount: number;
  materialCount: number;
  boneCount: number;
}

export const SKIN_TONE_SWATCHES: ReadonlyArray<{ name: string; hex: string }> = [
  { name: 'Anime Peach', hex: '#FFD1B6' },
  { name: 'Porcelain', hex: '#F4DFD4' },
  { name: 'Fair Warm', hex: '#EAD0C0' },
  { name: 'Natural Peach', hex: '#D8BCAB' },
  { name: 'Light Olive', hex: '#CEAF95' },
  { name: 'Golden Tan', hex: '#BC9374' },
  { name: 'Warm Bronze', hex: '#9D6E51' },
  { name: 'Rich Umber', hex: '#7A503B' },
  { name: 'Deep Espresso', hex: '#543527' },
];

export function sanitizeDisplayText(input: string): string {
  return input
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim();
}

/**
 * Accepts only same-origin relative paths inside the `assets/` directory.
 * Rejects traversal in raw *and* percent-decoded form, backslashes, empty or
 * protocol-relative segments, control characters and malformed escapes.
 */
let assetBaseUrl = '/';

/**
 * Sets the path prefix the app is served from (e.g. `/Morphora/` on GitHub
 * Pages). Registry URLs stay root-relative (`/assets/...`); loaders resolve
 * them through `resolveAssetUrl` at fetch time.
 */
export function setAssetBaseUrl(base: string): void {
  const trimmed = (base || '/').trim();
  if (!/^\/[A-Za-z0-9._~\-/]*$/.test(trimmed) || trimmed.includes('..')) {
    throw new Error(`Invalid asset base URL: ${base}`);
  }
  assetBaseUrl = trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

export function getAssetBaseUrl(): string {
  return assetBaseUrl;
}

/** Prefixes root-relative app URLs with the configured base path. Other URLs pass through. */
export function resolveAssetUrl(url: string): string {
  if (assetBaseUrl === '/' || !url.startsWith('/') || url.startsWith('//')) return url;
  if (url.startsWith(assetBaseUrl)) return url;
  return assetBaseUrl + url.slice(1);
}

export function isSafeAssetUrl(url: string): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 512) return false;
  if (!trimmed.startsWith('/assets/') && !trimmed.startsWith('assets/')) return false;

  let decoded: string;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return false;
  }
  for (const candidate of [trimmed, decoded]) {
    if (/[\u0000-\u001F\u007F\\]/.test(candidate)) return false;
    const segments = candidate.replace(/^\//, '').split('/');
    if (segments.some((segment) => segment === '..' || segment === '.' || segment === '')) {
      return false;
    }
  }
  return true;
}

/** Collision-resistant id for new characters (time-ordered prefix + random suffix). */
export function createCharacterId(): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return `char_${Date.now().toString(36)}_${random}`;
}

export function getPresetsForGender(gender: Gender): BodyPresetDefinition[] {
  return BODY_PRESETS.filter((preset) => preset.gender === gender);
}

export function getPresetById(id: BodyPresetId): BodyPresetDefinition | undefined {
  return BODY_PRESETS.find((preset) => preset.id === id);
}

// Alex has no hidden torso under the garment. Resolve empty legacy slots on load.
export function alexShirtForVersion(id: string | undefined, preview: boolean, preset: BodyPresetId) {
  const source = id?.replace(/_v2$/, '');
  const shirt = source === 'alex_academy_shirt' || ((source === 'alex_charcoal' || source === 'alex_hoodie') && preset === 'male_lean')
    ? source : 'alex_crew_tee';
  return preview ? { assetId: shirt + '_v2', assetVersion: '2.0.0' }
    : { assetId: shirt, assetVersion: '1.0.0' };
}

export function defaultUpperClothing(bodyId: string) {
  if (bodyId === 'body_male_alex_v2') return { assetId: 'alex_crew_tee_v2', assetVersion: '2.0.0' };
  return bodyId === 'body_male_alex'
    ? { assetId: 'alex_crew_tee', assetVersion: '1.0.0' }
    : null;
}

export function createDefaultCharacterConfig(
  gender: Gender = 'male',
  presetId?: BodyPresetId,
): CharacterConfig {
  const presets = getPresetsForGender(gender);
  const chosenPreset =
    (presetId ? presets.find((p) => p.id === presetId) : undefined) ??
    presets.find((p) => p.id === (gender === 'male' ? 'male_lean' : 'female_slim')) ??
    presets[0]!;

  const morphs: Record<string, number> = {};
  for (const [k, v] of Object.entries(chosenPreset.morphs)) {
    if (typeof v === 'number') {
      morphs[k] = v;
    }
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    assetLibraryVersion: ASSET_LIBRARY_VERSION,
    characterId: createCharacterId(),
    name: gender === 'male' ? 'Protagonist (Male)' : 'Protagonist (Female)',
    gender,
    body: {
      assetId: chosenPreset.defaultAssetId,
      assetVersion: ASSET_LIBRARY_VERSION,
      preset: chosenPreset.id,
      height: chosenPreset.defaultHeight,
      morphs,
      proportions: { ...chosenPreset.proportions },
    },
    rig: {
      version: RIG_VERSION,
    },
    appearance: {
      skinTone: '#FFD1B6',
    },
    slots: {
      face: null,
      hair: null,
      eyes: null,
      upperClothing: defaultUpperClothing(chosenPreset.defaultAssetId),
      lowerClothing: null,
      footwear: null,
      accessories: [],
      weapon: null,
    },
    physics: {
      profile: null,
    },
    animation: {
      profile: null,
    },
  };
}

export const MALE_BODY_V2_REVISION = 'male_base_v2' as const;

/** Opt-in preview only. The caller retains the original v1 save for exact playback. */
export function migrateMaleBodyV1ToV2(raw: CharacterConfig) {
  const config = CharacterConfigSchema.parse(structuredClone(raw));
  const sourceBodyVersion = `${config.body.assetId}@${config.body.assetVersion}`;
  const warnings: string[] = [];
  if (config.gender !== 'male' || sourceBodyVersion !== 'body_male_alex@1.0.0') {
    return { config, migrated: false, sourceBodyVersion, targetBodyVersion: sourceBodyVersion, warnings };
  }
  warnings.push(
    'Alex v2 changes the silhouette and arm spacing. Keep the v1 save for the original appearance.',
    'Alex v2 garments are preview fits. Check for clipping in motion.',
  );
  if (config.body.preset !== 'male_lean') {
    warnings.push('Only the lean body is under review. Check this preset and its garment fit before use.');
  }
  config.body.assetId = 'body_male_alex_v2';
  config.body.assetVersion = '2.0.0';
  config.body.morphs.neckThickness ??= 0;
  config.slots.upperClothing = alexShirtForVersion(config.slots.upperClothing?.assetId, true, config.body.preset);
  config.slots.lowerClothing = config.slots.lowerClothing?.assetId === 'alex_trousers'
    ? { assetId: 'alex_trousers_v2', assetVersion: '2.0.0' }
    : { assetId: 'alex_shorts_v2', assetVersion: '2.0.0' };
  return { config, migrated: true, sourceBodyVersion, targetBodyVersion: MALE_BODY_V2_REVISION, warnings };
}

export const FEMALE_BODY_V2_REVISION = 'female_base_v2' as const;

export interface FemaleMigrationResult {
  config: CharacterConfig;
  migrated: boolean;
  sourceBodyVersion: string;
  targetBodyVersion: string;
  warnings: string[];
}

/**
 * Controlled non-destructive migration from legacy Anya v1 (`body_female_anya` v1.0.0)
 * to `female_base_v2`, preserving user proportions, morphs, height, and skin tone
 * while notifying callers when legacy fused uniform appearance cannot be preserved verbatim.
 */
export function migrateFemaleBodyV1ToV2(
  rawConfig: CharacterConfig,
  options: {
    targetAssetId?: string;
    targetAssetVersion?: string;
    defaultUpperClothing?: EquippedSlotRef | null;
    defaultLowerClothing?: EquippedSlotRef | null;
  } = {},
): FemaleMigrationResult {
  const parsed = CharacterConfigSchema.parse(rawConfig);
  if (parsed.gender !== 'female' || parsed.body.assetId !== 'body_female_anya') {
    return {
      config: structuredClone(parsed),
      migrated: false,
      sourceBodyVersion: `${parsed.body.assetId}@${parsed.body.assetVersion}`,
      targetBodyVersion: `${parsed.body.assetId}@${parsed.body.assetVersion}`,
      warnings: [],
    };
  }

  const targetAssetId = options.targetAssetId ?? 'body_female_anya_v2';
  const targetAssetVersion = options.targetAssetVersion ?? '2.0.0';
  const warnings: string[] = [
    'Upgraded female base body from v1 (body_female_anya) to female_base_v2: corrected face UVs, added continuous torso/pelvis/hand/foot anatomy, and restored purple layered hair.',
    'Legacy v1 fused school uniform geometry is not preserved verbatim; neutral modular clothing slots (T-shirt and shorts) are used instead.',
    'Historical v1 StyleGuard validation approvals do not transfer automatically to female_base_v2.',
  ];

  const nextMorphs: Record<string, number> = {
    ...getPresetById(parsed.body.preset)?.morphs,
    ...parsed.body.morphs,
    neckThickness: parsed.body.morphs.neckThickness ?? 0.4,
  };

  const migratedConfig: CharacterConfig = {
    ...structuredClone(parsed),
    body: {
      ...parsed.body,
      assetId: targetAssetId,
      assetVersion: targetAssetVersion,
      morphs: nextMorphs,
    },
    slots: {
      ...parsed.slots,
      upperClothing:
        parsed.slots.upperClothing ??
        options.defaultUpperClothing ?? {
          assetId: 'anya_crew_tee_v2',
          assetVersion: '2.0.0',
        },
      lowerClothing:
        parsed.slots.lowerClothing ??
        options.defaultLowerClothing ?? {
          assetId: 'anya_shorts_v2',
          assetVersion: '2.0.0',
        },
    },
  };

  return {
    config: migratedConfig,
    migrated: true,
    sourceBodyVersion: `${parsed.body.assetId}@${parsed.body.assetVersion}`,
    targetBodyVersion: FEMALE_BODY_V2_REVISION,
    warnings,
  };
}

export function migrateCharacterConfig(raw: unknown): CharacterConfig {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Character configuration must be a JSON object.');
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    throw new Error(
      `Unsupported character schemaVersion: ${String(obj.schemaVersion)}. Expected version 1.`,
    );
  }
  const parsed = CharacterConfigV1Schema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid character configuration: ${details}`);
  }
  return {
    ...parsed.data,
    name: sanitizeDisplayText(parsed.data.name) || 'Unnamed Character',
  };
}
export * from './portable.ts';
export * from './hair.ts';
export * from './universalHair.ts';
export * from './face.ts';
export * from './bodies.ts';
export * from './outfit.ts';
export * from './pose.ts';

/** Turns a character name into a portable filename stem, keeping letters, combining marks, digits and hyphens. */
export function safeFilename(name: string): string {
  const collapsed = name.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}-]+/gu, '_');
  // Trim underscores with indices: an anchored /_+$/ regex backtracks quadratically.
  let start = 0;
  let end = collapsed.length;
  while (start < end && collapsed[start] === '_') start++;
  while (end > start && collapsed[end - 1] === '_') end--;
  const trimmed = collapsed.slice(start, end);
  return trimmed && /[\p{L}\p{N}]/u.test(trimmed) ? trimmed : 'character';
}
