import {
  BufferAttribute,
  BufferGeometry,
  Matrix3,
  Matrix4,
  SkinnedMesh,
  Triangle,
  Vector3,
  type Object3D,
} from 'three';
import { MeshBVH } from 'three-mesh-bvh';

export interface GarmentDeformationProfile {
  layer: number;
  clearance: number;
  maxOffset: number;
}

// Explicit opt-in. Never infer garment construction from a model's name.
function profile(mesh: SkinnedMesh): GarmentDeformationProfile | undefined {
  const p = mesh.userData.garmentDeformation;
  if (
    p &&
    Number.isInteger(p.layer) &&
    p.layer >= 0 &&
    Number.isFinite(p.clearance) &&
    p.clearance >= 0 &&
    p.clearance <= 0.01 &&
    Number.isFinite(p.maxOffset) &&
    p.maxOffset > 0 &&
    p.maxOffset <= 0.02
  )
    return p;
}

// Cache the contact topology separately from the shared render buffers.
function contactSurface(mesh: SkinnedMesh) {
  const source = mesh.geometry,
    geometry = new BufferGeometry();
  const position = new BufferAttribute(new Float32Array(source.attributes.position!.count * 3), 3);
  geometry.setAttribute('position', position);
  geometry.setIndex(source.index!.clone());
  const point = new Vector3(),
    triangle = new Triangle(),
    normal = new Vector3();
  const ids = Array.from(new Set(geometry.index!.array));
  function update() {
    for (const i of ids) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
      position.setXYZ(i, point.x, point.y, point.z);
    }
  }
  update();
  const options = { indirect: true, maxLeafTris: 8 };
  const tree = new MeshBVH(geometry, options);
  return {
    refresh() {
      update();
      tree.refit();
    },
    project(p: Vector3, gap: number, bound: number) {
      const hit = tree.closestPointToPoint(p, undefined, 0, bound + gap);
      if (!hit) return;
      const t = 3 * hit.faceIndex;
      triangle.setFromAttributeAndIndices(
        position,
        geometry.index!.getX(t),
        geometry.index!.getX(t + 1),
        geometry.index!.getX(t + 2),
      );
      triangle.getNormal(normal);
      const signed = point.subVectors(p, hit.point).dot(normal);
      if (signed < gap) p.addScaledVector(normal, Math.min(bound, gap - signed));
    },
    dispose() {
      geometry.dispose();
    },
  };
}

