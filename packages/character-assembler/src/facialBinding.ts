import * as T from 'three';
import { neutralFace } from '@character-studio/shared-types';
import { portraitAnatomy } from './portraitAnatomy.js';
import { planFace } from './facePaint.js';

// Seeds are in metres relative to eye level. Resolve once on the rest surface,
// then follow the selected geometry using its attribute correspondence.
export function bindFace(
  mesh: T.SkinnedMesh,
  ids: number[],
  base: Float32Array,
  fade: Float32Array,
  eye: number,
) {
  const anchors: Record<string, number> = {};
  const position = mesh.geometry.getAttribute('position');
  function anchor(key: string, x: number, y: number, z: number) {
    let distance = Infinity;
    ids.forEach((v, i) => {
      const d = (base[3 * i]! - x) ** 2 + (base[3 * i + 1]! - eye - y) ** 2 + (base[3 * i + 2]! - z) ** 2;
      if (d < distance) {
        distance = d;
        anchors[key] = v;
      }
    });
  }
  anchor('crown', 0, 0.14, 0);
  anchor('chin', 0, -0.11, 0.08);
  anchor('underChin', 0, -0.09, 0.05);
  anchor('forehead', 0, 0.05, 0.094);
  anchor('hairline', 0, 0.08, 0.08);
  anchor('rear', 0, 0.04, -0.11);
  anchor('nape', 0, -0.04, -0.08);
  anchor('noseRoot', 0, 0.005, 0.09);
  anchor('bridge', 0, -0.02, 0.1);
  anchor('noseTip', 0, -0.035, 0.115);
  anchor('noseBase', 0, -0.045, 0.09);
  anchor('mouth', 0, -0.06, 0.092);
  anchor('upperLip', 0, -0.055, 0.092);
  anchor('lowerLip', 0, -0.066, 0.092);
  for (const sign of [-1, 1]) {
    const side = sign > 0 ? 'Left' : 'Right';
    const add = (name: string, x: number, y: number, z: number) => anchor(name + side, sign * x, y, z);
    add('eye', 0.034, 0, 0.091);
    add('inner', 0.014, -0.004, 0.09);
    add('outer', 0.056, 0.006, 0.076);
    add('upperLid', 0.034, 0.01, 0.088);
    add('lowerLid', 0.034, -0.01, 0.088);
    add('brow', 0.035, 0.024, 0.09);
    add('temple', 0.082, 0.025, 0.03);
    add('cheek', 0.061, -0.025, 0.068);
    add('jaw', 0.058, -0.065, 0.021);
    add('lipCorner', 0.019, -0.06, 0.083);
    add('nostril', 0.008, -0.041, 0.095);
    add('ear', 0.087, -0.02, 0);
    add('earTop', 0.086, 0.005, 0);
    add('lobe', 0.084, -0.047, 0);
  }
  const g = mesh.geometry;
  const targets = g.morphAttributes.position;
  if (!targets || !g.morphTargetsRelative) return anchors;
  const point = (key: string) => new T.Vector3().fromBufferAttribute(position, anchors[key]!);
  const mouth = point('mouth'),
    jaw = point('jawLeft').lerp(point('jawRight'), 0.5);
  const brow = point('browLeft'),
    corner = point('lipCornerLeft');
  const names = ['smile', 'frown', 'jawOpen', 'mouthClose', 'browUp', 'browDown', 'visemeO', 'visemeM'];
  const streams = names.map(() => new T.BufferAttribute(new Float32Array(position.count * 3), 3));
  ids.forEach((v, i) => {
    const p = new T.Vector3().fromBufferAttribute(position, v);
    const x = Math.abs(p.x),
      y = p.y - mouth.y;
    const weight = fade[i]! * T.MathUtils.smoothstep(p.z, 0.02, 0.065);
    const region = (dx: number, dy: number) => weight * Math.exp(-dx * dx - dy * dy);
    const lip = region(x / 0.029, y / 0.015),
      edge = region((x - corner.x) / 0.014, y / 0.017) * Math.min(1, x / 0.015);
    const arch = region((x - brow.x) / 0.03, (p.y - brow.y) / 0.011);
    const hinge = p
      .clone()
      .sub(jaw)
      .applyAxisAngle(new T.Vector3(1, 0, 0), 0.15)
      .add(jaw)
      .sub(p)
      .multiplyScalar(weight * (1 - T.MathUtils.smoothstep(y, -0.009, 0.011)));
    streams[0]!.setXYZ(v, p.x * 0.12 * edge, 0.005 * edge, 0);
    streams[1]!.setY(v, -0.004 * edge);
    streams[2]!.setXYZ(v, hinge.x, hinge.y, hinge.z);
    streams[3]!.setY(v, -hinge.y * lip);
    streams[4]!.setY(v, 0.005 * arch);
    streams[5]!.setY(v, -0.003 * arch);
    streams[6]!.setXYZ(v, -0.24 * p.x * lip, 0.45 * y * lip, 0.004 * lip);
    streams[7]!.setY(v, -0.35 * y * lip);
  });
  streams.forEach((stream, i) => {
    const key = names[i]!;
    if (mesh.morphTargetDictionary?.[key] !== undefined) return;
    stream.name = key;
    mesh.morphTargetDictionary![key] = targets.length;
    mesh.morphTargetInfluences!.push(0);
    targets.push(stream);
    for (const group of [g.morphAttributes.normal, g.morphAttributes.color]) {
      if (group?.length)
        group.push(
          new T.BufferAttribute(new Float32Array(position.count * group[0]!.itemSize), group[0]!.itemSize),
        );
    }
  });
  return anchors;
}

