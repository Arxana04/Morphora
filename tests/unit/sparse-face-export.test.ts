import { expect, it } from 'vitest';
import * as T from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { freezeFit } from '../../packages/character-exporter/src/vrmPortrait';
import { compactFaceTargets } from '../../packages/character-exporter/src/sparseFace';

it('round-trips local facial deltas, normals and animated weights without changing body morphs', async () => {
  const geometry = new T.PlaneGeometry(1, 1, 32, 32);
  const delta = (name: string, amount: number) => {
    const attribute = new T.BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 3), 3);
    attribute.name = name;
    attribute.setXYZ(1, 0, amount, 0);
    attribute.setXYZ(attribute.count - 1, amount, 0, 0);
    return attribute;
  };
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [delta('noseFlareLeft', 0.001), delta('muscularity', 0.012)];
  geometry.morphAttributes.normal = [delta('noseFlareLeft', -0.03), delta('muscularity', 0)];
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial());
  mesh.name = 'Avatar';
  mesh.morphTargetInfluences = [0.5, 0.25];
  const clip = new T.AnimationClip('flare', 1, [
    new T.NumberKeyframeTrack('Avatar.morphTargetInfluences', [0, 1], [0, 0.25, 1, 0.25]),
  ]);
  const raw = await new GLTFExporter().parseAsync(mesh, { binary: true, animations: [clip] });
  if (!(raw instanceof ArrayBuffer)) throw Error('Expected binary scene');
  const compact = compactFaceTargets(raw);
  expect(compact.byteLength).toBeLessThan(raw.byteLength);
  const result = await new GLTFLoader().parseAsync(compact, '');
  const loaded = result.scene.getObjectByName('Avatar') as T.Mesh;
  expect(loaded.morphTargetDictionary).toEqual(mesh.morphTargetDictionary);
  expect(loaded.morphTargetInfluences).toEqual(mesh.morphTargetInfluences);
  expect(result.animations[0]!.tracks[0]!.values).toEqual(clip.tracks[0]!.values);
  for (const kind of ['position', 'normal'] as const) {
    const attributes = loaded.geometry.morphAttributes[kind]!;
    geometry.morphAttributes[kind]!.forEach((attr, i) => expect(attributes[i]!.array).toEqual(attr.array));
  }

  // The same avatar at rest must bake only the body fit into the VRM.
  const base = loaded.geometry.getAttribute('position');
  const before = new T.Vector3().fromBufferAttribute(base, 1);
  freezeFit(loaded);
  expect(loaded.morphTargetInfluences).toEqual([0, 0]);
  expect(base.getY(1) - before.y).toBeCloseTo(0.25 * 0.012, 6);
  expect(base.getX(1)).toBe(before.x);
});
