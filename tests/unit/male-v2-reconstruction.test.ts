import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import {
  exportCharacterGlb,
  validateExportedGlb,
} from '@character-studio/character-exporter';
import { spawnCharacter } from '@character-studio/character-runtime';
import { validateHumanoidRig } from '@character-studio/rigging';
import {
  createDefaultCharacterConfig,
  migrateMaleBodyV1ToV2,
} from '@character-studio/shared-types';

const review = path.resolve(__dirname, '../../review/alex-v2');
describe('Alex v2 candidate', () => {
  it('retains the v1 save, custom settings and historical asset versions', () => {
    const v1 = createDefaultCharacterConfig('male', 'male_lean');
    v1.body.height = 1.72;
    v1.body.morphs.bodyMass = 0.15;
    v1.slots.upperClothing = {
      assetId: 'alex_charcoal',
      assetVersion: '1.0.0',
    };
    const original = structuredClone(v1);
    const result = migrateMaleBodyV1ToV2(v1);
    expect(v1).toEqual(original);
    expect(result.migrated).toBe(true);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.config.body.height).toBe(1.72);
    expect(result.config.body.morphs.bodyMass).toBe(0.15);
    expect(migrateMaleBodyV1ToV2(result.config).migrated).toBe(false);
    expect(
      migrateMaleBodyV1ToV2(createDefaultCharacterConfig('female')).migrated,
    ).toBe(false);
  });

  it.each(['alex_crew_tee', 'alex_academy_shirt', 'alex_charcoal'])(
    'keeps %s and trousers on the editor rig when switching to v2',
    async (shirt) => {
      const registry = withAlexPreview(new AssetRegistry(JSON.parse(
        fs.readFileSync(path.resolve(review, '../../assets/registry.json'), 'utf8'),
      )));
      const loader = new AssetLoader({
        fetchImpl: async (url) => new Response(
          fs.readFileSync(path.join(review, 'creator-dev', path.basename(String(url)))),
        ),
      });
      const original = createDefaultCharacterConfig('male', 'male_lean');
      original.slots.upperClothing = { assetId: shirt, assetVersion: '1.0.0' };
      original.slots.lowerClothing = { assetId: 'alex_trousers', assetVersion: '1.0.0' };
      const { config } = migrateMaleBodyV1ToV2(original);
      expect(config.slots.upperClothing?.assetId).toBe(shirt + '_v2');
      expect(config.slots.lowerClothing?.assetId).toBe('alex_trousers_v2');
      const actor = await spawnCharacter({ config, registry, loader });
      try {
        const rig = validateHumanoidRig(actor.object3D);
        expect(rig.errors).toEqual([]);
        expect(rig.skinnedMeshes).toHaveLength(3);
        const glb = await exportCharacterGlb(actor);
        const report = await validateExportedGlb(glb.buffer);
        expect(report.valid).toBe(true);
        expect(report.skinnedMeshCount).toBe(3);
      } finally {
        actor.dispose();
        loader.disposeAll();
      }
    }, 60000,
  );

  it('assembles the review outfit and exports one complete humanoid rig', async () => {
    const base = JSON.parse(
      fs.readFileSync(path.join(review, 'registry-v1.json'), 'utf8'),
    );
    const variants = [
      ['body_male_alex_v2', 'body', 'male_base_v2'],
      ['alex_crew_tee_v2', 'upperClothing', 'crew_tee'],
      ['alex_shorts_v2', 'lowerClothing', 'shorts'],
    ].map(([id, category, file]) => {
      const source = base.assets[category === 'body' ? 0 : 1];
      return {
        ...source,
        id,
        category,
        version: '2.0.0',
        modelUrl: '/assets/review-alex-v2/' + file + '.glb',
        supportedMorphs: [...source.supportedMorphs, 'neckThickness'],
        limitations: ['Review candidate'],
      };
    });
    const registry = new AssetRegistry({
      ...base,
      assets: [...base.assets, ...variants],
    });
    const loader = new AssetLoader({
      fetchImpl: async (url) =>
        new Response(
          fs.readFileSync(path.join(review, path.basename(String(url)))),
        ),
    });
    const { config } = migrateMaleBodyV1ToV2(
      createDefaultCharacterConfig('male', 'male_lean'),
    );
    const actor = await spawnCharacter({ config, registry, loader });
    try {
      const rig = validateHumanoidRig(actor.object3D);
      expect(rig.errors).toEqual([]);
      expect(rig.allBones).toHaveLength(62);
      expect(rig.skinnedMeshes).toHaveLength(3);
      expect(
        actor.object3D.getObjectByName('AlexBody_Hair')?.parent?.name,
      ).toBe('Head');
      const bounds = actor.getBoundingBox();
      expect(bounds.min.y).toBeCloseTo(0, 2);
      expect(bounds.max.y).toBeCloseTo(1.7, 2);
      actor.assembler.setMorph('neckThickness', 0.25);
      const glb = await exportCharacterGlb(actor);
      const report = await validateExportedGlb(glb.buffer);
      expect(report.valid).toBe(true);
      expect(report.boneCount).toBe(62);
      expect(report.skinnedMeshCount).toBe(3);
      expect(report.morphInfluences.neckThickness).toBeCloseTo(0.25, 2);
    } finally {
      actor.dispose();
      loader.disposeAll();
    }
  }, 60000);
});
