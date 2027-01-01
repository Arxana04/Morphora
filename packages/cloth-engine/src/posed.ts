import {
  Ray,
  DoubleSide,
  Triangle,
  Matrix3,
  Matrix4,
  Mesh,
  Object3D,
  SkinnedMesh,
  Vector3 as V,
} from 'three';
import { MeshBVH } from 'three-mesh-bvh';

export interface Clearance {
  slot: string;
  samples: number;
  corrected: number;
  beforeMm: number;
  residualMm: number;
  penetrations: number;
  singular: number;
}

// Correspondences are chosen once in the common bind space, never by
// proximity to an unrelated limb as it swings past the garment.
function layer(body: SkinnedMesh, mesh: SkinnedMesh, slot: string, accessory = false) {
  const original = mesh.geometry;
  const clone = original.clone();
  const pos = clone.getAttribute('position');
  const rest = original.getAttribute('position');
  const surface = body.geometry.clone();
  surface.clearGroups();
  // BVH construction can reorder indices. Never build on the source.
  // A strap on one thigh may cross the centreline in bind space. Restrict
  // the sewing surface to its actual support joints before finding anchors.
  if (accessory && surface.index) {
    const allowed = new Set<string>();
    const ids = original.getAttribute('skinIndex'),
      weights = original.getAttribute('skinWeight');
    for (let i = 0; i < ids.count; i++)
      for (let k = 0; k < 4; k++) {
        if (weights.getComponent(i, k) > 0.25) allowed.add(mesh.skeleton.bones[ids.getComponent(i, k)]!.name);
      }
    const idx = surface.index,
      kept: number[] = [];
    const parentIds = surface.getAttribute('skinIndex'),
      parentWeights = surface.getAttribute('skinWeight');
    for (let j = 0; j < idx.count; j += 3) {
      let support = 0;
      for (let c = 0; c < 3; c++)
        for (let k = 0; k < 4; k++) {
          const v = idx.getX(j + c);
          if (allowed.has(body.skeleton.bones[parentIds.getComponent(v, k)]!.name))
            support += parentWeights.getComponent(v, k);
        }
      if (support > 1.2) kept.push(idx.getX(j), idx.getX(j + 1), idx.getX(j + 2));
    }
    if (kept.length) surface.setIndex(kept);
  }
  const tree = new MeshBVH(surface);
  const toBody = body.bindMatrix.clone().invert().multiply(mesh.bindMatrix);
  const index = surface.index!;
  const skin = surface.getAttribute('position');
  const normals = surface.getAttribute('normal');
  const point = new V(),
    a = new V(),
    b = new V(),
    c = new V(),
    axis = new V(),
    edge = new V();
  const links: { i: number; x: number; y: number; z: number; sign: number }[] = [];
  const mapped = body.skeleton.bones.map((b) =>
    mesh.skeleton.bones.findIndex((t) => t === b || t.name === b.name),
  );
  const influences = surface.getAttribute('skinWeight'),
    joints = surface.getAttribute('skinIndex');
  const bary = new V();
  const garmentIds = clone.getAttribute('skinIndex'),
    garmentWeights = clone.getAttribute('skinWeight');
  const cache = new Map<number, V>();
  const vertex = (i: number) => {
    if (!cache.has(i)) cache.set(i, new V());
    return i;
  };
  for (let i = 0; i < rest.count; i++) {
    point.fromBufferAttribute(rest, i).applyMatrix4(toBody);
    const hit = tree.closestPointToPoint(point, undefined, 0, 0.065);
    if (!hit) continue;
    const j = hit.faceIndex * 3,
      x = index.getX(j),
      y = index.getX(j + 1),
      z = index.getX(j + 2);
    a.fromBufferAttribute(skin, x);
    b.fromBufferAttribute(skin, y);
    c.fromBufferAttribute(skin, z);
    axis.crossVectors(b.sub(a), c.sub(a)).normalize();
    if (!axis.lengthSq()) continue;
    const sign = axis.dot(edge.fromBufferAttribute(normals, x)) < 0 ? -1 : 1;
    const gap = point.sub(hit.point).dot(axis) * sign;
    // Reject opposite walls, open-edge projections and remote accessories.
    if (!accessory && (gap < -0.009 || hit.distance * hit.distance - gap * gap > 0.0004)) continue;
    // Limit weight transfer to surfaces that already share a joint.
    // At armpits the nearest skin may be the torso rather than the arm.
    b.fromBufferAttribute(skin, y);
    c.fromBufferAttribute(skin, z);
    if (!Triangle.getBarycoord(hit.point, a, b, c, bary)) continue;
    const transfer = new Map<number, number>();
    for (const [corner, id] of [x, y, z].entries())
      for (let k = 0; k < 4; k++) {
        const weight = influences.getComponent(id, k) * bary.getComponent(corner);
        if (weight <= 0) continue;
        const joint = mapped[joints.getComponent(id, k)]!;
        if (joint >= 0) transfer.set(joint, (transfer.get(joint) ?? 0) + weight);
      }
    let overlap = 0;
    for (let k = 0; k < 4; k++)
      overlap += Math.min(
        garmentWeights.getComponent(i, k),
        transfer.get(garmentIds.getComponent(i, k)) ?? 0,
      );
    const mix = Math.min(0.9, Math.max(0, (overlap - 0.35) * 3));
    if (mix > 0) {
      for (const [j, w] of transfer) transfer.set(j, w * mix);
      for (let k = 0; k < 4; k++) {
        const j = garmentIds.getComponent(i, k);
        transfer.set(j, (transfer.get(j) ?? 0) + garmentWeights.getComponent(i, k) * (1 - mix));
      }
      const ranked = [...transfer].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const sum = ranked.reduce((v, p) => v + p[1], 0);
      if (sum > 0.98)
        for (let k = 0; k < 4; k++) {
          garmentIds.setComponent(i, k, ranked[k]?.[0] ?? 0);
          garmentWeights.setComponent(i, k, (ranked[k]?.[1] ?? 0) / sum);
        }
    }
    links.push({ i, x: vertex(x), y: vertex(y), z: vertex(z), sign });
  }
  // Refit only the relevant body patch when tangential motion breaks the
  // original attachment. Track the winding against the authored normals.
  const signs = new Int8Array(index.count / 3);
  for (let j = 0; j < index.count; j += 3) {
    const x = index.getX(j),
      y = index.getX(j + 1),
      z = index.getX(j + 2);
    a.fromBufferAttribute(skin, x);
    b.fromBufferAttribute(skin, y);
    c.fromBufferAttribute(skin, z);
    signs[j / 3] =
      axis.crossVectors(b.sub(a), c.sub(a)).dot(edge.fromBufferAttribute(normals, x)) < 0 ? -1 : 1;
  }
  // Use the local body scale for the travel bound. A thigh can pass
  // completely through the lower edge of a jacket during hip flexion.
  const leg = body.skeleton.bones.find((b) => b.name === 'LeftLowerLeg');
  const travel = leg ? leg.position.length() * 0.22 : 0.055;
  const probe = { point: new V(), distance: 0, faceIndex: 0 };
  const tri = new Triangle();
  function refit() {
    for (let i = 0; i < skin.count; i++) {
      const v = cache.get(i) ?? body.getVertexPosition(i, a).applyMatrix4(body.matrixWorld);
      skin.setXYZ(i, v.x, v.y, v.z);
    }
    tree.refit();
  }
  function contact(q: V) {
    const hit = tree.closestPointToPoint(q, probe, 0, 0.06);
    if (!hit) return Infinity;
    const j = hit.faceIndex * 3;
    tri.a.fromBufferAttribute(skin, index.getX(j));
    tri.b.fromBufferAttribute(skin, index.getX(j + 1));
    tri.c.fromBufferAttribute(skin, index.getX(j + 2));
    tri.getNormal(axis).multiplyScalar(signs[hit.faceIndex]!);
    return edge.subVectors(q, hit.point).dot(axis);
  }
  const bones = mesh.skeleton.bones.map(() => new Matrix4());
  const ids = clone.getAttribute('skinIndex'),
    weights = clone.getAttribute('skinWeight');
  const linear = new Matrix3(),
    blend = new Matrix4(),
    delta = new V();
  const displacement = new Float32Array(rest.count * 3);
  const active = new Set<number>();
  function reset() {
    for (const i of active) pos.setXYZ(i, rest.getX(i), rest.getY(i), rest.getZ(i));
    if (active.size) pos.needsUpdate = true;
    active.clear();
  }
  function run(apply: boolean): Clearance {
    const stats: Clearance = {
      slot,
      samples: 0,
      corrected: 0,
      beforeMm: 0,
      residualMm: 0,
      penetrations: 0,
      singular: 0,
    };
    if (apply) reset();
    if (!mesh.visible || !body.visible) return stats;
    for (const [i, v] of cache) body.getVertexPosition(i, v).applyMatrix4(body.matrixWorld);
    let rebuilt = false;
    const world = new Matrix4().multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse);
    bones.forEach((m, i) =>
      m
        .multiplyMatrices(world, mesh.skeleton.bones[i]!.matrixWorld)
        .multiply(mesh.skeleton.boneInverses[i]!)
        .multiply(mesh.bindMatrix),
    );
    for (const { i, x, y, z, sign } of links) {
      const start = cache.get(x)!;
      axis
        .crossVectors(b.subVectors(cache.get(y)!, start), c.subVectors(cache.get(z)!, start))
        .normalize()
        .multiplyScalar(sign);
      if (!axis.lengthSq()) {
        stats.singular++;
        continue;
      }
      // Use Three's morph evaluation before applying the blended skin matrix. Since r188 Mesh's getVertexPosition
      // calls back into SkinnedMesh and applies the bones too, so ask Mesh for the attribute itself.
      Mesh.prototype.getVertexAttribute.call(mesh, 'position', i, point);
      const values = blend.elements;
      values.fill(0);
      for (let k = 0; k < 4; k++) {
        const w = weights.getComponent(i, k);
        if (!w) continue;
        const elements = bones[ids.getComponent(i, k)]!.elements;
        for (let j = 0; j < 16; j++) values[j] = values[j]! + elements[j]! * w;
      }
      point.applyMatrix4(blend);
      let gap = edge.subVectors(point, start).dot(axis);
      // Patches and straps stay on the face they were sewn to. Switching
      // to a neighbour would let them fall into a fold or jump across a seam.
      if (!accessory && (gap < 0.004 || edge.lengthSq() > 0.0025)) {
        if (!rebuilt) {
          refit();
          rebuilt = true;
        }
        gap = contact(point);
        if (gap === Infinity) continue;
      }
      if (!Number.isFinite(gap)) {
        stats.singular++;
        continue;
      }

      stats.samples++;
      if (-gap * 1000 > stats.beforeMm)
        Object.assign(stats, { worst: [i, rest.getX(i), rest.getY(i), rest.getZ(i)] });
      stats.beforeMm = Math.max(stats.beforeMm, -gap * 1000);
      let residual = gap;
      if (apply && gap < (accessory ? 0.001 : 0.003)) {
        linear.setFromMatrix4(blend);
        if (Math.abs(linear.determinant()) < 1e-7) {
          stats.singular++;
          continue;
        }
        // Bound local corrections at folded joints. Never pull a loose surface inward.
        linear.invert();
        delta.copy(axis).multiplyScalar((accessory ? 0.0015 : 0.004) - gap);
        // Reproject after crossing a crease or moving onto the neighbouring face.
        for (let pass = 0; !accessory && pass < 3; pass++) {
          const next = contact(a.copy(point).add(delta));
          if (next >= 0.001) break;
          delta.addScaledVector(axis, 0.004 - next);
        }
        delta.applyMatrix3(linear).clampLength(0, travel);
        delta.toArray(displacement, i * 3);
        active.add(i);
        stats.corrected++;
        delta.applyMatrix3(linear.setFromMatrix4(blend));
        residual = accessory ? gap + axis.dot(delta) : contact(point.add(delta));
      }
      stats.residualMm = Math.max(stats.residualMm, -1000 * residual);
      if (residual < -0.001) stats.penetrations++;
    }
    for (const i of active)
      if (apply) {
        delta.fromArray(displacement, i * 3);
        pos.setXYZ(i, rest.getX(i) + delta.x, rest.getY(i) + delta.y, rest.getZ(i) + delta.z);
      }
    if (apply && active.size) pos.needsUpdate = true;
    return stats;
  }
  mesh.geometry = clone;
  return {
    run,
    dispose() {
      if (mesh.geometry === clone) mesh.geometry = original;
      clone.dispose();
      surface.dispose();
    },
  };
}

