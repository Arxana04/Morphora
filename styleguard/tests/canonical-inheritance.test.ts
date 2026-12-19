import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import inventory from '../standards/canonical-inheritance.standard.json'
import rig from '../standards/rig.standard.json'
import catalog from '../reference-assets/base-bodies/catalog.json'

const workspace = new URL('../../', import.meta.url)
const standalone = !existsSync(new URL('assets/registry.json', workspace))

it('keeps both technical references independent of Creator preview revisions', () => {
  expect(inventory.inheritApprovals).toBe(false)
  expect(inventory.rig).toBe(rig.version)
  for (const gender of ['male', 'female'] as const) {
    const entries = inventory.foundations.filter(f => f.gender === gender)
    const ref = catalog[gender]
    expect(entries).toHaveLength(2)
    expect(entries).toContainEqual(expect.objectContaining({
      role: 'technical-reference', path: 'assets/' + ref.body,
      version: ref.version, sha256: ref.sha256,
    }))
    const preview = entries.find(f => f.role === 'development-preview')!
    expect(preview.version).not.toBe(ref.version)
    expect(preview.sha256).not.toBe(ref.sha256)
    if (gender === 'female') {
      const anya = catalog.female.revisions['2.0.0']
      expect(preview.path).toBe('assets/' + anya.body)
      expect(preview.sha256).toBe(anya.sha256)
    }
  }
})

for (const entry of inventory.foundations) {
  // Standalone releases ship the v1 references only. Never substitute them for v2.
  const preview = entry.role === 'development-preview'
  it.skipIf(standalone && preview)(entry.id + ' matches its pinned GLB and rig', () => {
    const file = standalone
      ? new URL('../reference-assets/base-bodies/' + entry.gender + '.glb', import.meta.url)
      : new URL(entry.path, workspace)
    const bytes = readFileSync(file)
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(entry.sha256)
    const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
    const skin = gltf.skins[0]
    expect(skin.joints).toHaveLength(entry.jointCount)
    expect(gltf.accessors[skin.inverseBindMatrices].count).toBe(entry.jointCount)
    const names = skin.joints.map((id: number) => gltf.nodes[id].name)
    expect(names).toEqual(expect.arrayContaining(Object.keys(rig.hierarchy)))
    const body = gltf.meshes[0]
    expect(body.extras.targetNames).toEqual(entry.morphs)
    expect(body.primitives[0].targets).toHaveLength(entry.morphs.length)
    expect(Object.keys(body.primitives[0].attributes)).toEqual(
      expect.arrayContaining(['POSITION', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0']),
    )
  })
}
