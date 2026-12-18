import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { decode } from '../packages/gltf-inspector/index.ts'
import { Registry } from '../packages/validator-core/index.ts'
import type { ValidationContext } from '../packages/shared-types/index.ts'

it.each([
  'assets/bodies/female/anya_body',
  'assets/bodies/female/female_base_v2',
  'assets/bodies/male/alex_body',
  'review/alex-v2/creator-dev/male_base_v2',
])('checks both painted eye regions on %s', async (file) => {
  const doc = await decode(readFileSync('../' + file + '.glb'))
  const rule = new Registry().rules.get('face.blink')!
  const checks = await rule.validate({ doc } as ValidationContext)
  expect(checks[0].measuredValue).toMatchObject({ painted: true, errors: [] })
  expect(checks[0].status).toBe('pass')
  expect(checks.slice(1).every((x) => x.status === 'review_required')).toBe(true)
  doc
    .getRoot()
    .listMeshes()[0]
    .setExtras({ targetNames: ['blinkLeft'] })
  expect((await rule.validate({ doc } as ValidationContext))[0].status).toBe('fail')
})
