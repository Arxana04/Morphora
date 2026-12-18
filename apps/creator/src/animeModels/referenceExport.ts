import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { restHairGeometry, type CharacterInstance } from '@character-studio/character-assembler';
import { exportCharacterGlb, validateExportedGlb } from '@character-studio/character-exporter';
import { identify, profiles } from './nativeProfiles';

// A separate output revision. Never change the rig, transforms or editable buffers of a live project.
export const referenceVersion = '0.2.1';
const references = {
  male: ['male/alex_body.glb', '5ef142680d4a3085b182e2996fb19767035a79c9ce681cf0ecd4f1eedd882266'],
  female: ['female/anya_body.glb', '175dcc7c4ca74b3f7b8cfc74283a2d880eeac5d16a47c4c6cd553606919c79cf'],
} as const;

export async function prepareReference(
  instance: CharacterInstance,
  read = async (url: string) => {
    const response = await fetch(url);
    if (!response.ok) throw Error('Could not load reference rig');
    return response.arrayBuffer();
  },
) {
  const name = identify(instance.config.body.assetId);
  if (!name) throw Error('Expected a native cast project');
  const [file, hash] = references[profiles[name].gender];
  const bytes = await read('/assets/bodies/' + file);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  if (Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('') !== hash)
    throw Error('Reference rig digest mismatch');
  const { scene } = await new GLTFLoader().parseAsync(bytes, '');
  const sample = scene.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh;
  const target = sample.skeleton;
  const root = new T.Group();
  root.name = name + '_reference';
  // The legacy male reference also parents its own rigid hairstyle to Head.
  // Only the actual joints belong in the new export.
  const joints = new Set<T.Object3D>(target.bones);
  for (const joint of target.bones) {
    for (const child of [...joint.children]) if (!joints.has(child)) child.removeFromParent();
  }
  root.add(target.getBoneByName('Root')!);
  root.updateMatrixWorld(true);
  const pieces: T.SkinnedMesh[] = [];
  instance.object3D.traverse((node) => {
    if (!(node instanceof T.SkinnedMesh) || !node.userData.nativeId) return;
    const geometry = (restHairGeometry(node.geometry) ?? node.geometry).clone();
    const mapping = node.skeleton.bones.map((bone, i) => {
      const j = target.bones.findIndex((t) => t.name === bone.name);
      if (j < 0) throw Error('Missing reference joint ' + bone.name);
      const matrix = target.bones[j]!.matrixWorld.clone()
        .multiply(node.skeleton.boneInverses[i]!)
        .multiply(node.bindMatrix);
      return {
        j,
        matrix,
        linear: new T.Matrix3().setFromMatrix4(matrix),
        normal: new T.Matrix3().getNormalMatrix(matrix),
      };
    });
    const pos = geometry.getAttribute('position'),
      normal = geometry.getAttribute('normal');
    const weights = geometry.getAttribute('skinWeight'),
      indices = geometry.getAttribute('skinIndex');
    const a = new T.Vector3(),
      b = new T.Vector3();
    const streams = [pos, normal, ...(geometry.morphAttributes.position ?? [])];
    for (let i = 0; i < pos.count; i++) {
      for (const stream of streams) {
        a.set(0, 0, 0);
        for (let k = 0; k < 4; k++) {
          const w = weights.getComponent(i, k);
          if (!w) continue;
          const transform = mapping[indices.getComponent(i, k)]!;
          b.fromBufferAttribute(stream, i);
          if (stream === pos) b.applyMatrix4(transform.matrix);
          else b.applyMatrix3(stream === normal ? transform.normal : transform.linear);
          a.addScaledVector(b, w);
        }
        if (stream === normal) a.normalize();
        stream.setXYZ(i, a.x, a.y, a.z);
      }
      for (let k = 0; k < 4; k++) indices.setComponent(i, k, mapping[indices.getComponent(i, k)]!.j);
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const mesh = new T.SkinnedMesh(geometry, node.material);
    mesh.name = node.name;
    mesh.userData = {
      ...Object.fromEntries(Object.entries(node.userData).filter(([k]) => !k.startsWith('__sculpt'))),
      referenceVersion,
      referenceHash: hash,
    };
    if (mesh.userData.head_v1) {
      const head = mesh.userData.head_v1;
      const transform = mapping[node.skeleton.bones.findIndex((b) => b.name === 'Head')]!.matrix;
      const points = Object.entries(head.landmarks as Record<string, number[]>);
      mesh.userData.head_v1 = {
        ...head,
        span: head.span * new T.Vector3().setFromMatrixScale(transform).y,
        landmarks: Object.fromEntries(
          points.map(([k, v]) => [k, new T.Vector3().fromArray(v).applyMatrix4(transform).toArray()]),
        ),
      };
    }
    mesh.bind(target, new T.Matrix4());
    if (node.morphTargetDictionary) {
      mesh.morphTargetDictionary = { ...node.morphTargetDictionary };
      mesh.morphTargetInfluences = node.morphTargetInfluences?.slice();
    }
    pieces.push(mesh);
  });
  return async (id?: string) => {
    const selected = pieces.filter((m) => !id || m.userData.nativeId === id);
    if (!selected.length) throw Error('Missing reference geometry');
    root.add(...selected);
    try {
      const { buffer } = await exportCharacterGlb({ ...instance, object3D: root, animations: [] });
      const validation = await validateExportedGlb(buffer);
      if (!validation.valid) throw Error(validation.errors.join(', '));
      return buffer;
    } finally {
      root.remove(...selected);
    }
  };
}