export function bindDynamicGarments(root: Object3D) {
  const garments: SkinnedMesh[] = [];
  let skin: SkinnedMesh | undefined;
  root.traverse((o) => {
    if (!(o instanceof SkinnedMesh) || !o.geometry.index) return;
    if (o.userData.anatomicalSurface === true) skin = o;
    if (profile(o)) garments.push(o);
  });
  if (!skin || !garments.length) return;
  root.updateMatrixWorld(true);
  const surfaces = [contactSurface(skin)];
  const layers = garments
    .sort((a, b) => profile(a)!.layer - profile(b)!.layer)
    .map((mesh, index) => {
      const { clearance, maxOffset, layer } = profile(mesh)!;
      const original = mesh.geometry;
      const geometry = (mesh.geometry = original.clone());
      const pos = geometry.getAttribute('position'),
        rest = original.getAttribute('position');
      const ids = geometry.getAttribute('skinIndex'),
        weights = geometry.getAttribute('skinWeight');
      const under = surfaces.filter((_, k) => k === 0 || profile(garments[k - 1]!)!.layer < layer);
      const shell = index < garments.length - 1 ? contactSurface(mesh) : undefined;
      if (shell) surfaces.push(shell);
      const palette = mesh.skeleton.bones.map(() => new Matrix4());
      const p = new Vector3(),
        q = new Vector3(),
        shift = new Vector3(),
        base = new Vector3();
      const blend = new Matrix4(),
        inv = new Matrix3();
      const active = Object.entries(mesh.morphTargetDictionary ?? {})
        .filter(([name]) =>
          /^(girdle[A-Za-z]+|swingSupport|forward|elbow|abduct|reach|raise|high|overhead|sleeveFold|armhole|hipBreak)(Left|Right)$/.test(
            name,
          ),
        )
        .map(([, i]) => i);
      // Solve across UV splits without changing render vertex identities.
      const from: number[] = [],
        to: number[] = [],
        seen = new Set<number>(),
        weld = new Map<string, number>();
      const vertices = Array.from({ length: pos.count }, (_, i) => {
        base.fromBufferAttribute(rest, i);
        const key = base.toArray().join(',');
        if (!weld.has(key)) weld.set(key, i);
        return weld.get(key)!;
      });
      const indexBuffer = geometry.index!;
      for (let i = 0; i < indexBuffer.count; i++) {
        const a = vertices[indexBuffer.getX(i)]!,
          b = vertices[indexBuffer.getX(i % 3 === 2 ? i - 2 : i + 1)]!;
        const key = Math.min(a, b) * pos.count + Math.max(a, b);
        if (a === b || seen.has(key)) continue;
        seen.add(key);
        from.push(a);
        to.push(b);
      }
      const points = vertices.map(() => new Vector3()),
        predicted = points.map(() => new Vector3());
      const restLengths = new Float32Array(from.length);
      const shape = vertices.map(() => new Vector3());
      const drivers = Object.entries(mesh.morphTargetDictionary ?? {}).filter(([, i]) => !active.includes(i));
      const previous = new Map<number, number>();
      let previousScale = 0;
      // Rest lengths follow the fitted shape, never last frame's folded surface.
      function updateLengths() {
        const scale = mesh.matrixWorld.getMaxScaleOnAxis();
        if (
          previousScale === scale &&
          drivers.every(([, k]) => previous.get(k) === (mesh.morphTargetInfluences?.[k] ?? 0))
        )
          return;
        previousScale = scale;
        shape.forEach((point, i) => point.fromBufferAttribute(rest, i));
        if (geometry.morphTargetsRelative)
          for (const [, k] of drivers) {
            const weight = mesh.morphTargetInfluences?.[k] ?? 0;
            previous.set(k, weight);
            const delta = geometry.morphAttributes.position?.[k];
            if (weight && delta)
              shape.forEach((point, i) => point.addScaledVector(q.fromBufferAttribute(delta, i), weight));
          }
        for (let i = 0; i < from.length; i++)
          restLengths[i] = shape[from[i]!]!.distanceTo(shape[to[i]!]!) * scale;
      }
      const correction = new Vector3();
      function relax() {
        for (let i = 0; i < from.length; i++) {
          const a = points[from[i]!]!,
            b = points[to[i]!]!;
          const distance = correction.subVectors(b, a).length();
          const length = restLengths[i]!;
          if (distance < 1e-8 || length < 1e-6 || (distance <= length * 1.31 && distance >= length * 0.72))
            continue;
          const target = Math.min(length * 1.31, Math.max(length * 0.72, distance));
          correction.multiplyScalar((0.5 * (distance - target)) / distance);
          a.add(correction);
          b.sub(correction);
        }
      }
      function settle() {
        for (let i = 0; i < pos.count; i++) {
          mesh.getVertexPosition(i, predicted[i]!).applyMatrix4(mesh.matrixWorld);
          points[i]!.copy(predicted[i]!);
        }
        updateLengths();
        for (let pass = 0; pass < 2; pass++) {
          for (let i = 0; i < pos.count; i++) {
            if (vertices[i] !== i) continue;
            for (const surface of under) surface.project(points[i]!, clearance, Math.max(0.014, maxOffset));
          }
          // Probe long panel edges as well as vertices. Thin sleeves can cross
          // the upper arm even when both endpoints are outside it.
          for (let k = 0; k < from.length; k++) {
            if (restLengths[k]! < 0.018) continue;
            const a = points[from[k]!]!,
              b = points[to[k]!]!;
            p.lerpVectors(a, b, 0.5);
            q.copy(p);
            for (const surface of under) surface.project(q, clearance, 0.012);
            correction.subVectors(q, p).multiplyScalar(0.65);
            a.add(correction);
            b.add(correction);
          }
          for (let n = 0; n < 12; n++) relax();
        }
      }
      let changed = false;
      return {
        update() {
          if (mesh.geometry !== geometry) return;
          if (changed) {
            pos.array.set(rest.array);
            pos.needsUpdate = true;
            geometry.getAttribute('normal').array.set(original.getAttribute('normal').array);
            geometry.getAttribute('normal').needsUpdate = true;
            changed = false;
          }
          const gain = Math.min(
            1,
            active.reduce((sum, i) => sum + Math.abs(mesh.morphTargetInfluences?.[i] ?? 0), 0) * 3,
          );
          if (gain && mesh.visible) {
            const skeleton = mesh.skeleton;
            palette.forEach((m, i) =>
              m
                .multiplyMatrices(skeleton.bones[i]!.matrixWorld, skeleton.boneInverses[i]!)
                .multiply(mesh.bindMatrix)
                .premultiply(mesh.bindMatrixInverse)
                .premultiply(mesh.matrixWorld),
            );
            settle();
            for (let i = 0; i < pos.count; i++) {
              shift.subVectors(points[vertices[i]!]!, predicted[i]!);
              if (shift.lengthSq() < 1e-12) continue;
              blend.elements.fill(0);
              for (let j = 0; j < 4; j++) {
                const weight = weights.getComponent(i, j);
                if (!weight) continue;
                const m = palette[ids.getComponent(i, j)]!.elements;
                for (let k = 0; k < 16; k++) blend.elements[k] = blend.elements[k]! + weight * m[k]!;
              }
              inv.setFromMatrix4(blend);
              if (Math.abs(inv.determinant()) < 0.025) continue;
              shift
                .clampLength(0, maxOffset * 2)
                .multiplyScalar(gain)
                .applyMatrix3(inv.invert())
                .clampLength(0, 4 * maxOffset);
              base.fromBufferAttribute(rest, i).add(shift);
              pos.setXYZ(i, base.x, base.y, base.z);
              changed = true;
            }
            if (changed) {
              pos.needsUpdate = true;
              geometry.computeVertexNormals();
              geometry.boundingBox = null;
              geometry.boundingSphere = null;
            }
          }
          shell?.refresh();
        },
        dispose() {
          if (mesh.geometry === geometry) mesh.geometry = original;
          geometry.dispose();
        },
      };
    });
  // A scrubbed or paused clip needs no new collision solve until the
  // skeleton, body shape, garment shape or layer visibility changes.
  const tracked = [skin, ...garments].map((mesh) => ({
    mesh,
    world: new Matrix4(),
    palette: mesh.skeleton.bones.map(() => new Matrix4()),
    weights: [] as number[],
    visible: mesh.visible,
  }));
  let initial = true;
  return {
    update() {
      root.updateMatrixWorld(true);
      let dirty = initial;
      initial = false;
      for (const item of tracked) {
        const { mesh, palette, world, weights } = item;
        if (!world.equals(mesh.matrixWorld) || mesh.visible !== item.visible) dirty = true;
        world.copy(mesh.matrixWorld);
        item.visible = mesh.visible;
        for (let i = 0; i < palette.length; i++) {
          const m = mesh.skeleton.bones[i]!.matrixWorld;
          if (!m.equals(palette[i]!)) {
            dirty = true;
            palette[i]!.copy(m);
          }
        }
        mesh.morphTargetInfluences?.forEach((value, i) => {
          if (value !== weights[i]) dirty = true;
          weights[i] = value;
        });
      }
      if (!dirty) return;
      surfaces[0]!.refresh();
      for (const layer of layers) layer.update();
    },
    dispose() {
      for (const layer of layers) layer.dispose();
      for (const surface of surfaces) surface.dispose();
    },
  };
}
