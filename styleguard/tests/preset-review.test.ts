import { it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { catalog } from '../packages/shared-types/index.ts'
import { resolvePreset, verifyTargets } from '../packages/shared-types/preset.ts'
import { decode, measure, preflight } from '../packages/gltf-inspector/index.ts'
import { surfaces, reference } from '../packages/anatomy-validator/spatial.ts'
import { contacts } from '../packages/compatibility-validator/contacts.ts'
import { bindingDifferences } from '../packages/compatibility-validator/index.ts'

it('rejects stale, duplicate, missing, out-of-range and unknown channels', () => {
  const spec = resolvePreset('female_slim', '2.0.0')
  const names = [...spec.targets]
  const check = (values: Record<string, number>, keys = names, body = spec.revision.id) =>
    verifyTargets(spec, body, keys, values)
  const m = spec.ref.morphs
  expect(() => check({ ...m, bodyMass: 0.12 })).toThrow(/mismatch/)
  expect(() => check({ ...m, unlisted: 1 })).toThrow(/Unknown/)
  expect(() => check(m, [...names, names[0]])).toThrow(/Duplicate/)
  expect(() => check(m, names.slice(1))).toThrow(/Missing/)
  for (const value of [NaN, Infinity, -0.01, 1.001])
    expect(() => check({ ...m, bodyMass: value })).toThrow(/Invalid/)
  expect(() => check(m, names, 'body_female_anya')).toThrow(/revision/)
  expect(() => resolvePreset('female_slim', '9.0.0')).toThrow(/revision/)
  expect(() => resolvePreset('female_slim', '1.0.0', 'crew_tee')).toThrow(/Incompatible/)
  expect(() => resolvePreset('male_heavy', '2.0.0', 'hoodie')).toThrow(/Incompatible/)
  expect(resolvePreset('female_slim', '1.0.0').inactive.sort()).toEqual([
    'chestContour',
    'neckThickness',
    'shoulderSlope',
    'torsoDepth',
    'waistDefinition',
  ])
})

const read = (path: string) => readFileSync(new URL('../../' + path, import.meta.url))
const alex = 'review/alex-v2/creator-dev/'
const anya = 'review/anya-anime-v2/'
const shared = ['apps/creator/src/runtime/anime.ts', 'packages/character-assembler/src/hair.ts']
const models = [
  'bodies/female/female_base_v2',
  'hair/anya_low_twins',
  'clothing/female/crew_tee',
  'clothing/female/hoodie',
  'clothing/female/shorts',
].map((path) => 'assets/' + path + '.glb')
const manifests: [string, string[]][] = [
  [
    alex + 'face-review/checks.json',
    [
      ...shared,
      'scripts/alex/face-check.mjs',
      'scripts/alex/portrait.py',
      'scripts/alex/illustrate.py',
      alex + 'face-review/before/anime.ts',
      ...['male_base_v2.glb', 'Alex-motion.glb'].flatMap((f) => [
        alex + f,
        alex + 'face-review/before/' + f,
      ]),
      ...[
        'comparison.png',
        'model.png',
        'orbit.png',
        'diagnostics.png',
        'lights.png',
        'shader.png',
        'poses.png',
        'isolation.png',
        'zoom.png',
        'body.png',
        'turntable.mp4',
      ].map((f) => alex + 'face-review/pending/' + f),
    ],
  ],
  [
    anya + 'review.json',
    [
      ...shared,
      ...models,
      'apps/creator/src/runtime/twinTailMotion.ts',
      'packages/character-assembler/src/wind.ts',
      'scripts/anya/anime-review.mjs',
      'scripts/anya/fit_twins.py',
      'styleguard/reference-assets/base-bodies/catalog.json',
      'styleguard/packages/shared-types/preset.ts',
      'styleguard/packages/physics-validator/clips.ts',
      'styleguard/packages/visual-style-validator/anime-v2.ts',
      'styleguard/standards/anime-v2.standard.json',
      'styleguard/reference-assets/animations/locomotion.json',
      ...[
        'comparison.png',
        'lighting.png',
        'portrait.png',
        'wardrobe.png',
        'motion.mp4',
        'motion.png',
        'geometry.png',
        'skeleton.png',
        'presets.png',
      ].map((f) => anya + f),
    ],
  ],
]
for (const [file, required] of manifests)
  it('requires the complete protected inventory in ' + file, () => {
    const report = JSON.parse(read(file).toString())
    function check(hashes: Record<string, string>, load = read) {
      if (JSON.stringify(Object.keys(hashes).sort()) !== JSON.stringify([...required].sort()))
        throw Error('Incomplete evidence')
      for (const name of required) {
        const data = load(name)
        if (!data.length || createHash('sha256').update(data).digest('hex') !== hashes[name])
          throw Error('Stale evidence ' + name)
      }
    }
    expect(report.outcome).toBe('review_required')
    check(report.hashes)
    const missing = { ...report.hashes }
    delete missing[required[0]]
    expect(() => check(missing)).toThrow(/Incomplete/)
    expect(() => check(report.hashes, () => Buffer.from('substituted'))).toThrow(/Stale/)
    expect(() => check({ ...report.hashes, [required[0]]: '0'.repeat(64) })).toThrow(/Stale/)
  })

it('checks the actual V2 skeleton, coverage and unmasked static triangle contacts for every Anya preset', async () => {
  const assets = await Promise.all(
    models.map(async (path) => {
      const bytes = read(path)
      const json = preflight(bytes),
        doc = await decode(bytes)
      return { doc, json, rest: measure(doc, json) }
    }),
  )
  const slots = [undefined, 'anya_low_twins', 'crew_tee', 'hoodie', 'shorts']
  for (const a of assets) expect(bindingDifferences(a.rest, assets[0].rest)).toEqual([])
  for (const { id } of catalog.female.presets) {
    const shapes = assets.map(({ doc, json }, i) => {
      const spec = resolvePreset(id, '2.0.0', slots[i])
      verifyTargets(spec, 'body_female_anya_v2', json.meshes[0].extras.targetNames, spec.ref.morphs)
      return measure(doc, json, spec.ref)
    })
    const [skin, hair, tee, hoodie, shorts] = shapes.map((m, i) =>
      surfaces(m.surfaces.filter((s) => i !== 0 || s.material === 'mat_body_skin')),
    )
    expect(Object.values(reference(shapes[0], skin).available).every(Boolean)).toBe(true)
    const ref = resolvePreset(id, '2.0.0').ref
    const fitted = { ...ref, morphs: { ...ref.morphs, hoodClearance: 1 } }
    const hoodHair = surfaces(measure(assets[1].doc, assets[1].json, fitted).surfaces)
    for (const [a, b] of [
      [skin, tee],
      [skin, shorts],
      [skin, hoodie],
      [hair, tee],
      [hoodHair, hoodie],
      [tee, shorts],
      [hoodie, shorts],
    ]) {
      expect(a.length * b.length).toBeGreaterThan(0)
      expect(contacts(a, b, id, () => 'all')).toMatchObject({ complete: true, pairs: 0 })
    }
  }
})
