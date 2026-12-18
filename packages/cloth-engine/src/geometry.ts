import { Box3, BufferAttribute, BufferGeometry, DoubleSide, Ray, Triangle, Vector3 as V } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { BodyState, Point } from './state.js';
import { section } from './section.js';

export type Defect = {
  kind: string;
  triangle: number;
  vertices: number[];
  other?: number;
  location: Point;
  areaM2: number;
};
export class Surface {
  readonly geometry = new BufferGeometry();
  readonly bvh: MeshBVH;
  readonly bounds: Box3;
  readonly tolerance: number;
  readonly adjacency: Set<number>[];
  readonly indexed;
  readonly continuity;
  readonly reliable: boolean;
  readonly intersections: Defect[] = [];
  constructor(
    readonly state: BodyState,
    readonly full = false,
  ) {
    const { positions: p, indices: f } = state;
    if (
      !p.length ||
      !f.length ||
      p.length % 3 ||
      f.length % 3 ||
      !p.every(Number.isFinite) ||
      f.some((i) => 3 * i >= p.length)
    )
      throw Error('Invalid vertex or triangle buffer');
    this.geometry
      .setAttribute('position', new BufferAttribute(p, 3))
      .setIndex(new BufferAttribute(f, 1));
    this.bounds = new Box3().setFromBufferAttribute(
      this.geometry.getAttribute('position') as BufferAttribute,
    );
    this.tolerance = this.bounds.getSize(new V()).length() * 1e-6;
    if (!this.tolerance) throw Error('Collapsed geometry');
    this.adjacency = Array.from({ length: p.length / 3 }, () => new Set<number>());
    const options = { indirect: true, maxLeafTris: 8 };
    this.bvh = new MeshBVH(this.geometry, options);
    this.indexed = this.audit(false);
    this.continuity = this.audit(true);
    if (full) this.scan();
    this.reliable =
      full &&
      !this.intersections.length &&
      !this.indexed.issues.length &&
      !this.continuity.issues.length &&
      this.indexed.components === 1 &&
      this.indexed.volumeM3 > 0;
  }
  point(i: number) {
    return new V().fromArray(this.state.positions, i * 3);
  }
  ids(t: number) {
    return Array.from(this.state.indices.subarray(t * 3, t * 3 + 3));
  }
  face(t: number) {
    const [a, b, c] = this.ids(t);
    return new Triangle(this.point(a!), this.point(b!), this.point(c!));
  }
  private defect(kind: string, triangle: number, vertices: number[], other?: number): Defect {
    const face = this.face(triangle);
    return {
      kind,
      triangle,
      vertices,
      other,
      location: face.getMidpoint(new V()).toArray(),
      areaM2: face.getArea(),
    };
  }
  private audit(weld: boolean) {
    const { indices: f, positions: p } = this.state;
    const edges = new Map<number, { a: number; b: number; t: number; n: number }>(),
      faces = new Map<string, number>(),
      keys = new Map<string, number>();
    const n = p.length / 3,
      parents = Int32Array.from({ length: n }, (_, i) => i);
    const ids = parents.map((i) => {
      if (!weld) return i;
      const key = this.point(i)
        .toArray()
        .map((x) => Math.round(x / this.tolerance))
        .join(',');
      if (!keys.has(key)) keys.set(key, i);
      return keys.get(key)!;
    });
    const find = (i: number): number => {
      while (i !== parents[i]) {
        parents[i] = parents[parents[i]!]!;
        i = parents[i]!;
      }
      return i;
    };
    const issues: Defect[] = [];
    let areaM2 = 0,
      volumeM3 = 0;
    const tri = new Triangle(),
      cross = new V();
    for (let t = 0; t < f.length / 3; t++) {
      const raw = this.ids(t),
        vs = raw.map((i) => ids[i]!);
      tri.a.fromArray(p, raw[0]! * 3);
      tri.b.fromArray(p, raw[1]! * 3);
      tri.c.fromArray(p, raw[2]! * 3);
      const area = tri.getArea();
      areaM2 += area;
      volumeM3 += tri.a.dot(cross.crossVectors(tri.b, tri.c)) / 6;
      if (area <= this.tolerance ** 2 || new Set(vs).size < 3)
        issues.push(this.defect('degenerate', t, raw));
      const key = [...vs].sort((a, b) => a - b).join(',');
      const prev = faces.get(key);
      if (prev !== undefined)
        issues.push(
          this.defect(
            tri.getNormal(new V()).dot(this.face(prev).getNormal(new V())) < 0
              ? 'opposing'
              : 'duplicate',
            t,
            raw,
            prev,
          ),
        );
      faces.set(key, t);
      for (let j = 0; j < 3; j++) {
        const a = vs[j]!,
          b = vs[(j + 1) % 3]!;
        if (!weld) {
          this.adjacency[a]!.add(b);
          this.adjacency[b]!.add(a);
        }
        parents[find(a)] = find(b);
        const k = Math.min(a, b) * n + Math.max(a, b),
          e = edges.get(k);
        if (!e) edges.set(k, { a, b, t, n: 1 });
        else if (++e.n === 2 && e.a === a) issues.push(this.defect('winding', t, [a, b], e.t));
      }
    }
    let boundaries = 0;
    for (const { a, b, t, n } of edges.values())
      if (n !== 2) {
        if (n === 1) boundaries++;
        issues.push(this.defect(n === 1 ? 'boundary' : 'non-manifold', t, [a, b]));
      }
    const components = new Set(Array.from(f, (i) => find(ids[i]!))).size;
    return { areaM2, volumeM3, components, boundaries, issues };
  }
  private scan() {
    const box = new Box3();
    for (let i = 0; i < this.state.indices.length / 3; i++) {
      const tri = this.face(i),
        ids = this.ids(i);
      box.setFromPoints([tri.a, tri.b, tri.c]);
      this.bvh.shapecast({
        intersectsBounds: (b) => box.intersectsBox(b),
        intersectsTriangle: (other, j) => {
          if (
            j > i &&
            other.intersectsTriangle(tri) &&
            !this.ids(j).some(
              (k) =>
                ids.includes(k) ||
                ids.some((a) => this.point(a).distanceToSquared(this.point(k)) <= this.tolerance ** 2),
            )
          )
            this.intersections.push(this.defect('contact', i, ids, j));
          return false;
        },
      });
    }
  }
  getCrossSection(origin: Point, normal: Point = [0, 1, 0]) {
    return section(this.bvh, this.tolerance, origin, normal);
  }
  closestSurfacePoint(position: Point, index?: number) {
    const target = new V(...position);
    const point =
      index === undefined ? undefined : this.face(index).closestPointToPoint(target, new V());
    const hit = point
      ? { point, faceIndex: index!, distance: point.distanceTo(target) }
      : this.bvh.closestPointToPoint(target);
    if (!hit) throw Error('No surface');
    const face = this.face(hit.faceIndex);
    return {
      point: hit.point.toArray(),
      triangle: hit.faceIndex,
      distance: hit.distance,
      normal: face.getNormal(new V()).toArray(),
      barycentric: face.getBarycoord(hit.point, new V())?.toArray() ?? null,
    };
  }
  sampleSurface(position: Point, index?: number) {
    const h = this.closestSurfacePoint(position, index),
      n = new V(...h.normal);
    const u = new V().crossVectors(n, Math.abs(n.y) < 0.9 ? new V(0, 1, 0) : new V(1, 0, 0)).normalize();
    const ids = this.ids(h.triangle);
    const curvature =
      ids.reduce((sum, i) => {
        const p = this.point(i),
          neighbors = this.adjacency[i]!;
        let k = 0;
        for (const j of neighbors) {
          const d = this.point(j).sub(p);
          k -= (2 * n.dot(d)) / Math.max(this.tolerance ** 2, d.lengthSq());
        }
        return sum + k / neighbors.size;
      }, 0) / 3;
    const sign = this.occupancy(position);
    return {
      ...h,
      tangent: u.toArray(),
      bitangent: n.clone().cross(u).toArray(),
      curvature,
      sign,
      signedDistance: sign === 'uncertain' ? null : sign === 'inside' ? -h.distance : h.distance,
    };
  }
  occupancy(position: Point) {
    if (!this.reliable || this.closestSurfacePoint(position).distance <= this.tolerance)
      return 'uncertain';
    const votes = new Set(
      [new V(1, 0.37, 0.72), new V(0.31, 1, 0.18), new V(0.45, 0.52, 1)].map(
        (dir) => this.bvh.raycast(new Ray(new V(...position), dir.normalize()), DoubleSide).length % 2,
      ),
    );
    return votes.size !== 1 ? 'uncertain' : votes.has(1) ? 'inside' : 'outside';
  }
  path(start: number, end: number, allowed: (i: number) => boolean = () => true) {
    if (!this.adjacency[start] || !this.adjacency[end] || !allowed(start) || !allowed(end)) return null;
    const dist = new Float64Array(this.adjacency.length).fill(Infinity),
      prev = new Int32Array(dist.length).fill(-1);
    const open = new Set([start]);
    dist[start] = 0;
    const goal = this.point(end);
    const cost = dist.slice();
    while (open.size) {
      let i = -1;
      for (const j of open) if (i < 0 || cost[j]! < cost[i]!) i = j;
      if (i === end) {
        const vertices: number[] = [];
        for (let j = i; j >= 0; j = prev[j]!) vertices.push(j);
        return {
          vertices: vertices.reverse(),
          length: dist[i]!,
          chord: this.point(start).distanceTo(goal),
          method: 'indexed edge A*',
        };
      }
      open.delete(i);
      const p = this.point(i);
      for (const j of this.adjacency[i]!) {
        if (!allowed(j)) continue;
        const q = this.point(j),
          d = dist[i]! + p.distanceTo(q);
        if (d < dist[j]!) {
          dist[j] = d;
          prev[j] = i;
          cost[j] = d + q.distanceTo(goal);
          open.add(j);
        }
      }
    }
    return null;
  }
  dispose() {
    this.geometry.dispose();
  }
}

