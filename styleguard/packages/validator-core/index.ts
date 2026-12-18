import { portableExport } from './export.ts'
import { hairAnimation } from './hair.ts'
import { blink } from './blink.ts'
import illustrated from '../../standards/anime-v2.standard.json'
import { policy, instruction } from '../shared-types/profile.ts'
import { version as validatorVersion } from '../../package.json'
import { limits } from '../anatomy-validator/spatial.ts'
import { inspectVrm } from '../gltf-inspector/vrm.ts'
import {
  categories,
  metadata,
  standard,
  issue,
  sha,
  type ValidationRule,
  type Category,
  type ReferenceLoader,
  type ValidationContext,
} from '../shared-types/index.ts'
import { standards } from '../shared-types/standards.ts'
import { integrity, preflight, decode, measure } from '../gltf-inspector/index.ts'
import { geometry } from '../geometry-validator/index.ts'
import { material } from '../material-validator/index.ts'
import { skeleton } from '../rig-validator/index.ts'
import { compatibility } from '../compatibility-validator/index.ts'
import { physics } from '../physics-validator/index.ts'
import { visual } from '../visual-style-validator/index.ts'
import { summarize, type Report } from '../report-generator/index.ts'
export class Registry {
  readonly rules = new Map<string, ValidationRule>()
  register(r: ValidationRule) {
    if (this.rules.has(r.id)) throw Error('Duplicate rule ' + r.id)
    this.rules.set(r.id, r)
    return this
  }
  constructor() {
    for (const r of [geometry, material, skeleton, compatibility, physics, visual, blink, hairAnimation, portableExport]) this.register(r)
  }
}
export interface Input {
  visualProfile?: 'morphora-anime-v2'
  motion?: boolean
  progress?: (label: string) => void
  bytes: Uint8Array
  filename: string
  metadata: unknown
  category: Category
  standard?: unknown
  loadReference?: ReferenceLoader
}
export async function validate(input: Input, registry = new Registry()): Promise<Report> {
  const { bytes, filename, category, loadReference } = input
  if (!categories.includes(category)) throw Error('Unknown category')
  const animeV2 = input.visualProfile === illustrated.id
  if (input.visualProfile !== undefined && !animeV2) throw Error('Unknown visual profile')
  const spec = standard.parse(input.standard ?? standards[category])
  if (spec.category !== category) throw Error('Standard category mismatch')
  const parsed = metadata.safeParse(input.metadata),
    meta = parsed.data
  const r: Report = {
    assetId: meta?.id ?? filename,
    assetVersion: meta?.version ?? 'unknown',
    assetHash: await sha(bytes),
    metadataHash: await sha(new TextEncoder().encode(JSON.stringify(input.metadata ?? null))),
    category,
    standardVersion: spec.version,
    profile: await policy(spec, input.standard !== undefined, animeV2),
    validatorVersion,
    ruleVersions: { anatomy: limits.version, file: '1.0.0', metadata: '1.0.0' },
    references: {},
    technicalOutcome: 'CHANGES_REQUIRED',
    outcome: 'CHANGES_REQUIRED',
    maintainerReview: 'pending',
    checks: [],
    renders: [],
  }
  const add = (...checks: ReturnType<typeof issue>[]) => r.checks.push(...checks)
  add(
    issue(
      'metadata.schema',
      parsed.success ? 'pass' : 'fail',
      parsed.success ? 'Version 1 metadata.' : 'Missing or malformed metadata.',
      parsed.error?.issues.map((i) => i.path.join('.') + ' ' + i.message),
      undefined,
      'Supply the matching .json sidecar using schemaVersion 1.',
    ),
  )
  if (meta)
    add(
      issue(
        'metadata.category',
        meta.category === category && spec.profiles.includes(meta.materialProfile) ? 'pass' : 'fail',
        'Declared category and material profile',
        [meta.category, meta.materialProfile],
        [category, spec.profiles],
        'Match the category and its permitted profiles.',
      ),
    )
  let json: any, context: ValidationContext | undefined
  try {
    if (!/\.(glb|vrm)$/i.test(filename)) throw Error('Only GLB and VRM are supported.')
    json = preflight(bytes)
    add(issue('file.container', 'pass', 'Bounded self-contained binary.', bytes.length))
  } catch (e) {
    add(
      issue(
        'file.container',
        'fail',
        String(e),
        bytes.length,
        undefined,
        'Export an embedded GLB 2.0 with PNG or JPEG textures.',
      ),
    )
  }
  try {
    // Preserve Khronos diagnostics for truncated GLB headers without decoding blocked payloads.
    const truncatedHeader =
      bytes.length >= 12 &&
      bytes.length <= 32 &&
      new DataView(bytes.buffer, bytes.byteOffset).getUint32(8, true) > bytes.length
    if (json || truncatedHeader) {
      const evidence = (r.khronos = await integrity(bytes))
      const errors = (evidence.errorScan ?? evidence).issues
      const ok = !evidence.issues.numErrors && !errors.numErrors && !errors.truncated
      add(
        issue(
          'file.khronos',
          ok ? 'pass' : 'fail',
          'Khronos glTF Validator',
          { errors: errors.numErrors, truncated: errors.truncated },
          0,
          'Repair the errors in the attached Khronos evidence.',
        ),
      )
      if (evidence.issues.numWarnings)
        add(
          issue(
            'file.warnings',
            'fail',
            'Khronos diagnostics',
            evidence.issues.numWarnings,
            0,
            'Inspect khronos.issues.messages and correct flagged attributes.',
            'warning',
          ),
        )
      if (json && ok) {
        const vrm = json.extensions?.VRMC_vrm ?? json.extensions?.VRM
        const unsupported = (json.extensionsRequired ?? []).filter(
          (s: string) =>
            ![
              'KHR_materials_unlit',
              'KHR_texture_transform',
              'KHR_materials_emissive_strength',
              'VRMC_vrm',
              'VRMC_materials_mtoon',
              'VRMC_springBone',
              'VRM',
            ].includes(s),
        )
        if (unsupported.length) throw Error('Unsupported required extensions: ' + unsupported.join(', '))
        if (vrm || /\.vrm$/i.test(filename)) {
          add(
            issue('file.vrm', 'pass', 'VRM humanoid references and metadata present.', inspectVrm(json)),
          )
        }
        context = {
          ...measure(await decode(bytes), json),
          meta,
          standard: spec,
          category,
          loadReference,
          bytes,
          animeV2,
          motion: input.motion,
          progress: input.progress,
          references: r.references,
        }
      }
    } else add(issue('file.khronos', 'skipped', 'Unsafe or malformed container blocked before parsing.'))
  } catch (e) {
    add(
      issue(
        'file.decode',
        'fail',
        String(e),
        undefined,
        undefined,
        'Check required extensions, accessor data and scene structure.',
      ),
    )
  }
  for (const rule of registry.rules.values()) {
    if (!rule.supportedCategories.includes(category)) continue
    r.ruleVersions[rule.id] = animeV2 && rule.id === 'visual' ? illustrated.version : rule.version
    if (!context) {
      add(issue(rule.id, 'skipped', 'No safe decoded model.'))
      continue
    }
    try {
      context.blocked = r.checks.some((x) => x.status === 'fail' && x.severity === 'error')
      const results = await rule.validate(context)
      for (const x of results) {
        const override = spec.severity[x.ruleId]
        if (override && x.status === 'fail' && x.severity !== 'error') x.severity = override
        add(x)
      }
      if (!results.length) add(issue(rule.id, 'skipped', 'Rule returned no result.'))
    } catch (e) {
      add(
        issue(
          rule.id + '.exception',
          'fail',
          String(e),
          undefined,
          undefined,
          'Check the input and validator logs.',
        ),
      )
    }
  }
  add(
    issue(
      'render.views',
      'skipped',
      'Standardized previews have not been generated.',
      undefined,
      12,
      undefined,
      'info',
    ),
  )
  for (const finding of r.checks) {
    if (finding.status === 'fail' || finding.status === 'review_required') {
      finding.instruction = animeV2 && finding.category === 'visual'
        ? illustrated.instruction
        : instruction(category, finding.ruleId)
    }
  }
  return summarize(r)
}
