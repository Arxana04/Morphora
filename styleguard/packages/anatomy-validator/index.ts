import { Box3, Vector3, Matrix4 } from 'three'
import { issue, type Model, type Category } from '../shared-types/index.ts'
export function landmarks(model: Model, base: Model, category: Category, id: string) {
  const box = new Box3(new Vector3(...model.bounds.min), new Vector3(...model.bounds.max))
  const targets = {
    body: ['Hips', 'Head'],
    hair: ['Head'],
    face: ['Head'],
    head: ['Head'],
    eyes: ['LeftEye', 'RightEye'],
    eyebrows: ['LeftEye', 'RightEye'],
    'upper-clothing': ['LeftShoulder', 'RightShoulder', 'Chest'],
    'lower-clothing': ['Hips', 'LeftUpperLeg', 'RightUpperLeg'],
    footwear: ['LeftFoot', 'RightFoot'],
  }[category as string] as string[] | undefined
  if (!targets)
    return issue(
      'anatomy.landmarks',
      'skipped',
      'No anatomical coverage requirement.',
      id,
      undefined,
      undefined,
      'info',
    )
  if (targets.some((k) => !base.bones[k]))
    return issue(
      'anatomy.landmarks',
      'fail',
      'Reference lacks required landmarks.',
      id,
      targets,
      'Provide canonical landmarks.',
    )
  const gaps = Object.fromEntries(
    targets.map((k) => [
      k,
      box.distanceToPoint(new Vector3().setFromMatrixPosition(new Matrix4().fromArray(base.bones[k]))),
    ]),
  )
  if (category === 'footwear') gaps.ground = Math.abs(box.min.y - base.bounds.min[1])
  const tolerance = category === 'footwear' ? 0.08 : category === 'hair' ? 0.25 : 0.15
  return issue(
    'anatomy.landmarks',
    Object.values(gaps).some((d) => d > tolerance) ? 'fail' : 'pass',
    'Coarse landmark distances in bind-space metres',
    { preset: id, gaps },
    tolerance,
    'Check origin, scale and placement in the reference view.',
    'warning',
    id,
  )
}

import { animatedSurface, type SurfaceFrame } from './presence.ts'

export function reviewPerformance(id: string, neutral: SurfaceFrame, frames: SurfaceFrame[], restored: SurfaceFrame) {
  return animatedSurface(id, neutral, frames, restored).map(
    ({ruleId, status, message, measuredValue, expectedValue}) =>
      issue(ruleId, status, message, measuredValue, expectedValue, undefined, 'error', id),
  )
}
export { facialContact } from './presence.ts'
