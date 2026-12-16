import { it, expect } from 'vitest'
import fs from 'node:fs'
import {
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  CylinderGeometry,
  SphereGeometry,
} from 'three'
import { validate } from '../packages/validator-core/index.ts'
import { decode, measure } from '../packages/gltf-inspector/index.ts'
import { fit } from '../packages/anatomy-validator/fit.ts'
import { surfaces, reference, joint, limits } from '../packages/anatomy-validator/spatial.ts'
import { contacts } from '../packages/compatibility-validator/contacts.ts'
import { catalog, type Category, type ValidationIssue } from '../packages/shared-types/index.ts'
import { fitData, fitChecks } from '../apps/validator-dashboard/fit.tsx'
import crew from '../fixtures/valid/crew.json'
import clipping from '../fixtures/fit/intersecting.json'

const loadReference = async (g: string) => fs.readFileSync('public/references/' + g + '.glb')
async function base(g: 'male' | 'female') {
  const doc = await decode(await loadReference(g))
  const body = measure(doc, {
    meshes: doc
      .getRoot()
      .listMeshes()
      .map((m) => ({ extras: m.getExtras() })),
  })
  const skin = surfaces(body.surfaces.filter((s) => s.material === 'mat_body_skin'))
  return { body, skin, ref: reference(body, skin) }
}
const male = await base('male')
const meshes = (...shapes: BufferGeometry[]) =>
  surfaces(shapes.map((geometry) => ({ geometry, material: 'sample', name: 'part', skinned: false })))
const probe = (category: Category, asset: ReturnType<typeof surfaces>, { body, skin, ref } = male) =>
  fit(category, 'test', body, body, ref, asset, skin)
const check = (items: ValidationIssue[], id: string) => items.find((x) => x.ruleId === id)!
const scan = (file: string, metadata: typeof crew) =>
  validate({
    category: 'upper-clothing',
    filename: file + '.glb',
    metadata,
    bytes: fs.readFileSync('fixtures/' + file + '.glb'),
    loadReference,
  })

it('compares each rim to morphed skin, retains raw joint offsets and skips missing torso clearance', async () => {
  const r = await scan('valid/crew', crew)
  expect(Object.keys(r.references).sort()).toEqual(catalog.male.presets.map((p) => p.id).sort())
  expect(r.ruleVersions.anatomy).toBe(limits.version)
  for (const id of crew.bodyTypes) {
    const items = fitChecks(r.checks, id)
    expect(check(items, 'anatomy.openings')).toMatchObject({
      status: 'pass',
      measuredValue: { count: 4, outside: 0 },
    })
    expect(check(items, 'anatomy.coverage').status).toBe('review_required')
    expect(check(items, 'anatomy.clearance-chest')).toMatchObject({
      status: 'skipped',
      measuredValue: { clearanceMm: null },
    })
    for (const key of ['surface', 'self', 'layer'])
      expect(check(items, 'compatibility.' + key)).toMatchObject({
        status: 'pass',
        measuredValue: { pairs: 0, complete: true },
      })
  }
  const m = fitChecks(r.checks, 'male_muscular')
  expect(check(m, 'anatomy.openings').measuredValue).toMatchObject({
    rims: expect.arrayContaining([
      expect.objectContaining({ type: 'Left sleeve', skinOffsetMm: 4.3, axisOffsetMm: 73.2 }),
    ]),
  })
  expect(fitData(m).guides.segments.length).toBeGreaterThan(0)
})

it('locates both arm contacts and shorts contacts on a modified skinned GLB', async () => {
  const r = await scan('fit/intersecting', clipping)
  const items = fitChecks(r.checks, 'male_lean')
  expect(check(items, 'compatibility.surface')).toMatchObject({
    status: 'fail',
    severity: 'warning',
    measuredValue: { regions: { 'left arm': 14, 'right arm': 14, neck: 5 }, affectedTriangles: 30 },
  })
  expect(check(items, 'compatibility.layer')).toMatchObject({
    status: 'fail',
    measuredValue: { pairs: 219 },
  })
  const d = fitData(items)
  expect(d.pairs).toBe(252)
  expect(d.guides.contacts.length).toBeGreaterThan(2)
  expect(d.guides.contacts.every((p) => p.length === 3 && p.every(Number.isFinite))).toBe(true)
  expect(r.outcome).toBe('REVIEW_REQUIRED')
})

it('distinguishes overlapping bounds, crossing triangles, adjacency and truncated scans', () => {
  const tri = (points: number[]) =>
    new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3))
  const a = [0, 0, 0, 1, 0, 0, 0, 1, 0],
    b = [0.2, 0.2, -1, 0.2, 0.2, 1, 0.5, 0.2, 0]
  const asset = meshes(tri(a)),
    other = meshes(tri([0.8, 0.8, 0, 1, 0.8, 0, 0.8, 1, 0]))
  const region = () => 'test'
  expect(contacts(asset, other, 'test', region).pairs).toBe(0)
  const crossing = meshes(tri([...a, ...b]))
  expect(contacts(crossing, crossing, 'test', region)).toMatchObject({
    pairs: 1,
    affectedTriangles: 2,
    samples: [{ triangle: 0, otherTriangle: 1 }],
  })
  const shared = meshes(tri([...a, 1, 0, 0, 0, 1, 0, 1, 1, 0]))
  expect(contacts(shared, shared, 'test', region).pairs).toBe(0)
  const budget = limits.maxTriangleTests
  try {
    limits.maxTriangleTests = 0
    expect(contacts(crossing, crossing, 'test', region).complete).toBe(false)
  } finally {
    limits.maxTriangleTests = budget
  }
})

