import { isDeepStrictEqual } from 'node:util'
import { officialPolicy, profile } from '../shared-types/profile.ts'
import { catalog, categories, referenceBody, genderOf, type Metadata } from '../shared-types/index.ts'
import { standards } from '../shared-types/standards.ts'
import type { Report } from '../report-generator/index.ts'

const approvedPolicies = new Map(
  await Promise.all(
    categories.map(async (category) => [category, await officialPolicy(category)] as const),
  ),
)

export function requireCurrentEvidence(report: Report, meta: Metadata) {
  if (
    !isDeepStrictEqual(report.profile, approvedPolicies.get(meta.category)) ||
    report.standardVersion !== standards[meta.category].version ||
    !report.toolchain?.chromium
  )
    throw Error('Missing toolchain or stale publication profile')
  const expected = Object.fromEntries(
    meta.bodyTypes.map((id) => {
      const group = Object.values(catalog).find((entry) => entry.presets.some((p) => p.id === id))
      const body = group && referenceBody(genderOf(id), meta.bodyRevision)
      if (!body) throw Error('Unknown reference preset')
      return [id, { version: body.version, sha256: body.sha256 }]
    }),
  )
  if (!isDeepStrictEqual(report.references, expected)) throw Error('Stale reference data')
}

export function requireCoverage(report: Report) {
  const required: Record<string, string[]> = profile.requiredSkin
  for (const id of Object.keys(report.references)) {
    const check = (ruleId: string) =>
      report.checks.find((x) => x.ruleId === ruleId && x.affectedObject === id)
    const ref = check('anatomy.reference')
    if (check('compatibility.reference')?.status !== 'pass' || ref?.status !== 'pass')
      throw Error('Missing reference for ' + id)
    const skin = (ref.measuredValue as { availableSkin: Record<string, boolean> }).availableSkin
    for (const region of required[report.category] ?? []) {
      if (skin?.[region] !== true)
        throw Error('Missing mandatory fitting coverage for ' + id + ' ' + region)
    }
    if (report.category === 'body') continue
    const requiredScans = ['surface', 'self']
    if (report.category === 'upper-clothing') requiredScans.push('layer')
    for (const scan of requiredScans) {
      const finding = check('compatibility.' + scan)
      if (
        !finding ||
        finding.status === 'skipped' ||
        (finding.measuredValue as { complete?: boolean })?.complete !== true
      )
        throw Error('Incomplete ' + scan + ' scan for ' + id)
    }
  }
}
