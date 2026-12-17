// Repository integration check. The standalone validator consumes only its pinned catalog.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { preflight, integrity, decode, measure } from './packages/gltf-inspector/index.ts'
import { skeleton } from './packages/rig-validator/index.ts'
import { bindingDifferences } from './packages/compatibility-validator/index.ts'
import { contacts } from './packages/compatibility-validator/contacts.ts'
import { topology } from './packages/compatibility-validator/layers.ts'
import { surfaces, reference } from './packages/anatomy-validator/spatial.ts'
import { catalog, sha } from './packages/shared-types/index.ts'
import { resolvePreset, verifyTargets } from './packages/shared-types/preset.ts'

const files = {
  body_male_alex: 'assets/bodies/male/alex_body.glb',
  body_male_alex_v2: 'review/alex-v2/creator-dev/male_base_v2.glb',
  body_female_anya: 'assets/bodies/female/anya_body.glb',
  body_female_anya_v2: 'assets/bodies/female/female_base_v2.glb',
}
function filename(id, gender, slot) {
  if (!slot) return files[id]
  if (slot === 'anya_low_twins') return 'assets/hair/anya_low_twins.glb'
  if (id === 'body_male_alex_v2') {
    const dir = ['academy_shirt', 'shorts'].includes(slot) ? 'creator-dev' : 'upper-r1/models'
    return 'review/alex-v2/' + dir + '/' + slot + '.glb'
  }
  return 'assets/clothing/' + gender + '/' + slot + '.glb'
}
async function load(file, category) {
  const data = readFileSync('../' + file)
  const json = preflight(data)
  const result = await integrity(data)
  const issues = (result.errorScan ?? result).issues
  if (issues.numErrors) {
    console.error(
      file,
      'GLB errors',
      issues.numErrors,
      issues.messages.find((i) => i.severity === 0)?.code,
    )
    process.exitCode = 1
  }
  const doc = await decode(data)
  const rest = measure(doc, json)
  const checks = await skeleton.validate({ ...rest, category, standard: { skinned: true } })
  const skin = checks.find((c) => c.ruleId === 'rig.skin')
  if (skin.status !== 'pass') {
    console.error(file, skin.measuredValue)
    process.exitCode = 1
  }
  const names = json.meshes[0].extras.targetNames
  for (const n of json.nodes)
    assert(
      (n.weights ?? []).every((w) => w === 0),
      file + ' non-neutral node weights',
    )
  for (const m of doc.getRoot().listMeshes()) {
    for (const p of m.listPrimitives()) {
      for (const semantic of ['NORMAL', 'TEXCOORD_0', 'TEXCOORD_1']) {
        const a = p.getAttribute(semantic)
        if (a) assert(a.getArray().every(Number.isFinite), file + ' invalid ' + semantic)
      }
    }
  }
  for (const m of json.meshes) {
    assert(
      (m.weights ?? []).every((w) => w === 0),
      file + ' non-neutral weights',
    )
    for (const p of m.primitives) {
      assert.equal(p.targets?.length ?? 0, m.extras?.targetNames?.length ?? 0, file)
      assert(p.attributes.NORMAL !== undefined, file)
      if (p.attributes.TEXCOORD_0 === undefined) {
        console.warn(file, 'no UV0', p.material)
        assert(!JSON.stringify(json.materials[p.material]).includes('Texture'), file)
      }
    }
  }
  console.log(
    JSON.stringify({
      file,
      sha256: await sha(data),
      warnings: [...new Set(result.issues.messages.map((m) => m.code))],
      skin: skin.measuredValue,
      materials: rest.surfaces.map((s) => s.material),
      topology: rest.surfaces.map((s) => topology(s.geometry)),
    }),
  )
  return { rest, names, digest: await sha(data), shape: (ref) => measure(doc, json, ref) }
}
function pairs(a, b) {
  assert(a?.length && b?.length, 'Missing collision surface')
  const hit = contacts(a, b, 'audit', () => 'all')
  if (!hit.complete) {
    process.exitCode = 1
    return 'inconclusive'
  }
  return hit.pairs
}
for (const [gender, group] of Object.entries(catalog)) {
  for (const [version, revision] of Object.entries(group.revisions)) {
    const id = revision.id
    const assets = {}
    for (const slot of ['', ...Object.keys(revision.slots)]) {
      const file = filename(id, gender, slot)
      assets[slot] = await load(file, slot ? 'clothing' : 'body')
      if (!slot && version === group.version) assert.equal(assets[slot].digest, group.sha256)
      const differences = bindingDifferences(assets[slot].rest, assets[''].rest)
      if (differences.length) console.warn(file, 'bind differences', differences)
      assert.deepEqual(differences, [], file)
    }
    for (const preset of [null, ...group.presets]) {
      const models = {}
      const incompatible = []
      for (const [slot, asset] of Object.entries(assets)) {
        if (preset && slot && !revision.slotPresets[slot].includes(preset.id)) {
          incompatible.push(slot)
          assert.throws(() => resolvePreset(preset.id, version, slot), /Incompatible slot/)
        } else if (preset) {
          const spec = resolvePreset(preset.id, version, slot || undefined)
          verifyTargets(spec, id, asset.names, spec.ref.morphs)
          for (const key of asset.names)
            if (revision.parameters.some((p) => p.key === key))
              assert(spec.targets.includes(key), slot + '/' + key)
        }
        // All pieces inherit the BODY skeleton, including those with partial morph sets.
        const ref = preset && resolvePreset(preset.id, version).ref
        const model = ref ? asset.shape(ref) : asset.rest
        assert(Object.values(model.bones).every((m) => m.every(Number.isFinite)))
        if (slot)
          for (const k of Object.keys(model.bones))
            if (models[''].bones[k] && gender === 'female')
              assert.deepEqual(model.bones[k], models[''].bones[k], slot + '/' + k)
        models[slot] = model
      }
      const mesh = Object.fromEntries(
        Object.entries(models).map(([slot, m]) => [
          slot,
          surfaces(
            m.surfaces.filter((s) => slot || s.material === 'mat_body_skin'),
            3,
          ),
        ]),
      )
      const skin = mesh['']
      const coverage = reference(models[''], skin).available
      const summary = {
        id,
        incompatible,
        preset: preset?.id ?? 'neutral',
        coverage,
        skinSelf: pairs(skin, skin),
      }
      for (const slot of Object.keys(revision.slots)) {
        summary[slot] = pairs(skin, mesh[slot])
        if (summary[slot] && !incompatible.includes(slot)) process.exitCode = 1
      }
      if (summary.skinSelf || !Object.values(coverage).every(Boolean)) process.exitCode = 1
      if (mesh.anya_low_twins) {
        const ref = preset
          ? resolvePreset(preset.id, version).ref
          : {
              proportions: Object.fromEntries(group.proportions.map((p) => [p.key, p.neutral])),
              morphs: {},
            }
        const hoodHair = surfaces(
          assets.anya_low_twins.shape({ ...ref, morphs: { ...ref.morphs, hoodClearance: 1 } }).surfaces,
        )
        summary.twinsTee = pairs(mesh.anya_low_twins, mesh.crew_tee)
        summary.twinsHood = pairs(hoodHair, mesh.hoodie)
        summary.teeShorts = pairs(mesh.crew_tee, mesh.shorts)
        summary.hoodShorts = pairs(mesh.hoodie, mesh.shorts)
        assert(Object.values(coverage).every(Boolean))
        for (const key of [
          'crew_tee',
          'shorts',
          'hoodie',
          'twinsTee',
          'twinsHood',
          'teeShorts',
          'hoodShorts',
        ])
          assert.equal(summary[key], 0, JSON.stringify(summary))
      }
      console.log(JSON.stringify(summary))
    }
  }
}
