import { Matrix4, Vector3 } from 'three'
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

// Use the actual facial surface. Eye joints are inside the head and the eyes are illustrated.
export function headChecks(
  category: Category,
  id: string,
  body: Model,
  ref: Reference,
  asset: Indexed,
  skin: Indexed,
  model: Model,
) {
  const out: ValidationIssue[] = []
  const eye = joint(body, 'LeftEye'),
    head = joint(body, 'Head')
  const center = ref.skull.getCenter(new Vector3())
  if (ref.skull.isEmpty())
    return [
      issue(
        'anatomy.head',
        'fail',
        'Head skin unavailable.',
        id,
        undefined,
        'Install a complete head reference.',
        'error',
        id,
      ),
    ]
  const span = ref.skull.getSize(new Vector3())
  if (category === 'hair' || category === 'head') {
    // For a rigid part the socket already inherits the skull frame. Inspect the
    // submitted mesh axes relative to it. Baked-in rotations still need review.
    const skinned = asset.some((s) => s.skinned)
    const frames: Matrix4[] = []
    if (skinned && model.bones.Head)
      frames.push(
        new Matrix4()
          .fromArray(body.bones.Head)
          .invert()
          .multiply(new Matrix4().fromArray(model.bones.Head)),
      )
    if (!skinned) {
      const root = model.doc.getRoot()
      const scene = root.getDefaultScene() ?? root.listScenes()[0]
      scene?.traverse((n) => {
        if (n.getMesh()) frames.push(new Matrix4().fromArray(n.getWorldMatrix()))
      })
    }
    const deviations = frames.map((m) =>
      Math.max(
        ...[new Vector3(0, 1, 0), new Vector3(0, 0, 1)].map((axis) =>
          Math.round((axis.angleTo(axis.clone().transformDirection(m)) * 180) / Math.PI),
        ),
      ),
    )
    const angle = deviations.length ? Math.max(...deviations) : null
    out.push(
      issue(
        'anatomy.head-orientation',
        angle === null ? 'skipped' : angle > limits.headAngle ? 'review_required' : 'pass',
        'Head frame up and forward axes',
        { preset: id, maxAngleDegrees: angle, frame: skinned ? 'head bone' : 'socket-local mesh' },
        limits.headAngle,
        'Verify the authored forward direction in the reference view.',
        'warning',
        id,
      ),
    )
  }
  if (category === 'hair') {
    // Probe scalp from above, around the crown and across the front hairline.
    const samples: { pointMm: number[]; gapMm: number; positionMm: number[] }[] = []
    for (const angle of [0, Math.PI / 6, Math.PI / 3, Math.PI / 2]) {
      for (let i = 0; i < (angle === 0 ? 1 : 16); i++) {
        const az = (i * Math.PI) / 8
        const direction = new Vector3(
          Math.sin(angle) * Math.sin(az),
          Math.cos(angle),
          Math.sin(angle) * Math.cos(az),
        )
        const origin = center.clone()
        origin.y = eye.y + 0.032
        const p = cast(
          skin,
          origin.clone().addScaledVector(direction, span.length()),
          direction.negate(),
        )
        if (!p || p.y < eye.y + 0.025) continue
        const n = nearest(asset, p)
        if (n) samples.push({ pointMm: coords(p), gapMm: n.gap, positionMm: coords(n.point) })
      }
    }
    samples.sort((a, b) => a.gapMm - b.gapMm)
    const close = samples.filter((s) => s.gapMm <= limits.scalpGap)
    out.push(
      issue(
        'anatomy.scalp',
        !samples.length ? 'skipped' : close.length ? 'pass' : 'fail',
        'Crown proximity on sampled scalp rays',
        { preset: id, probeCount: samples.length, nearScalp: close.length, nearest: samples[0] },
        limits.scalpGap,
        'Check head socket origin, root placement and scale.',
        'warning',
        id,
      ),
    )
    const line = samples.filter((p) => p.pointMm[2] > mm(center.z) && p.pointMm[1] < mm(eye.y + 0.055))
    out.push(
      issue(
        'anatomy.hairline',
        !line.length
          ? 'skipped'
          : line.some((x) => x.gapMm <= limits.hairlineGap)
            ? 'pass'
            : 'review_required',
        'Frontal hairline proximity',
        { preset: id, probes: line.length, nearest: line[0] },
        limits.hairlineGap,
        'Confirm intentional exposed forehead or receding hairline.',
        'info',
        id,
      ),
    )
    const count = asset.reduce((n, s) => n + s.geometry.getAttribute('position').count, 0)
    const stride = Math.max(1, Math.ceil(count / limits.maxSurfaceSamples))
    let visited = 0
    const depth = {
      head: { sampled: 0, deep: 0, maxDepthMm: 0, positionMm: undefined as number[] | undefined },
      neck: { sampled: 0, deep: 0, maxDepthMm: 0, positionMm: undefined as number[] | undefined },
    }
    const directions = [
      new Vector3(1, 0, 0),
      new Vector3(-1, 0, 0),
      new Vector3(0, 0, 1),
      new Vector3(0, 0, -1),
    ]
    for (const { geometry } of asset)
      vertices(geometry, (p) => {
        if (visited++ % stride) return
        const part =
          p.y < head.y && ref.region(p) === 'neck'
            ? depth.neck
            : ref.skull.containsPoint(p)
              ? depth.head
              : null
        if (!part) return
        part.sampled++
        // An open neck prevents closed-solid assumptions. Require support from four directions.
        if (
          !directions.every((d) => {
            const q = cast(skin, p, d)
            return q && (part === depth.head || ref.region(q) === 'neck')
          })
        )
          return
        const n = nearest(skin, p)
        if (!n || n.gap <= limits.deepIntrusion) return
        part.deep++
        if (n.gap > part.maxDepthMm) {
          part.maxDepthMm = n.gap
          part.positionMm = coords(p)
        }
      })
    for (const [name, d] of Object.entries(depth))
      out.push(
        issue(
          'anatomy.' + name + '-intrusion',
          d.deep ? 'fail' : !d.sampled ? 'skipped' : 'pass',
          'Sampled hair vertices surrounded by ' + name + ' skin on both horizontal axes',
          { preset: id, stride, ...d },
          limits.deepIntrusion,
          'Inspect embedded strands. This depth is a proximity estimate on an open surface.',
          'warning',
          id,
        ),
      )
  }
  if (category === 'head' || category === 'face' || category === 'hair') {
    const box = asset.map((s) => s.tree.getBoundingBox(ref.skull.clone()))
    const bounds = box.slice(1).reduce((a, b) => a.union(b), box[0])
    const size = bounds.getSize(new Vector3())
    const ratio = Number((size.x / span.x).toFixed(3))
    const gap = mm(bounds.distanceToPoint(center))
    const outside = gap > limits.headGap || ratio < 0.25 || ratio > 3
    out.push(
      issue(
        'anatomy.head-frame',
        outside ? 'review_required' : 'pass',
        'Relative scale and positioning',
        { preset: id, headWidthRatio: ratio, centerGapMm: gap, dimensionsMm: coords(size) },
        'Review unusual scale or offset',
        'Check intended scale and origin against the head.',
        'info',
        id,
      ),
    )
  }
  if (category === 'head' || category === 'hair') return out
  for (const [i, side] of sides.entries()) {
    const p = ref.facePoints[i]
    if (!p) {
      out.push(
        issue(
          'anatomy.eye-surface',
          'skipped',
          'Eye projection unavailable.',
          { preset: id, side },
          undefined,
          undefined,
          'info',
          id,
        ),
      )
      continue
    }
    const target = p.clone()
    if (category === 'eyebrows') target.y += 0.023
    const n = nearest(asset, target),
      tol =
        category === 'eyebrows' ? limits.browGap : category === 'eyes' ? limits.eyeGap : limits.headGap
    out.push(
      issue(
        'anatomy.' + side.toLowerCase() + '-alignment',
        !n || n.gap > tol ? 'fail' : 'pass',
        side + ' facial landmark alignment',
        { preset: id, targetMm: coords(target), gapMm: n?.gap, positionMm: n && coords(n.point) },
        tol,
        'Check face orientation, socket offset and left/right spacing.',
        'warning',
        id,
      ),
    )
  }
  return out
}
