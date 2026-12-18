import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { decode } from '../packages/gltf-inspector/index.ts'
import { Registry } from '../packages/validator-core/index.ts'
import type { ValidationContext } from '../packages/shared-types/index.ts'
it('rejects invented portable joints, slots and clips without granting approval', async () => {
  const doc = await decode(readFileSync('../assets/bodies/female/female_base_v2.glb'))
  const check = new Registry().rules.get('export.integrity')!
  const context = { doc } as ValidationContext
  expect((await check.validate(context))[0].status).toBe('skipped')
  doc
    .getRoot()
    .listNodes()[0]
    .setExtras({
      morphora: { version: '1.0.0', rig: { bones: { x: 'missing' } }, assets: [], animations: ['fake'] },
    })
  expect((await check.validate(context)).map((c) => c.status)).toEqual([
    'fail',
    'fail',
    'fail',
    'review_required',
  ])
})