it('measures scalp attachment and detects deeply embedded hair even without triangle crossings', () => {
  const { body, ref } = male
  const hair = surfaces(body.surfaces.filter((s) => s.material.startsWith('mat_hair_')))
  const checks = probe('hair', hair)
  expect(check(checks, 'anatomy.scalp').status).toBe('pass')
  expect(check(checks, 'anatomy.hairline').status).not.toBe('skipped')
  expect(check(checks, 'anatomy.head-orientation').status).toBe('pass')
  const embedded = probe(
    'hair',
    meshes(
      new SphereGeometry(0.004).translate(0, 1.46, 0),
      new SphereGeometry(0.004).translate(0, 1.31, 0),
    ),
  )
  for (const region of ['head', 'neck'])
    expect(check(embedded, 'anatomy.' + region + '-intrusion').status).toBe('fail')
  expect(
    check(
      probe('hair', meshes(new SphereGeometry(0.01).translate(0, ref.skull.max.y + 0.3, 0))),
      'anatomy.scalp',
    ).status,
  ).toBe('fail')
})
it('checks each eye against actual facial skin and finds a missing counterpart', () => {
  const p = male.ref.facePoints[0]!
  const checks = probe('eyes', meshes(new SphereGeometry(0.004).translate(p.x, p.y, p.z)))
  expect(check(checks, 'anatomy.left-alignment').status).toBe('pass')
  expect(check(checks, 'anatomy.right-alignment').status).toBe('fail')
})
it('checks hip openings and dimensions without certifying missing pelvis skin', () => {
  const items = probe(
    'lower-clothing',
    meshes(new CylinderGeometry(0.14, 0.14, 0.23, 24, 1, true).translate(0, 0.85, 0)),
  )
  expect(check(items, 'anatomy.section-hips').measuredValue).toMatchObject({
    widthMm: 280,
    depthMm: 280,
  })
  expect(check(items, 'anatomy.openings').measuredValue).toMatchObject({ count: 2 })
  expect(check(items, 'anatomy.clearance-hips').status).toBe('skipped')
})
it('distinguishes grounded and floating soles and flags missing foot skin on the second reference', async () => {
  const shoes = meshes(
    ...(['Left', 'Right'] as const).map((s, i) =>
      new BoxGeometry(0.074, 0.07, 0.24).translate(
        joint(male.body, s + 'Foot').x,
        0.035 + i * 0.1,
        0.035,
      ),
    ),
  )
  const checks = probe('footwear', shoes)
  expect(check(checks, 'anatomy.left-sole').status).toBe('pass')
  expect(check(checks, 'anatomy.right-sole').status).toBe('fail')
  const female = await base('female')
  expect(check(probe('footwear', shoes, female), 'anatomy.coverage').status).toBe('review_required')
  expect(check(probe('body', female.skin, female), 'anatomy.proportions').status).toBe('pass')
})

it('measures radial penetration where complete torso sections are explicitly available', () => {
  // Synthetic closed sections exercise a branch unavailable on the clothed baselines.
  const cylinder = (radius: number) =>
    new CylinderGeometry(radius, radius, 0.4, 32, 5).translate(0, 1.06, 0)
  const { body } = male
  const skin = [...male.skin, ...meshes(cylinder(0.1))]
  const complete = { body, skin, ref: reference(body, skin) }
  for (const [radius, gap] of [
    [0.12, 20],
    [0.09, -10],
  ]) {
    const checks = probe('upper-clothing', meshes(cylinder(radius)), complete)
    for (const level of ['chest', 'spine']) {
      expect(check(checks, 'anatomy.clearance-' + level)).toMatchObject({
        status: gap < 0 ? 'fail' : 'pass',
        measuredValue: { clearanceMm: [gap, gap, gap, gap] },
      })
    }
  }
})

it('locates a coplanar contact inside both triangles', () => {
  const triangle = (points: number[]) =>
    meshes(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3)))
  const a = triangle([0, 0, 0, 1, 0, 0, 0, 1, 0])
  const b = triangle([0.7, 0.1, 0, 0.8, 0.1, 0, 0.7, 0.2, 0])
  const evidence = contacts(a, b, 'test', () => 'sample')
  expect(evidence.pairs).toBe(1)
  const [x, y, z] = evidence.samples[0].positionMm
  expect(x).toBeGreaterThanOrEqual(700)
  expect(y).toBeGreaterThanOrEqual(100)
  expect(x + y).toBeLessThanOrEqual(900)
  expect(z).toBe(0)
})

it('flags separate sleeve tubes even with perfectly centered cuffs', () => {
  const arm = joint(male.body, 'LeftUpperArm')
  const center = arm.clone().lerp(joint(male.body, 'LeftLowerArm'), 0.4)
  const sleeve = new CylinderGeometry(0.04, 0.04, 0.06, 32, 1, true).translate(...center.toArray())
  const torso = new CylinderGeometry(0.12, 0.12, 0.38, 32, 1, true).translate(0, 1.115, 0)
  const result = check(probe('upper-clothing', meshes(torso, sleeve)), 'anatomy.openings')
  expect(result.status).toBe('review_required')
  expect(result.measuredValue).toMatchObject({
    separated: ['Left sleeve'],
    rims: expect.arrayContaining([
      expect.objectContaining({ type: 'Left sleeve', perimeterMm: 250.9, tiltDeg: expect.any(Number) }),
    ]),
  })
})
