import { Box3, Line3, Vector3 } from 'three'
import { coords, joint, limits, mm, sides, type Indexed } from './spatial.ts'
import { issue, type Model } from '../shared-types/index.ts'

// Position weld for UV seams. A branched boundary cannot be interpreted as a cuff.
export function loops(asset: Indexed) {
  const keys = new Map<string, number>(),
    points: Vector3[] = [],
    edges = new Map<number, number>()
  const base = limits.maxBoundaryEdges + 1
  for (const { geometry: g } of asset) {
    const p = g.getAttribute('position'),
      idx = g.index?.array
    const ids = new Map<number, number>()
    const index = (i: number) => {
      const id = idx?.[i] ?? i
      const cached = ids.get(id)
      if (cached !== undefined) return cached
      const v = new Vector3().fromBufferAttribute(p, id)
      const k = v
        .toArray()
        .map((x) => Math.round(x * 1e5))
        .join(',')
      let value = keys.get(k)
      if (value === undefined) {
        value = points.length
        points.push(v)
        keys.set(k, value)
      }
      ids.set(id, value)
      return value
    }
    const n = idx?.length ?? p.count
    if (n > limits.maxBoundaryEdges * 3) return
    for (let i = 0; i < n; i += 3) {
      const a = index(i),
        b = index(i + 1),
        c = index(i + 2)
      if (points.length >= base || edges.size > limits.maxBoundaryEdges) return
      for (const [u, v] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        if (u === v) continue
        const key = Math.min(u, v) * base + Math.max(u, v)
        edges.set(key, 1 + (edges.get(key) ?? 0))
      }
    }
  }
  const graph = new Map<number, number[]>()
  for (const [key, n] of edges)
    if (n === 1) {
      const a = Math.floor(key / base),
        b = key % base
      for (const [u, v] of [
        [a, b],
        [b, a],
      ]) {
        if (!graph.has(u)) graph.set(u, [])
        graph.get(u)!.push(v)
      }
    }
  const seen = new Set<number>(),
    rings: Vector3[][] = []
  let branched = 0
  for (const start of graph.keys()) {
    if (seen.has(start)) continue
    const stack = [start],
      ring: Vector3[] = []
    let simple = true
    while (stack.length) {
      const id = stack.pop()!
      if (seen.has(id)) continue
      seen.add(id)
      ring.push(points[id])
      const adjacent = graph.get(id)!
      if (adjacent.length !== 2) simple = false
      for (const nb of adjacent) if (!seen.has(nb)) stack.push(nb)
    }
    if (!simple) {
      branched++
      continue
    }
    if (ring.length >= 4) rings.push(ring)
  }
  return { rings, branched }
}

// Body morphs move the limb surface independently of its joint. Intersect each
// drawn skin edge with the horizontal plane at the rim, away from the midline.
function limbSection(skin: Indexed, center: Vector3, upper: boolean, body: Model) {
  const section = new Box3(),
    a = new Vector3(),
    b = new Vector3()
  const armX = Math.abs(joint(body, 'LeftUpperArm').x),
    cutoff = upper ? armX * 0.7 : 0
  const sign = Math.sign(center.x)
  for (const { geometry: g } of skin) {
    const attr = g.getAttribute('position'),
      idx = g.index?.array
    const n = idx?.length ?? attr.count
    for (let i = 0; i < n; i += 3)
      for (let k = 0; k < 3; k++) {
        const u = i + k,
          v = i + ((k + 1) % 3)
        a.fromBufferAttribute(attr, idx?.[u] ?? u)
        b.fromBufferAttribute(attr, idx?.[v] ?? v)
        if (a.y < center.y === b.y < center.y) continue
        a.lerp(b, (center.y - a.y) / (b.y - a.y))
        if (a.x * sign <= cutoff || (!upper && a.x * sign > armX * 0.88)) continue
        section.expandByPoint(a)
      }
  }
  const size = section.getSize(new Vector3())
  if (size.x < 0.01 || size.z < 0.01) return
  return section.getCenter(new Vector3())
}
export function openingCheck(asset: Indexed, body: Model, id: string, upper: boolean, skin: Indexed) {
  const result = loops(asset)
  const axes = sides.flatMap((side) => {
    const names = upper ? ['UpperArm', 'LowerArm', 'Hand'] : ['UpperLeg', 'LowerLeg', 'Foot']
    const p = names.map((n) => joint(body, side + n))
    return [0, 1].map((i) => ({ side, line: new Line3(p[i], p[i + 1]) }))
  })
  const hip = joint(body, 'Hips'),
    neck = joint(body, 'Neck')
  const rings = result?.rings
    .map((ring) => {
      const center = new Vector3()
      for (const p of ring) center.add(p)
      center.divideScalar(ring.length)
      const radius = ring.reduce((s, p) => s + p.distanceTo(center), 0) / ring.length
      const nearest = axes
        .map((a) => ({
          side: a.side,
          offset: a.line.closestPointToPoint(center, true, new Vector3()).distanceTo(center),
        }))
        .sort((a, b) => a.offset - b.offset)[0]
      const central = Math.abs(center.x) < radius * 0.6
      const type = central
        ? upper && center.y > neck.y - 0.1
          ? 'collar'
          : 'waist'
        : nearest.side + (upper ? ' sleeve' : ' leg')
      const offset = central ? Math.hypot(center.x - hip.x, center.z - hip.z) : nearest.offset
      return { type, center, radiusMm: mm(radius), axisOffsetMm: mm(offset), central }
    })
    .filter((r) => r.radiusMm > 10)
    .sort((a, b) => b.radiusMm - a.radiusMm)
    .map(({ center, central, ...rim }, i) => {
      const target = !central && i < 16 ? limbSection(skin, center, upper, body) : undefined
      const skinOffsetMm = target ? mm(center.distanceTo(target)) : null
      return {
        ...rim,
        positionMm: coords(center),
        targetMm: target && coords(target),
        skinOffsetMm,
        outside:
          (skinOffsetMm ?? rim.axisOffsetMm) > Math.max(limits.openingsOffset, rim.radiusMm * 0.85),
      }
    })
  const outside = rings?.filter((r) => r.outside).length
  return issue(
    'anatomy.openings',
    !rings?.length
      ? 'skipped'
      : outside
        ? 'fail'
        : rings.length > 16 || result?.branched
          ? 'review_required'
          : 'pass',
    !result
      ? 'Boundary scan exceeded its safety budget.'
      : !rings?.length
        ? 'No usable open rims. Closed hems need visual inspection.'
        : 'Openings relative to limb skin or fallback joint axes',
    { preset: id, branched: result?.branched, count: rings?.length, outside, rims: rings?.slice(0, 16) },
    'Rim center within 85% of radius or 30 mm of section center or axis',
    'Check displaced openings and intentional cut-outs in the selected preset.',
    'warning',
    id,
  )
}
