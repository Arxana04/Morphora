import { DoubleSide, Ray, Triangle, Vector3, type BufferGeometry } from 'three'
import { coords, limits, mm, type Indexed } from '../anatomy-validator/spatial.ts'
import { contacts } from './contacts.ts'
import standard from '../../standards/fitting.standard.json'

export function triangle(g: BufferGeometry, i: number, t = new Triangle()) {
  const p = g.attributes.position
  return t.setFromAttributeAndIndices(
    p,
    g.index?.getX(3 * i) ?? 3 * i,
    g.index?.getX(3 * i + 1) ?? 3 * i + 1,
    g.index?.getX(3 * i + 2) ?? 3 * i + 2,
  )
}
export const count = (g: BufferGeometry) => (g.index?.count ?? g.attributes.position.count) / 3
// Weld exact duplicates at UV seams and require opposing edges before using parity.
export function topology(g: BufferGeometry) {
  const keys = new Map<string, number>(),
    edges = new Map<number, number>(),
    parents: number[] = []
  const find = (i: number): number => {
    while (parents[i] !== i) i = parents[i] = parents[parents[i]]
    return i
  }
  const p = g.attributes.position,
    base = p.count + 1
  const id = (v: Vector3) => {
    const key = v.toArray().join(',')
    if (!keys.has(key)) {
      parents.push(keys.size)
      keys.set(key, keys.size)
    }
    return keys.get(key)!
  }
  let volume = 0,
    degenerate = 0
  const t = new Triangle(),
    tmp = new Vector3()
  for (let i = 0; i < count(g); i++) {
    triangle(g, i, t)
    if (t.getArea() < 1e-12) degenerate++
    volume += t.a.dot(tmp.crossVectors(t.b, t.c)) / 6
    const ids = [id(t.a), id(t.b), id(t.c)]
    for (let j = 0; j < 3; j++) {
      const a = ids[j],
        b = ids[(j + 1) % 3],
        k = a * base + b
      parents[find(a)] = find(b)
      edges.set(k, (edges.get(k) ?? 0) + 1)
    }
  }
  let invalidEdges = 0
  for (const [k, n] of edges)
    if (n !== 1 || edges.get((k % base) * base + Math.floor(k / base)) !== 1) invalidEdges++
  const components = new Set(parents.map((_, i) => find(i))).size
  return {
    triangles: count(g),
    vertices: keys.size,
    components,
    invalidEdges,
    degenerate,
    litres: Math.round(volume * 10000) / 10,
    closed: components === 1 && !invalidEdges && !degenerate && Math.abs(volume) > 1e-10,
  }
}

const direction = new Vector3(0.91623, 0.3243, 0.18193).normalize()
export function inside(item: Indexed[number], point: Vector3) {
  const hits = item.tree.raycast(new Ray(point, direction), DoubleSide)
  return new Set(hits.map((h) => Math.round(h.distance * 1e8))).size % 2 === 1
}
export function clearance(
  outer: Indexed,
  inner: Indexed,
  preset: string,
  region: (v: Vector3) => string,
  solids = inner.map((item) => topology(item.geometry).closed),
) {
  const crossings = contacts(outer, inner, preset, region)
  const total = outer.reduce((n, s) => n + count(s.geometry), 0)
  const stride = Math.max(1, Math.ceil((total * Math.max(inner.length, 1)) / limits.maxSurfaceSamples))
  let minimum = Infinity,
    penetrating = 0,
    touching = 0,
    sampled = 0,
    depth = 0,
    area = 0
  const t = new Triangle(),
    p = new Vector3()
  const markers = []
  for (const [draw, item] of outer.entries()) {
    for (let i = 0; i < count(item.geometry); i += stride) {
      triangle(item.geometry, i, t).getMidpoint(p)
      let gap = Infinity
      for (const [k, s] of inner.entries()) {
        const hit = s.tree.closestPointToPoint(p)
        if (!hit) continue
        const signed = solids[k] && inside(s, p) ? -hit.distance : hit.distance
        gap = Math.min(gap, signed)
      }
      if (!Number.isFinite(gap)) continue
      sampled++
      minimum = Math.min(minimum, gap)
      if (gap * 1000 < -standard.contactTolerance) {
        penetrating++
        depth = Math.max(depth, -gap)
        area += t.getArea() * Math.min(stride, count(item.geometry) - i)
        if (markers.length < 12)
          markers.push({ draw, triangle: i, positionMm: coords(p), region: region(p), gapMm: mm(gap) })
      } else if (Math.abs(gap) * 1000 <= standard.contactTolerance) touching++
    }
  }
  return {
    preset,
    crossings,
    solidDraws: solids,
    minimumMm: sampled ? mm(minimum) : null,
    depthMm: solids.some(Boolean) ? mm(depth) : null,
    estimatedAreaMm2: solids.some(Boolean) ? Math.round(area * 1e6) : null,
    sampled,
    total,
    penetrating,
    touching,
    markers,
    finding: penetrating
      ? 'penetration'
      : !crossings.complete || !sampled
        ? 'incomplete'
        : crossings.pairs
          ? 'review crossing'
          : touching
            ? 'contact'
            : !solids.every(Boolean)
              ? 'unsigned separation'
              : 'sampled separation',
  }
}
export const order = ['body', 'inner', 'primary', 'outer', 'armor', 'accessory'] as const
export type Layer = { name: string; kind: (typeof order)[number]; items: Indexed }
export function inspectStack(layers: Layer[], preset: string, region: (p: Vector3) => string) {
  if (
    layers.length < 2 ||
    layers.length > standard.maxLayers ||
    layers[0].kind !== 'body' ||
    layers.slice(1).some((l) => l.kind === 'body') ||
    layers.some((l) => !l.items.length || !order.includes(l.kind)) ||
    new Set(layers.map((x) => x.name)).size !== layers.length
  )
    throw Error('Expected one body and distinct ordered garments')
  const sorted = layers.slice().sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
  const self = sorted.map((l) => contacts(l.items, l.items, preset, region))
  const solid = sorted.map((l, i) =>
    l.items.map((item) => self[i].complete && !self[i].pairs && topology(item.geometry).closed),
  )
  const pairs = sorted.flatMap((outer, i) =>
    sorted.slice(0, i).map((inner, k) => ({
      outer: outer.name,
      inner: inner.name,
      ...clearance(outer.items, inner.items, preset, region, solid[k]),
    })),
  )
  return { preset, layers: sorted.map(({ name, kind }, i) => ({ name, kind, self: self[i] })), pairs }
}