// All landmarks are in the same bind space as the unposed position attribute.
// Portrait features have a surface position, but no physical internal organs.
type Point = T.Vector3;
type Side = 'Left' | 'Right';
type Surface = (x: number, y: number, z: number) => Point;
type Eye = {
  center: Point;
  radii: Point;
  inner: Point;
  outer: Point;
  upper: Point[];
  lower: Point[];
  lash: Point[];
  brow: Point[];
};
export interface FaceAnatomy {
  surface: T.BufferGeometry;
  frame: T.Matrix4;
  eyes: Record<Side, Eye>;
  cheeks: Record<Side, Point>;
  nose: { bridge: Point; tip: Point; base: Point; nostrils: Point[] };
  mouth: { center: Point; corners: Point[]; upper: Point[]; lower: Point[] };
  oral: {
    kind: 'painted' | 'modeled';
    boundary: Point[];
    upperTeeth: Point[];
    lowerTeeth: Point[];
    tongue: Point[];
  };
  jaw: { pivots: Point[]; line: Point[]; chin: Point; neck: Point };
}
const curve = (point: (t: number) => Point) => Array.from({ length: 9 }, (_, i) => point(i / 8));
const midpoint = (a: Point, b: Point) => a.clone().lerp(b, 0.5);
const axis = (p: Point[]) => p.at(-1)!.clone().sub(p[0]!);
function frame(eyes: FaceAnatomy['eyes'], mouth: Point) {
  const origin = midpoint(eyes.Left.center, eyes.Right.center);
  const x = eyes.Left.center.clone().sub(eyes.Right.center).normalize();
  const z = x.clone().cross(origin.clone().sub(mouth)).normalize();
  return new T.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(origin);
}

