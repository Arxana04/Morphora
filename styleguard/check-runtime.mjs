// Use the registered export stage on the exact two generated review GLBs.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { decode } from './packages/gltf-inspector/index.ts'
import { Registry } from './packages/validator-core/index.ts'
const rule = new Registry().rules.get('export.integrity')
for (const { gender, report } of JSON.parse(readFileSync('../docs/runtime-validation.json'))) {
  const bytes = readFileSync('../test-results/runtime/' + gender + '/character.glb')
  if (createHash('sha256').update(bytes).digest('hex') !== report.digest)
    throw Error('Stale runtime evidence')
  const checks = await rule.validate({ doc: await decode(bytes) })
  console.log(
    gender,
    checks.map((c) => [c.ruleId, c.status]),
  )
  if (checks.some((c) => ['fail', 'skipped'].includes(c.status))) throw Error('Export stage failed')
}
