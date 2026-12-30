import { MorphoraEngine } from '../../packages/engine/src/index';
import { expect, it, vi } from 'vitest';
import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { Morphora, validateClips } from '@character-studio/character-runtime';
import { parseManifest, sculptSchema, sha256, animeRamps } from '@character-studio/shared-types';
import { ramps } from '../../apps/creator/src/runtime/anime';

async function fixture(facial = false) {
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
  if (facial) {
    geom.morphTargetsRelative = true;
    geom.morphAttributes.position = ['blinkLeft','blinkRight','mouthSmileLeft','mouthSmileRight'].map(name => {
      const attr = new T.Float32BufferAttribute(new Float32Array(n*3),3);
      attr.name = name;
      return attr;
    });
    part.updateMorphTargets();
  }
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

it('keeps loads explicit, retries after failure and releases late results', async () => {
  const scene = new T.Scene();
  const source = await fixture();
  const sha = await sha256(source);
  const mock = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValueOnce(Error('offline'))
    .mockImplementation(async () => new Response(source));
  try {
    const engine = new MorphoraEngine({ scene, assetBaseUrl: 'https://game.invalid/models/' });
    const options = { id: 'hero', version: '1.0.0' };
    await expect(engine.loadCharacter(options)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    await expect(
      engine.loadCharacter({ ...options, source: '../escape.glb', sha256: sha }),
    ).rejects.toMatchObject({ code: 'INVALID' });
    await expect(engine.loadCharacter({ ...options, source: new Uint8Array(5) })).rejects.toMatchObject({
      code: 'LOAD',
    });
    engine.register({ ...options, type: 'character', source: 'player.glb', sha256: sha });
    expect(mock).not.toHaveBeenCalled();
    await expect(engine.loadCharacter(options)).rejects.toThrow(/offline/);
    const [a, b] = await Promise.all([engine.loadCharacter(options), engine.loadCharacter(options)]);
    expect(mock).toHaveBeenCalledTimes(2);
    expect(a.getBone('Pivot')).not.toBe(b.getBone('Pivot'));
    const ink = a.object3D.getObjectByName('Studio ink')!;
    expect(ink.children.length).toBe(2);
    expect(ink).not.toBe(b.object3D.getObjectByName('Studio ink'));
    const mesh = a.object3D.getObjectByName('Column') as T.SkinnedMesh;
    expect(mesh.material).toBeInstanceOf(T.MeshStandardMaterial);
    expect((mesh.material as T.Material).customProgramCacheKey()).toContain('morphora-anime');
    const outline = ink.getObjectByName('Column') as T.SkinnedMesh;
    expect(outline.skeleton).toBe(mesh.skeleton);
    const releaseInk = vi.fn();
    (outline.material as T.Material).addEventListener('dispose', releaseInk);
    expect(a.expressions).toEqual([]);
    expect(() => a.setExpression('happy')).toThrow(/facial/);
    expect(() => a.blink()).toThrow(/eyelid/);
    expect(() => a.playAnimation('Unknown')).toThrow(/Unknown/);
    a.playAnimation('Nod');
    a.setAnimationSpeed(2);
    engine.update(0.25);
    expect(a.getBone('Pivot')!.position.y).toBeCloseTo(0.05);
    expect(b.getBone('Pivot')!.position.y).toBe(0);
    engine.update(0.5);
    expect(a.getBone('Pivot')!.position.y).toBeCloseTo(0.05);
    a.dispose();
    expect(releaseInk).toHaveBeenCalledTimes(1);
    expect(ink.parent).toBeNull();
    expect(b.object3D.getObjectByName('Studio ink')).toBeDefined();
    b.dispose();
    const pending = engine.loadCharacter(options);
    engine.dispose();
    await expect(pending).rejects.toMatchObject({ code: 'DISPOSED' });
    expect(scene.children).toHaveLength(0);
    expect(Object.values(engine.diagnostics()).every((n) => n === 0)).toBe(true);
  } finally {
    mock.mockRestore();
  }
});

it('rejects invalid morph widths and duplicate tracks', () => {
  const mesh = new T.Mesh();
  mesh.name = 'Face';
  mesh.morphTargetInfluences = [0, 0];
  const track = new T.NumberKeyframeTrack('Face.morphTargetInfluences', [0, 1], [0, 1]);
  expect(() => validateClips(mesh, [new T.AnimationClip('bad', 1, [track])])).toThrow(/target/);
  const valid = new T.NumberKeyframeTrack('Face.morphTargetInfluences', [0, 1], [0, 1, 1, 0]);
  expect(() => validateClips(mesh, [new T.AnimationClip('bad', 1, [valid, valid])])).toThrow(/binding/);
});

it('plays facial presets per actor and interrupts a fade without resetting the other eye', async () => {
  const engine = new MorphoraEngine({scene: new T.Scene()});
  try {
    const source = await fixture(true);
    const actor = await engine.loadCharacter({id:'face',version:'1.0.0',source});
    expect(actor.expressions).toContain('relaxed');
    expect(() => actor.setExpression('unknown')).toThrow(/expression/);
    actor.setExpression('relaxed');
    expect(actor.getMorph('mouthSmileLeft')).toBeCloseTo(.12);
    actor.setExpression('happy', 1, .4);
    engine.update(.2);
    expect(actor.getMorph('mouthSmileLeft')).toBeCloseTo(.46);
    actor.setExpression('blinkLeft');
    expect(actor.getMorph('blinkLeft')).toBe(1);
    expect(actor.getMorph('blinkRight')).toBe(0);
    actor.setExpression('neutral');
    expect(actor.getMorph('blinkLeft')).toBe(0);
  } finally { engine.dispose(); }
});