// Invert the exact placement used by the painter, then interpolate across the
// neutral portrait triangle. UV seams are filtered by head vertex membership.
export function bindPortrait(
  g: T.BufferGeometry,
  vertices: number[],
  body: string,
  design = neutralFace(),
  calm = false,
): FaceAnatomy {
  const tall = body === 'body_female_anya';
  const legacy = tall || body === 'body_male_alex';
  const art = portraitAnatomy(legacy ? body + '_v2' : body, 'original', design, calm);
  if (!art.supported) throw new Error('No authored portrait for ' + body);
  const plan = planFace(design);
  const p = g.getAttribute('position'),
    uv = g.getAttribute('uv'),
    index = g.index!;
  const ids = new Set(vertices),
    triangles: T.Triangle[] = [],
    corners: number[][] = [];
  const pixel = (i: number) => new T.Vector3(1024 * uv.getX(i), (tall ? 2048 : 1024) * uv.getY(i), 0);
  for (let i = 0; i < index.count; i += 3) {
    const v = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (!v.every((j) => ids.has(j) && p.getZ(j) > 0.015)) continue;
    const tri = new T.Triangle(pixel(v[0]!), pixel(v[1]!), pixel(v[2]!));
    if (tri.getArea() > 1e-5) {
      triangles.push(tri);
      corners.push(v);
    }
  }
  function at([u, v]: readonly [number, number]) {
    const q = new T.Vector3(u, v, 0);
    const near = new T.Vector3(),
      weights = new T.Vector3(),
      out = new T.Vector3();
    let best = Infinity;
    for (let i = 0; i < triangles.length; i++) {
      const tri = triangles[i]!;
      tri.closestPointToPoint(q, near);
      const dist = q.distanceToSquared(near);
      if (dist >= best) continue;
      best = dist;
      tri.getBarycoord(near, weights);
      out.setScalar(0);
      corners[i]!.forEach((v, k) =>
        out.addScaledVector(new T.Vector3().fromBufferAttribute(p, v), weights.getComponent(k)),
      );
      if (best < 1e-8) break;
    }
    return out;
  }
  const eyes = {} as FaceAnatomy['eyes'],
    cheeks = {} as FaceAnatomy['cheeks'];
  for (const side of [-1, 1]) {
    const key = side > 0 ? 'Left' : 'Right';
    const portrait = art.eyes[side > 0 ? 1 : 0]!;
    const lids = portrait.lids.slice().reverse();
    const upper = lids.map((q) => at(q.upper)),
      lower = lids.map((q) => at(q.lower));
    const brow = portrait.brow.map(at).reverse(),
      center = at(portrait.iris);
    eyes[key] = {
      center,
      radii: new T.Vector3(axis(upper).length() / 2, upper[8]!.distanceTo(lower[8]!) / 2, 0),
      inner: upper[0]!,
      outer: upper[16]!,
      upper,
      lower,
      lash: upper,
      brow,
    };
    cheeks[key] = at([portrait.iris[0] + side * 56, portrait.iris[1] + 124]);
  }
  const lip = (h: number) =>
    art.seam.map(([x, y], i) => at([x, y + (h * (1 - ((i - 8) / 8) ** 2)) / plan.mouth.inverse[3]]));
  const upper = lip(-4),
    lower = lip(4),
    center = at(art.lipContact);
  const surface = nearest(g, vertices);
  const nose = (x: number, y: number) =>
    at([
      plan.nose.target[0] + x / plan.nose.inverse[0],
      plan.nose.target[1] + (y - 540) / plan.nose.inverse[3],
    ]);
  return {
    surface: g,
    frame: frame(eyes, center),
    eyes,
    cheeks,
    nose: {
      bridge: nose(0, 462),
      tip: nose(0, 532),
      base: nose(0, 561),
      nostrils: [nose(-16, 550), nose(16, 550)],
    },
    mouth: { upper, lower, center, corners: art.corners.map(at) },
    oral: {
      kind: 'painted',
      boundary: [...upper, ...lower.slice().reverse()],
      upperTeeth: lip(-2),
      lowerTeeth: lip(2),
      tongue: lip(3),
    },
    jaw: jawLine(surface, center, eyes),
  };
}
function nearest(g: T.BufferGeometry, vertices: number[]): Surface {
  const p = g.getAttribute('position');
  return (x, y, z) => {
    let min = Infinity,
      v = vertices[0]!;
    for (const i of vertices) {
      const d = (p.getX(i) - x) ** 2 + (p.getY(i) - y) ** 2 + (p.getZ(i) - z) ** 2;
      if (d < min) {
        min = d;
        v = i;
      }
    }
    return new T.Vector3().fromBufferAttribute(p, v);
  };
}
function jawLine(surface: Surface, m: Point, eyes: FaceAnatomy['eyes']) {
  const h = midpoint(eyes.Left.center, eyes.Right.center).y - m.y;
  const pivots = [-1, 1].map((sign) => surface(sign * h, m.y + 0.48 * h, m.z - 1.24 * h));
  const line = curve((t) => {
    const r = 2 * t - 1;
    return surface(r * h, m.y - h * (0.76 - 0.6 * r * r), m.z - h * (0.18 + 0.83 * r * r));
  });
  return { pivots, line, chin: line[4]!, neck: surface(0, m.y - h * 0.96, m.z - 1.05 * h) };
}

