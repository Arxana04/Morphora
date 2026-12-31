import { idles, ninjaIdle } from '../../apps/creator/src/aniguard/idle';
import { ninjaSprint } from '../../apps/creator/src/aniguard/ninja';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { spawnCharacter } from '@character-studio/character-runtime';
import { createDefaultCharacterConfig } from '@character-studio/shared-types';
import { anyaPreviewClips, parseMotionClips } from '../../apps/creator/src/runtime/alexMotion';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import manifest from '../../assets/registry.json';

it('samples every Anya wardrobe piece on all five clips without changing the source motion', async () => {
  const registry = withAlexPreview(new AssetRegistry(manifest));
  const loader = new AssetLoader({
    fetchImpl: async (input) =>
      new Response(new Uint8Array(readFileSync(String(input).replace(/^\//, '')))),
  });
  const bytes = readFileSync('review/alex-v2/creator-dev/Alex-motion.glb');
  const buffer = Uint8Array.from(bytes).buffer;
  const animations = await parseMotionClips(buffer);
  const full = await new GLTFLoader().parseAsync(buffer, '');
  const tracks = (clips: T.AnimationClip[]) => clips.map((clip) => clip.tracks.map((t) => t.name));
  expect(tracks(animations)).toEqual(tracks(full.animations));
  const source = animations[0]!.tracks.find((t) => t.name === 'LeftUpperArm.quaternion')!;
  const before = source.values.slice();
  const clips = anyaPreviewClips(animations);
  expect(clips.map((c) => c.name)).toEqual([
    'Idle',
    'Walk_Forward',
    'Run_Forward',
    'Sprint_Forward',
    'Jump',
  ]);
  expect(source.values).toEqual(before);
  const items = (category: 'upperClothing' | 'lowerClothing') =>
    registry
      .listAvailableByCategory(category, 'female')
      .filter((m) => m.id.startsWith('anya_'))
      .map((m) => ({ assetId: m.id, assetVersion: m.version }));
  const tops = items('upperClothing'),
    bottoms = items('lowerClothing');
  expect(tops).toHaveLength(7);
  expect(bottoms).toHaveLength(6);
  const v = new T.Vector3();
  for (const top of tops)
    for (const bottom of bottoms)
      for (const twins of [false, true]) {
        const config = createDefaultCharacterConfig('female', 'female_slim');
        config.body.assetId = 'body_female_anya_v2';
        config.body.assetVersion = '2.0.0';
        config.slots.upperClothing = top;
        config.slots.lowerClothing = bottom;
        config.slots.hair = !twins ? null : { assetId: 'anya_low_twins', assetVersion: '1.0.0' };
        const actor = await spawnCharacter({ registry, loader, config });
        const root = actor.object3D;
        const mixer = new T.AnimationMixer(root);
        const skins: T.SkinnedMesh[] = [];
        root.traverseVisible((o) => {
          if (o instanceof T.SkinnedMesh) skins.push(o);
        });
        expect(skins.length).toBeGreaterThanOrEqual(!twins ? 3 : 4);
        expect(root.getObjectByName('AnyaBody_Hair')?.visible).toBe(!twins);
        for (const skin of skins) {
          expect(skin.skeleton.bones.every((b) => actor.allBones.includes(b))).toBe(true);
          const clearance = skin.morphTargetDictionary?.hoodClearance;
          if (clearance !== undefined)
            expect(skin.morphTargetInfluences![clearance]).toBe(
              /hoodie|circuit|garden/.test(top.assetId) ? 1 : 0,
            );
        }
        const knee = actor.boneMap.LeftLowerLeg!;
        const rest = knee.quaternion.clone();
        for (const clip of [
          ...clips,
          ninjaSprint(animations, root),
          ...idles.map((id) => ninjaIdle(root, id)),
        ]) {
          mixer.clipAction(clip).play();
          let bend = 0;
          for (const t of [0.1, 0.25, 0.4, 0.6, 0.8]) {
            mixer.setTime(clip.duration * t);
            root.updateMatrixWorld(true);
            bend = Math.max(bend, knee.quaternion.angleTo(rest));
            for (const mesh of skins) {
              const count = mesh.geometry.attributes.position!.count;
              for (let j = 0; j < count; j += Math.ceil(count / 48)) {
                mesh.getVertexPosition(j, v).applyMatrix4(mesh.matrixWorld);
                if (!(v.lengthSq() < 9))
                  throw new Error(clip.name + ' invalid vertex on ' + mesh.name);
              }
            }
          }
          if (clip.name !== 'Idle') expect(bend).toBeGreaterThan(0.15);
          mixer.stopAllAction();
          expect(knee.quaternion.angleTo(rest)).toBeLessThan(0.001);
        }
        mixer.uncacheRoot(root);
        actor.dispose();
      }
}, 30000);
