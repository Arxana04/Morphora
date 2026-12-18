// Tiny weighted strand on the fixture's humanoid rig. Exercises a real VRM 1
// spring and sphere collider without requiring a redistributed hairstyle.
import fs from 'node:fs'
import { WebIO } from '@gltf-transform/core'
const io = new WebIO(),
  doc = await io.readBinary(fs.readFileSync('fixtures/valid/crew.glb'))
const root = doc.getRoot(),
  buffer = root.listBuffers()[0],
  node = root.listNodes().find((n) => n.getMesh())
const mesh = node.getMesh()
for (const p of mesh.listPrimitives()) p.dispose()
mesh.setExtras({ hairAnimation: { profile: 'medium' } }).setWeights([]).setName('Strand')
node.setName('Strand')
const hair = root.listNodes().find((n) => n.getName() === 'Hair'),
  head = root.listNodes().find((n) => n.getName() === 'Head')
const tip = doc.createNode('Tip').setTranslation([0, -0.08, -0.16])
hair.addChild(tip)
const position = [],
  normal = [],
  uv = [],
  flex = [],
  weights = [],
  joints = [],
  index = []
const skin = node.getSkin().listJoints()
for (let k = 0; k <= 8; k++) {
  const t = k / 8,
    r = 0.013 * (1 - 0.85 * t)
  for (let j = 0; j < 8; j++) {
    const a = (j * Math.PI) / 4
    position.push(r * Math.cos(a), 1.577 - 0.13 * t * t + r * Math.sin(a), -0.02 - 0.16 * t)
    normal.push(Math.cos(a), Math.sin(a), 0)
    uv.push(j / 8, t)
    flex.push(t)
    const w = Math.min(1, t * 2)
    joints.push(w ? skin.indexOf(hair) : 0, w < 1 ? skin.indexOf(head) : 0, 0, 0)
    weights.push(w, 1 - w, 0, 0)
    if (k) {
      const b = k * 8 + j,
        c = k * 8 + ((j + 1) % 8)
      index.push(b - 8, b, c, c, c - 8, b - 8)
    }
  }
}
const attr = (type, values, T = Float32Array) =>
  doc.createAccessor().setBuffer(buffer).setType(type).setArray(new T(values))
mesh.addPrimitive(
  doc
    .createPrimitive()
    .setMaterial(root.listMaterials()[0])
    .setAttribute('POSITION', attr('VEC3', position))
    .setAttribute('_HAIRFLEX', attr('SCALAR', flex))
    .setAttribute('NORMAL', attr('VEC3', normal))
    .setAttribute('TEXCOORD_0', attr('VEC2', uv))
    .setAttribute('JOINTS_0', attr('VEC4', joints, Uint16Array))
    .setAttribute('WEIGHTS_0', attr('VEC4', weights))
    .setIndices(attr('SCALAR', index, Uint16Array)),
)
for (const a of root.listAccessors()) if (!a.listParents().some((p) => p !== root)) a.dispose()
const bytes = Buffer.from(await io.writeBinary(doc)),
  len = bytes.readUInt32LE(12),
  g = JSON.parse(bytes.subarray(20, 20 + len))
const id = (n) => g.nodes.findIndex((node) => node.name === n)
const vrm = fs.readFileSync('fixtures/valid/humanoid.vrm')
const mapping = JSON.parse(vrm.subarray(20, 20 + vrm.readUInt32LE(12))).extensions.VRMC_vrm
g.extensionsUsed = ['VRMC_vrm', 'VRMC_springBone']
g.extensions = {
  VRMC_vrm: mapping,
  VRMC_springBone: {
    specVersion: '1.0',
    colliders: [{ node: id('Head'), shape: { sphere: { offset: [0, 0.07, 0], radius: 0.085 } } }],
    colliderGroups: [{ colliders: [0] }],
    springs: [
      {
        name: 'Strand',
        joints: [
          {
            node: id('Hair'),
            dragForce: 0.45,
            stiffness: 1.6,
            gravityDir: [0, -1, 0],
            gravityPower: 0.3,
            hitRadius: 0.006,
          },
          { node: id('Tip') },
        ],
        colliderGroups: [0],
      },
    ],
  },
}
const data = Buffer.from(JSON.stringify(g)),
  pad = Buffer.alloc(Math.ceil(data.length / 4) * 4, 32)
data.copy(pad)
const out = Buffer.concat([bytes.subarray(0, 20), pad, bytes.subarray(20 + len)])
out.writeUInt32LE(out.length, 8)
out.writeUInt32LE(pad.length, 12)
fs.mkdirSync('fixtures/motion', { recursive: true })
fs.writeFileSync('fixtures/motion/strand.vrm', out)
const meta = JSON.parse(fs.readFileSync('fixtures/valid/crew.json'))
fs.writeFileSync(
  'fixtures/motion/strand.json',
  JSON.stringify(
    {
      ...meta,
      id: 'spring_test',
      name: 'Spring strand',
      category: 'hair',
      bodyTypes: ['male_lean'],
      requiredMorphs: [],
      materialProfile: 'hair',
      physicsProfile: 'spring-bone',
    },
    null,
    2,
  ) + '\n',
)
