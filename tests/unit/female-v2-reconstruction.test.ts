import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { exportCharacterGlb, validateExportedGlb } from '@character-studio/character-exporter';
import { spawnCharacter } from '@character-studio/character-runtime';
import { validateHumanoidRig } from '@character-studio/rigging';
import {
  BODY_PRESETS,
  createDefaultCharacterConfig,
  FEMALE_BODY_V2_REVISION,
  migrateFemaleBodyV1ToV2,
} from '@character-studio/shared-types';

const ROOT_DIR = path.resolve(__dirname, '../..');
const REVIEW_DIR = path.join(ROOT_DIR, 'review/anya-v2');

function createReviewDiskFetch(): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const raw = String(input).replace(/^\//, '');
    const mapped = raw.startsWith('assets/review-anya-v2/')
      ? raw.replace('assets/review-anya-v2/', 'review/anya-v2/')
      : raw;
    const filePath = path.join(ROOT_DIR, mapped);
    if (!fs.existsSync(filePath)) {
      return new Response(null, { status: 404 });
    }
    return new Response(fs.readFileSync(filePath), { status: 200 });
  }) as typeof fetch;
}

function createV2ReviewRegistry(): AssetRegistry {
  const baseManifest = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'assets/registry.json'), 'utf8'));
  return new AssetRegistry({
    ...baseManifest,
    assets: [
      ...baseManifest.assets,
      {
        id: 'body_female_anya_v2',
        version: '2.0.0',
        name: 'Anya — Canonical Female Body v2',
        category: 'body',
        gender: ['female'],
        modelUrl: '/assets/review-anya-v2/female_base_v2.glb',
        rigVersion: 'humanoid_v1',
        attachmentType: 'skinned',
        compatibleBodyPresets: [
          'female_petite',
          'female_slim',
          'female_athletic',
          'female_strong',
          'female_full_bodied',
        ],
        supportedMorphs: [
          'bodyMass',
          'muscularity',
          'shoulderWidth',
          'chestWidth',
          'waistWidth',
          'hipWidth',
          'neckThickness',
        ],
        defaultMorphs: {
          bodyMass: 0.24,
          muscularity: 0.26,
          shoulderWidth: 0.36,
          chestWidth: 0.38,
          waistWidth: 0.28,
          hipWidth: 0.42,
          neckThickness: 0.4,
        },
        supportedProportions: [
          'torsoProportion',
          'armProportion',
          'legProportion',
          'neckProportion',
          'handSize',
          'footSize',
        ],
        assetQuality: 'production',
        limitations: [],
        license: { type: 'MIT', source: 'https://github.com/Arxana04/Morphora' },
        status: 'available',
      },
      {
        id: 'anya_crew_tee_v2',
        version: '2.0.0',
        name: 'Anya White Crew-Neck T-Shirt',
        category: 'upperClothing',
        gender: ['female'],
        modelUrl: '/assets/review-anya-v2/crew_tee.glb',
        rigVersion: 'humanoid_v1',
        attachmentType: 'skinned',
        compatibleBodyPresets: [
          'female_petite',
          'female_slim',
          'female_athletic',
          'female_strong',
          'female_full_bodied',
        ],
        supportedMorphs: [
          'bodyMass',
          'muscularity',
          'shoulderWidth',
          'chestWidth',
          'waistWidth',
          'hipWidth',
          'neckThickness',
        ],
        defaultMorphs: {},
        assetQuality: 'production',
        limitations: [],
        license: { type: 'MIT', source: 'https://github.com/Arxana04/Morphora' },
        status: 'available',
      },
      {
        id: 'anya_shorts_v2',
        version: '2.0.0',
        name: 'Anya Neutral Black Shorts',
        category: 'lowerClothing',
        gender: ['female'],
        modelUrl: '/assets/review-anya-v2/shorts.glb',
        rigVersion: 'humanoid_v1',
        attachmentType: 'skinned',
        compatibleBodyPresets: [
          'female_petite',
          'female_slim',
          'female_athletic',
          'female_strong',
          'female_full_bodied',
        ],
        supportedMorphs: [
          'bodyMass',
          'muscularity',
          'shoulderWidth',
          'chestWidth',
          'waistWidth',
          'hipWidth',
          'neckThickness',
        ],
        defaultMorphs: {},
        assetQuality: 'production',
        limitations: [],
        license: { type: 'MIT', source: 'https://github.com/Arxana04/Morphora' },
        status: 'available',
      },
    ],
  });
}

