import { expect, it, vi } from 'vitest';
import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { Morphora, validateClips } from '@character-studio/character-runtime';
import { parseManifest, sculptSchema, sha256, animeRamps } from '@character-studio/shared-types';
import { ramps } from '../../apps/creator/src/runtime/anime';

async function fixture() {
  const scene = new T.Scene();
  const bones = ['Base', 'Pivot', 'Charm'].map((name) => {
    const b = new T.Bone();
    b.name = name;
    return b;
  });
  bones[0]!.add(bones[1]!);
  bones[1]!.add(bones[2]!);
  const geom = new T.BoxGeometry(0.25, 0.63, 0.22);
  const n = geom.attributes.position!.count;
  geom.setAttribute('skinIndex', new T.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  geom.setAttribute(
    'skinWeight',
    new T.Float32BufferAttribute(
      Array.from({ length: n * 4 }, (_, i) => Number(i % 4 === 0)),
      4,
    ),
  );
  const part = new T.SkinnedMesh(geom, new T.MeshStandardMaterial());
  part.name = 'Column';
  part.bind(new T.Skeleton(bones));
  const hair = new T.Mesh(new T.ConeGeometry(0.04, 0.15), new T.MeshStandardMaterial());
  hair.name = 'Attachment_Crest';
  bones[2]!.add(hair);
  scene.add(bones[0]!, part);
  const animations = ['Nod', 'Wave'].map(
    (name, i) =>
      new T.AnimationClip(name, 1, [
        new T.VectorKeyframeTrack('Pivot.position', [0, 1], [0, 0, 0, 0, 0.1 + i, 0]),
      ]),
  );
  return (await new GLTFExporter().parseAsync(scene, { binary: true, animations })) as ArrayBuffer;
}
it('loads a three-joint rig without optional morphs and disposes independent resources', async () => {
  const glb = await fixture(),
    left = await Morphora.load(glb),
    right = await Morphora.load(new Uint8Array(glb));
  expect(left.boneMap.size).toBe(3);
  expect(left.getSocket('Attachment_Crest')?.parent).toBe(left.getBone('Charm'));
  expect(left.capabilities.morphs).toBe(false);
  expect(() => left.play('Idle')).toThrow();
  left.play('Nod');
  left.update(0.5);
  left.pause();
  left.update(0.1);
  expect(left.getBone('Pivot')?.position.y).toBeCloseTo(0.05);
  expect(right.getBone('Pivot')?.position.y).toBe(0);
  left.resume();
  left.crossFade('Wave');
  left.update(0.4);
  left.resetPose();
  expect(left.getBone('Pivot')?.position.y).toBe(0);
  const spy = vi.spyOn(left.materials[0]!, 'dispose');
  left.dispose();
  left.dispose();
  expect(spy).toHaveBeenCalledTimes(1);
  right.update(0.1);
  right.dispose();
});
it('rejects foreign majors, invalid correspondence, untrusted resources and malformed binary', async () => {
  expect(() => parseManifest({ character: { version: '2.0.0' } })).toThrow(/migrate/);
  expect(() =>
    sculptSchema.parse({
      version: 1,
      base: 'a'.repeat(64),
      topology: 'x',
      vertexCount: 1,
      deltas: [[1, [0, 0, 0]]],
      landmarks: {},
      fittingReferences: [],
      collisionRevision: null,
    }),
  ).toThrow(/correspondence/);
  await expect(Morphora.load(new Uint8Array(7))).rejects.toThrow(/binary/);
  await expect(Morphora.load({ url: 'file:///tmp/test', sha256: '0'.repeat(64) })).rejects.toThrow(/HTTPS/);
  const bytes = await fixture();
  const mock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(bytes));
  try {
    await expect(
      Morphora.load({ url: 'https://example.invalid/ref', sha256: 'a'.repeat(64) }),
    ).rejects.toThrow(/hash/);
    const actor = await Morphora.load({ url: 'https://example.invalid/ref', sha256: await sha256(bytes) });
    expect(actor.validationReport.integrity).toBe('host-pinned');
    actor.dispose();
  } finally {
    mock.mockRestore();
  }
});
it('checks clip binding and keeps profile parameters in sync with the protected renderer', () => {
  expect(animeRamps).toEqual(ramps);
  const track = new T.QuaternionKeyframeTrack('Missing.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]);
  expect(() => validateClips(new T.Group(), [new T.AnimationClip('x', 1, [track])])).toThrow(/binding/);
});