// Coverage is a rendering decision only. Preserve the complete collision
// shell and remove only whole triangles inside an opaque equipped garment.
function coverage(body: SkinnedMesh, garments: SkinnedMesh[]) {
  const original = body.geometry,
    index = original.index;
  if (!index || original.groups.length || !garments.length) return;
  const position = original.getAttribute('position'),
    normal = original.getAttribute('normal');
  const ray = new Ray();
  const layers = garments.map((mesh) => {
    const geometry = mesh.geometry.clone();
    geometry.clearGroups();
    const tree = new MeshBVH(geometry);
    const matrix = mesh.bindMatrix.clone().invert().multiply(body.bindMatrix);
    const covered = new Uint8Array(position.count);
    for (let i = 0; i < position.count; i++) {
      ray.origin.fromBufferAttribute(position, i).applyMatrix4(matrix);
      ray.direction.fromBufferAttribute(normal, i).transformDirection(matrix);
      ray.origin.addScaledVector(ray.direction, -0.004);
      const hit = tree.raycastFirst(ray, DoubleSide, 0, 0.06);
      if (hit?.face && hit.face.normal.dot(ray.direction) > 0.12) covered[i] = 1;
    }
    geometry.dispose();
    return { mesh, covered };
  });
  const visible = original.clone();
  const filtered = visible.index!;
  let state = '';
  function update() {
    const enabled = layers.filter(({ mesh }) => {
      for (let p: Object3D | null = mesh; p; p = p.parent) if (!p.visible) return false;
      return [mesh.material].flat().every((m) => !m.transparent && m.opacity === 1);
    });
    const key = enabled.map((l) => l.mesh.uuid).join('/');
    if (key === state) return;
    state = key;
    if (!enabled.length) {
      body.geometry = original;
      return;
    }
    let count = 0;
    for (let j = 0; j < index!.count; j += 3) {
      const x = index!.getX(j),
        y = index!.getX(j + 1),
        z = index!.getX(j + 2);
      if (enabled.some(({ covered }) => covered[x] && covered[y] && covered[z])) continue;
      filtered.setX(count++, x);
      filtered.setX(count++, y);
      filtered.setX(count++, z);
    }
    filtered.needsUpdate = true;
    visible.setDrawRange(0, count);
    body.geometry = visible;
  }
  return {
    update,
    dispose() {
      if (body.geometry === visible) body.geometry = original;
      visible.dispose();
    },
  };
}

