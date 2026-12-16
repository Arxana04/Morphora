import { profile } from '../shared-types/profile.ts'
import { Box3, Vector3 } from 'three'
import { issue, type Category, type Model, type ValidationIssue } from '../shared-types/index.ts'
import {
  cast,
  coords,
  joint,
  limits,
  mm,
  nearest,
  sides,
  vertices,
  type Indexed,
  type Reference,
} from './spatial.ts'
import { openingCheck } from './openings.ts'
import { headChecks } from './head.ts'

function sections(items: Indexed, origin: Vector3) {
  const rays = [new Vector3(1, 0, 0), new Vector3(-1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, 0, -1)]
  return rays.map((d) => {
    const p = cast(items, origin, d)
    return p ? mm(p.distanceTo(origin)) : null
  })
}
function garment(
  upper: boolean,
  body: Model,
  ref: Reference,
  id: string,
  asset: Indexed,
  skin: Indexed,
) {
  const out: ValidationIssue[] = []
  const width = ref.measurements[upper ? 'shoulderSpan' : 'hipJointSpan']
  const anchors = sides.map((side) => {
    const p = joint(body, side + (upper ? 'UpperArm' : 'UpperLeg'))
    const n = nearest(asset, p)
    return { side, targetMm: coords(p), positionMm: n && coords(n.point), gapMm: n?.gap }
  })
  out.push(
    issue(
      upper ? 'anatomy.shoulders' : 'anatomy.hips',
      anchors.some((a) => a.gapMm == null || a.gapMm > limits.shoulderGap) ? 'fail' : 'pass',
      upper ? 'Shoulder joint to fabric distances' : 'Hip joint to fabric distances',
      { preset: id, anchors },
      limits.shoulderGap,
      'Check alignment or confirm an intentionally short or asymmetric cut.',
      'warning',
      id,
    ),
  )
  for (const level of upper ? ['Chest', 'Spine'] : ['Hips']) {
    const origin = joint(body, level)
    const extent = sections(asset, origin),
      reference = sections(skin, origin)
    const [l, r, f, b] = extent
    const widthMm = l && r ? Math.round(l + r) : null,
      depthMm = f && b ? Math.round(f + b) : null
    const measured = {
      preset: id,
      originMm: coords(origin),
      widthMm,
      depthMm,
      axisOrder: ['left', 'right', 'front', 'back'],
      extentMm: extent,
      jointSpanMm: width,
    }
    const small = widthMm !== null && widthMm < width * (upper ? 0.4 : 0.8)
    out.push(
      issue(
        'anatomy.section-' + level.toLowerCase(),
        !widthMm || !depthMm ? 'review_required' : small ? 'fail' : 'pass',
        level + ' cross-section from first fabric hits',
        measured,
        'Four ray hits around the centerline',
        'Inspect open fronts, cropped hems or insufficient width.',
        'warning',
        id,
      ),
    )
    // Arm skin can be the first lateral hit when the entire torso is absent.
    const covered = ref.available[upper ? 'torso' : 'pelvis'] && reference.every((v) => v !== null)
    const clearance = covered
      ? extent.map((n, i) => (n === null ? null : Math.round((n - reference[i]!) * 10) / 10))
      : null
    out.push(
      issue(
        'anatomy.clearance-' + level.toLowerCase(),
        !clearance
          ? 'skipped'
          : clearance.some((x) => x === null)
            ? 'review_required'
            : clearance.some((x) => x! < 0)
              ? 'fail'
              : 'pass',
        covered
          ? level + ' radial skin clearance'
          : level + ' skin is incomplete. Fabric dimensions alone cannot establish clearance.',
        { preset: id, clearanceMm: clearance },
        'Non-negative radial gaps',
        'Supply a continuous, licensed skin reference at this level.',
        'warning',
        id,
      ),
    )
  }
  if (!upper) {
    const floor = body.bounds.min[1]
    const lowest = [Infinity, Infinity]
    for (const { geometry } of asset) {
      vertices(geometry, (point) => {
        const side = point.x > 0 ? 0 : 1
        lowest[side] = Math.min(lowest[side]!, point.y)
      })
    }
    const gaps = lowest.map(y => Number.isFinite(y) ? mm(y - floor) : null)
    out.push(issue(
      'clothing.pants.hem.groundClearance',
      gaps.some(g => g === null) ? 'review_required' : lowest.some(y => y < floor) ? 'fail' : 'pass',
      'Lowest fabric point on either side relative to the body floor at rest',
      { preset: id, leftMm: gaps[0], rightMm: gaps[1] },
      'Both sides at or above the floor (0 mm)',
      'Shorten or reshape the lower edge and inspect both legs in motion.',
      'warning', id,
    ))
    // Shorts can intentionally end above the knee. Check only sections covered by long legs.
    for (const side of sides) {
      const knee = joint(body, side + 'LowerLeg')
      const ankle = joint(body, side + 'Foot')
      const index = side === 'Left' ? 0 : 1
      for (const [region, fraction] of [['knee', 0], ['calf', 0.45]] as const) {
        const origin = knee.clone().lerp(ankle, fraction)
        if (lowest[index]! >= origin.y) continue
        const cloth = sections(asset, origin)
        const bodySection = sections(skin, origin)
        const radial = cloth.map((v, i) => {
          const b = bodySection[i]
          return v === null || b == null ? null : Math.round((v - b) * 10) / 10
        })
        out.push(issue(
          'clothing.pants.' + region + '.clearance',
          radial.includes(null) ? 'review_required' : radial.some(g => g !== null && g < 0) ? 'fail' : 'pass',
          side + ' ' + region + ' radial clearance at rest',
          { preset: id, side, originMm: coords(origin), axes: ['+X', '-X', '+Z', '-Z'], clearanceMm: radial },
          'Four measured gaps of at least 0 mm',
          'Inspect the limb section for missing surfaces or increase local ease.',
          'warning', id,
        ))
      }
    }
  }
  out.push(openingCheck(asset, body, id, upper, skin))
  return out
}
function footwear(body: Model, ref: Reference, id: string, asset: Indexed) {
  const out: ValidationIssue[] = []
  const ground = body.bounds.min[1]
  const bounds = { Left: new Box3(), Right: new Box3() }
  const bottom = { Left: [Infinity, Infinity], Right: [Infinity, Infinity] }
  const z = joint(body, 'LeftToes').z * 0.5
  for (const { geometry } of asset)
    vertices(geometry, (p) => {
      const side = p.x > 0 ? 'Left' : 'Right'
      bounds[side].expandByPoint(p)
      const part = p.z > z ? 1 : 0
      bottom[side][part] = Math.min(bottom[side][part], p.y)
    })
  for (const side of sides) {
    const foot = ref.feet[side],
      box = bounds[side],
      ankle = joint(body, side + 'Foot'),
      toe = joint(body, side + 'Toes')
    const name = side.toLowerCase()
    if (box.isEmpty()) {
      out.push(
        issue(
          'anatomy.' + name + '-foot',
          'fail',
          'Missing ' + name + ' shoe.',
          { preset: id, side },
          'Geometry on each side',
          'Supply both shoes or document an intentional single part.',
          'warning',
          id,
        ),
      )
      continue
    }
    const heel = new Vector3(ankle.x, ground, foot.isEmpty() ? ankle.z : foot.min.z)
    const front = new Vector3(toe.x, ground, foot.isEmpty() ? toe.z : foot.max.z)
    const targets = [ankle, heel, front].map((p) => nearest(asset, p))
    const gaps = targets.map((n) => n?.gap ?? null)
    const [rear, fore] = bottom[side]
    const tilt = Number.isFinite(rear + fore) ? mm(fore - rear) : null
    const offset = mm(box.min.y - ground)
    const bad = gaps.some(
      (n, i) => n === null || n > [limits.ankleGap, limits.heelGap, limits.toeGap][i],
    )
    out.push(
      issue(
        'anatomy.' + name + '-foot',
        bad ? 'fail' : 'pass',
        side + ' ankle, heel and toe proximity',
        {
          preset: id,
          side,
          targetsMm: [ankle, heel, front].map(coords),
          gapsMm: gaps,
          source: foot.isEmpty() ? 'joints only' : 'joints and skin',
          sizeMm: coords(box.getSize(new Vector3())),
        },
        [limits.ankleGap, limits.heelGap, limits.toeGap],
        'Check shoe scale, forward axis and ankle position.',
        'warning',
        id,
      ),
    )
    out.push(
      issue(
        'anatomy.' + name + '-sole',
        Math.abs(offset) > limits.groundGap || tilt === null || Math.abs(tilt) > limits.soleDrop
          ? 'fail'
          : 'pass',
        side + ' sole support and ground contact',
        { preset: id, side, groundGapMm: offset, forefootMinusHeelMm: tilt },
        [limits.groundGap, limits.soleDrop],
        'Check sole orientation or document raised heels and platforms.',
        'warning',
        id,
      ),
    )
  }
  return out
}
export function fit(
  category: Category,
  id: string,
  model: Model,
  body: Model,
  ref: Reference,
  asset: Indexed,
  skin: Indexed,
  socket?: Vector3,
) {
  const out = [
    issue(
      'anatomy.reference',
      'pass',
      'Preset measurements in bind-space millimetres',
      { preset: id, ...ref.measurements, availableSkin: ref.available },
      undefined,
      undefined,
      'info',
      id,
    ),
  ]
  const required: Partial<Record<Category, (keyof typeof ref.available)[]>> =
    profile.requiredSkin as Partial<Record<Category, (keyof typeof ref.available)[]>>
  for (const missing of required[category] ?? []) {
    if (ref.available[missing]) continue
    out.push(
      issue(
        'anatomy.coverage',
        'review_required',
        'Missing ' + missing + ' skin. Full clearance remains unverified.',
        { preset: id, missing },
        'Continuous skin',
        'Review the available geometry and supply the missing surface before certifying fit.',
        'warning',
        id,
      ),
    )
  }
  if (category === 'body') {
    const dimensions = (m: Model) => ({
      height: mm(m.bounds.dimensions[1]),
      shoulders: mm(joint(m, 'LeftUpperArm').distanceTo(joint(m, 'RightUpperArm'))),
      hips: mm(joint(m, 'LeftUpperLeg').distanceTo(joint(m, 'RightUpperLeg'))),
      torso: mm(joint(m, 'Hips').distanceTo(joint(m, 'Neck'))),
      eyeSpacing: mm(joint(m, 'LeftEye').distanceTo(joint(m, 'RightEye'))),
    })
    const expected = dimensions(body),
      actual = dimensions(model)
    const deviations = (Object.keys(expected) as (keyof typeof expected)[]).filter(
      (k) => Math.abs(actual[k] / expected[k] - 1) > limits.maxBodyDifference,
    )
    out.push(
      issue(
        'anatomy.proportions',
        deviations.length ? 'review_required' : 'pass',
        'Anatomical dimensions against the selected preset',
        { preset: id, actual, deviations },
        expected,
        'Check the scale and review intentional differences in proportions.',
        'warning',
        id,
      ),
    )
  } else if (category === 'upper-clothing' || category === 'lower-clothing')
    out.push(...garment(category === 'upper-clothing', body, ref, id, asset, skin))
  else if (category === 'footwear') out.push(...footwear(body, ref, id, asset))
  else if (['hair', 'face', 'head', 'eyes', 'eyebrows'].includes(category))
    out.push(...headChecks(category, id, body, ref, asset, skin, model))
  if ((category === 'accessory' || category === 'hair') && socket) {
    const n = nearest(asset, socket)
    out.push(
      issue(
        'anatomy.socket-distance',
        n && n.gap <= limits.socketGap ? 'pass' : 'fail',
        'Nearest surface to declared socket',
        { preset: id, positionMm: n && coords(n.point), targetMm: coords(socket), gapMm: n?.gap },
        limits.socketGap,
        'Review the local origin or intentional offset.',
        'warning',
        id,
      ),
    )
  }
  return out
}
