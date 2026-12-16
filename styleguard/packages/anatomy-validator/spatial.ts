import { Box3, BufferGeometry, DoubleSide, Matrix4, Ray, Vector3 } from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import type { Model, Surface } from '../shared-types/index.ts'
import limits from '../../standards/anatomy.standard.json'
export { limits }
export type Point = [number, number, number]
export const mm = (n: number) => Math.round(n * 10000) / 10
export const coords = (v: Vector3) => v.toArray().map(mm) as Point
export const sides = ['Left', 'Right'] as const
export function joint(model: Pick<Model, 'bones'>, name: string) {
  const m = model.bones[name]
  if (!m) throw Error('Missing landmark ' + name)
  return new Vector3().setFromMatrixPosition(new Matrix4().fromArray(m))
}
export function vertices(g: BufferGeometry, fn: (v: Vector3, i: number) => void) {
  const p = g.getAttribute('position'),
    v = new Vector3()
  if (!g.index) {
    for (let i = 0; i < p.count; i++) fn(v.fromBufferAttribute(p, i), i)
    return
  }
  const seen = new Uint8Array(p.count)
  for (const id of g.index.array)
    if (!seen[id]) {
      fn(v.fromBufferAttribute(p, id), id)
      seen[id] = 1
    }
}
export function surfaces(items: Surface[], maxLeafSize = 10) {
  return items.map((s) => ({ ...s, tree: new MeshBVH(s.geometry, { indirect: true, maxLeafSize }) }))
}
export type Indexed = ReturnType<typeof surfaces>
export function nearest(items: Indexed, origin: Vector3) {
  let distance = Infinity,
    point: Vector3 | undefined
  for (const { tree } of items) {
    const hit = tree.closestPointToPoint(origin, undefined, 0, distance)
    if (hit && hit.distance < distance) {
      distance = hit.distance
      point = hit.point
    }
  }
  return point ? { point, gap: mm(distance) } : null
}
export function cast(items: Indexed, origin: Vector3, direction: Vector3) {
  let distance = Infinity,
    point: Vector3 | undefined
  const ray = new Ray(origin, direction)
  for (const { tree } of items) {
    const hit = tree.raycastFirst(ray, DoubleSide, 0, distance)
    if (hit && hit.distance < distance) {
      point = hit.point
      distance = hit.distance
    }
  }
  return point
}
export function reference(body: Model, skin: Indexed) {
  const eye = joint(body, 'LeftEye'),
    head = joint(body, 'Head'),
    hips = joint(body, 'Hips'),
    neck = joint(body, 'Neck')
  const skull = new Box3()
  const jointHeight = joint(body, 'LeftFoot').y + 0.025
  const feet = { Left: new Box3(), Right: new Box3() }
  const torso = new Box3(),
    pelvis = new Box3()
  const span = Math.abs(joint(body, 'LeftUpperArm').x),
    chest = joint(body, 'Chest')
  for (const s of skin)
    vertices(s.geometry, (v) => {
      if (v.y >= head.y && Math.abs(v.x) < span) skull.expandByPoint(v)
      if (v.y <= jointHeight && Math.abs(v.x) > 0.001) feet[v.x > 0 ? 'Left' : 'Right'].expandByPoint(v)
      if (Math.abs(v.x) < span * 0.72) {
        if (v.y > hips.y + 0.055 && v.y < chest.y + 0.04) torso.expandByPoint(v)
        if (Math.abs(v.y - hips.y) < 0.05) pelvis.expandByPoint(v)
      }
    })
  const facePoints = sides.map((side) => {
    const anchor = joint(body, side + 'Eye')
    return cast(skin, new Vector3(anchor.x, anchor.y, skull.max.z + 0.01), new Vector3(0, 0, -1))
  })
  const shoulders = sides.map((side) => {
    const inner = joint(body, side + 'Shoulder')
    const outer = joint(body, side + 'UpperArm')
    const span = inner.distanceTo(outer)
    const stations = [0.25, 0.5, 0.75].map((fraction) => {
      const origin = inner.clone().lerp(outer, fraction)
      function distance(direction: Vector3) {
        const hit = cast(skin, origin, direction)
        if (!hit || hit.distanceTo(origin) > span) return null
        return mm(hit.distanceTo(origin))
      }
      return {
        originMm: coords(origin),
        frontMm: distance(new Vector3(0, 0, 1)),
        backMm: distance(new Vector3(0, 0, -1)),
        topMm: distance(new Vector3(0, 1, 0)),
      }
    })
    const hits = stations.flatMap((s) => [s.frontMm, s.backMm, s.topMm]).filter((v) => v !== null).length
    return { side, spanMm: mm(span), hits, expectedProbes: 9, stations }
  })
  const available = {
    shoulders: shoulders.every((side) => side.hits === side.expectedProbes),
    torso: !torso.isEmpty(),
    pelvis: !pelvis.isEmpty(),
    feet: !feet.Left.isEmpty() && !feet.Right.isEmpty(),
  }
  const measurements = {
    shoulders,
    height: mm(body.bounds.dimensions[1]),
    shoulderSpan: mm(span * 2),
    hipJointSpan: mm(joint(body, 'LeftUpperLeg').distanceTo(joint(body, 'RightUpperLeg'))),
    headSize: coords(skull.getSize(new Vector3())),
    eyeSpacing: mm(eye.distanceTo(joint(body, 'RightEye'))),
    ground: mm(body.bounds.min[1]),
    head: coords(head),
    hips: coords(hips),
    neck: coords(neck),
    chest: coords(chest),
    eyeSurface: facePoints.map((p) => (p ? coords(p) : null)),
  }
  function region(p: Vector3) {
    if (p.y >= head.y) {
      if (facePoints.some((q) => q && q.distanceTo(p) * 1000 <= limits.eyeRadius)) return 'eye'
      if (p.y > eye.y + 0.032 || p.z < head.z) return 'scalp'
      return 'face'
    }
    if (p.y > neck.y - 0.085 && Math.abs(p.x) < span * 0.55) return 'neck'
    const side = p.x >= 0 ? 'left' : 'right'
    if (p.y <= jointHeight) return side + ' foot'
    if (Math.abs(p.x) > span * 0.73 && p.y > hips.y - 0.27) return side + ' arm'
    if (p.y < hips.y - 0.05) return side + ' leg'
    return p.y > hips.y + 0.05 ? 'torso' : 'pelvis'
  }
  return { skull, feet, facePoints, available, measurements, region }
}
export type Reference = ReturnType<typeof reference>