export function modeledAnatomy(
  skin: T.Mesh,
  g: T.BufferGeometry,
  vertices: number[],
  balls: { geometry: T.BufferGeometry; side: number }[],
  lash?: T.BufferGeometry,
  oral?: T.SkinnedMesh,
): FaceAnatomy | undefined {
  if (balls.length !== 2 || !vertices.length) return;
  const surface = nearest(g, vertices),
    eyes = {} as FaceAnatomy['eyes'],
    cheeks = {} as FaceAnatomy['cheeks'];
  const lashPoint =
    lash &&
    nearest(
      lash,
      Array.from({ length: lash.getAttribute('position').count }, (_, i) => i),
    );
  for (const ball of balls) {
    ball.geometry.computeBoundingBox();
    const bounds = ball.geometry.boundingBox!,
      center = bounds.getCenter(new T.Vector3()),
      radii = bounds.getSize(new T.Vector3()).multiplyScalar(0.5);
    const key = ball.side > 0 ? 'Left' : 'Right',
      r = radii.x;
    const delta = g.morphAttributes.position?.[skin.morphTargetDictionary?.['blink' + key] ?? -1];
    const edge = delta
      ? vertices.filter(
          (i) => Math.sign(g.getAttribute('position').getX(i)) === ball.side && delta.getY(i) < -0.001,
        )
      : [];
    const rim = edge.length ? nearest(g, edge) : surface;
    const lid = (h: number, find: Surface) =>
      curve((t) =>
        find(center.x + ball.side * r * (2 * t - 1), center.y + r * h * 4 * t * (1 - t), center.z + radii.z),
      );
    const upper = lid(0.55, rim),
      lower = lid(-0.36, surface);
    const brow = curve((t) =>
      surface(
        center.x + ball.side * r * (2.1 * t - 0.9),
        center.y + r * (1.35 + 0.24 * Math.sin(Math.PI * t)),
        center.z + radii.z * 0.7,
      ),
    );
    eyes[key] = {
      center,
      radii,
      upper,
      lower,
      inner: upper[0]!,
      outer: upper[8]!,
      lash: lashPoint ? upper.map((p) => lashPoint(p.x, p.y, p.z)) : upper,
      brow,
    };
    cheeks[key] = surface(center.x * 1.55, center.y - r * 1.45, center.z);
  }
  const o = midpoint(eyes.Left.center, eyes.Right.center),
    p = g.getAttribute('position');
  const part = g.morphAttributes.position?.[skin.morphTargetDictionary?.jawOpen ?? -1];
  const lip = (sign: number) => {
    const ids = part ? vertices.filter((i) => part.getY(i) * sign > 0.0005 && p.getY(i) < o.y - 0.035) : [];
    const pick = ids.length ? nearest(g, ids) : surface;
    return curve((t) => pick((2 * t - 1) * 0.024, o.y - 0.061 + sign * 0.003, o.z + 0.024));
  };
  const upper = lip(1),
    lower = lip(-1),
    center = midpoint(upper[4]!, lower[4]!);
  const nose = (x: number, y: number, z = 0.022) => surface(x, o.y + (center.y - o.y) * y, o.z + z);
  const teeth: FaceAnatomy['oral'] = {
    kind: 'modeled',
    boundary: [...upper, ...lower.slice().reverse()],
    upperTeeth: [],
    lowerTeeth: [],
    tongue: [],
  };
  if (oral) {
    const a = oral.geometry.getAttribute('position'),
      j = oral.geometry.getAttribute('skinIndex');
    const jaw = oral.skeleton?.bones.findIndex((b) => b.name === 'Jaw');
    const open = oral.geometry.morphAttributes.position?.[oral.morphTargetDictionary?.jawOpen ?? -1];
    for (let i = 0; i < a.count; i++) {
      const group =
        open && open.getZ(i) < -0.00001
          ? teeth.tongue
          : j && j.getX(i) === jaw
            ? teeth.lowerTeeth
            : teeth.upperTeeth;
      group.push(new T.Vector3().fromBufferAttribute(a, i));
    }
  }
  return {
    surface: g,
    frame: frame(eyes, center),
    eyes,
    cheeks,
    oral: teeth,
    nose: {
      bridge: nose(0, 0.26),
      tip: nose(0, 0.55, 0.05),
      base: nose(0, 0.69),
      nostrils: [nose(-0.009, 0.65), nose(0.009, 0.65)],
    },
    mouth: { center, upper, lower, corners: [midpoint(upper[0]!, lower[0]!), midpoint(upper[8]!, lower[8]!)] },
    jaw: jawLine(surface, center, eyes),
  };
}

