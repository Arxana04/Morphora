import { BufferGeometry, Triangle, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

/** Material points on an indexed, unmasked bind surface. No geometry is retained. */
export function attachSurface(skin: BufferGeometry, garment: BufferGeometry) {
  if (!skin.index || skin === garment) throw Error('Expected independent garment and indexed skin');
  const options = { indirect: true, maxLeafTris: 8 };
  const tree = new MeshBVH(skin, options);
  const src = skin.getAttribute('position'), dst = garment.getAttribute('position');
  const ids = new Uint32Array(dst.count * 3);
  const weights = new Float32Array(ids.length);
  const point = new Vector3(), tri = new Triangle(), bary = new Vector3();
  for (let i = 0; i < dst.count; i++) {
    point.fromBufferAttribute(dst, i);
    const hit = tree.closestPointToPoint(point);
    if (!hit || !Number.isFinite(hit.distance)) throw Error('Missing attachment surface');
    const j = i * 3;
    for (let k = 0; k < 3; k++) ids[j+k] = skin.index.getX(hit.faceIndex * 3 + k);
    tri.a.fromBufferAttribute(src, ids[j]!);
    tri.b.fromBufferAttribute(src, ids[j+1]!);
    tri.c.fromBufferAttribute(src, ids[j+2]!);
    if (!tri.getBarycoord(hit.point, bary)) {
      // A collapsed triangle can still have a valid closest endpoint.
      const a = tri.a.distanceToSquared(point), b = tri.b.distanceToSquared(point);
      const c = tri.c.distanceToSquared(point);
      bary.setScalar(0).setComponent(a <= b && a <= c ? 0 : b <= c ? 1 : 2, 1);
    }
    bary.max(point.setScalar(0));
    bary.divideScalar(bary.x + bary.y + bary.z).toArray(weights, j);
  }
  return { ids, weights };
}

export type Attachment = ReturnType<typeof attachSurface>;

export function surfaceDelta(link: Attachment, i: number, rest: Float32Array, live: Float32Array, out: Vector3) {
  out.setScalar(0);
  for (let k = 3*i; k < 3*i+3; k++) {
    const j = link.ids[k]! * 3, w = link.weights[k]!;
    out.x += w * (live[j]! - rest[j]!);
    out.y += w * (live[j+1]! - rest[j+1]!);
    out.z += w * (live[j+2]! - rest[j+2]!);
  }
  return out;
}