// Opt in through the exported slot contract, including slots on parent groups.
export function posedClothing(root: Object3D) {
  let body: SkinnedMesh | undefined;
  const garments = new Map<SkinnedMesh, string>();
  const attached = new Map<SkinnedMesh, string>();
  const parents: Record<string, string> = {
    wraps: 'lowerClothing',
    patches: 'upperClothing',
    pouch: 'lowerClothing',
  };
  root.traverse((node) => {
    if (!(node instanceof SkinnedMesh)) return;
    for (let p: Object3D | null = node; p; p = p.parent) {
      const slot = p.userData.morphoraSlot ?? p.userData.layer;
      const parent = p.userData.clothParentSlot ?? parents[p.userData.morphoraSlot];
      if (typeof parent === 'string') {
        attached.set(node, parent);
        break;
      }
      if (slot === 'body' || node.name === 'AlexBody' || node.name === 'AnyaBody' || node.name === 'AdultFemale' || node.name === 'AdultMale') {
        body = node;
        break;
      }
      if (slot === 'upperClothing' || slot === 'lowerClothing') {
        garments.set(node, slot);
        break;
      }
    }
  });
  const layers = body ? [...garments].map(([m, slot]) => layer(body!, m, slot)) : [];
  // Evaluate accessories against the corrected garment, after body contact.
  if (body)
    for (const [item, parent] of attached) {
      const inner = [...garments].filter(([, slot]) => slot === parent);
      if (inner.length === 1)
        layers.push(layer(inner[0]![0], item, item.userData.morphoraSlot ?? item.name, true));
    }
  const mask = body ? coverage(body, [...garments.keys()]) : undefined;
  // Cache stationary poses so orbiting, pausing and editing colors are cheap.
  const watched = [...new Set([...(body ? [body] : []), ...garments.keys(), ...attached.keys()])];
  const transforms = [...new Set(watched.flatMap((m) => [m, ...m.skeleton.bones]))];
  const matrices = transforms.map(() => new Matrix4());
  const shapes = watched.map(() => [] as number[]);
  let last: Clearance[] | undefined;
  function dirty() {
    let changed = !last;
    transforms.forEach((node, i) => {
      if (!matrices[i]!.equals(node.matrixWorld)) {
        changed = true;
        matrices[i]!.copy(node.matrixWorld);
      }
    });
    watched.forEach((m, i) => {
      const shape = shapes[i]!,
        values = m.morphTargetInfluences ?? [];
      if (shape[0] !== Number(m.visible)) {
        changed = true;
        shape[0] = Number(m.visible);
      }
      for (let j = 0; j < values.length; j++)
        if (shape[j + 1] !== values[j]) {
          changed = true;
          shape[j + 1] = values[j]!;
        }
    });
    return changed;
  }
  const evaluate = (apply: boolean) => {
    if (apply) mask?.update();
    if (layers.length) root.updateMatrixWorld(true);
    if (apply && !dirty()) return last!;
    const result = layers.map((l) => l.run(apply));
    if (apply) last = result;
    return result;
  };
  return {
    update: () => evaluate(true),
    measure: () => evaluate(false),
    dispose: () => {
      mask?.dispose();
      layers.forEach((l) => l.dispose());
    },
  };
}
