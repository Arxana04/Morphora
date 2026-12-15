import { Line3, Matrix4, Vector3, type Triangle } from 'three'
import { coords, limits, type Indexed, type Point } from '../anatomy-validator/spatial.ts'
import { issue, type ValidationIssue } from '../shared-types/index.ts'

type Contact = {
  positionMm: Point
  region: string
  draw: number
  triangle: number
  otherDraw: number
  otherTriangle: number
}
export interface ContactEvidence {
  preset: string
  hits: string[]
  pairs: number
  affectedTriangles: number
  regions: Record<string, number>
  samples: Contact[]
  complete: boolean
}
const identity = new Matrix4()
const shares = (v: Vector3, b: Triangle) => v.equals(b.a) || v.equals(b.b) || v.equals(b.c)
const adjacent = (a: Triangle, b: Triangle) => shares(a.a, b) || shares(a.b, b) || shares(a.c, b)
function separated(a: Triangle, b: Triangle, k: 'x' | 'y' | 'z') {
  return (
    Math.max(a.a[k], a.b[k], a.c[k]) < Math.min(b.a[k], b.b[k], b.c[k]) ||
    Math.max(b.a[k], b.b[k], b.c[k]) < Math.min(a.a[k], a.b[k], a.c[k])
  )
}

// Indirect BVH order is different from the contributor's index buffer. Resolve both IDs.
export function contacts(
  asset: Indexed,
  other: Indexed,
  preset: string,
  region: (p: Vector3, otherDraw: number, otherTriangle: number) => string,
): ContactEvidence {
  const self = asset === other,
    segment = new Line3(),
    point = new Vector3(),
    candidate = new Vector3()
  const names = new Set<string>(),
    affected = new Set<string>(),
    regions: Record<string, number> = {}
  const samples: Contact[] = [],
    cells = new Set<string>()
  let pairs = 0,
    tests = 0,
    complete = true
  outer: for (const [i, s] of asset.entries())
    for (const [j, r] of other.entries()) {
      if (self && i > j) continue
      const stopped = s.tree.bvhcast(r.tree, identity, {
        intersectsTriangles(a, b, u, v) {
          if (++tests > limits.maxTriangleTests) return true
          if (self && ((i === j && u >= v) || adjacent(a, b))) return false
          if (separated(a, b, 'x') || separated(a, b, 'y') || separated(a, b, 'z')) return false
          if (!a.intersectsTriangle(b)) return false
          const tri = s.tree.resolveTriangleIndex(u),
            otherTri = r.tree.resolveTriangleIndex(v)
          // Coplanar overlaps have no unique intersection segment.
          if (Math.abs(a.getNormal(point).dot(b.getNormal(segment.start))) > 0.9999999) {
            // Find a point on an overlapping edge, including full containment.
            let best = Infinity
            for (const [t, q] of [
              [a, b],
              [b, a],
            ]) {
              const corners = [q.a, q.b, q.c]
              for (let k = 0; k < 3; k++) {
                segment.set(corners[k], corners[(k + 1) % 3])
                const d = t.closestPointToSegment(segment, candidate)
                if (d < best) {
                  best = d
                  point.copy(candidate)
                }
              }
            }
          } else {
            a.intersectsTriangle(b, segment)
            segment.getCenter(point)
          }
          const label = region(point, j, otherTri)
          pairs++
          regions[label] = (regions[label] ?? 0) + 1
          names.add(s.name || 'draw ' + i)
          affected.add(i + '/' + tri)
          if (self) affected.add(j + '/' + otherTri)
          if (samples.length < limits.maxContactSamples) {
            const cell =
              label +
              '/' +
              point
                .toArray()
                .map((x) => Math.floor(x * 100))
                .join('/')
            if (!cells.has(cell)) {
              cells.add(cell)
              samples.push({
                positionMm: coords(point),
                region: label,
                draw: i,
                triangle: tri,
                otherDraw: j,
                otherTriangle: otherTri,
              })
            }
          }
          return false
        },
      })
      if (stopped) {
        complete = false
        break outer
      }
    }
  return {
    preset,
    hits: [...names],
    pairs,
    affectedTriangles: affected.size,
    regions,
    samples,
    complete,
  }
}
export function contactIssue(
  kind: 'surface' | 'self' | 'layer',
  data: ContactEvidence,
): ValidationIssue {
  const target = {
    surface: 'exposed skin',
    self: 'non-adjacent asset triangles',
    layer: 'the reference shorts',
  }[kind]
  const status = !data.complete ? 'review_required' : data.pairs ? 'fail' : 'pass'
  return issue(
    'compatibility.' + kind,
    status,
    !data.complete
      ? 'Contact scan reached the triangle-test limit. Counts are lower bounds.'
      : data.pairs
        ? data.affectedTriangles + ' asset triangles touching ' + target
        : 'No intersections with ' + target,
    data,
    'Check any contact for intentional overlap.',
    kind === 'self'
      ? 'Inspect intersecting folds or overlapping parts at the reported triangle IDs.'
      : 'Inspect the contact markers. Adjust fit or document intentional contact.',
    'warning',
    data.preset,
  )
}
