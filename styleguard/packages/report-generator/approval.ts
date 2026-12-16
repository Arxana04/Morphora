// Server-side only. The caller supplies a trusted keyring and a fresh CI report.
import { verify, type KeyObject } from 'node:crypto'
import type { Report } from './index.ts'
export function reviewPayload(report: Report) {
  return Buffer.from('StyleGuard approval v1\n' + JSON.stringify(report))
}
export function requireReviewable(report: Report) {
  const reference = report.renders[0]?.reference
  const views = new Set(
    report.renders
      .filter(
        (x) =>
          x.assetHash === report.assetHash &&
          x.reference === reference &&
          x.file === x.mode + '-' + x.view.replace(' ', '-') + '.png' &&
          /^[a-f0-9]{64}$/.test(x.sha256),
      )
      .map((x) => x.mode + '/' + x.view),
  )
  if (
    report.maintainerReview !== 'pending' ||
    report.outcome !== 'REVIEW_REQUIRED' ||
    report.technicalOutcome !== 'PASS_TECHNICAL' ||
    report.checks.some((x) => x.status === 'fail' && x.severity === 'error') ||
    !report.checks.some((x) => x.ruleId === 'render.views' && x.status === 'pass') ||
    !reference ||
    !Object.hasOwn(report.references, reference) ||
    report.renders.length !== 12 ||
    !['Production', 'Geometry'].every((mode) =>
      ['Front', 'Left', 'Right', 'Back', 'Front left', 'Front right'].every((view) =>
        views.has(mode + '/' + view),
      ),
    )
  )
    throw Error('Expected a pending technical pass with twelve matching render views.')
}
export function verifyApproval(
  report: Report,
  reviewer: string,
  signature: Uint8Array,
  trusted: ReadonlyMap<string, KeyObject>,
): Report {
  const key = trusted.get(reviewer)
  requireReviewable(report)
  if (
    report.profile?.id !== 'morphora_anime_v1' ||
    report.checks.some(
      (c) =>
        c.ruleId === 'anatomy.coverage' ||
        (c.ruleId.startsWith('compatibility.') &&
          (c.measuredValue as { complete?: boolean })?.complete === false),
    ) ||
    !report.checks.some(
      (c) => c.ruleId === 'physics.motion' && ['pass', 'review_required'].includes(c.status),
    ) ||
    !key ||
    key.asymmetricKeyType !== 'ed25519' ||
    !verify(null, reviewPayload(report), key, signature)
  )
    throw Error('No valid maintainer approval for this evidence.')
  return {
    ...report,
    outcome: 'APPROVED',
    maintainerReview: 'approved',
    checks: [
      ...report.checks,
      {
        category: 'review',
        ruleId: 'review.signature',
        severity: 'info',
        status: 'pass',
        message: 'Verified Ed25519 maintainer decision',
        affectedObject: reviewer,
      },
    ],
  }
}
