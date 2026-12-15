// Server-side only. The caller supplies a trusted keyring and a fresh CI report.
import { verify, type KeyObject } from 'node:crypto'
import type { Report } from './index.ts'
export function reviewPayload(report: Report) {
  return Buffer.from('StyleGuard approval v1\n' + JSON.stringify(report))
}
export function verifyApproval(
  report: Report,
  reviewer: string,
  signature: Uint8Array,
  trusted: ReadonlyMap<string, KeyObject>,
): Report {
  const key = trusted.get(reviewer)
  const set = new Set(
    report.renders
      .filter((x) => x.assetHash === report.assetHash && /^[a-f0-9]{64}$/.test(x.sha256))
      .map((x) => x.mode + '/' + x.view),
  )
  const complete =
    report.checks.some((x) => x.ruleId === 'render.views' && x.status === 'pass') &&
    ['Production', 'Geometry'].every((mode) =>
      ['Front', 'Left', 'Right', 'Back', 'Front left', 'Front right'].every((view) =>
        set.has(mode + '/' + view),
      ),
    )
  if (
    !complete ||
    !key ||
    key.asymmetricKeyType !== 'ed25519' ||
    report.outcome !== 'REVIEW_REQUIRED' ||
    report.technicalOutcome !== 'PASS_TECHNICAL' ||
    report.renders.length !== 12 ||
    report.checks.some((x) => x.status === 'fail' && x.severity === 'error') ||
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
