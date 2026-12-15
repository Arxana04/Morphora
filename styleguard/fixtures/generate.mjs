// Synthetic containers for parser tests. No design or approval labels are implied.
import fs from 'node:fs'
const bytes = fs.readFileSync(new URL('valid/crew.glb', import.meta.url))
const len = bytes.readUInt32LE(12)
function make(name, patch) {
  const g = JSON.parse(bytes.subarray(20, 20 + len).toString())
  const binary = Buffer.from(bytes.subarray(20 + len))
  patch(g, binary.subarray(8))
  const data = Buffer.from(JSON.stringify(g)),
    padded = Buffer.alloc(Math.ceil(data.length / 4) * 4, 32)
  data.copy(padded)
  const out = Buffer.concat([bytes.subarray(0, 20), padded, binary])
  out.writeUInt32LE(out.length, 8)
  out.writeUInt32LE(padded.length, 12)
  fs.writeFileSync(new URL(name, import.meta.url), out)
}
make('valid/humanoid.vrm', (g) => {
  const humanBones = {}
  for (const [node, b] of g.nodes.entries()) {
    if (
      !/^(Hips|Spine|Chest|Neck|Head|UpperChest|Jaw|(Left|Right)(Eye|UpperArm|UpperLeg|LowerLeg|LowerArm|Hand|Foot|Shoulder|Toes))$/.test(
        b.name,
      )
    )
      continue
    humanBones[b.name[0].toLowerCase() + b.name.slice(1)] = { node }
  }
  g.extensionsUsed = ['VRMC_vrm']
  g.extensions = {
    VRMC_vrm: {
      specVersion: '1.0',
      meta: {
        name: 'Humanoid mapping test',
        authors: ['Morphora'],
        licenseUrl: 'https://vrm.dev/licenses/1.0/',
      },
      humanoid: { humanBones },
    },
  }
})
const meta = JSON.parse(fs.readFileSync(new URL('valid/crew.json', import.meta.url)))
meta.bodyTypes = ['male_lean']
fs.writeFileSync(
  new URL('valid/humanoid.json', import.meta.url),
  JSON.stringify({ ...meta, id: 'test_vrm', name: 'Humanoid mapping test' }, null, 2) + '\n',
)
make('invalid/metallic.glb', (g) => {
  g.materials[0].pbrMetallicRoughness.metallicFactor = 1
})
for (const id of ['metallic', 'corrupt', 'weights'])
  fs.writeFileSync(
    new URL('invalid/' + id + '.json', import.meta.url),
    JSON.stringify(meta, null, 2) + '\n',
  )

// Keep the same skeleton and morphs. Narrow both sleeves and tuck the hem through the shorts.
fs.mkdirSync(new URL('fit/', import.meta.url), { recursive: true })
make('fit/intersecting.glb', (g, data) => {
  const a = g.accessors[g.meshes[0].primitives[0].attributes.POSITION]
  const view = g.bufferViews[a.bufferView]
  if (a.componentType !== 5126 || a.type !== 'VEC3' || (view.byteStride ?? 12) !== 12)
    throw Error('Unexpected position format')
  const pos = new Float32Array(
    data.buffer,
    data.byteOffset + (view.byteOffset ?? 0) + (a.byteOffset ?? 0),
    a.count * 3,
  )
  a.min = [Infinity, Infinity, Infinity]
  a.max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < pos.length; i += 3) {
    const y = pos[i + 1]
    pos[i] *= y > 1.1 ? 0.87 : y < 1 ? 0.82 : 1
    if (y < 1) {
      pos[i + 1] -= 0.035
      pos[i + 2] *= 0.82
    }
    for (let j = 0; j < 3; j++) {
      a.min[j] = Math.min(a.min[j], pos[i + j])
      a.max[j] = Math.max(a.max[j], pos[i + j])
    }
  }
})
fs.writeFileSync(
  new URL('fit/intersecting.json', import.meta.url),
  JSON.stringify({ ...meta, id: 'clipping_test', name: 'Intersection test' }, null, 2) + '\n',
)
