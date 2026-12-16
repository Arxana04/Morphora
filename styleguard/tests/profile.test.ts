import { expect, it } from 'vitest'
import fs from 'node:fs'
import { validate } from '../packages/validator-core/index.ts'
import { profile, officialPolicy, policy } from '../packages/shared-types/profile.ts'
import { categories } from '../packages/shared-types/index.ts'
import { standards } from '../packages/shared-types/standards.ts'
import { requireCoverage } from '../packages/library/eligibility.ts'
import crew from '../fixtures/valid/crew.json'

it('ties the official policy to category requirements and keeps overrides separate', async () => {
  const spec = standards['upper-clothing']
  const official = await officialPolicy(spec.category)
  expect(official.id).toBe('morphora_anime_v1')
  expect(await policy(spec, true)).not.toEqual(official)
  expect((await policy({ ...spec, maxMaterials: spec.maxMaterials + 1 })).sha256).not.toBe(
    official.sha256,
  )
  expect(spec.maxTriangles).toBe(6000)
  expect(spec.maxMaterials).toBe(4)
  for (const category of categories)
    expect(fs.existsSync('instructions/' + profile.instructions[category] + '.md')).toBe(true)
})
it('keeps real incomplete shirt coverage reviewable but blocks publication', async () => {
  const r = await validate({
    filename: 'crew.glb',
    category: 'upper-clothing',
    metadata: { ...crew, bodyTypes: ['male_lean'] },
    bytes: fs.readFileSync('fixtures/valid/crew.glb'),
    loadReference: async () => fs.readFileSync('public/references/male.glb'),
  })
  expect(r.outcome).toBe('REVIEW_REQUIRED')
  expect(r.checks.find((c) => c.ruleId === 'anatomy.coverage')?.instruction).toBe(
    'instructions/clothing/shirt.md',
  )
  expect(() => requireCoverage(r)).toThrow(/torso/)
})

it('reports the actual shoulder, torso, pelvis and foot gaps on the ten pinned presets', async () => {
  const { auditReferences } = await import('../packages/anatomy-validator/audit.ts')
  const rows = await auditReferences()
  expect(rows).toHaveLength(10)
  for (const r of rows) {
    expect(r.missingNamedMorphs).toEqual([])
    expect(r.modeled.topology).toMatchObject({
      closed: true,
      components: 1,
      invalidEdges: 0,
      degenerate: 0,
    })
    expect(r.modeled.selfPairs).toBe(0)
    expect(r.modeled.complete).toBe(true)
    expect(r.modeled.shoulders.map((s) => s.hits)).toEqual([9, 9])
    expect(r.modeled.sections).toHaveLength(12)
    expect(r.modeled.sections.every((s) => s.circumferenceMm && s.circumferenceMm > 0)).toBe(true)
    expect(Object.values(r.modeled.available).every(Boolean)).toBe(true)
    expect(r.checkedJoints).toBe(26)
    expect(r.available).toEqual({
      torso: false,
      pelvis: false,
      shoulders: false,
      feet: r.id.startsWith('male_'),
    })
    expect(r.measurements.shoulders.map((s) => s.hits)).toEqual([0, 0])
  }
})
