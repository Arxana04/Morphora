import { it, expect } from 'vitest'
import fs from 'node:fs'
import { Vector3, SkinnedMesh } from 'three'
import { validate } from '../packages/validator-core/index.ts'
import { suite, duration } from '../packages/physics-validator/clips.ts'
import { scene, deform } from '../packages/physics-validator/scene.ts'
import { flags, type Run } from '../packages/physics-validator/motion.ts'
import { preset } from '../packages/shared-types/index.ts'
import crew from '../fixtures/valid/crew.json'
import hair from '../fixtures/motion/strand.json'

const loadReference = async (g: string) => fs.readFileSync('public/references/' + g + '.glb')
const strand = fs.readFileSync('fixtures/motion/strand.vrm')
const bytes = fs.readFileSync('fixtures/valid/crew.glb')
const base = {
  bytes,
  metadata: { ...crew, bodyTypes: ['male_lean'] },
  motion: true,
  filename: 'crew.glb',
  category: 'upper-clothing' as const,
  loadReference,
}
const sample = {
  ...base,
  bytes: strand,
  metadata: hair,
  filename: 'strand.vrm',
  category: 'hair' as const,
}
it('detects motion-only neck and shorts contacts, large arm stretch and clean idle', async () => {
  const r = await validate(base)
  const runs = r.checks.filter((x) => x.ruleId === 'physics.clip').map((x) => x.measuredValue as Run)
  expect(runs).toHaveLength(10)
  expect(runs.flatMap((x) => x.frames)).toHaveLength(105)
  expect(runs.every((r) => r.frames.every((f) => Number.isInteger(f.modeled)))).toBe(true)
  expect(runs.find((r) => r.name === 'Arm raise')!.frames[4].strain['left armpit']).toMatchObject({
    peak: expect.any(Number),
    minimum: expect.any(Number),
    triangle: expect.any(Number),
  })
  expect(runs[0].frames.every((f) => !flags(f).length)).toBe(true)
  const jump = runs.find((r) => r.name === 'Jump')!
  expect(jump.frames[4]).toMatchObject({ skin: 10, layer: 30, regions: { neck: 10, shorts: 30 } })
  expect(jump.frames[4].worstTriangle).toMatchObject({
    draw: 0,
    triangle: expect.any(Number),
    positionMm: jump.frames[4].worst,
  })
  expect(jump.frames[4].worstTriangle?.vertices).toHaveLength(3)
  expect(jump.frames[4].hits.every((h) => h.point.every(Number.isFinite))).toBe(true)
  expect(runs.find((r) => r.name === 'Arm raise')!.frames[4].maxStretch).toBeGreaterThan(5)
  expect(runs.every((r) => r.frames.every((f) => f.complete && !f.self))).toBe(true)
  expect(r.checks.find((x) => x.ruleId === 'physics.simulation')?.status).toBe('skipped')
  expect(r.outcome).toBe('REVIEW_REQUIRED')
}, 60000)
it('agrees with Three.js skinning after morphing and changing pose, including reset', async () => {
  for (const id of ['male_muscular', 'female_athletic']) {
    const { group, animate } = await scene(
      await loadReference(id.startsWith('male') ? 'male' : 'female'),
      preset(id)!,
    )
    const mesh = group
      .getObjectsByProperty('isSkinnedMesh', true)
      .find((o) =>
        (o as SkinnedMesh).material instanceof Array
          ? false
          : (o as any).material.name === 'mat_body_skin',
      ) as SkinnedMesh
    const source = deform(group, (k) => k === 'mat_body_skin')
    const poses = suite(id)
    for (const clip of [poses[3].clip, poses[7].clip, undefined]) {
      animate(clip, clip ? duration(clip) / 2 : 0)
      group.updateMatrixWorld(true)
      source.refit()
      const g = source.items[0].geometry
      for (let i = 0; i < g.index!.count; i += 2413) {
        const k = g.index!.getX(i)
        const actual = new Vector3().fromBufferAttribute(g.attributes.position, k)
        const expected = mesh.getVertexPosition(k, new Vector3()).applyMatrix4(mesh.matrixWorld)
        expect(actual.distanceTo(expected)).toBeLessThan(0.000001)
      }
    }
  }
})
it('runs real spring joints, records changing strand positions and respects the weighted root', async () => {
  const r = await validate(sample)
  const run = r.checks.find(
    (x) => x.ruleId === 'physics.clip' && (x.measuredValue as Run).name === 'Jump',
  )!.measuredValue as Run
  expect(r.checks.find((c) => c.ruleId === 'hair.animation.inputs')).toMatchObject({
    status: 'pass',
    measuredValue: { evidence: [{ profile: 'medium', count: 72, roots: 8, tips: 8 }] },
  })
  expect(run.springJoints).toBe(1)
  expect(run.steps).toBeGreaterThanOrEqual(120)
  expect(run.frames.some((f) => f.springDegrees! > 1 && f.hairDisplacementMm! > 20)).toBe(true)
  expect(run.frames.some((f) => f.deepHair?.deep)).toBe(true)
  expect(run.frames.every((f) => f.springPose?.length === 1 && f.driftMm < 0.1)).toBe(true)
  expect(r.checks.find((x) => x.ruleId === 'physics.simulation')?.status).toBe('pass')
})
it('rejects a strand with a missing motion profile or flexibility stream', async () => {
  for (const key of ['profile', 'stream']) {
    const bytes = edit((_, g) => {
      if (key === 'profile') delete g.meshes[0].extras.hairAnimation
      else delete g.meshes[0].primitives[0].attributes._HAIRFLEX
    })
    const r = await validate({ ...sample, bytes, motion: false })
    expect(r.checks.find((c) => c.ruleId === 'hair.animation.inputs')?.status).toBe('fail')
    expect(r.outcome).toBe('CHANGES_REQUIRED')
  }
})
function edit(change: (s: any, gltf: any) => void) {
  const b = Buffer.from(strand),
    n = b.readUInt32LE(12),
    g = JSON.parse(b.subarray(20, 20 + n).toString())
  change(g.extensions.VRMC_springBone, g)
  const json = Buffer.from(JSON.stringify(g)),
    pad = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32)
  json.copy(pad)
  const out = Buffer.concat([b.subarray(0, 20), pad, b.subarray(20 + n)])
  out.writeUInt32LE(out.length, 8)
  out.writeUInt32LE(pad.length, 12)
  return out
}
it.each([
  [
    'missing node',
    (e: any): void => {
      e.springs[0].joints[0].node = 1000
    },
  ],
  [
    'negative radius',
    (e: any): void => {
      e.colliders[0].shape.sphere.radius = -1
    },
  ],
  [
    'drag out of range',
    (e: any): void => {
      e.springs[0].joints[0].dragForce = 1.1
    },
  ],
  [
    'missing collider',
    (e: any): void => {
      e.colliderGroups[0].colliders = [3]
    },
  ],
] as const)('rejects invalid spring input before simulation · %s', async (_, change) => {
  const r = await validate({ ...sample, bytes: edit(change) })
  expect(r.technicalOutcome).toBe('CHANGES_REQUIRED')
  expect(r.checks.find((x) => x.ruleId === 'physics.metadata')?.status).toBe('fail')
  expect(r.checks.find((x) => x.ruleId === 'physics.motion')?.status).toBe('skipped')
})
it('blocks missing reference motion instead of emitting empty successful clips', async () => {
  const r = await validate({ ...base, loadReference: async () => undefined })
  expect(r.technicalOutcome).toBe('CHANGES_REQUIRED')
  expect(r.checks.find((x) => x.ruleId === 'physics.motion')?.status).toBe('skipped')
  expect(r.checks.some((x) => x.ruleId === 'physics.clip')).toBe(false)
})
