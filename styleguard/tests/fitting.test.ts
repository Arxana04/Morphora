import { exportFittingBody } from '../packages/garment-fitting/export.ts'
import { it, expect } from 'vitest'
import fs from 'node:fs'
import {
  BoxGeometry,
  PlaneGeometry,
  Float32BufferAttribute,
  BufferGeometry,
  Vector3,
  type BufferGeometry as Geometry,
} from 'three'
import { clearance, topology, inspectStack, order } from '../packages/compatibility-validator/layers.ts'
import { surfaces } from '../packages/anatomy-validator/spatial.ts'
import { fabric, defaults } from '../packages/anatomy-validator/fabric.ts'
import { metadata, preset, type Model } from '../packages/shared-types/index.ts'
import { fitVariant, mannequin, transfer } from '../packages/garment-fitting/prepare.ts'
import { coveredFaces } from '../packages/garment-fitting/mask.ts'
import { decode } from '../packages/gltf-inspector/index.ts'
import crew from '../fixtures/valid/crew.json'
const mesh = (geometry: Geometry) =>
  surfaces([{ geometry, material: 'opaque', name: 'panel', skinned: false }])
const box = (size: number) => mesh(new BoxGeometry(size, size, size))
const region = () => 'waistband'

it('distinguishes containment, contact and open-layer uncertainty without triangle crossings', () => {
  const body = box(1)
  const small = clearance(box(0.8), body, 'test', region)
  expect(small.crossings.pairs).toBe(0)
  expect(small.penetrating).toBe(12)
  expect(small.depthMm).toBe(100)
  expect(small.estimatedAreaMm2).toBe(3840000)
  expect(clearance(box(1.0002), body, 'test', region).finding).toBe('contact')
  const sheet = new PlaneGeometry(1, 1)
  expect(topology(sheet).closed).toBe(false)
  expect(clearance(box(0.1), mesh(sheet.translate(0, 0, 0.2)), 'test', region).depthMm).toBeNull()
  expect(clearance(box(0.2), body, 'test', region).markers[0]).toMatchObject({
    region: 'waistband',
    triangle: 0,
  })
})
it('checks every pair across all six layer roles and preserves same-role ordering', () => {
  const layers = order.map((kind, i) => ({ kind, name: kind, items: box(0.1 + i * 0.01) }))
  const stack = inspectStack([layers[0], ...layers.slice(1).reverse()], 'test', region)
  expect(stack.pairs).toHaveLength(15)
  expect(stack.pairs.at(-1)).toMatchObject({ outer: 'accessory', inner: 'armor', minimumMm: 5 })
  expect(stack.pairs.every((p) => p.finding === 'sampled separation')).toBe(true)
  expect(() => inspectStack([layers[0], layers[0]], 'test', region)).toThrow()
})
it('rejects a cutout or a reversed panel and keeps only continuously covered skin faces', () => {
  const tri = (x: number) =>
    new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute([x, 0, 0, x + 0.01, 0, 0, x, 0.01, 0], 3),
    )
  const body = mesh(tri(0))
  const panel = mesh(new PlaneGeometry(1, 1).translate(0.1, 0, 0.01))
  expect(coveredFaces(body, panel)).toEqual([[0]])
  const hole = mesh(new PlaneGeometry(0.004, 0.004).translate(0.003, 0.003, 0.01))
  expect(coveredFaces(body, hole)).toEqual([[]])
  expect(coveredFaces(body, panel, [[]])).toEqual([[]])
  expect(
    coveredFaces(body, mesh(new PlaneGeometry(1, 1).rotateY(Math.PI).translate(0.1, 0, 0.01))),
  ).toEqual([[]])
})
it('uses material and cut for crease thresholds with localized, reviewable evidence', () => {
  const g = new BufferGeometry()
    .setAttribute(
      'position',
      new Float32BufferAttribute([0, 0, 0, 0.1, 0, 0, 0, 0.1, 0, 0, -0.1, 0.075], 3),
    )
    .setIndex([0, 1, 2, 1, 0, 3])
  const bones = Object.fromEntries(
    ['LeftUpperArm', 'Hips', 'Spine'].map((k) => [k, new Array(16).fill(0)]),
  )
  const sample = (cut: typeof defaults.cut) =>
    fabric(mesh(g), { bones } as Model, 'test', { ...defaults, cut }, false)[0]
  expect(sample('compression').measuredValue).toMatchObject({ count: 0 })
  expect(sample('regular')).toMatchObject({
    status: 'review_required',
    measuredValue: { count: 1, markers: [{ triangle: 1, angle: 37, rank: 'primary' }] },
  })
})
it('exports a separate bounded fitted revision without regressing contact or changing the source rig, UVs, morphs and weights', async () => {
  const bytes = fs.readFileSync('fixtures/valid/crew.glb')
  const m = await mannequin(fs.readFileSync('public/references/male.glb'), preset('male_lean')!)
  const glb = await exportFittingBody(m.body, m.fit, m.ref)
  const restored = (await decode(glb)).getRoot()
  expect(restored.listMeshes()).toHaveLength(1)
  expect(restored.listSkins()[0].listJoints()).toHaveLength(26)
  expect(restored.listMeshes()[0].getExtras()).toMatchObject({ preset: 'male_lean', review: 'modeled' })
  const fitted = await fitVariant(bytes, metadata.parse(crew), m)
  const relaxed = await fitVariant(bytes, metadata.parse(crew), m, 'relax')
  expect(relaxed.outputHash).not.toBe(fitted.outputHash)
  expect(relaxed.after!.self).toBe(0)
  expect(fitted.sourceHash).not.toBe(fitted.outputHash)
  expect(fitted.variant.bodyTypes).toEqual(['male_lean'])
  expect(fitted.before.self).toBe(0)
  expect(fitted.after!.self).toBe(0)
  expect(fitted.after!.area).toBeLessThan(fitted.before.area)
  expect(fitted.after!.depth).toBeLessThanOrEqual(fitted.before.depth)
  const [a, b] = await Promise.all(
    [bytes, fitted.output].map(async (data) => (await decode(data)).getRoot()),
  )
  const p = a.listMeshes()[0].listPrimitives()[0],
    q = b.listMeshes()[0].listPrimitives()[0]
  for (const key of ['TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'])
    expect(q.getAttribute(key)?.getArray()).toEqual(p.getAttribute(key)?.getArray())
  expect(q.getIndices()!.getArray()).toEqual(p.getIndices()!.getArray())
  expect(q.listTargets()).toHaveLength(6)
  expect(
    b
      .listSkins()[0]
      .listJoints()
      .map((j) => j.getName()),
  ).toEqual(
    a
      .listSkins()[0]
      .listJoints()
      .map((j) => j.getName()),
  )
  const query = m.fit.items[0].tree.closestPointToPoint(new Vector3(0.13, 1.28, 0))!
  const weights = transfer(m.fit, query.faceIndex, query.point)
  expect(weights.reduce((n, w) => n + w.weight, 0)).toBeCloseTo(1)
  expect(weights.length).toBeLessThanOrEqual(4)
  for (const w of weights) expect(m.body.bones[w.name]).toBeDefined()
}, 60000)
