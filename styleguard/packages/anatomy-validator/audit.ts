import { exportFittingBody } from '../garment-fitting/export.ts'
import { fittingBody } from '../garment-fitting/body.ts'
import { sections } from '../garment-fitting/sections.ts'
import { topology } from '../compatibility-validator/layers.ts'
import { contacts } from '../compatibility-validator/contacts.ts'
// Offline inventory of the pinned fitting sources. No asset or authoring script is executed.
import fs from 'node:fs'
import { resolvePreset } from '../shared-types/preset.ts'
import { catalog, rig, sha } from '../shared-types/index.ts'
import { decode, measure } from '../gltf-inspector/index.ts'
import { surfaces, reference } from './spatial.ts'

export async function auditReferences(directory?: string) {
  const results = []
  for (const gender of ['male', 'female'] as const) {
    const source = catalog[gender]
    const data = fs.readFileSync('public/references/' + gender + '.glb')
    if ((await sha(data)) !== source.sha256) throw Error('Unpinned reference ' + gender)
    const doc = await decode(data)
    const meshes = doc
      .getRoot()
      .listMeshes()
      .map((m) => ({ extras: m.getExtras() }))
    const named = new Set(meshes.flatMap((m) => (m.extras.targetNames as string[]) ?? []))
    for (const { id } of source.presets) {
      const { ref: preset, inactive } = resolvePreset(id, source.version)
      const body = measure(doc, { meshes }, preset)
      const invalidJoints = Object.keys(rig.hierarchy).filter(
        (key) => !body.bones[key]?.every(Number.isFinite),
      )
      if (invalidJoints.length)
        throw Error('Missing or invalid joint transforms ' + invalidJoints.join(','))
      const skin = surfaces(body.surfaces.filter((s) => s.material === 'mat_body_skin'))
      if (!skin.length) throw Error('Missing labelled skin ' + preset.id)
      const { available, measurements } = reference(body, skin)
      const fit = fittingBody(body, preset, skin)
      const modeled = reference(body, fit.items)
      const self = contacts(fit.items, fit.items, preset.id, modeled.region)
      if (directory) {
        if (!self.complete || self.pairs) throw Error('Unsafe modeled reference ' + preset.id)
        const glb = await exportFittingBody(body, fit, preset)
        fs.writeFileSync(directory + '/' + preset.id + '.glb', glb, { flag: 'wx' })
      }
      results.push({
        modeled: {
          topology: topology(fit.items[0].geometry),
          available: modeled.available,
          shoulders: modeled.measurements.shoulders,
          sections: sections(body, fit),
          selfPairs: self.pairs,
          complete: self.complete,
        },
        id: preset.id,
        sha256: source.sha256,
        version: source.version,
        inactive,
        missingNamedMorphs: Object.keys(preset.morphs).filter((m) => !named.has(m)),
        checkedJoints: Object.keys(rig.hierarchy).length,
        measurements,
        available,
      })
    }
  }
  return results
}
