import * as T from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const V = T.Vector3;
const HAND = /^(Left|Right)Hand$|^[LR](Thumb|Index|Middle|Ring|Little)\d$/;
const ARM = /^(Left|Right)(UpperArm|LowerArm)$/;

/** A point on the body: vertices and their blend. */
export interface Anchor {
  v: number[];
  w: number[];
}
export interface Hit {
  distance: number;
  point: T.Vector3;
  normal: T.Vector3;
  anchor: Anchor;
}

/** Triangles that answer ray and nearest-point queries in bind space. */
export class Surface {
  private readonly geometry = new T.BufferGeometry();
  private readonly bvh: MeshBVH;
  private readonly ray = new T.Ray();

  constructor(readonly position: ArrayLike<number>, index: ArrayLike<number>) {
    this.geometry.setAttribute('position', new T.BufferAttribute(Float32Array.from(position), 3));
    this.geometry.setIndex(Array.from(index));
    this.bvh = new MeshBVH(this.geometry);
  }

  /** First surface crossing along the ray: the way out when starting inside. */
  exit(origin: T.Vector3, direction: T.Vector3, max = 1): Hit | null {
    this.ray.set(origin, direction);
    const hit = this.bvh.raycastFirst(this.ray, T.DoubleSide);
    if (!hit || hit.distance > max || !hit.face) return null;
    return this.describe(hit.point, hit.face, hit.distance);
  }

  /** The way out also when the origin sits just under the surface's near side, as below a raised arm. */
  leave(origin: T.Vector3, direction: T.Vector3, max = 1): Hit | null {
    const first = this.exit(origin, direction, max);
    if (!first || first.normal.dot(direction) >= 0) return first;
    const next = this.exit(first.point.clone().addScaledVector(direction, 5e-4), direction, max - first.distance);
    return next && { ...next, distance: next.distance + first.distance + 5e-4 };
  }

  /** Farthest crossing along the ray, for loose layers and separate legs. */
  reach(origin: T.Vector3, direction: T.Vector3, max: number): Hit | null {
    this.ray.set(origin, direction);
    let best: T.Intersection | undefined;
    for (const hit of this.bvh.raycast(this.ray, T.DoubleSide) as T.Intersection[])
      if (hit.distance <= max && (!best || hit.distance > best.distance)) best = hit;
    return best?.face ? this.describe(best.point, best.face, best.distance) : null;
  }

  nearest(p: T.Vector3): Hit {
    const found = this.bvh.closestPointToPoint(p)!;
    const i = found.faceIndex * 3, index = this.geometry.index!;
    const face = { a: index.getX(i), b: index.getX(i + 1), c: index.getX(i + 2) };
    return this.describe(found.point.clone(), face, found.distance);
  }

  private describe(point: T.Vector3, { a, b, c }: { a: number; b: number; c: number }, distance: number): Hit {
    const at = (i: number) => new V().fromBufferAttribute(this.geometry.attributes.position as T.BufferAttribute, i);
    const triangle = new T.Triangle(at(a), at(b), at(c));
    const w = triangle.getBarycoord(point, new V()) ?? new V(1, 0, 0);
    return {
      distance, point, normal: triangle.getNormal(new V()),
      anchor: { v: [a, b, c], w: [w.x, w.y, w.z] },
    };
  }

  dispose() {
    this.geometry.dispose();
  }
}

export interface BodyMorph {
  name: string;
  delta: Float32Array;
}

/** Everything the tailor needs to know about one body, at rest and with every slider at zero. */
export class BodyForm {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly index: Uint32Array;
  readonly count: number;
  readonly bones: string[];
  /** Dense skin weights, `bones.length` per vertex. */
  readonly weights: Float32Array;
  readonly morphs: BodyMorph[];
  readonly skin: Surface;
  /** The body without its arms. */
  readonly trunk: Surface;
  readonly footBottom: number;
  private readonly joints = new Map<string, T.Vector3>();

  constructor(mesh: T.SkinnedMesh) {
    const g = mesh.geometry, p = g.getAttribute('position'), n = g.getAttribute('normal');
    const joint = g.getAttribute('skinIndex'), weight = g.getAttribute('skinWeight');
    if (!p || !n || !joint || !weight) throw new Error('Generated clothing needs a skinned body.');
    this.count = p.count;
    this.bones = mesh.skeleton.bones.map((b) => b.name);
    const m = new V(), linear = new T.Matrix3().setFromMatrix4(mesh.bindMatrix);
    this.position = new Float32Array(p.count * 3);
    this.normal = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      m.fromBufferAttribute(p, i).applyMatrix4(mesh.bindMatrix).toArray(this.position, i * 3);
      m.fromBufferAttribute(n, i).applyMatrix3(linear).normalize().toArray(this.normal, i * 3);
    }
    this.index = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i);
    const width = this.bones.length;
    this.weights = new Float32Array(p.count * width);
    for (let i = 0; i < p.count; i++) for (let k = 0; k < 4; k++)
      this.weights[i * width + joint.getComponent(i, k)]! += weight.getComponent(i, k);
    this.bones.forEach((name, i) => {
      this.joints.set(name, new V().setFromMatrixPosition(mesh.skeleton.boneInverses[i]!.clone().invert()));
    });
    const targets = g.morphTargetsRelative ? g.morphAttributes.position ?? [] : [];
    this.morphs = Object.entries(mesh.morphTargetDictionary ?? {})
      .filter(([name, i]) => targets[i] && !/^(blink|AniGuardFrame)/.test(name))
      .sort((a, b) => a[1] - b[1])
      .map(([name, i]) => {
        const delta = new Float32Array(p.count * 3);
        for (let k = 0; k < p.count; k++) m.fromBufferAttribute(targets[i]!, k).applyMatrix3(linear).toArray(delta, k * 3);
        return { name, delta };
      });
    this.skin = new Surface(this.position, this.index);
    const upper = this.bones.map((b) => ARM.test(b) || HAND.test(b));
    const arm = (i: number) => this.share(i, upper);
    const trunk: number[] = [];
    for (let i = 0; i < this.index.length; i += 3) {
      const tri = [this.index[i]!, this.index[i + 1]!, this.index[i + 2]!];
      if (tri.some((v) => arm(v) < 0.5)) trunk.push(...tri);
    }
    this.trunk = new Surface(this.position, trunk);
    let low = Infinity;
    for (let i = 1; i < this.position.length; i += 3) low = Math.min(low, this.position[i]!);
    this.footBottom = low;
  }

  joint(name: string): T.Vector3 {
    const found = this.joints.get(name);
    if (!found) throw new Error(`Generated clothing needs the ${name} joint.`);
    return found.clone();
  }

  share(vertex: number, bones: readonly boolean[]): number {
    let sum = 0;
    bones.forEach((own, b) => { if (own) sum += this.weights[vertex * this.bones.length + b]!; });
    return sum;
  }

  dispose() {
    this.skin.dispose();
    this.trunk.dispose();
  }
}
