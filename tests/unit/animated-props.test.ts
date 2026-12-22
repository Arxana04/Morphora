import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as T from 'three';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { exportCharacterGlb } from '@character-studio/character-exporter';
import { spawnCharacter } from '@character-studio/character-runtime';
import { createDefaultCharacterConfig } from '@character-studio/shared-types';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import { PropManager } from '../../apps/creator/src/runtime/props';
import { makeAnimatedFlagGlb } from './glb-fixture';
import manifest from '../../assets/registry.json';

const flag = () => makeAnimatedFlagGlb();
/** World position of the flag's top edge, through its skin. */
function tip(root: T.Object3D) {
  let mesh: T.SkinnedMesh | undefined;
  root.updateMatrixWorld(true);
  root.traverse((o) => { if (o instanceof T.SkinnedMesh && o.geometry.attributes.position!.count < 200) mesh = o; });
  const p = mesh!.geometry.attributes.position!, v = new T.Vector3();
  let top = 0;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > p.getY(top)) top = i;
  return mesh!.getVertexPosition(top, v).applyMatrix4(mesh!.matrixWorld).clone();
}

it('plays, pauses and resumes an imported animated model', async () => {
  const props = new PropManager(), mount = new T.Group();
  props.bind(mount, {});
  const added = await props.add(flag(), { name: 'Flag', source: 'upload' });
  expect(added).toMatchObject({ animated: true, playing: true });
  const start = tip(mount);
  props.tick(0.25);
  const bent = tip(mount);
  expect(bent.distanceTo(start)).toBeGreaterThan(0.1);
  props.update(added.id, { playing: false });
  props.tick(0.3);
  expect(tip(mount).distanceTo(bent)).toBeLessThan(1e-6);
  props.update(added.id, { playing: true });
  props.tick(0.3);
  expect(tip(mount).distanceTo(bent)).toBeGreaterThan(0.01);
  props.clear();
  expect(mount.children).toHaveLength(0);
});

it('keeps a model with humanoid bone names away from the character, and exports its motion', async () => {
  const registry = withAlexPreview(new AssetRegistry(manifest));
  const loader = new AssetLoader({ fetchImpl: async (input) => new Response(new Uint8Array(readFileSync(String(input).replace(/^\//, '')))) });
  const config = createDefaultCharacterConfig('female', 'female_slim');
  config.body.assetId = 'body_female_anya_v2';
  config.body.assetVersion = '2.0.0';
  const actor = await spawnCharacter({ registry, loader, config });
  const root = actor.object3D, mount = new T.Group();
  mount.add(root);
  const props = new PropManager();
  props.bind(mount, actor.boneMap);
  const beside = await props.add(flag(), { name: 'Beside', source: 'upload' });
  expect(props.attachedClips()).toHaveLength(0);
  await props.add(flag(), { name: 'Held', placement: 'hand_r', source: 'upload' });
  const clips = props.attachedClips();
  expect(clips).toHaveLength(1);
  let heads = 0;
  mount.traverse((o) => { if (o.name === 'Head') heads++; });
  expect(heads).toBe(1);
  const head = actor.boneMap.Head!.quaternion.clone();
  props.tick(0.25);
  expect(actor.boneMap.Head!.quaternion.angleTo(head)).toBe(0);

  const { buffer } = await exportCharacterGlb(actor, { mode: 'review', attachments: clips });
  const size = new DataView(buffer).getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, size)));
  const clip = gltf.animations.find((a: { name: string }) => a.name === clips[0]!.name);
  expect(clip.channels.length).toBeGreaterThan(0);
  const target = gltf.nodes[clip.channels[0].target.node];
  expect(target.name).toMatch(/^prop_/);
  await expect(exportCharacterGlb(actor, { mode: 'production', attachments: clips })).rejects.toThrow('review mode');
  expect(beside.animated).toBe(true);
});