/** Relative target streams stay aligned, even on skins with existing body shapes. */
export function addTarget(mesh: T.Mesh, g: T.BufferGeometry, name: string) {
  const targets = (g.morphAttributes.position ??= []);
  const dictionary = (mesh.morphTargetDictionary ??= {});
  const index = dictionary[name];
  if (index !== undefined) return targets[index]!;
  const count = g.getAttribute('position').count;
  const delta = new T.BufferAttribute(new Float32Array(count * 3), 3);
  delta.name = name;
  dictionary[name] = targets.length;
  targets.push(delta);
  (mesh.morphTargetInfluences ??= []).push(0);
  const colors = g.morphAttributes.color;
  if (colors?.length)
    colors.push(new T.BufferAttribute(new Float32Array(count * colors[0]!.itemSize), colors[0]!.itemSize));
  return delta;
}

/** Rotate authored shading normals by the change in local surface orientation.
 * Only triangles adjacent to changed positions contribute a nonzero delta. */
export function morphNormals(g: T.BufferGeometry, targets: Iterable<number>) {
  const p = g.getAttribute('position'),
    n = g.getAttribute('normal'),
    index = g.index;
  if (!p || !n || !g.morphTargetsRelative || !g.morphAttributes.position?.length) return;
  const normals = (g.morphAttributes.normal ??= []);
  while (normals.length < g.morphAttributes.position.length)
    normals.push(new T.BufferAttribute(new Float32Array(3 * p.count), 3));
  const a = new T.Vector3(),
    b = a.clone(),
    c = a.clone(),
    v = a.clone(),
    w = a.clone(),
    rotation = new T.Quaternion();
  const source = new Float32Array(3 * p.count),
    dest = source.slice();
  const tris = index?.count ?? p.count;
  const id = (i: number) => (index ? index.getX(i) : i);
  function sum(output: Float32Array, delta?: T.BufferAttribute | T.InterleavedBufferAttribute) {
    output.fill(0);
    for (let i = 0; i < tris; i += 3) {
      const x = id(i),
        y = id(i + 1),
        z = id(i + 2);
      a.fromBufferAttribute(p, x);
      b.fromBufferAttribute(p, y);
      c.fromBufferAttribute(p, z);
      if (delta) {
        a.add(v.fromBufferAttribute(delta, x));
        b.add(v.fromBufferAttribute(delta, y));
        c.add(v.fromBufferAttribute(delta, z));
      }
      b.sub(a).cross(c.sub(a));
      for (let k = i; k < i + 3; k++) {
        const j = id(k) * 3;
        output[j]! += b.x;
        output[j + 1]! += b.y;
        output[j + 2]! += b.z;
      }
    }
  }
  sum(source);
  for (const k of targets) {
    const out = normals[k]!;
    sum(dest, g.morphAttributes.position[k]);
    for (let i = 0; i < p.count; i++) {
      v.fromArray(source, i * 3);
      w.fromArray(dest, i * 3);
      if (v.equals(w) || !v.lengthSq() || !w.lengthSq()) {
        out.setXYZ(i, 0, 0, 0);
        continue;
      }
      rotation.setFromUnitVectors(v.normalize(), w.normalize());
      a.fromBufferAttribute(n, i);
      b.copy(a).applyQuaternion(rotation).sub(a);
      out.setXYZ(i, b.x, b.y, b.z);
    }
    out.needsUpdate = true;
  }
  g.dispose();
}
