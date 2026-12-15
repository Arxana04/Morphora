// Offline inventory of the pinned fitting sources. No asset or authoring script is executed.
import fs from 'node:fs'
import { catalog, rig, sha } from '../shared-types/index.ts'
import { decode, measure } from '../gltf-inspector/index.ts'
import { surfaces, reference } from './spatial.ts'

export async function auditReferences() {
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
    for (const preset of source.presets) {
      const body = measure(doc, { meshes }, preset)
      const invalidJoints = Object.keys(rig.hierarchy).filter(
        (key) => !body.bones[key]?.every(Number.isFinite),
      )
      if (invalidJoints.length)
        throw Error('Missing or invalid joint transforms ' + invalidJoints.join(','))
      const skin = surfaces(body.surfaces.filter((s) => s.material === 'mat_body_skin'))
      if (!skin.length) throw Error('Missing labelled skin ' + preset.id)
      const { available, measurements } = reference(body, skin)
      results.push({
        id: preset.id,
        sha256: source.sha256,
        version: source.version,
        missingNamedMorphs: Object.keys(preset.morphs).filter((m) => !named.has(m)),
        checkedJoints: Object.keys(rig.hierarchy).length,
        measurements,
        available,
      })
    }
  }
  return results
}
