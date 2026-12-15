import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import {
  exportCharacterGlb,
  validateExportedGlb,
} from '@character-studio/character-exporter';
import { spawnCharacter } from '@character-studio/character-runtime';
import { createDefaultCharacterConfig } from '@character-studio/shared-types';

const ROOT_DIR = path.resolve(__dirname, '../..');

function createDiskFetch(): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input).replace(/^\//, '');
    const filePath = path.join(ROOT_DIR, url);
    if (!fs.existsSync(filePath)) {
      return new Response(null, { status: 404 });
    }
    return new Response(fs.readFileSync(filePath), { status: 200 });
  }) as typeof fetch;
}

describe('CharacterAssembler, Runtime & GLB Export Round-Trip', () => {
  it('spawns character, applies morphs/height/presets, and preserves skeleton & morphs in GLB export', async () => {
    const rawManifest = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'assets/registry.json'), 'utf8'),
    );
    const registry = new AssetRegistry(rawManifest);
    const loader = new AssetLoader({ fetchImpl: createDiskFetch() });

    const config = createDefaultCharacterConfig('male', 'male_lean');
    const spawned = await spawnCharacter({
      config,
      position: [0, 0, 0],
      registry,
      loader,
    });

    const shirt = spawned.object3D.getObjectByName('CrewTee') as THREE.SkinnedMesh;
    expect(shirt.isSkinnedMesh).toBe(true);
    expect(shirt.skeleton.bones.every(bone => spawned.allBones.includes(bone))).toBe(true);
    expect(shirt.skeleton.bones).toContain(spawned.boneMap.LeftUpperArm);
    expect(shirt.skeleton.bones).toContain(spawned.boneMap.RightUpperArm);

    // Supported vs unsupported morphs
    expect(spawned.capabilities.supportedMorphs).toContain('muscularity');
    expect(spawned.capabilities.unsupportedMorphs).toContain('neckThickness');

    spawned.assembler.setMorph('muscularity', 0.88);
    spawned.assembler.setMorph('neckThickness', 0.99); // Must be ignored cleanly
    expect(spawned.assembler.getConfiguration().body.morphs.neckThickness).toBeUndefined();

    // World height accuracy & grounding at Y=0
    spawned.assembler.setHeight(1.92);
    const box = spawned.getBoundingBox();
    const measuredHeight = box.max.y - box.min.y;
    expect(measuredHeight).toBeGreaterThan(1.75);
    expect(Math.abs(box.min.y)).toBeLessThan(0.05);

    await spawned.assembler.setAsset('upperClothing', 'alex_academy_shirt');
    const academy = spawned.object3D.getObjectByName('AcademyShirt') as THREE.SkinnedMesh;
    expect(spawned.object3D.getObjectByName('CrewTee')).toBeUndefined();
    expect(academy.morphTargetInfluences![academy.morphTargetDictionary!.armFit!]).toBe(1);
    expect(academy.skeleton.bones.every(bone => spawned.allBones.includes(bone))).toBe(true);
    expect(academy.morphTargetInfluences![academy.morphTargetDictionary!.muscularity!]).toBeCloseTo(0.88);
    expect(spawned.assembler.getConfiguration().slots.upperClothing?.assetId).toBe('alex_academy_shirt');

    // GLB Export + round-trip import verification
    const exported = await exportCharacterGlb(spawned);
    expect(exported.byteLength).toBeGreaterThan(10_000);

    const report = await validateExportedGlb(exported.buffer);
    expect(report.valid).toBe(true);
    expect(report.skinnedMeshCount).toBe(3); // skin, shorts, modular shirt
    expect(report.boneCount).toBe(spawned.allBones.length);
    expect(report.morphTargetNames).toContain('muscularity');
    expect(report.morphInfluences.armFit).toBe(1);
    expect(report.morphInfluences.muscularity).toBeCloseTo(0.88, 2);

    // Re-equipping a top must preserve the current body morphs.
    await spawned.assembler.setAsset('upperClothing', 'alex_crew_tee');
    const equipped = spawned.object3D.getObjectByName('CrewTee') as THREE.SkinnedMesh;
    expect(equipped).not.toBe(shirt);
    expect(equipped.morphTargetInfluences![equipped.morphTargetDictionary!.muscularity!]).toBeCloseTo(0.88);

    // Preset switch to female
    await spawned.assembler.setBody('female_petite');
    expect(spawned.assembler.getConfiguration().gender).toBe('female');
    expect(spawned.assembler.getConfiguration().slots.upperClothing).toBeNull();

    spawned.dispose();
    loader.disposeAll();
  });

  it('rejects reconstruction when referenced assetId is missing instead of silent substitution', async () => {
    const rawManifest = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'assets/registry.json'), 'utf8'),
    );
    const registry = new AssetRegistry(rawManifest);
    const loader = new AssetLoader({ fetchImpl: createDiskFetch() });

    const config = createDefaultCharacterConfig('male', 'male_lean');
    config.body.assetId = 'nonexistent_body_asset';

    await expect(
      spawnCharacter({ config, registry, loader }),
    ).rejects.toThrow(/Missing body asset/);
  });
});
