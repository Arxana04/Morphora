import { Plane, Vector3 as V } from 'three';
import type { MeshBVH } from 'three-mesh-bvh';
import type { Point } from './state.js';

export function section(bvh: MeshBVH, eps: number, origin: Point, normal: Point) {
  const o = new V(...origin),
    n = new V(...normal).normalize();
  if (!n.lengthSq() || !origin.every(Number.isFinite)) throw Error('Invalid section plane');
  const plane = new Plane().setFromNormalAndCoplanarPoint(n, o);
  const u = new V().crossVectors(n, Math.abs(n.z) < 0.95 ? new V(0, 0, 1) : new V(0, 1, 0)).normalize(),
    v = u.clone().cross(n);
  const nodes: V[] = [],
    lookup = new Map<string, number>(),
    edges: Set<number>[] = [];
  function intern(p: V) {
    const key = p
      .toArray()
      .map((x) => Math.round(x / eps))
      .join(',');
    if (!lookup.has(key)) {
      lookup.set(key, nodes.length);
      nodes.push(p);
      edges.push(new Set());
    }
    return lookup.get(key)!;
  }
  bvh.shapecast({
    intersectsBounds: (b) => b.intersectsPlane(plane),
    intersectsTriangle: (t) => {
      const points = [t.a, t.b, t.c],
        d = points.map((p) => {
          const x = plane.distanceToPoint(p);
          return Math.abs(x) < eps * 0.01 ? 0 : x;
        });
      const hits: number[] = [];
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3,
          a = d[i]!,
          b = d[j]!;
        if (a < 0 !== b < 0) hits.push(intern(points[i]!.clone().lerp(points[j]!, a / (a - b))));
      }
      const [a, b] = hits;
      if (a !== undefined && b !== undefined && a !== b) {
        edges[a]!.add(b);
        edges[b]!.add(a);
      }
      return false;
    },
  });
  const seen = new Set<number>(),
    loops = [] as {
      points: Point[];
      perimeter: number;
      width: number;
      depth: number;
      area: number;
      contains: boolean;
    }[];
  const chains: Point[][] = [];
  let open = 0,
    branched = 0;
  for (let start = 0; start < nodes.length; start++) {
    if (seen.has(start) || !edges[start]!.size) continue;
    const ids = [start];
    seen.add(start);
    for (const i of ids)
      for (const j of edges[i]!)
        if (!seen.has(j)) {
          seen.add(j);
          ids.push(j);
        }
    if (ids.some((i) => edges[i]!.size > 2)) {
      branched++;
      continue;
    }
    const endpoint = ids.find((i) => edges[i]!.size === 1);
    if (endpoint !== undefined) {
      open++;
      let current: number | undefined = endpoint,
        previous = -1;
      const chain: Point[] = [];
      while (current !== undefined) {
        chain.push(nodes[current]!.toArray());
        const next: number | undefined = [...edges[current]!].find((j) => j !== previous);
        previous = current;
        current = next;
      }
      chains.push(chain);
      continue;
    }
    const points: V[] = [];
    let i = start,
      prev = -1;
    do {
      points.push(nodes[i]!);
      const next = [...edges[i]!].find((j) => j !== prev)!;
      prev = i;
      i = next;
    } while (i !== start);
    const xy = points.map((p) => {
      const q = p.clone().sub(o);
      return [u.dot(q), v.dot(q)] as const;
    });
    let perimeter = 0,
      area = 0,
      contains = false;
    for (let k = 0; k < points.length; k++) {
      const j = (k + 1) % points.length,
        [x, y] = xy[k]!,
        [a, b] = xy[j]!;
      perimeter += points[k]!.distanceTo(points[j]!);
      area += x * b - y * a;
      if (y > 0 !== b > 0 && x + ((a - x) * -y) / (b - y) > 0) contains = !contains;
    }
    const extent = (axis: number) => {
      const values = xy.map((p) => p[axis]!);
      return Math.max(...values) - Math.min(...values);
    };
    loops.push({
      points: points.map((p) => p.toArray()),
      perimeter,
      width: extent(0),
      depth: extent(1),
      area: Math.abs(area) / 2,
      contains,
    });
  }
  const matches = loops.filter((l) => l.contains);
  const selected = matches.length === 1 ? matches[0]! : null;
  return {
    origin,
    normal: n.toArray(),
    chains,
    loops,
    selected,
    open,
    branched,
    status: selected
      ? loops.length > 1
        ? 'multiple'
        : 'closed'
      : branched || loops.length
        ? 'ambiguous'
        : open
          ? 'open'
          : 'missing',
  };
}
