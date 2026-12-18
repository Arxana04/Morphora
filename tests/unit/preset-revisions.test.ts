import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';
import * as T from 'three';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { spawnCharacter } from '@character-studio/character-runtime';
import {
  BODY_PRESETS,
  createDefaultCharacterConfig,
  migrateFemaleBodyV1ToV2,
} from '@character-studio/shared-types';
import registryData from '../../assets/registry.json';

it('prints the committed snapshot byte-for-byte on independent runs', () => {
  const expected = fs.readFileSync(
    'styleguard/reference-assets/base-bodies/catalog.json',
    'utf8',
  );
  for (let i = 0; i < 2; i++)
    expect(
      execFileSync(process.execPath, ['scripts/presets.mjs', '--print'], {
        encoding: 'utf8',
      }),
    ).toBe(expected);
});
it('preserves customized V1 channels and fills missing V2 values from the selected shape', () => {
  const old = createDefaultCharacterConfig('female', 'female_strong');
  old.body.morphs = { bodyMass: 0.11, neckThickness: 0 };
  const next = migrateFemaleBodyV1ToV2(old).config;
  expect(next.body.morphs).toEqual({
    ...BODY_PRESETS.find((p) => p.id === 'female_strong')!.morphs,
    ...old.body.morphs,
  });
  expect(old.body.morphs).toEqual({ bodyMass: 0.11, neckThickness: 0 });
});
it('applies each slider once to the actual Anya body and modular clothes and resets hair on replacement', async () => {
  const registry = new AssetRegistry(
    registryData as ConstructorParameters<typeof AssetRegistry>[0],
  );
  const loader = new AssetLoader({
    fetchImpl: async (input) =>
      new Response(fs.readFileSync(String(input).replace(/^\//, ''))),
  });
  const config = migrateFemaleBodyV1ToV2(
    createDefaultCharacterConfig('female'),
  ).config;
  config.slots.hair = { assetId: 'anya_low_twins', assetVersion: '1.0.0' };
  const actor = await spawnCharacter({
    config,
    position: [0, 0, 0],
    registry,
    loader,
  });
  try {
    const assembler = actor.assembler;
    const instance = assembler.getInstance()!;
    const root = instance.object3D;
    const body = root.getObjectByName('AnyaBody') as T.SkinnedMesh;
    const tee = root.getObjectByName('AnyaCrewTee') as T.SkinnedMesh;
    const hair = root.getObjectByName('AnyaLowTwins') as T.SkinnedMesh;
    const arm = body.skeleton.getBoneByName('LeftUpperArm')!;
    const positions = new Set<number>();
    for (const p of BODY_PRESETS.filter((p) => p.gender === 'female')) {
      await assembler.setBody(p.id);
      expect(assembler.getConfiguration().body.assetId).toBe(
        'body_female_anya_v2',
      );
      expect(assembler.getConfiguration().body.proportions).toEqual(
        p.proportions,
      );
      const before = arm.position.clone();
      const vertex = tee.getVertexPosition(10, new T.Vector3());
      for (const [key, value] of Object.entries(p.morphs)) {
        assembler.setMorph(key, value!);
        for (const mesh of [body, tee]) {
          const index = mesh.morphTargetDictionary![key]!;
          expect(mesh.morphTargetInfluences![index]).toBe(value);
        }
      }
      expect(arm.position.toArray()).toEqual(before.toArray());
      expect(tee.getVertexPosition(10, new T.Vector3()).toArray()).toEqual(
        vertex.toArray(),
      );
      positions.add(arm.position.x);
    }
    expect(positions.size).toBeGreaterThan(1);
    const w = (k: string) =>
      hair.morphTargetInfluences![hair.morphTargetDictionary![k]!];
    await assembler.setAsset('upperClothing', 'anya_hoodie_v2');
    expect(w('hoodClearance')).toBe(1);
    assembler.removeAsset('upperClothing');
    expect(w('hoodClearance')).toBe(0);
    const head = body.skeleton.getBoneByName('Head')!;
    head.rotation.y = 0.55;
    instance.hair.update(1 / 60);
    expect(w('turnLeft')).toBeGreaterThan(0);
    instance.hair.reset();
    expect(w('turnLeft')).toBe(0);
    assembler.removeAsset('hair');
    expect(root.getObjectByName('AnyaBody_Hair')!.visible).toBe(true);
    expect(root.getObjectByName('AnyaLowTwins')).toBeUndefined();
  } finally {
    actor.assembler.dispose();
    loader.disposeAll();
  }
}, 30000);
