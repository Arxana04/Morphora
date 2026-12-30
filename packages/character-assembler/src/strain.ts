import {
  type InterleavedBufferAttribute,
  BufferAttribute,
  Matrix3,
  Matrix4,
  Vector3,
  type SkinnedMesh,
} from 'three';

const sources = new WeakMap<BufferAttribute, BufferAttribute | InterleavedBufferAttribute>();
export const neutralPosition = (position: BufferAttribute) => sources.get(position);

// Project the deformed triangle network in mesh space, then pull corrections
// back through each vertex's blended skin transform. No joint translation,
// bind matrix edits or integration from the previous frame.
function bind(mesh: SkinnedMesh) {
  const geo = mesh.geometry,
    { position, skinIndex, skinWeight } = geo.attributes;
  if (
    !position ||
    !skinIndex ||
    !skinWeight ||
    !geo.index ||
    (geo.morphAttributes.position && !geo.morphTargetsRelative)
  )
    return;
  const moving = mesh.skeleton.bones.map((b) =>
    /Arm|Shoulder|Hand|Thumb|Index|Middle|Ring|Little|Chest|Neck|Head|Jaw|UpperLeg|Hips/.test(b.name),
  );
  const indices = geo.index;
  const selected = new Set<number>();
  for (let i = 0; i < position.count; i++) {
    for (let j = 0; j < 4; j++)
      if (skinWeight.getComponent(i, j) > 0 && moving[skinIndex.getComponent(i, j)]) selected.add(i);
  }
  if (!selected.size) return;
  const rest = new Map<string, Vector3>(),
    welded = new Map<string, Vector3>();
  const p = new Vector3(),
    q = new Vector3();
  const points = new Map<number, { i: number; base: Vector3; live: Vector3; start: Vector3; free: boolean }>();
  const point = (i: number) => {
    const found = points.get(i);
    if (found) return found;
    p.fromBufferAttribute(position, i);
    const key = p.toArray().join(',');
    if (!rest.has(key)) {
      rest.set(key, p.clone());
      welded.set(key, new Vector3());
    }
    const node = {
      i,
      base: rest.get(key)!,
      live: welded.get(key)!,
      start: new Vector3(),
      free: selected.has(i),
    };
    points.set(i, node);
    return node;
  };
  const edges: { a: ReturnType<typeof point>; b: ReturnType<typeof point>; length: number }[] = [];
  for (let k = 0; k < indices.count; k++) {
    const i = indices.getX(k),
      j = indices.getX(k % 3 === 2 ? k - 2 : k + 1);
    if (!selected.has(i) && !selected.has(j)) continue;
    const a = point(i),
      b = point(j);
    if (a.base !== b.base) edges.push({ a, b, length: 0 });
  }
  const triangles: {
    a: ReturnType<typeof point>;
    b: ReturnType<typeof point>;
    c: ReturnType<typeof point>;
    area: number;
  }[] = [];
  for (let k = 0; k < indices.count; k += 3) {
    const i = indices.getX(k),
      j = indices.getX(k + 1),
      l = indices.getX(k + 2);
    if (selected.has(i) || selected.has(j) || selected.has(l))
      triangles.push({ a: point(i), b: point(j), c: point(l), area: 0 });
  }
  const nodes = [...points.values()];
  const local = new BufferAttribute(new Float32Array(position.count * 3), 3);
  sources.set(local, position);
  const matrices = mesh.skeleton.bones.map(() => new Matrix4());
  const m = new Matrix3(),
    delta = new Vector3();
  const shapes = geo.morphAttributes.position ?? [];
  const temporary = new Set(
    Object.entries(mesh.morphTargetDictionary ?? {})
      .filter(([k]) => /^(elbow|raise|armhole|sleeveFold|cheek|mouth|noseSneer)/.test(k))
      .map(([, i]) => i),
  );
  // Resume projection only in rings touched by a constraint in the previous pass.
  const neighbors = new Map<Vector3, number[]>();
  edges.forEach(({ a, b }, i) => {
    for (const v of [a.live, b.live]) {
      if (!neighbors.has(v)) neighbors.set(v, []);
      neighbors.get(v)!.push(i);
    }
  });
  const adjacent = edges.map(({ a, b }) => [
    ...new Set([...neighbors.get(a.live)!, ...neighbors.get(b.live)!]),
  ]);
  // Distance constraints alone cannot protect skinny triangles at a lip or wrist.
  const n = new Vector3(),
    ga = new Vector3(),
    gb = new Vector3(),
    gc = new Vector3();
  const area = (a: Vector3, b: Vector3, c: Vector3) =>
    n.crossVectors(p.subVectors(b, a), q.subVectors(c, a)).length();
  const marked = new Uint8Array(edges.length);
  const work: number[] = [];
  return {
    source: position,
    index: indices,
    restore() {
      if (geo.attributes.position === local) geo.setAttribute('position', position);
    },
    update() {
      const weights = mesh.morphTargetInfluences ?? [];
      const active = shapes
        .map((s, i) => ({ s, w: temporary.has(i) ? 0 : (weights[i] ?? 0) }))
        .filter(({ w }) => w !== 0);
      for (const { i, base, start, live } of nodes) {
        base.fromBufferAttribute(position, i);
        for (const { s, w } of active) base.addScaledVector(q.fromBufferAttribute(s, i), w);
        mesh.getVertexPosition(i, start);
        live.copy(start);
      }
      for (const e of edges) e.length = e.a.base.distanceTo(e.b.base);
      for (const tri of triangles) tri.area = area(tri.a.base, tri.b.base, tri.c.base);
      work.length = 0;
      marked.fill(0);
      const affected = triangles.filter((tri) => {
        const ratio = area(tri.a.live, tri.b.live, tri.c.live) / tri.area;
        return ratio < 0.92 || ratio > 1.12;
      });
      for (let round = 0; round < 90; round++) {
        let changed = false;
        const count = round ? work.length : edges.length;
        for (let k = 0; k < count; k++) {
          const idx = round ? work[k]! : k;
          const { a, b, length } = edges[idx]!;
          const d = delta.subVectors(b.live, a.live).length();
          if (d < 1e-8 || length < 1e-6) continue;
          const error = d - Math.min(length * 1.1, Math.max(length * 0.9, d));
          if (Math.abs(error) < 1e-7) continue;
          changed = true;
          for (const n of adjacent[idx]!)
            if (!marked[n]) {
              marked[n] = 1;
              work.push(n);
            }
          delta.multiplyScalar(((1.45 * error) / d) * (a.free && b.free ? 0.5 : 1));
          if (a.free) a.live.add(delta);
          if (b.free) b.live.sub(delta);
        }
        if (round % 3 === 2 || !changed) {
          for (const { a, b, c, area: rest } of round % 30 === 29 || !changed ? triangles : affected) {
            if (rest < 1e-13) continue;
            const live = area(a.live, b.live, c.live);
            const error = live - Math.max(0.85 * rest, Math.min(1.16 * rest, live));
            if (Math.abs(error) < 1e-13 || live < 1e-13) continue;
            n.multiplyScalar(1 / live);
            ga.subVectors(b.live, c.live).cross(n);
            gb.subVectors(c.live, a.live).cross(n);
            gc.subVectors(a.live, b.live).cross(n);
            const sum =
              (a.free ? ga.lengthSq() : 0) + (b.free ? gb.lengthSq() : 0) + (c.free ? gc.lengthSq() : 0);
            if (sum < 1e-12) continue;
            if (a.free) a.live.addScaledVector(ga, -error / sum);
            if (b.free) b.live.addScaledVector(gb, -error / sum);
            if (c.free) c.live.addScaledVector(gc, -error / sum);
            changed = true;
            for (const v of [a, b, c])
              for (const j of neighbors.get(v.live) ?? [])
                if (!marked[j]) {
                  marked[j] = 1;
                  work.push(j);
                }
          }
        }
        if (!changed) break;
      }
      matrices.forEach((mat, i) =>
        mat
          .multiplyMatrices(mesh.bindMatrixInverse, mesh.skeleton.bones[i]!.matrixWorld)
          .multiply(mesh.skeleton.boneInverses[i]!)
          .multiply(mesh.bindMatrix),
      );
      local.copyArray(position.array);
      for (const { i, live, start, free } of nodes) {
        if (!free || delta.subVectors(live, start).lengthSq() < 1e-20) continue;
        m.elements.fill(0);
        for (let j = 0; j < 4; j++) {
          const w = skinWeight.getComponent(i, j);
          if (!w) continue;
          const e = matrices[skinIndex.getComponent(i, j)]!.elements;
          for (let x = 0; x < 9; x++) m.elements[x]! += w * e[x + Math.floor(x / 3)]!;
        }
        if (Math.abs(m.determinant()) < 1e-5) continue;
        p.fromBufferAttribute(position, i).add(delta.applyMatrix3(m.invert()));
        local.setXYZ(i, p.x, p.y, p.z);
      }
      local.needsUpdate = true;
      geo.setAttribute('position', local);
    },
  };
}

const bindings = new WeakMap<SkinnedMesh, ReturnType<typeof bind>>();
export function projectSkin(mesh: SkinnedMesh) {
  let binding = bindings.get(mesh);
  if (
    !binding ||
    binding.source !== mesh.geometry.attributes.position ||
    binding.index !== mesh.geometry.index
  ) {
    binding = bind(mesh);
    bindings.set(mesh, binding);
  }
  binding?.update();
  return binding?.restore;
}
