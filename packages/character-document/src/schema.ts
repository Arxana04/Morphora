import { CharacterConfigV1Schema, CharacterLookSchema, SECURITY_LIMITS } from '@character-studio/shared-types';
import { z } from 'zod';
import { IdentitySchema, isAdultOnlyMeasurement, tissueAccess } from './adult.js';

export const DOCUMENT_VERSION = 2 as const;

/** Where a value came from. A later fit never overwrites a `user` value. */
export const ValueOriginSchema = z.enum(['user', 'picture', 'generated', 'estimated', 'default']);
export type ValueOrigin = z.infer<typeof ValueOriginSchema>;

const cm = z.number().finite();
export const MeasurementSchema = z.object({
  cm: cm.positive().max(300),
  from: ValueOriginSchema,
  confidence: z.number().min(0).max(1).optional(),
  range: z.tuple([cm, cm]).refine(([low, high]) => low <= high, 'The range runs from low to high').optional(),
}).strict();
export type Measurement = z.infer<typeof MeasurementSchema>;

const MeasurementKey = z.string().max(96).regex(/^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)+$/, 'Use a name such as chest.girth');
/** A stored file named by its contents. */
export const ArtifactSchema = z.string().regex(/^artifact:sha256-[a-f0-9]{64}$/);

export const tissueRegions = ['chest', 'glutes', 'thighs', 'calves', 'abdomen'] as const;
export const TissueRegionSchema = z.enum(tissueRegions);
export type TissueRegion = z.infer<typeof TissueRegionSchema>;

const unit = z.number().finite().min(0).max(1);
/** The five simple controls of PHYSICS.md. */
export const TissueSettingsSchema = z.object({ amount: unit, firmness: unit, weight: unit, settle: unit, contactSoftness: unit }).strict();
export type TissueSettings = z.infer<typeof TissueSettingsSchema>;
export const TissueSchema = z.object({
  enabled: z.boolean(),
  preset: z.string().min(1).max(32).optional(),
  regions: z.record(TissueRegionSchema, TissueSettingsSchema),
}).strict();
export type Tissue = z.infer<typeof TissueSchema>;

const v1 = CharacterConfigV1Schema.shape;
const reserved = z.record(z.string().max(64), z.unknown());
const { look: _look, ...appearance } = v1.appearance.shape;

// Built from the version 1 parts, so a field added there is carried without a second definition here.
const shape = z.object({
  schemaVersion: z.literal(DOCUMENT_VERSION),
  assetLibraryVersion: v1.assetLibraryVersion,
  characterId: v1.characterId,
  identity: IdentitySchema,
  body: v1.body.omit({ assetId: true, assetVersion: true, height: true }).extend({
    gender: v1.gender,
    template: v1.body.shape.assetId,
    templateVersion: v1.body.shape.assetVersion,
    height: z.object({
      cm: cm.min(SECURITY_LIMITS.minHeightMeters * 100).max(SECURITY_LIMITS.maxHeightMeters * 100),
      from: ValueOriginSchema,
    }).strict(),
    measurements: z.record(MeasurementKey, MeasurementSchema).default({}),
    detail: z.object({ displacement: ArtifactSchema.optional(), normal: ArtifactSchema.optional() }).strict().optional(),
  }).strict(),
  rig: v1.rig,
  appearance: z.object(appearance).strict(),
  slots: v1.slots,
  physics: z.object({ profile: z.string().nullable(), tissue: TissueSchema, hair: reserved, cloth: reserved }).strict(),
  looks: z.object({ active: CharacterLookSchema.optional(), anime: reserved, realistic: reserved }).strict(),
  animation: v1.animation,
  pose: v1.pose,
  poseClip: v1.poseClip,
  puppet: reserved.nullable(),
  evidence: z.array(z.object({
    picture: ArtifactSchema,
    view: z.string().min(1).max(32),
    camera: reserved.default({}),
  }).strict()).max(256),
}).strict();

/** A file that asks for adult-only features without a confirmed adult is not a valid document. */
export const CharacterDocumentV2Schema = shape.superRefine((doc, ctx) => {
  const access = tissueAccess(doc.identity, { gender: doc.body.gender, template: doc.body.template, version: doc.body.templateVersion });
  if (access.allowed) return;
  if (doc.physics.tissue.enabled || Object.keys(doc.physics.tissue.regions).length > 0)
    ctx.addIssue({ code: 'custom', path: ['physics', 'tissue'], message: access.reason! });
  for (const key of Object.keys(doc.body.measurements)) if (isAdultOnlyMeasurement(key))
    ctx.addIssue({ code: 'custom', path: ['body', 'measurements', key], message: `Detailed chest, hip and glute values are for adult characters only. ${access.reason}` });
});
export type CharacterDocument = z.infer<typeof shape>;
