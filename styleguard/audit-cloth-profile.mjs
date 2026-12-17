// Local reference measurements only. Never promote a profile to signed evidence.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { preflight, decode, measure } from './packages/gltf-inspector/index.ts'
import { resolvePreset } from './packages/shared-types/preset.ts'
import { sha } from './packages/shared-types/index.ts'

const sources = {
  body_male_alex_v2: [
    'review/alex-v2/creator-dev/male_base_v2.glb',
    'a433c7d4cc1d44f71d264cf131f8cecba9540049bfbb067839ab0ca76808481a',
  ],
  body_female_anya_v2: [
    'assets/bodies/female/female_base_v2.glb',
    '613d4f533fd4c18f510ae250b520b3d9d9c371060a3ddf4bb02b3a7966c0e437',
  ],
}
assert(process.argv.length > 2, 'Pass one or more local V2 profiles')
for (const path of process.argv.slice(2)) {
  const p = JSON.parse(readFileSync(path, 'utf8'))
  assert.equal(p.schemaVersion, 'uce/1')
  assert.equal(p.review, 'local preview')
  assert.equal(p.revision.pose, 'rest')
  assert.equal(p.body.bodyRevision, '2.0.0')
  assert.equal(p.coordinateSystem, 'metres +Y up +Z forward +X left')
  const { revision, ref } = resolvePreset(p.body.preset, p.body.bodyRevision)
  assert.equal(revision.id, p.body.bodyId)
  const [file, digest] = sources[revision.id]
  const bytes = readFileSync(new URL('../' + file, import.meta.url))
  assert.equal(await sha(bytes), digest)
  const raw = measure(await decode(bytes), preflight(bytes), ref)
  const skin = raw.surfaces.filter((s) => s.material === 'mat_body_skin')
  assert.equal(skin.length, 1)
  const g = skin[0].geometry
  assert.equal(p.geometry.vertices, g.attributes.position.count)
  assert.equal(p.geometry.triangles, g.index.count / 3)
  g.computeBoundingBox()
  const scale = p.geometry.displayScale
  assert(Number.isFinite(scale) && scale > 0)
  const report = { preset: p.body.preset, sha256: digest }
  for (const [id, axis] of [
    ['height', 'y'],
    ['armSpan', 'x'],
  ]) {
    const matches = p.measurements.filter((m) => m.id === id)
    assert.equal(matches.length, 1)
    const [m] = matches
    assert.equal(m.sourceRevision, p.revision.shape)
    assert.equal(m.unit, 'm')
    const reference = g.boundingBox.max[axis] - g.boundingBox.min[axis]
    report[id + 'UnscaledM'] = reference
    assert(
      Math.abs(m.value / scale - reference) < 1e-5,
      p.body.preset + ' ' + id + ' disagrees with raw reference ' + reference + ' vs ' + m.value / scale,
    )
  }
  console.log(JSON.stringify(report))
}
