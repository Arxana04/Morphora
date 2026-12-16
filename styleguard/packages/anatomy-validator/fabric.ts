import { Triangle, Vector3 } from 'three'
import { coords, joint, limits, mm, sides, type Indexed, type Point } from './spatial.ts'
import { count, triangle } from '../compatibility-validator/layers.ts'
import { issue, type Model, type Metadata } from '../shared-types/index.ts'
import settings from '../../standards/fitting.standard.json'
import { cast } from './spatial.ts'
import type { FittingBody } from '../garment-fitting/body.ts'

type Fit = NonNullable<Metadata['fit']>
export const defaults: Fit = { cut: 'regular', fabric: 'cotton' }
export function zone(body: Pick<Model, 'bones'>) {
  const shoulder = joint(body, 'LeftUpperArm'),
    hip = joint(body, 'Hips'),
    waist = joint(body, 'Spine')
  return (v: Vector3) => {
    const side = v.x > 0 ? 'left ' : 'right ',
      x = Math.abs(v.x)
    const y = shoulder.y - v.y
    if (v.y < hip.y - 0.085) return side + 'leg'
    if (y < 0.17 && x > shoulder.x * 0.58) {
      if (y > 0.045 && x < shoulder.x * 1.16) return side + 'armpit'
      return side + (y < 0.04 ? 'shoulder' : 'sleeve')
    }
    if (x > shoulder.x * 0.94) return side + 'arm'
    return y < 0.035 ? 'collar' : v.y < waist.y ? 'waistband' : 'torso'
  }
}
type Edge = { a: number; b: number; tri: number; opposite: number }
type Crease = {
  draw: number
  triangle: number
  otherTriangle: number
  angle: number
  depthMm: number
  direction: Point
  positionMm: Point
  region: string
  lengthMm: number
  neighbours: number
  taperMm: number
  rank: string
}
export function fabric(asset: Indexed, body: Model, id: string, fit: Fit, upper: boolean) {
  const label = zone(body),
    crease = settings.fits[fit.cut].creaseDegrees * settings.bendFactor[fit.fabric]
  const folds: Crease[] = [],
    pinches = [],
    weights = []
  let area = 0,
    branches = 0,
    isolated = 0,
    peak = 0,
    axilla = 0,
    drawn = 0
  for (const [draw, { geometry: g }] of asset.entries()) {
    if ((drawn += count(g)) > limits.maxSelfTriangles)
      return [
        issue(
          'anatomy.folds',
          'review_required',
          'Fold budget exceeded.',
          { preset: id },
          limits.maxSelfTriangles,
          'Inspect smaller panels.',
          'warning',
          id,
        ),
      ]
    const edges = new Map<number, Edge>(),
      p = g.attributes.position,
      base = p.count + 1
    const t = new Triangle(),
      u = new Triangle(),
      n = new Vector3(),
      other = new Vector3(),
      center = new Vector3(),
      dir = new Vector3()
    const incident = new Map<number, Crease[]>()
    const skin = g.attributes.skinWeight,
      js = g.attributes.skinIndex
    for (let i = 0; i < count(g); i++) {
      triangle(g, i, t)
      const size = t.getArea()
      area += size
      t.getNormal(n)
      const region = label(t.getMidpoint(center))
      const pit = upper && region.endsWith('armpit')
      if (pit) axilla++
      let longest = 0
      const ids = [0, 1, 2].map((j) => g.index?.getX(3 * i + j) ?? 3 * i + j)
      for (let j = 0; j < 3; j++) {
        const a = ids[j],
          b = ids[(j + 1) % 3],
          key = Math.min(a, b) * base + Math.max(a, b)
        const start = [t.a, t.b, t.c][j],
          end = [t.b, t.c, t.a][j]
        const length = start.distanceTo(end)
        longest = Math.max(longest, length)
        const e = edges.get(key)
        if (!e) {
          edges.set(key, { a, b, tri: i, opposite: ids[(j + 2) % 3] })
          continue
        }
        if (e.tri < 0) {
          branches++
          continue
        }
        const neighbour = e.tri
        e.tri = -1
        if (upper && skin && js && (pit || region.endsWith('shoulder') || region.endsWith('sleeve'))) {
          const diff = new Map<number, number>()
          for (const k of [a, b])
            for (let q = 0; q < 4; q++) {
              const bone = js.getComponent(k, q)
              diff.set(bone, (diff.get(bone) ?? 0) + (k === a ? 1 : -1) * skin.getComponent(k, q))
            }
          const jump = Math.max(...[...diff.values()].map(Math.abs))
          peak = Math.max(peak, jump)
          if (jump > settings.maxWeightJump && weights.length < 12)
            weights.push({
              draw,
              triangle: i,
              vertices: [a, b],
              region,
              positionMm: coords(start),
              jump,
            })
        }
        triangle(g, neighbour, u).getNormal(other)
        const angle = (Math.acos(Math.min(1, Math.max(-1, n.dot(other)))) * 180) / Math.PI
        if (angle < crease || !size || length < 0.001) continue
        const depth = ((Math.min(size, u.getArea()) * 2) / length) * Math.sin((angle * Math.PI) / 360)
        const fold: Crease = {
          draw,
          triangle: i,
          otherTriangle: neighbour,
          angle: Math.round(angle),
          depthMm: mm(depth),
          lengthMm: mm(length),
          direction: coords(dir.subVectors(end, start).normalize().multiplyScalar(0.001)),
          positionMm: coords(start.clone().lerp(end, 0.5)),
          region,
          neighbours: 0,
          taperMm: 0,
          rank: depth > 0.005 ? 'primary' : depth > 0.0015 ? 'secondary' : 'tertiary',
        }
        folds.push(fold)
        for (const k of [a, b]) {
          const list = incident.get(k) ?? []
          list.push(fold)
          incident.set(k, list)
        }
      }
      if (pit && size < 0.035 * longest ** 2 && pinches.length < 12)
        pinches.push({ draw, triangle: i, vertices: ids, region, positionMm: coords(center) })
    }
    for (const list of incident.values()) {
      const mean = list.reduce((s, f) => s + f.depthMm, 0) / list.length
      for (const f of list) {
        f.neighbours += list.length - 1
        f.taperMm = Math.max(f.taperMm, Math.round(Math.abs(mean - f.depthMm) * 10) / 10)
      }
    }
  }
  isolated = folds.filter((f) => !f.neighbours).length
  const density = area ? Math.round((folds.length / (area * 100)) * 10) / 10 : null
  const intentions = fit.folds?.map((note) => ({
    ...note,
    matched: folds.some(
      (f) => f.draw === note.draw && [f.triangle, f.otherTriangle].includes(note.triangle),
    ),
  }))
  const noisy =
    density === null ||
    density > settings.maxCreasesPerDm2 ||
    branches ||
    intentions?.some((n) => !n.matched)
  const out = [
    issue(
      'anatomy.folds',
      noisy || folds.length ? 'review_required' : 'pass',
      folds.length + ' crease edges. Review physical causes against support points and motion.',
      {
        preset: id,
        cut: fit.cut,
        fabric: fit.fabric,
        creaseDegrees: crease,
        perDm2: density,
        isolated,
        branches,
        intentions,
        count: folds.length,
        markers: folds.sort((a, b) => b.depthMm - a.depthMm).slice(0, 24),
      },
      settings.maxCreasesPerDm2,
      'Inspect discontinuities, taper, compressed joints and stretched panels. Edge curvature alone cannot establish physical cause.',
      'warning',
      id,
    ),
  ]
  if (upper)
    out.push(
      issue(
        'anatomy.axilla',
        pinches.length || branches || weights.length || (!axilla && fit.sleeves !== 'none')
          ? 'review_required'
          : 'pass',
        'Armhole triangle quality and shoulder weight transitions',
        {
          preset: id,
          axilla,
          branches,
          peakWeightChange: skinAvailable(asset) ? peak : null,
          markers: [...pinches, ...weights],
        },
        settings.maxWeightJump,
        'Redistribute narrow triangles and blend shoulder, chest and upper-arm weights across continuous loops. Inspect raised arms.',
        'warning',
        id,
      ),
    )
  return out
}
function skinAvailable(asset: Indexed) {
  return asset.every((s) => !!s.geometry.attributes.skinWeight)
}
export function shoulders(asset: Indexed, body: Model, model: FittingBody, id: string, fit: Fit) {
  const thresholds = settings.fits[fit.cut],
    up = new Vector3(0, 1, 0)
  const stations = sides.map((side) => {
    const a = joint(body, side + 'Shoulder'),
      b = joint(body, side + 'UpperArm')
    const points = [0.15, 0.45, 0.75, 1].map((t) => {
      const origin = a.clone().lerp(b, t)
      const q = cast(model.items, origin, up),
        p = cast(asset, origin, up)
      return {
        targetMm: q && coords(q),
        positionMm: p && coords(p),
        gapMm: p && q ? mm(p.y - q.y) : null,
      }
    })
    function slope(key: 'targetMm' | 'positionMm') {
      const p = points[0][key],
        q = points.at(-1)![key]
      return p && q ? Math.round((Math.atan2(p[1] - q[1], Math.abs(p[0] - q[0])) * 180) / Math.PI) : null
    }
    const bodySlope = slope('targetMm'),
      clothSlope = slope('positionMm')
    return {
      side,
      points,
      bodySlope,
      clothSlope,
      clavicleMm: coords(b),
      slopeDelta: bodySlope !== null && clothSlope !== null ? Math.abs(bodySlope - clothSlope) : null,
    }
  })
  const natural = !fit.shoulders || fit.shoulders === 'natural'
  const flag = stations.some(
    (s) =>
      s.slopeDelta === null ||
      (natural && s.slopeDelta > settings.maxSlopeDelta) ||
      s.points.some((p) => p.gapMm === null || p.gapMm < 0 || (natural && p.gapMm > thresholds.maximum)),
  )
  return issue(
    'anatomy.shoulder-slope',
    flag ? 'review_required' : 'pass',
    'Shoulder surface and clavicle alignment. Confirm seam placement visually.',
    {
      preset: id,
      cut: fit.cut,
      style: fit.shoulders ?? 'natural',
      stations,
      anchors: stations.flatMap((s) => s.points.filter((p) => p.targetMm)),
    },
    thresholds,
    'Match the shoulder slope, check the seam over the arm joint and preserve intentional padding or dropped cuts.',
    'warning',
    id,
  )
}
export function sleeves(
  asset: Indexed,
  body: Model,
  model: FittingBody,
  id: string,
  fit: Fit,
  openings: unknown,
) {
  const { rims = [], separated = [] } = openings as {
    rims?: {
      type: string
      positionMm: Point
      radiusMm: number
      tiltDeg: number | null
      outside: boolean
    }[]
    separated?: string[]
  }
  const data = sides.map((side) => {
    const rim = rims.find((r) => r.type === side + ' sleeve')
    if (!rim) return { side, missing: true as const }
    const jointPos = joint(body, side + 'UpperArm')
    const center = new Vector3(...rim.positionMm).multiplyScalar(0.001)
    const length = jointPos.y - center.y
    const samples = [0.55, 0.85].map((t) => {
      const o = center.clone()
      o.y = jointPos.y - length * t
      const gaps = [],
        radii = [],
        thickness = []
      for (let j = 0; j < 12; j++) {
        const dir = new Vector3(Math.cos((Math.PI * j) / 6), 0, Math.sin((Math.PI * j) / 6))
        const cloth = cast(asset, o, dir),
          arm = cast(model.items, o, dir)
        if (!cloth || cloth.distanceTo(o) > rim.radiusMm * 0.002) continue
        radii.push(cloth.distanceTo(o))
        if (arm) gaps.push(mm(cloth.distanceTo(o) - arm.distanceTo(o)))
        const next = cast(asset, cloth.clone().addScaledVector(dir, 0.0001), dir)
        if (next && next.distanceTo(cloth) < 0.009) thickness.push(mm(next.distanceTo(cloth)))
      }
      return {
        positionMm: coords(o),
        gapsMm: gaps,
        meanRadiusMm: radii.length ? mm(radii.reduce((a, b) => a + b) / radii.length) : null,
        wallCandidatesMm: thickness,
      }
    })
    const r = samples[0].meanRadiusMm
    return {
      side,
      ...rim,
      lengthMm: mm(length),
      samples,
      flareRatio: r ? Math.round((rim.radiusMm / r) * 100) / 100 : null,
    }
  })
  const natural = !fit.sleeves || fit.sleeves === 'straight'
  const review =
    separated.length ||
    data.some((d) =>
      d.missing
        ? fit.sleeves !== 'none'
        : d.outside ||
          !d.samples?.every(
            (p) =>
              p.gapsMm.length >= 8 && p.gapsMm.every((g) => g >= 0) && p.wallCandidatesMm.length >= 6,
          ) ||
          (natural &&
            ((d.flareRatio ?? Infinity) > settings.maxFlare ||
              (d.tiltDeg ?? 90) > settings.maxCuffTilt)),
    )
  return issue(
    'anatomy.sleeves',
    review ? 'review_required' : 'pass',
    'Cuff flare, tilt, length and wall samples. A single surface has no measured wall thickness.',
    { preset: id, style: fit.sleeves ?? 'straight', data, separated },
    settings.maxFlare,
    'Inspect the inside and outside of each cuff, round the opening and reconnect detached sleeve loops. Confirm intended flare or puff.',
    'warning',
    id,
  )
}
