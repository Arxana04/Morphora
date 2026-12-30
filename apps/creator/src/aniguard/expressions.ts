import { Box3, Ray, Triangle, Vector3 } from 'three';
import { faceChannels, type FacePose, type FaceChannel } from '@character-studio/shared-types';

/** Metres in head space, after skinning. A painted feature has no separate contact mesh. */
export interface FacialFrame {
  action: string;
  time: number;
  actions: FacePose;
  skin: Vector3[];
  jaw: Vector3;
  contacts?: {
    upperLip: Vector3[];
    lowerLip: Vector3[];
    teeth: Vector3[];
    tongue: Vector3[];
    eyes: {
      center: Vector3;
      radii: Vector3;
      upper: Vector3[];
      lower: Vector3[];
      lashes: Vector3[];
      brow: Vector3[];
      forehead: Vector3[];
    }[];
  };
}
type Surface = { neutral: Triangle; face: Triangle; bounds: Box3; ids: number[]; index: number };
const normal = new Vector3(),
  other = new Vector3();
const edge = new Vector3(),
  hit = new Vector3(),
  ray = new Ray();
function crosses(a: Triangle, b: Triangle) {
  for (const [p, q] of [
    [a.a, a.b],
    [a.b, a.c],
    [a.c, a.a],
  ] as const) {
    edge.subVectors(q, p);
    const length = edge.length();
    if (length < 1e-8) continue;
    ray.set(p, edge.normalize());
    if (
      ray.intersectTriangle(b.a, b.b, b.c, false, hit) &&
      hit.distanceTo(p) > 1e-7 &&
      hit.distanceTo(p) < length - 1e-7
    )
      return true;
  }
  return false;
}

/** Sweep on x, then test non-adjacent, overlapping boxes with both sets of edges. */
function intersection(triangles: Surface[]) {
  triangles.sort((a, b) => a.bounds.min.x - b.bounds.min.x);
  for (let i = 0; i < triangles.length; i++) {
    const a = triangles[i]!;
    for (let j = i + 1; j < triangles.length; j++) {
      const b = triangles[j]!;
      if (b.bounds.min.x > a.bounds.max.x) break;
      if (!a.bounds.intersectsBox(b.bounds) || a.ids.some((v) => b.ids.includes(v))) continue;
      // UV seams have different vertex indices but share an anatomical point.
      const seam = [a.neutral.a, a.neutral.b, a.neutral.c].some((v) =>
        [b.neutral.a, b.neutral.b, b.neutral.c].some((w) => v.distanceToSquared(w) < 1e-14),
      );
      if (seam) continue;
      // The source chin/neck shells already cross on both V2 bodies. Keep
      // those in the identity audit and detect any new pair during motion.
      if (
        (crosses(a.face, b.face) || crosses(b.face, a.face)) &&
        !crosses(a.neutral, b.neutral) &&
        !crosses(b.neutral, a.neutral)
      )
        return [a.index, b.index];
    }
  }
}

/** Report the original action and region. Never change the pose being reviewed. */
export function checkExpression(
  rest: FacialFrame,
  frame: FacialFrame,
  indices: number[],
  previous?: FacialFrame,
) {
  const issues: string[] = [];
  const fail = (region: string, cause: string) =>
    issues.push(`${frame.action} at ${frame.time}s · ${region} · ${cause}`);
  const a = frame.actions;
  for (const [name, value] of Object.entries(a)) {
    const range = faceChannels[name as FaceChannel]?.range;
    if (!range || !Number.isFinite(value) || value < range[0] || value > range[1])
      fail(name, 'invalid action weight');
  }
  if ((a.lipPress ?? 0) + (a.jawOpen ?? 0) > 1.00001) fail('jaw', 'press conflicts with opening');
  if ((a.tongue ?? 0) > 2 * (a.mouthOpen ?? 0)) fail('tongue', 'outside aperture');
  if (
    frame.skin.length !== rest.skin.length ||
    !frame.skin.length ||
    !frame.skin.every((v) => Number.isFinite(v.lengthSq()))
  ) {
    fail('skin', 'invalid vertex correspondence');
    return issues;
  }
  if (!(frame.jaw.distanceTo(rest.jaw) < 0.015)) fail('jaw', 'pivot dislocated');
  const triangles: Surface[] = [];
  for (let t = 0; t < indices.length; t += 3) {
    const ids = indices.slice(t, t + 3);
    const tri = (v: Vector3[]) => new Triangle(v[ids[0]!]!, v[ids[1]!]!, v[ids[2]!]!);
    const neutral = tri(rest.skin),
      face = tri(frame.skin);
    if (neutral.getArea() < 1e-11) continue;
    if (face.getNormal(normal).dot(neutral.getNormal(other)) <= 0) fail('skin', 'inverted triangle ' + t / 3);
    for (let k = 0; k < 3; k++) {
      const i = ids[k]!,
        j = ids[(k + 1) % 3]!;
      const ratio = frame.skin[i]!.distanceTo(frame.skin[j]!) / rest.skin[i]!.distanceTo(rest.skin[j]!);
      if (!(ratio >= 0.6 && ratio <= 1.5)) fail('skin', 'edge strain at ' + i + '–' + j);
    }
    triangles.push({
      neutral,
      face,
      bounds: new Box3().setFromPoints([face.a, face.b, face.c]),
      ids,
      index: t / 3,
    });
  }
  const pair = intersection(triangles);
  if (pair) fail('skin', 'intersecting triangles ' + pair.join(' and '));
  if (frame.action === 'neutral' && frame.skin.some((p, i) => !p.equals(rest.skin[i]!)))
    fail('skin', 'neutral drift');
  if (previous) {
    const dt = frame.time - previous.time;
    if (!(dt > 0) || frame.skin.some((v, i) => v.distanceTo(previous.skin[i]!) > dt * 0.45 + 0.0001))
      fail('skin', 'discontinuous movement');
  }
  const c = frame.contacts;
  if (c) {
    const { upperLip, lowerLip, teeth, tongue } = c;
    if (!upperLip.length || upperLip.length !== lowerLip.length) fail('lips', 'missing correspondence');
    else {
      upperLip.forEach((v, i) => {
        const gap = v.y - lowerLip[i]!.y;
        if (gap < -0.0001) fail('lips', 'inversion at ' + i);
        if ((a.lipPress ?? 0) === 1 && gap > 0.0001) fail('lips', 'seal lost at ' + i);
      });
      const front = Math.max(...upperLip.concat(lowerLip).map((p) => p.z));
      if (teeth.some((p) => p.z > front)) fail('teeth', 'clipping through lips');
      if (tongue.some((p) => p.z > front)) fail('tongue', 'protrusion');
    }
    c.eyes.forEach(({ center, radii, upper, lower, lashes, brow, forehead }, i) => {
      const side = i === 0 ? 'Left' : 'Right';
      if (!upper.length || upper.length !== lower.length || !brow.length)
        fail(side + ' eye', 'missing contours');
      for (const v of [...upper, ...lower])
        if (v.clone().sub(center).divide(radii).length() < 0.98) fail(side + ' eyelid', 'penetration');
      if (a[`eyeClose${side}`] === 1 && upper.some((v, k) => !lower[k] || v.distanceTo(lower[k]!) > 0.0001))
        fail(side + ' eyelid', 'incomplete closure');
      if (!lashes.length || lashes.some((p) => !upper.some((q) => q.distanceTo(p) < 0.001)))
        fail(side + ' lashes', 'detachment');
      if (brow.some((p) => !forehead.some((q) => q.distanceTo(p) < 0.001))) fail(side + ' brow', 'detachment');
    });
  }
  return issues;
}
