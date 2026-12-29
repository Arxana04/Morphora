import { Matrix4, Mesh, SkinnedMesh, Vector3, type Object3D, type BufferGeometry } from 'three';
import { HUMANOID_V1_PARENTS } from '@character-studio/rigging';
import { fingerprint, type BodyDescriptor, type BodyState, type Joints } from './state.js';

export interface ThreeInput {
  descriptor: BodyDescriptor;
  root: Object3D;
  sources: ReadonlyMap<Mesh, BufferGeometry>;
  bindWorld?: ReadonlyMap<Object3D, Matrix4>;
  locals: ReadonlyMap<Object3D, Matrix4>;
  bones: Record<string, Object3D | undefined>;
  morphNames: string[];
  inverses?: ReadonlyMap<Mesh, readonly Matrix4[]>;
  pose?: 'rest' | 'live';
  original?: boolean;
}
function checkMatrix(m: Matrix4, name: string) {
  const d = m.determinant(),
    s = new Vector3().setFromMatrixScale(m);
  if (!Number.isFinite(d) || d <= 1e-12 || !m.elements.every(Number.isFinite))
    throw Error('Invalid or mirrored transform ' + name);
  if (Math.max(s.x, s.y, s.z) - Math.min(s.x, s.y, s.z) > 1e-5) throw Error('Non-uniform scale ' + name);
}
export function readThree(input: ThreeInput): BodyState {
  const { descriptor, root, sources, bones, locals, pose = 'rest' } = input;
  if (!sources.size) throw Error('No declared skin primitives');
  if (root.scale.toArray().some((v) => v <= 0)) throw Error('Negative root scale');
  const scale = new Matrix4().makeScale(...root.scale.toArray());
  checkMatrix(scale, 'root');
  const transforms = new Map<Object3D, Matrix4>([[root, scale]]);
  function matrix(o: Object3D): Matrix4 {
    let m = transforms.get(o);
    if (!m) {
      if (!o.parent) throw Error('Detached body node ' + o.name);
      if (o.scale.toArray().some((x) => x <= 0)) throw Error('Negative scale ' + o.name);
      const local =
        pose === 'live' ? new Matrix4().compose(o.position, o.quaternion, o.scale) : locals.get(o);
      if (!local) throw Error('Missing rest transform ' + o.name);
      checkMatrix(local, o.name);
      m = matrix(o.parent).clone().multiply(local);
      transforms.set(o, m);
    }
    return m;
  }
  const joints: Joints = {},
    diagnostics: string[] = [],
    primitives: BodyState['primitives'] = [];
  for (const [name, bone] of Object.entries(bones))
    if (bone) joints[name] = new Vector3().setFromMatrixPosition(matrix(bone)).toArray();
  if (descriptor.skeletonId === 'humanoid_v1') {
    for (const [name, parent] of Object.entries(HUMANOID_V1_PARENTS)) {
      const node = bones[name];
      if (!node) {
        diagnostics.push('Missing ' + name);
        continue;
      }
      if (parent) {
        let ancestor = node.parent;
        while (ancestor && ancestor !== bones[parent]) ancestor = ancestor.parent;
        if (!ancestor) diagnostics.push('Hierarchy ' + name);
      }
    }
    if (joints.LeftUpperArm && joints.RightUpperArm && joints.LeftUpperArm[0] <= joints.RightUpperArm[0])
      diagnostics.push('Check lateral axis');
  }
  const edits: string[] = [];
  const positions: number[] = [],
    indices: number[] = [],
    morphs: Record<string, number> = {},
    influences: Record<string, number> = {};
  const rig: string[] = [],
    hashes: string[] = [];
  const p = new Vector3(),
    q = new Vector3(),
    v = new Vector3();
  let floor = Infinity;
  for (const [mesh, source] of sources) {
    const geo = input.original ? source : mesh.geometry,
      attr = geo.getAttribute('position'),
      start = positions.length / 3;
    if (geo !== source) {
      const original = source.getAttribute('position');
      // A render mask can only remove complete triangles, preserving their order.
      const sourceCount = source.index?.count ?? original.count,
        renderCount = geo.index?.count ?? attr.count;
      let cursor = 0;
      if (renderCount % 3) throw Error('Invalid mask');
      for (let i = 0; i < renderCount; i += 3) {
        while (
          cursor < sourceCount &&
          ![0, 1, 2].every(
            (k) => (source.index?.getX(cursor + k) ?? cursor + k) === (geo.index?.getX(i + k) ?? i + k),
          )
        )
          cursor += 3;
        if (cursor >= sourceCount) throw Error('Incompatible topology');
        cursor += 3;
      }
      if (!attr.array.every((v, i) => v === original.array[i]))
        edits.push(fingerprint(mesh.name, attr.array));
    }
    if (attr.count !== source.getAttribute('position').count) throw Error('Vertex correspondence lost');
    primitives.push({
      name: mesh.name,
      vertex: start,
      triangle: indices.length / 3,
      visibleTriangles: mesh.visible ? (mesh.geometry.index?.count ?? attr.count) / 3 : 0,
    });
    for (let i = 0; i < (source.index?.count ?? attr.count); i++)
      indices.push(start + (source.index?.getX(i) ?? i));
    hashes.push(fingerprint(source.getAttribute('position').array, source.index?.array ?? null));
    const targets = Object.entries(mesh.morphTargetDictionary ?? {})
      .map(([name, i]) => {
        const target = geo.morphAttributes.position?.[i];
        if (
          !target ||
          target.count !== attr.count ||
          target.itemSize !== 3 ||
          !target.array.every(Number.isFinite)
        )
          throw Error('Invalid morph ' + name);
        const weight =
          pose === 'live' || input.morphNames.includes(name)
            ? (mesh.morphTargetInfluences?.[i] ?? 0)
            : 0;
        if (!Number.isFinite(weight)) throw Error('Invalid weight ' + name);
        morphs[name] = weight;
        hashes.push(fingerprint(name, target.array));
        return { target, weight };
      })
      .filter((t) => t.weight !== 0);
    const skinned = mesh instanceof SkinnedMesh;
    matrix(mesh);
    if (skinned && mesh.skeleton && mesh.skeleton.bones.length !== mesh.skeleton.boneInverses.length)
      throw Error('Incomplete bind palette');
    const si = geo.getAttribute('skinIndex'),
      sw = geo.getAttribute('skinWeight');
    if (
      skinned &&
      (!mesh.skeleton ||
        !si ||
        !sw ||
        si.count !== attr.count ||
        sw.count !== attr.count ||
        si.itemSize !== 4 ||
        sw.itemSize !== 4 ||
        mesh.bindMode !== 'attached')
    )
      throw Error('Unsupported skin ' + mesh.name);
    const palette = skinned
      ? mesh.skeleton.bones.map((bone, i) => {
          const inverse = input.inverses?.get(mesh)?.[i] ?? mesh.skeleton.boneInverses[i];
          if (!inverse || !bone) throw Error('Missing bind ' + i);
          const bind = input.bindWorld?.get(bone);
          if (
            bind &&
            bind
              .clone()
              .multiply(inverse)
              .elements.some((x, k) => Math.abs(x - (k % 5 === 0 ? 1 : 0)) > 1e-4)
          )
            diagnostics.push('Bind mismatch ' + bone.name);
          checkMatrix(inverse, bone.name);
          checkMatrix(mesh.bindMatrix, mesh.name);
          return matrix(bone).clone().multiply(inverse).multiply(mesh.bindMatrix);
        })
      : [];
    if (skinned)
      rig.push(
        fingerprint(
          si.array,
          sw.array,
          palette.map((m) => m.elements),
        ),
      );
    for (let i = 0; i < attr.count; i++) {
      p.fromBufferAttribute(attr, i);
      for (const { target, weight } of targets) {
        q.fromBufferAttribute(target, i);
        if (!geo.morphTargetsRelative) q.sub(v.fromBufferAttribute(attr, i));
        p.addScaledVector(q, weight);
      }
      if (skinned) {
        v.set(0, 0, 0);
        let sum = 0;
        for (let c = 0; c < 4; c++) {
          const j = si.getComponent(i, c),
            w = sw.getComponent(i, c);
          if (!palette[j] || !Number.isFinite(w) || w < 0)
            throw Error('Invalid influence ' + mesh.name + ' vertex ' + i);
          if (!w) continue;
          sum += w;
          const name = mesh.skeleton.bones[j]!.name;
          influences[name] = (influences[name] ?? 0) + w;
          v.addScaledVector(q.copy(p).applyMatrix4(palette[j]!), w);
        }
        if (Math.abs(sum - 1) > 1e-4) throw Error('Unnormalized weights ' + mesh.name + ' vertex ' + i);
      } else v.copy(p).applyMatrix4(matrix(mesh));
      floor = Math.min(floor, v.y);
      positions.push(v.x, v.y, v.z);
    }
  }
  for (let i = 1; i < positions.length; i += 3) positions[i] = positions[i]! - floor;
  for (const joint of Object.values(joints)) joint[1] -= floor;
  if (edits.length)
    diagnostics.push('Evaluated sculpt. Verify reference, rig and displacement before fitting');
  return {
    descriptor,
    floorOffset: floor,
    scale: root.scale.y,
    bindEdit: edits.length ? fingerprint(edits) : undefined,
    positions: new Float32Array(positions),
    indices: new Uint32Array(indices),
    joints,
    pose,
    morphs,
    rig: fingerprint(rig),
    source: fingerprint(hashes),
    diagnostics,
    primitives,
    influences,
  };
}
interface Actor {
  object3D: Object3D;
  bodyReference?: Pick<ThreeInput, 'sources' | 'locals' | 'bindWorld'>;
  config: { body: { assetId: string; assetVersion: string; preset: string } };
  boneMap: ThreeInput['bones'];
  capabilities: { supportedMorphs: readonly string[] };
}
// Rig adapters register per-instance changes without mutating the captured rest pose.
interface RigOverride {
  locals: ReadonlyMap<Object3D, Matrix4>;
  originalInverses: ReadonlyMap<Mesh, readonly Matrix4[]>;
  bindWorld: ReadonlyMap<Object3D, Matrix4>;
}
const overrides = new WeakMap<Object3D, RigOverride>();
export function registerRigOverride(root: Object3D, value: RigOverride | null) {
  if (value) overrides.set(root, value);
  else overrides.delete(root);
}
const editorLayers = new WeakMap<BufferGeometry, number>();
export function recordBindLayers(
  geometry: BufferGeometry,
  layers: readonly {
    enabled: boolean;
    visible: boolean;
    strength: number;
    indices: readonly number[];
  }[],
) {
  editorLayers.set(
    geometry,
    layers.filter((l) => l.enabled && l.visible && Math.abs(l.strength) >= 1e-6 && l.indices.length)
      .length,
  );
}
// Keep the immutable assembly reference intact. A refined editing instance
// must compare to the corresponding refined rest surface, including its indices.
const refinedRest = new WeakMap<BufferGeometry, BufferGeometry>();
export function registerRefinedRest(editable: BufferGeometry, rest: BufferGeometry) {
  if (!rest.userData.sculptRevision || editable.getAttribute('position').count !== rest.getAttribute('position').count)
    throw Error('Missing refined rest correspondence');
  refinedRest.set(editable, rest);
}
export function sculptRest(mesh: Mesh, original?: BufferGeometry) {
  return refinedRest.get(mesh.geometry) ?? original;
}
export function readMorphora(actor: Actor, pose: BodyState['pose'] = 'rest', original = false, canonical = false) {
  const ref = actor.bodyReference;
  if (!ref) throw Error('Missing assembly reference');
  const { assetId, assetVersion, preset } = actor.config.body;
  const sources = canonical ? ref.sources : new Map([...ref.sources].map(([mesh, source]) => [mesh, sculptRest(mesh, source)!]));
  const rig = overrides.get(actor.object3D);
  const state = readThree({
    descriptor: {
      bodyId: assetId,
      bodyRevision: assetVersion,
      preset,
      skeletonId: 'humanoid_v1',
      fittingPose: 'adjusted authored rest',
    },
    root: actor.object3D,
    sources,
    bindWorld: original ? ref.bindWorld : (rig?.bindWorld ?? ref.bindWorld),
    inverses: original ? rig?.originalInverses : undefined,
    locals: original ? ref.locals : (rig?.locals ?? ref.locals),
    bones: actor.boneMap,
    morphNames: [...actor.capabilities.supportedMorphs],
    pose,
    original,
  });
  if (state.bindEdit && sources.size === 1)
    state.bindLayerCount = editorLayers.get([...sources.keys()][0]!.geometry);
  if (!state.joints.Head || !state.joints.Hips || state.joints.Head[1] <= state.joints.Hips[1])
    state.diagnostics.push('Check up axis');
  if (
    state.joints.LeftFoot &&
    state.joints.LeftToes &&
    state.joints.LeftToes[2] <= state.joints.LeftFoot[2]
  )
    state.diagnostics.push('Check forward axis');
  return state;
}