describe('Anya female_base_v2 Reconstruction & Migration', () => {
  it('spawns female_base_v2 via CharacterRuntime with 7 morphs (including neckThickness), hair, and modular garments, and passes GLB export round-trip', async () => {
    const registry = createV2ReviewRegistry();
    const loader = new AssetLoader({ fetchImpl: createReviewDiskFetch() });

    const v1Config = createDefaultCharacterConfig('female', 'female_slim');
    const migrated = migrateFemaleBodyV1ToV2(v1Config);
    expect(migrated.migrated).toBe(true);
    expect(migrated.targetBodyVersion).toBe(FEMALE_BODY_V2_REVISION);
    expect(migrated.warnings.length).toBeGreaterThanOrEqual(3);

    const spawned = await spawnCharacter({
      config: migrated.config,
      position: [0, 0, 0],
      registry,
      loader,
    });

    const rig = validateHumanoidRig(spawned.object3D);
    expect(rig.valid).toBe(true);
    expect(rig.errors).toEqual([]);
    expect(rig.allBones).toHaveLength(62);

    // Body + modular crew tee + modular shorts = 3 skinned meshes; hair is attached under Head
    expect(rig.skinnedMeshes).toHaveLength(3);
    const hairMesh = spawned.object3D.getObjectByName('AnyaBody_Hair') as THREE.Mesh | undefined;
    expect(hairMesh?.isMesh).toBe(true);
    expect(hairMesh?.parent?.name).toBe('Head');

    expect(spawned.capabilities.supportedMorphs).toEqual(
      expect.arrayContaining([
        'bodyMass',
        'muscularity',
        'shoulderWidth',
        'chestWidth',
        'waistWidth',
        'hipWidth',
        'neckThickness',
      ]),
    );
    expect(spawned.capabilities.unsupportedMorphs).toEqual([]);

    // Exercise neckThickness and height scaling
    spawned.assembler.setMorph('neckThickness', 0.65);
    spawned.assembler.setHeight(1.64);
    const box = spawned.getBoundingBox();
    expect(box.max.y - box.min.y).toBeCloseTo(1.64, 1);
    expect(Math.abs(box.min.y)).toBeLessThan(0.02);

    // GLB Export & Round-trip validation
    const exported = await exportCharacterGlb(spawned);
    expect(exported.byteLength).toBeGreaterThan(100_000);
    const report = await validateExportedGlb(exported.buffer);
    expect(report.valid).toBe(true);
    expect(report.boneCount).toBe(62);
    expect(report.skinnedMeshCount).toBe(3);
    expect(report.morphTargetNames).toContain('neckThickness');
    expect(report.morphInfluences.neckThickness).toBeCloseTo(0.65, 2);

    spawned.dispose();
    loader.disposeAll();
  });

  it('validates collision_proxies.json, regions.json, and non-destructive male config handling', () => {
    const male = createDefaultCharacterConfig('male', 'male_lean');
    const maleRes = migrateFemaleBodyV1ToV2(male);
    expect(maleRes.migrated).toBe(false);
    expect(maleRes.warnings).toEqual([]);

    const proxies = JSON.parse(fs.readFileSync(path.join(REVIEW_DIR, 'collision_proxies.json'), 'utf8'));
    expect(proxies.version).toBe('female_base_v2');
    expect(proxies.capsules.length).toBeGreaterThanOrEqual(15);

    const regions = JSON.parse(fs.readFileSync(path.join(REVIEW_DIR, 'regions.json'), 'utf8'));
    expect(Object.keys(regions)).toEqual(
      expect.arrayContaining(['torso', 'hip', 'shoulder', 'neck', 'arm', 'hand', 'finger', 'leg', 'foot', 'toe']),
    );
    expect(BODY_PRESETS.filter((p) => p.gender === 'female')).toHaveLength(5);
  });
});
