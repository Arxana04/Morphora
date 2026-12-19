import { Vector3, type Object3D } from 'three'
import type { Indexed } from '../anatomy-validator/spatial.ts'

// The determinant of the covariance gives the squared volume of a fitted
// ellipsoid up to a constant. This is a rotation-invariant estimate for the
// same skin patch, not a measurement of a closed anatomical solid.
export function shoulderVolumes(items: Indexed, body: Object3D) {
  const channels: (() => { side: string; ratio: number })[] = []
  for (const side of ['Left', 'Right']) {
    const joint = body.getObjectByName(side + 'UpperArm')
    const elbow = body.getObjectByName(side + 'LowerArm')
    if (!joint || !elbow) continue
    const pivot = joint.getWorldPosition(new Vector3())
    const radius = 0.32 * pivot.distanceTo(elbow.getWorldPosition(new Vector3()))
    const center = pivot.lerp(elbow.getWorldPosition(new Vector3()), 0.1)
    const p = new Vector3()
    const points = items.flatMap(({ geometry }) => {
      const a = geometry.attributes.position
      const ids = geometry.index
        ? new Set(geometry.index.array)
        : Array.from({ length: a.count }, (_, i) => i)
      return Array.from(ids)
        .filter((i) => p.fromBufferAttribute(a, i).distanceTo(center) < radius)
        .map((i) => ({ a, i }))
    })
    if (points.length < 12) continue
    const mean = new Vector3()
    function measure() {
      mean.setScalar(0)
      for (const { a, i } of points) mean.add(p.fromBufferAttribute(a, i))
      mean.divideScalar(points.length)
      let xx = 0,
        xy = 0,
        xz = 0,
        yy = 0,
        yz = 0,
        zz = 0
      for (const { a, i } of points) {
        const { x, y, z } = p.fromBufferAttribute(a, i).sub(mean)
        xx += x * x
        xy += x * y
        xz += x * z
        yy += y * y
        yz += y * z
        zz += z * z
      }
      return Math.sqrt(
        Math.max(0, xx * (yy * zz - yz * yz) - xy * (xy * zz - yz * xz) + xz * (xy * yz - yy * xz)),
      )
    }
    const rest = measure()
    if (rest > 1e-10) channels.push(() => ({ side, ratio: measure() / rest }))
  }
  return () => channels.map((read) => read())
}
