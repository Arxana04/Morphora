import { Triangle, Vector3 as V } from 'three';
import { Surface } from './geometry.js';
import { mapBody } from './anatomy.js';
import { fingerprint, revision, type BodyState, type Point } from './state.js';

export interface GarmentRest {
  id: string;
  assetRevision: string;
  bodyShape: string;
  /** Independent garment vertices, in the body's canonical, floor-aligned metres. */
  positions: Float32Array;
  regions: string[];
  maxDistanceM: number;
}

function frame(t: Triangle) {
  const n = t.getNormal(new V());
  const u = t.b.clone().sub(t.a).normalize();
  return [u, n.clone().cross(u), n] as const;
}

function anchor(t: Triangle, b: Point) {
  return t.a.clone().multiplyScalar(b[0]).addScaledVector(t.b, b[1]).addScaledVector(t.c, b[2]);
}

function allowedFaces(surface: Surface, regions: Set<string>) {
  const { weights } = mapBody(surface);
  const defects = new Set(
    [...surface.continuity.issues, ...surface.intersections].flatMap((d) =>
      d.other == null ? [d.triangle] : [d.triangle, d.other],
    ),
  );
  return (triangle: number) =>
    !defects.has(triangle) &&
    surface.ids(triangle).every((i) => {
      const region = weights[i]!.primary;
      return region !== 'unknown' && regions.has(region);
    });
}

/** Phase 2 preview. Store the offset in the triangle's material frame, so the
 * gap follows local rotation without scaling with the stretched edge. */
export function bindGarment(body: BodyState, garment: GarmentRest) {
  const base = revision(body);
  if (body.pose !== 'rest' || base.shape !== garment.bodyShape)
    throw Error('Expected matching rest body');
  const { positions, regions, maxDistanceM, id, assetRevision } = garment;
  if (
    !id ||
    !assetRevision ||
    !regions.length ||
    !positions.length ||
    positions.length % 3 ||
    !positions.every(Number.isFinite) ||
    !Number.isFinite(maxDistanceM) ||
    maxDistanceM <= 0
  )
    throw Error('Invalid garment reference');
  const original = positions.slice();
  const source = fingerprint(id, assetRevision, original, regions, maxDistanceM, base.shape);
  const bodyId = body.descriptor.bodyId,
    bodyRevision = body.descriptor.bodyRevision;
  const permitted = new Set(regions);
  const engine = new Surface(body, true);
  const links: { vertex: number; triangle: number; barycentric: Point; gap: Point; normal: V }[] = [];
  const unmatched: number[] = [];
  try {
    const allowed = allowedFaces(engine, permitted);
    for (let i = 0; i < original.length; i += 3) {
      const p = new V().fromArray(original, i);
      // A rejected nearest face stays unresolved. Searching through it can
      // bind an armpit to the torso on the opposite side of the gap.
      const hit = engine.closestSurfacePoint(p.toArray());
      if (
        !hit.barycentric ||
        hit.distance > maxDistanceM ||
        !allowed(hit.triangle) ||
        engine.occupancy(p.toArray()) === 'inside'
      ) {
        unmatched.push(i / 3);
        continue;
      }
      const [u, v, normal] = frame(engine.face(hit.triangle));
      const offset = p.sub(new V(...hit.point));
      links.push({
        vertex: i / 3,
        triangle: hit.triangle,
        barycentric: hit.barycentric,
        gap: [offset.dot(u), offset.dot(v), offset.dot(normal)],
        normal,
      });
    }
  } finally {
    engine.dispose();
  }

  return {
    source,
    reference: base.shape,
    bound: links.length,
    preview(target: BodyState, expectedShape: string) {
      const next = revision(target);
      if (
        next.pose !== 'rest' ||
        next.shape !== expectedShape ||
        next.topology !== base.topology ||
        next.asset !== base.asset ||
        target.descriptor.bodyId !== bodyId ||
        target.descriptor.bodyRevision !== bodyRevision
      )
        throw Error('Stale or incompatible fit target');
      const output = original.slice(),
        unresolved = unmatched.slice();
      const current = new Surface(target, true);
      try {
        const allowed = allowedFaces(current, permitted);
        for (const { vertex, triangle, barycentric, gap, normal } of links) {
          const face = current.face(triangle);
          const [u, v, n] = frame(face);
          if (!allowed(triangle) || normal.dot(n) <= 0) {
            unresolved.push(vertex);
            continue;
          }
          anchor(face, barycentric)
            .addScaledVector(u, gap[0])
            .addScaledVector(v, gap[1])
            .addScaledVector(n, gap[2])
            .toArray(output, vertex * 3);
        }
        if (!output.every(Number.isFinite)) throw Error('Non-finite garment preview');
        return {
          id,
          assetRevision,
          source,
          bodyShape: next.shape,
          positions: output,
          unresolved,
          reliableSign: current.reliable,
          review: 'local preview' as const,
        };
      } finally {
        current.dispose();
      }
    },
  };
}