// Both inputs are in recipient bind space (meters). Only the freshly cloned garment
// is writable. Local normal separation estimates clearance on open render skin.
export function fitGarmentClearance(garment: BufferGeometry, skin: BufferGeometry, ease: number) {
  if (garment === skin || !skin.index || !Number.isFinite(ease) || ease <= 0 || ease > .02)
    throw Error('Invalid garment fit inputs');
  const dst = garment.getAttribute('position');
  const src = skin.getAttribute('position');
  if (dst.array === src.array) throw Error('Garment shares recipient positions');
  const options = { indirect: true, maxLeafTris: 8 };
  const tree = new MeshBVH(skin, options);
  const point = new V(), normal = new V(), offset = new V(), tri = new Triangle();
  const ids = skin.index;
  let adjusted = 0;
  // Iterate only penetrating vertices. A second contact can occur at the
  // axilla or between the legs after resolving the nearest triangle.
  function solve(start:number,subset?:Map<number,V>){
  for (let i = start; i < dst.count; i++) {
    if(subset&&!subset.has(i))continue;
    point.fromBufferAttribute(dst, i);
    let moved = false;
    for (let pass = 0; pass < 8; pass++) {
      const hit = tree.closestPointToPoint(point);
      if (!hit) throw Error('Missing fitting surface');
      const j = hit.faceIndex * 3;
      tri.a.fromBufferAttribute(src, ids.getX(j));
      tri.b.fromBufferAttribute(src, ids.getX(j + 1));
      tri.c.fromBufferAttribute(src, ids.getX(j + 2));
      tri.getNormal(normal);
      if (!normal.lengthSq()) break;
      const separation = offset.subVectors(point, hit.point).dot(normal);
      if (separation >= 0 && hit.distance >= ease - .00001) break;
      // Ignore tangential projections beyond an open boundary.
      if (separation >= 0 && hit.distance > ease) break;
      if (separation < 0) point.copy(hit.point).addScaledVector(normal, ease);
      else if (hit.distance > .00001) point.copy(hit.point).addScaledVector(offset, ease / hit.distance);
      else point.addScaledVector(normal,ease);
      moved = true;
    }
    // At opposing surfaces the requested ease may exceed the gap. Search
    // locally for the smallest outward correction with positive clearance.
    if (moved) {
      const hit = tree.closestPointToPoint(point);
      if (hit) {
        const j = hit.faceIndex * 3;
        tri.a.fromBufferAttribute(src,ids.getX(j));
        tri.b.fromBufferAttribute(src,ids.getX(j+1));
        tri.c.fromBufferAttribute(src,ids.getX(j+2));
        if (offset.subVectors(point,hit.point).dot(tri.getNormal(normal)) < 0) {
          const trial = new V();
          search: for (const step of [.001,.002,.004,.008,.012]) {
            for (const axis of [0,1,2]) for (const sign of [-1,1]) {
              trial.copy(point).setComponent(axis,point.getComponent(axis)+step*sign);
              const sample = tree.closestPointToPoint(trial);
              if (!sample) continue;
              const k = sample.faceIndex*3;
              tri.a.fromBufferAttribute(src,ids.getX(k));
              tri.b.fromBufferAttribute(src,ids.getX(k+1));
              tri.c.fromBufferAttribute(src,ids.getX(k+2));
              if (offset.subVectors(trial,sample.point).dot(tri.getNormal(normal)) > .0005) {
                point.copy(trial);
                break search;
              }
            }
          }
        }
      }
      dst.setXYZ(i, point.x, point.y, point.z);
      adjusted++;
    }
  }
  }
  solve(0);
  // Resolve broad panels without altering authored topology or morph indices.
  // Reproject after the face correction so a second nearby limb stays clear.
  // Recheck faces incident on displaced vertices. Keep the previous solution
  // if a move would trade one collision for more on the other side of a fold.
  function contacts(subset?: Map<number,V>) {
    const offsets = new Map<number,V>();
    const count = scanGarment(tree, garment, (a,b,c,n) => {
      for (const i of [a,b,c]) {
        const sum = offsets.get(i);
        if (sum) sum.add(n);
        else offsets.set(i,n.clone());
      }
    }, subset);
    return { count, offsets };
  }
  let active = contacts();
  for (let pass = 0; pass < 4 && active.count; pass++) {
    const previous = new Map<number,V>();
    for (const [i,n] of active.offsets) {
      point.fromBufferAttribute(dst,i);
      previous.set(i,point.clone());
      point.addScaledVector(n.normalize(), pass === 0 ? .004 : .002);
      dst.setXYZ(i,point.x,point.y,point.z);
    }
    solve(0,active.offsets);
    const next = contacts(active.offsets);
    if (next.count >= active.count) {
      for (const [i,v] of previous) dst.setXYZ(i,v.x,v.y,v.z);
      break;
    }
    adjusted += previous.size;
    active = next;
  }
  if (adjusted) {
    dst.needsUpdate = true;
    garment.computeVertexNormals();
    garment.computeBoundingBox();
    garment.computeBoundingSphere();
  }
  return adjusted;
}

