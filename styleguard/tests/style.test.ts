import { it, expect } from 'vitest'
import { views, type Frame } from '../packages/standardized-renderer/index.ts'
import {
  attachStyle,
  clearStyle,
  pendingStyle,
  requestData,
  unavailable,
  type Analysis,
} from '../packages/visual-style-validator/analysis.ts'
import { issue, sha } from '../packages/shared-types/index.ts'
import type { Report } from '../packages/report-generator/index.ts'
const frames: Frame[] = (['Production', 'Geometry'] as const).flatMap((mode) =>
  Object.keys(views).map((view) => ({ mode, view, data: 'data:image/png;base64,YQ==' })),
)
function report() {
  return {
    checks: [
      issue('visual.anime-style', 'review_required', 'Review'),
      ...pendingStyle(),
      issue('render.views', 'pass', 'Rendered'),
    ],
    assetHash: 'test',
    category: 'hair',
    technicalOutcome: 'PASS_TECHNICAL',
    outcome: 'REVIEW_REQUIRED',
    references: { male_lean: {} },
    renders: frames.map((f) => ({ ...f, assetHash: 'test', reference: 'male_lean' })),
  } as unknown as Report
}
it('requires a technical pass, all paired frames and matching hashes', async () => {
  const r = report()
  expect(() => requestData({ ...r, technicalOutcome: 'CHANGES_REQUIRED' }, frames)).toThrow()
  expect(() => requestData(r, frames.slice(1))).toThrow()
  const result = {
    ...requestData(r, frames),
    hashes: frames.map(() => ''),
    views: frames.slice(0, 6),
    calibration: { state: 'missing' },
  } as unknown as Analysis
  await expect(attachStyle(r, frames, result)).rejects.toThrow()
  result.hashes.fill(await sha(new Uint8Array([97])))
  await expect(attachStyle(r, frames, { ...result, category: 'body' })).rejects.toThrow()
  await expect(attachStyle(r, frames, { ...result, preset: 'male_heavy' })).rejects.toThrow()
  await attachStyle(r, frames, result)
  expect(r.checks[1].evidence).toHaveLength(12)
  expect(r.checks[2].status).toBe('skipped')
  result.calibration = { state: 'calibrated', suggestion: 'consistent' }
  await attachStyle(r, frames, result)
  expect(r.outcome).toBe('REVIEW_REQUIRED')
  expect(r.checks[2].status).toBe('review_required')
  clearStyle(r)
  expect(r.checks).toEqual(report().checks)
  unavailable(r, 'missing models')
  expect(r.checks[1]).toMatchObject({ message: 'missing models', status: 'skipped' })
  expect(r.outcome).toBe('REVIEW_REQUIRED')
})
