import { Vector3 } from 'three'
import { cast, coords, joint, mm, sides, type Indexed } from '../anatomy-validator/spatial.ts'
import type { Model } from '../shared-types/index.ts'
import type { FittingBody } from './body.ts'

export function sections(body: Model, fit: FittingBody, asset?: Indexed) {
  const points: Record<string, Vector3> = {}
  for (const k of ['Chest', 'Neck', 'Spine', 'Hips']) points[k] = joint(body, k)
  for (const side of sides) {
    const sign = side === 'Left' ? 1 : -1
    for (const [a, b] of [
      ['UpperArm', 'LowerArm'],
      ['LowerArm', 'Hand'],
      ['UpperLeg', 'LowerLeg'],
      ['LowerLeg', 'Foot'],
    ]) {
      const v = joint(body, side + a).lerp(joint(body, side + b), 0.45)
      if (a === 'UpperArm') v.x = (sign * fit.centres.arm) / 1000
      if (a === 'LowerArm') v.x = sign * ((0.8 * fit.centres.arm) / 1000 + 0.2 * Math.abs(v.x))
      if (a === 'UpperLeg') v.x = (sign * fit.centres.hip) / 1000
      points[side + a] = v
    }
  }
  return Object.entries(points).map(([level, o]) => {
    const contour: Vector3[] = [],
      clearanceMm = []
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8,
        dir = new Vector3(Math.cos(a), 0, Math.sin(a))
      const q = cast(fit.items, o, dir)
      if (q) contour.push(q)
      const g = asset && cast(asset, o, dir)
      clearanceMm.push(q && g ? mm(g.distanceTo(o) - q.distanceTo(o)) : null)
    }
    const perimeter =
      contour.length === 16
        ? mm(contour.reduce((n, v, i) => n + v.distanceTo(contour[(i + 1) % 16]), 0))
        : null
    return {
      level,
      originMm: coords(o),
      circumferenceMm: perimeter,
      clearanceMm: asset ? clearanceMm : undefined,
    }
  })
}
