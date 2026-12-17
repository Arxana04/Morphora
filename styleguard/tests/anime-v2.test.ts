import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { validate } from '../packages/validator-core/index.ts'
import { reviewAnimeV2 } from '../packages/visual-style-validator/anime-v2.ts'
import { requestData } from '../packages/visual-style-validator/analysis.ts'
import { officialPolicy } from '../packages/shared-types/profile.ts'
import profile from '../standards/anime-v2.standard.json'
import crew from '../fixtures/valid/crew.json'

it('separates the V2 checklist, policy hash and calibration from legacy reviews', async () => {
  const r = await validate({
    visualProfile: 'morphora-anime-v2',
    filename: 'crew.glb',
    metadata: crew,
    bytes: readFileSync('fixtures/valid/crew.glb'),
    category: 'upper-clothing',
  })
  expect(r.profile.id).toBe(profile.id)
  expect(r.profile.sha256).not.toBe((await officialPolicy('upper-clothing')).sha256)
  expect(r.maintainerReview).toBe('pending')
  const checks = r.checks.filter((c) => c.category === 'visual')
  expect(checks.map((c) => c.message)).toEqual(profile.review)
  expect(
    checks.every((c) => c.status === 'review_required' && c.instruction === profile.instruction),
  ).toBe(true)
  expect(() => requestData(r, [])).toThrow(/cannot calibrate/)
})

it('requires complete six-angle and motion evidence without inheriting approvals', () => {
  expect(profile.inheritApprovals).toBe(false)
  expect(() => reviewAnimeV2(profile.views.slice(1), ['Idle'], [16])).toThrow()
  expect(() => reviewAnimeV2(profile.views, [''], [16])).toThrow()
  expect(() => reviewAnimeV2(profile.views, ['Idle'], [0])).toThrow()
  expect(reviewAnimeV2(profile.views, ['Idle'], [16]).outcome).toBe('review_required')
})

it('binds Anya V2 evidence to the reviewed shader, models and rendered files', () => {
  const root = new URL('../../', import.meta.url)
  const read = (path: string) => readFileSync(new URL(path, root))
  const review = JSON.parse(read('review/anya-anime-v2/review.json').toString())
  expect(review).toMatchObject({
    profile: profile.id,
    version: profile.version,
    subject: 'Anya v2',
    angles: profile.views,
    outcome: 'review_required',
    lighting: profile.lighting,
    distances: profile.distances,
    materials: profile.materials,
  })
  expect(review.clips).toHaveLength(5)
  expect(review.frames).toBeGreaterThan(100)
  expect(review.calls).toBeGreaterThan(0)
  expect(review.hashes['apps/creator/src/runtime/anime.ts']).toBeTruthy()
  expect(review.hashes['review/anya-anime-v2/motion.mp4']).toBeTruthy()
  for (const [path, digest] of Object.entries(review.hashes))
    expect(createHash('sha256').update(read(path)).digest('hex')).toBe(digest)
})
