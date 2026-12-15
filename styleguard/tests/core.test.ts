import { it, expect } from 'vitest'
import fs from 'node:fs'
import { generateKeyPairSync, sign } from 'node:crypto'
import { Registry, validate, type Input } from '../packages/validator-core/index.ts'
import { rule, issue, catalog } from '../packages/shared-types/index.ts'
import { standards } from '../packages/shared-types/standards.ts'
import { verifyApproval, reviewPayload } from '../packages/report-generator/approval.ts'
import sample from '../fixtures/valid/crew.json'
import bad from '../fixtures/invalid/metadata.json'
const meta = { ...sample, bodyTypes: ['male_lean'] }
const read = (name: string) => fs.readFileSync('fixtures/' + name)
const input: Input = {
  category: 'upper-clothing',
  filename: 'crew.glb',
  bytes: read('valid/crew.glb'),
  metadata: meta,
  loadReference: async (g) => fs.readFileSync('public/references/' + g + '.glb'),
}
function edit(fn: (j: any) => void) {
  const b = Buffer.from(input.bytes),
    l = b.readUInt32LE(12),
    g = JSON.parse(b.subarray(20, 20 + l).toString())
  fn(g)
  const data = Buffer.from(JSON.stringify(g)),
    json = Buffer.alloc(Math.ceil(data.length / 4) * 4, 32)
  data.copy(json)
  const out = Buffer.concat([b.subarray(0, 20), json, b.subarray(20 + l)])
  out.writeUInt32LE(out.length, 8)
  out.writeUInt32LE(json.length, 12)
  return out
}
it('measures actual geometry, binds and references and keeps approval separate', async () => {
  const r = await validate(input)
  expect(r.technicalOutcome).toBe('PASS_TECHNICAL')
  expect(r.outcome).toBe('REVIEW_REQUIRED')
  expect(r.khronos.issues.numErrors).toBe(0)
  const metric = r.checks.find((x) => x.ruleId === 'geometry.metrics')
  expect(metric?.measuredValue).toMatchObject({
    vertices: 2426,
    triangles: 4704,
    components: 1,
    degenerate: 0,
  })
  expect(r.checks.find((x) => x.ruleId === 'compatibility.surface')?.status).toBe('pass')
  expect(r.checks.find((x) => x.ruleId === 'physics.motion')?.status).toBe('skipped')
  expect(r.assetHash).toMatch(/^[a-f0-9]{64}$/)
  expect(() => verifyApproval(r, 'client', new Uint8Array(), new Map())).toThrow()
})
it('fails missing and substituted reference bodies without inventing results', async () => {
  for (const loadReference of [undefined, async () => input.bytes]) {
    const r = await validate({ ...input, loadReference })
    expect(r.outcome).toBe('CHANGES_REQUIRED')
    expect(r.checks.find((x) => x.ruleId === 'compatibility.surface')?.status).toBe('skipped')
  }
})
it('uses configurable warning budgets and versioned custom rules', async () => {
  const registry = new Registry().register(
    rule('custom', 'Test plugin', () => [issue('custom.match', 'pass', 'Reached plugin')], [
      'upper-clothing',
    ]),
  )
  const r = await validate(
    { ...input, standard: { ...standards['upper-clothing'], maxTriangles: 100 } },
    registry,
  )
  expect(r.checks.find((x) => x.ruleId === 'geometry.triangle-budget')).toMatchObject({
    severity: 'warning',
    status: 'fail',
    measuredValue: 4704,
  })
  expect(r.ruleVersions.custom).toBe('1.0.0')
  expect(r.technicalOutcome).toBe('PASS_TECHNICAL')
})
it.each([
  ['truncation', { bytes: read('invalid/corrupt.glb') }, 'file.container'],
  ['zero weights', { bytes: read('invalid/weights.glb') }, 'file.khronos'],
  ['invalid metadata', { metadata: bad }, 'metadata.schema'],
  ['forged approval', { metadata: { ...meta, approved: true } }, 'metadata.schema'],
  [
    'external image',
    { bytes: edit((g) => (g.images = [{ uri: 'https://invalid.example/a.png' }])) },
    'file.container',
  ],
  ['missing VRM extension', { filename: 'crew.vrm' }, 'file.decode'],
  ['bad joint name', { bytes: edit((g) => (g.nodes[3].name = 'Wrong')) }, 'rig.skin'],
  ['wrong rest pose', { bytes: edit((g) => (g.nodes[17].translation[0] += 0.1)) }, 'compatibility.bind'],
  [
    'metallic fabric',
    { bytes: edit((g) => (g.materials[0].pbrMetallicRoughness.metallicFactor = 1)) },
    'material.profile',
  ],
  ['false morph claim', { metadata: { ...meta, requiredMorphs: ['missing'] } }, 'geometry.morphs'],
  ['missing spring', { metadata: { ...meta, physicsProfile: 'spring-bone' } }, 'physics.metadata'],
] as const)('blocks %s', async (_, patch, id) => {
  const r = await validate({ ...input, ...patch })
  expect(r.outcome).toBe('CHANGES_REQUIRED')
  expect(r.checks.find((x) => x.ruleId === id)?.status).toBe('fail')
})
it('rejects a signed report without complete render evidence', async () => {
  const r = await validate(input)
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const sig = sign(null, reviewPayload(r), privateKey)
  expect(() => verifyApproval(r, 'maintainer', sig, new Map([['maintainer', publicKey]]))).toThrow()
})
it('reads VRM 1.0 humanoid mappings on canonical geometry, rejects broken references', async () => {
  const vrm = (invalid: boolean) =>
    edit((g) => {
      const humanBones = Object.fromEntries(
        g.nodes
          .slice(1, 58)
          .filter((n: any) => /^(Hips|Spine|Head|Left|Right)/.test(n.name))
          .map((n: any) => [n.name[0].toLowerCase() + n.name.slice(1), { node: g.nodes.indexOf(n) }]),
      )
      if (invalid) humanBones.hips.node = 2000
      g.extensionsUsed = ['VRMC_vrm']
      g.extensions = {
        VRMC_vrm: {
          specVersion: '1.0',
          meta: { name: 'Test', authors: ['Test'] },
          humanoid: { humanBones },
        },
      }
    })
  for (const invalid of [true, false]) {
    const r = await validate({ ...input, filename: 'test.vrm', bytes: vrm(invalid) })
    expect(r.technicalOutcome).toBe(invalid ? 'CHANGES_REQUIRED' : 'PASS_TECHNICAL')
  }
})
it('checks each claimed preset and preserves evidence for a missing one', async () => {
  const r = await validate({
    ...input,
    metadata: { ...meta, bodyTypes: ['male_lean', 'male_muscular', 'unavailable'] },
  })
  expect(Object.keys(r.references)).toEqual(['male_lean', 'male_muscular'])
  expect(r.checks.filter((x) => x.ruleId === 'compatibility.surface').map((x) => x.status)).toEqual([
    'pass',
    'pass',
    'skipped',
  ])
  expect(r.technicalOutcome).toBe('CHANGES_REQUIRED')
})
it('supports a rigid socket without demanding a skin and tests both reference bodies', async () => {
  const bytes = edit((g) => {
    g.scenes[0].nodes = [62]
    delete g.nodes[62].skin
    g.nodes[62].scale = [0.03, 0.03, 0.03]
    const p = g.meshes[0].primitives[0]
    delete p.attributes.JOINTS_0
    delete p.attributes.WEIGHTS_0
    delete g.skins
  })
  const r = await validate({
    ...input,
    bytes,
    category: 'accessory',
    metadata: {
      ...meta,
      category: 'accessory',
      sockets: ['socket_head_top'],
      bodyTypes: [...catalog.male.presets, ...catalog.female.presets].map((p) => p.id),
    },
  })
  expect(r.technicalOutcome).toBe('PASS_TECHNICAL')
  expect(Object.keys(r.references)).toHaveLength(10)
  expect(r.checks.filter((x) => x.ruleId === 'anatomy.socket-distance')).toHaveLength(10)
  expect(r.checks.filter((x) => x.ruleId === 'anatomy.reference')).toHaveLength(10)
  expect(r.checks.find((x) => x.ruleId === 'rig.skin')?.status).toBe('skipped')
})
