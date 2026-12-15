import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AssetRegistry } from '@character-studio/asset-registry';
import {
  exportCharacterConfigJson,
  importCharacterConfigJson,
} from '@character-studio/character-exporter';
import {
  createDefaultCharacterConfig,
  getPresetsForGender,
  sanitizeDisplayText,
  SECURITY_LIMITS,
} from '@character-studio/shared-types';

const ROOT_DIR = path.resolve(__dirname, '../..');

describe('Character Schema & Asset Registry', () => {
  it('validates assets/registry.json and exposes male and female body presets', () => {
    const rawManifest = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'assets/registry.json'), 'utf8'),
    );
    const registry = new AssetRegistry(rawManifest);

    expect(registry.getLibraryVersion()).toBe('1.0.0');
    const maleBodies = registry.listAvailableByCategory('body', 'male');
    const femaleBodies = registry.listAvailableByCategory('body', 'female');
    expect(maleBodies.length).toBeGreaterThanOrEqual(1);
    expect(femaleBodies.length).toBeGreaterThanOrEqual(1);

    expect(getPresetsForGender('male')).toHaveLength(5);
    expect(getPresetsForGender('female')).toHaveLength(5);
  });

  it('rejects unsafe asset URLs in registry manifests', () => {
    expect(
      () =>
        new AssetRegistry({
          libraryVersion: '1.0.0',
          rigVersion: 'humanoid_v1',
          assets: [
            {
              id: 'evil_asset',
              version: '1.0.0',
              name: 'Bad Asset',
              category: 'body',
              gender: ['male'],
              modelUrl: 'javascript:alert(1)',
              rigVersion: 'humanoid_v1',
              attachmentType: 'skinned',
              compatibleBodyPresets: ['male_lean'],
              supportedMorphs: [],
              defaultMorphs: {},
              assetQuality: 'temporary_dev',
              license: { type: 'test', source: 'test' },
              status: 'available',
            },
          ],
        }),
    ).toThrow(/unsafe/i);
  });

  it('round-trips valid CharacterConfig JSON and rejects malformed or oversized JSON', () => {
    const config = createDefaultCharacterConfig('female', 'female_athletic');
    const json = exportCharacterConfigJson(config);
    const reimported = importCharacterConfigJson(json);

    expect(reimported.gender).toBe('female');
    expect(reimported.body.preset).toBe('female_athletic');
    expect(reimported.rig.version).toBe('humanoid_v1');

    expect(() => importCharacterConfigJson('{not valid json')).toThrow(/Malformed JSON/);
    expect(() => importCharacterConfigJson('{"schemaVersion": 99}')).toThrow(
      /Unsupported character schemaVersion/,
    );
    expect(() =>
      importCharacterConfigJson(
        JSON.stringify({ ...config, appearance: { skinTone: 'red' } }),
      ),
    ).toThrow(/Invalid character configuration/);

    const huge = JSON.stringify({ data: 'a'.repeat(SECURITY_LIMITS.maxJsonBytes + 10) });
    expect(() => importCharacterConfigJson(huge)).toThrow(/exceeds maximum size/);
  });

  it('sanitizes HTML injection characters from display text', () => {
    expect(sanitizeDisplayText('<script>alert(1)</script>Hero')).toBe('scriptalert(1)/scriptHero');
  });
});