function scanGarment(tree:MeshBVH, garment:BufferGeometry, visit?:(a:number,b:number,c:number,n:V)=>void, subset?: Map<number,V>) {
  const p=garment.getAttribute('position'), idx=garment.index;
  const face=new Triangle(), box=new Box3(), n=new V();
  let hits=0;
  for(let i=0;i<(idx?.count??p.count);i+=3){
    const a=idx?idx.getX(i):i,b=idx?idx.getX(i+1):i+1,c=idx?idx.getX(i+2):i+2;
    if (subset && !subset.has(a) && !subset.has(b) && !subset.has(c)) continue;
    face.a.fromBufferAttribute(p,a);face.b.fromBufferAttribute(p,b);face.c.fromBufferAttribute(p,c);
    box.makeEmpty().expandByPoint(face.a).expandByPoint(face.b).expandByPoint(face.c);
    tree.shapecast({
      intersectsBounds: bounds=>bounds.intersectsBox(box),
      intersectsTriangle: surface=>{
        if(!surface.intersectsTriangle(face))return false;
        hits++;
        visit?.(a,b,c,surface.getNormal(n));
        return true;
      }
    });
  }
  return hits;
}

// Neutral-pose audit in common bind coordinates. Negative gaps are local estimates.
export function garmentProbe(skin: BufferGeometry) {
  const options = { indirect: true, maxLeafTris: 8 };
  const bvh = new MeshBVH(skin, options);
  const src = skin.getAttribute('position'), ids = skin.index!;
  const tri = new Triangle(), normal = new V(), delta = new V();
  return (garment: BufferGeometry) => {
    const p = garment.getAttribute('position'), v = new V();
    let inside = 0, nearest = Infinity, deepest = 0;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p,i);
      const hit = bvh.closestPointToPoint(v);
      if (!hit) throw Error('Missing garment contact');
      nearest = Math.min(nearest, hit.distance);
      const j = hit.faceIndex * 3;
      tri.a.fromBufferAttribute(src,ids.getX(j));
      tri.b.fromBufferAttribute(src,ids.getX(j+1));
      tri.c.fromBufferAttribute(src,ids.getX(j+2));
      const gap = delta.subVectors(v,hit.point).dot(tri.getNormal(normal));
      if (gap < -.0005) inside++;
      deepest = Math.min(deepest,gap);
    }
    return {crossings:scanGarment(bvh,garment),inside, mm: Math.round(deepest*1000), closest: Math.round(nearest*1000), count:p.count};
  };
}
