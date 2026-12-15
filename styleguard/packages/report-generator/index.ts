import type { ValidationIssue, Outcome, Category, ValidationContext } from '../shared-types/index.ts'
export interface Report {
  assetId: string
  assetVersion: string
  assetHash: string
  metadataHash: string
  category: Category
  profile: { id: string; version: string; sha256: string }
  toolchain?: {
    node: string
    chromium: string
    platform: string
    arch: string
    osRelease: string
    dependencies: Record<string, string>
    lockHash: string
    backend: string
  }
  standardVersion: string
  validatorVersion: string
  ruleVersions: Record<string, string>
  references: ValidationContext['references']
  technicalOutcome: 'PASS_TECHNICAL' | 'CHANGES_REQUIRED'
  outcome: Outcome
  maintainerReview: 'pending' | 'approved'
  checks: ValidationIssue[]
  khronos?: any
  renders: {
    view: string
    mode: string
    file: string
    assetHash: string
    reference?: string
    sha256: string
  }[]
}
export function summarize(r: Report) {
  r.technicalOutcome = r.checks.some((x) => x.status === 'fail' && x.severity === 'error')
    ? 'CHANGES_REQUIRED'
    : 'PASS_TECHNICAL'
  r.outcome =
    r.technicalOutcome === 'CHANGES_REQUIRED'
      ? 'CHANGES_REQUIRED'
      : r.checks.some((x) => x.status === 'review_required')
        ? 'REVIEW_REQUIRED'
        : 'PASS_TECHNICAL'
  return r
}
export function human(r: Report) {
  return [
    r.assetId + ' ' + r.assetVersion + ' • ' + r.category,
    r.technicalOutcome + ' / ' + r.outcome,
    'SHA-256 ' + r.assetHash,
    'Standard ' + r.standardVersion + ' • validator ' + r.validatorVersion,
    'Profile ' + r.profile.id + ' ' + r.profile.version + ' ' + r.profile.sha256,
    'Review ' + r.maintainerReview,
    ...r.checks.map((x) =>
      [
        x.status.toUpperCase(),
        x.severity,
        x.ruleId,
        x.affectedObject,
        x.message,
        x.instruction,
        JSON.stringify(x.measuredValue),
        x.status === 'fail' ? x.suggestedFix : '',
      ]
        .filter(Boolean)
        .join(' '),
    ),
    ...r.renders.map((x) => x.file),
  ]
    .join('\n')
    .replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, ' ')
}
