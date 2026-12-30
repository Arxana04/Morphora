import inheritance from '../../standards/canonical-inheritance.standard.json' with { type: 'json' }
import { z } from 'zod'
import type { Document } from '@gltf-transform/core'
import type { BufferGeometry } from 'three'
import catalog from '../../reference-assets/base-bodies/catalog.json' with { type: 'json' }
import materials from '../../standards/material.standard.json' with { type: 'json' }
import rig from '../../standards/rig.standard.json' with { type: 'json' }
export { catalog, materials, rig }
export const categories = [
  'body',
  'head',
  'face',
  'eyes',
  'eyebrows',
  'hair',
  'upper-clothing',
  'lower-clothing',
  'footwear',
  'accessory',
  'weapon',
] as const
export type Category = (typeof categories)[number]
const text = z.string().trim().min(1).max(256),
  list = z
    .array(text)
    .max(64)
    .refine((x) => new Set(x).size === x.length)
const version = z.string().regex(/^\d+\.\d+\.\d+$/)
export const metadata = z.strictObject({
  schemaVersion: z.literal(1),
  id: text.regex(/^[A-Za-z0-9_-]{1,80}$/),
  name: text,
  category: z.enum(categories),
  version,
  bodyTypes: list.refine((x) => x.length > 0 && x.length <= 10),
  skeleton: z.literal('humanoid_v1'),
  sockets: list,
  materialProfile: z.enum(Object.keys(materials.profiles)),
  physicsProfile: z.enum(['none', 'spring-bone']),
  requiredMorphs: list,
  fit: z
    .strictObject({
      cut: z.enum(['compression', 'slim', 'regular', 'relaxed', 'oversized']),
      fabric: z.enum(['cotton', 'linen', 'knit', 'denim', 'silk']),
      shoulders: z.enum(['natural', 'dropped', 'padded']).optional(),
      sleeves: z.enum(['straight', 'flared', 'puffed', 'none']).optional(),
      layer: z.enum(['inner', 'primary', 'outer', 'armor', 'accessory']).optional(),
      folds: z
        .array(
          z.strictObject({
            cause: z.enum(['gravity', 'tension', 'compression', 'drapery', 'contact', 'dynamic']),
            draw: z.int().nonnegative(),
            triangle: z.int().nonnegative(),
            support: z.string().trim().min(1).max(100),
          }),
        )
        .max(32)
        .optional(),
    })
    .optional(),
  contributor: text,
  source: text,
  license: text,
  exceptions: z.record(text, text).optional(),
  // Body revision the asset is built for, when it is not the gender's default reference.
  bodyRevision: version.optional(),
  materialProfiles: z
    .record(text, z.enum(Object.keys(materials.profiles).filter((k) => k !== 'mixed')))
    .optional(),
})
export type Metadata = z.infer<typeof metadata>
const severity = z.enum(['error', 'warning', 'info'])
export const standard = z.strictObject({
  category: z.enum(categories),
  version,
  maxTriangles: z.int().positive(),
  maxMaterials: z.int().positive(),
  skinned: z.boolean(),
  profiles: list,
  allowedSockets: list,
  severity: z.record(text, severity),
  expressions: z.strictObject({
    benchmark: text,
    views: z.array(text).min(6),
    levels: z.array(z.number().min(0).max(1)).min(5),
    requires: z.array(text).nonempty(),
  }).optional(),
})
export type Standard = z.infer<typeof standard>
export type Severity = z.infer<typeof severity>
export type CheckStatus = 'pass' | 'fail' | 'skipped' | 'review_required'
export interface ValidationIssue {
  ruleId: string
  category: string
  severity: Severity
  status: CheckStatus
  message: string
  measuredValue?: unknown
  expectedValue?: unknown
  affectedObject?: string
  suggestedFix?: string
  evidence?: string[]
  instruction?: string
}
export interface Surface {
  geometry: BufferGeometry
  name: string
  material: string
  skinned: boolean
}
export interface Model {
  doc: Document
  json: any
  surfaces: Surface[]
  bounds: { min: number[]; max: number[]; dimensions: number[] }
  bones: Record<string, number[]>
}
export type Ref = Omit<(typeof catalog.male.presets)[number], 'morphs'> & {
  morphs: Record<string, number>
  jointMorphs?: Record<string, number>
  shoulders?: { width: number; slope: number }
}
export type Gender = 'male' | 'female'
export interface ReferenceBody {
  gender: Gender
  version: string
  body: string
  sha256: string
  /** File stem under public/references: `female`, or `female-2.0.0` for another revision. */
  file: string
}
/** The pinned reference body for a gender and body revision (default: the gender's catalog entry). */
export function referenceBody(gender: Gender, version?: string): ReferenceBody | undefined {
  const entry = catalog[gender]
  if (!version || version === entry.version)
    return { gender, version: entry.version, body: entry.body, sha256: entry.sha256, file: gender }
  // V2 has an independently pinned preview foundation outside the published asset library.
  const alex = inheritance.foundations.find(f => f.id === 'body_male_alex_v2')
  if (alex && gender === 'male' && version === alex.version)
    return { gender, version, body: alex.path, sha256: alex.sha256, file: gender + '-' + version }
  const revision = (entry.revisions as Record<string, { body?: string; sha256?: string }>)[version]
  if (!revision?.body || !revision.sha256) return undefined
  return { gender, version, body: revision.body, sha256: revision.sha256, file: gender + '-' + version }
}
export const genderOf = (presetId: string): Gender => (presetId.startsWith('male_') ? 'male' : 'female')
export type ReferenceLoader = (gender: Gender, version?: string) => Promise<Uint8Array | undefined>
export interface ValidationContext extends Model {
  animeV2?: boolean
  bytes?: Uint8Array
  motion?: boolean
  blocked?: boolean
  progress?: (label: string) => void
  category: Category
  standard: Standard
  meta?: Metadata
  loadReference?: ReferenceLoader
  references: Record<string, { version: string; sha256: string }>
}
export interface ValidationRule {
  id: string
  version: string
  description: string
  supportedCategories: readonly string[]
  validate(context: ValidationContext): Promise<ValidationIssue[]>
}
export function issue(
  id: string,
  status: CheckStatus,
  message: string,
  measuredValue?: unknown,
  expectedValue?: unknown,
  suggestedFix?: string,
  severity: Severity = 'error',
  affectedObject?: string,
): ValidationIssue {
  return {
    ruleId: id,
    category: id.split('.')[0],
    status,
    message,
    measuredValue,
    expectedValue,
    suggestedFix,
    severity: status === 'pass' ? 'info' : severity,
    affectedObject,
  }
}
export function rule(
  id: string,
  description: string,
  fn: (c: ValidationContext) => ValidationIssue[] | Promise<ValidationIssue[]>,
  supportedCategories: readonly string[] = categories,
): ValidationRule {
  return { id, description, version: '1.0.0', supportedCategories, validate: async (c) => fn(c) }
}
export const sha = async (b: Uint8Array) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(b))))
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('')
export const maxBytes = 32 * 1024 * 1024
import { resolvePreset } from './preset.ts'
export const preset = (id: string, version?: string) => {
  const entry = Object.values(catalog).find((group) => group.presets.some((p) => p.id === id))
  return entry && resolvePreset(id, version ?? entry.version).ref
}
export type Outcome = 'PASS_TECHNICAL' | 'CHANGES_REQUIRED' | 'REVIEW_REQUIRED' | 'APPROVED'
