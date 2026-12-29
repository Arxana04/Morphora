import fs from 'node:fs';
import path from 'node:path';
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { spawnCharacter } from '@character-studio/character-runtime';
import { createDefaultCharacterConfig, migrateMaleBodyV1ToV2 } from '@character-studio/shared-types';
import { withAlexPreview } from '../../apps/creator/src/runtime/runtimeBridge';
import type { BrushSettings, SymmetrySettings } from '../../apps/creator/src/mesh-sculpt/types';

const ROOT_DIR = path.resolve(__dirname, '../..');

export function createLocalAssetLoader(): { registry: AssetRegistry; loader: AssetLoader } {
  const baseManifest = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'assets/registry.json'), 'utf8'),
  );
  const registry = withAlexPreview(new AssetRegistry(baseManifest));
  const loader = new AssetLoader({
    fetchImpl: (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/assets/alex-preview/upper-r1/')) {
        const rel = url.replace('/assets/alex-preview/upper-r1/', '');
        const filePath = path.join(ROOT_DIR, 'review/alex-v2/upper-r1/models', rel);
        return fs.existsSync(filePath)
          ? new Response(fs.readFileSync(filePath), { status: 200 })
          : new Response(null, { status: 404 });
      }
      if (url.startsWith('/assets/alex-preview/')) {
        const rel = url.replace('/assets/alex-preview/', '');
        const filePath = path.join(ROOT_DIR, 'review/alex-v2/creator-dev', rel);
        return fs.existsSync(filePath)
          ? new Response(fs.readFileSync(filePath), { status: 200 })
          : new Response(null, { status: 404 });
      }
      const rel = url.replace(/^\//, '');
      const filePath = path.join(ROOT_DIR, rel);
      return fs.existsSync(filePath)
        ? new Response(fs.readFileSync(filePath), { status: 200 })
        : new Response(null, { status: 404 });
    }) as typeof fetch,
  });
  return { registry, loader };
}

export async function spawnAlexV2(registry: AssetRegistry, loader: AssetLoader) {
  const base = createDefaultCharacterConfig('male', 'male_lean');
  const { config } = migrateMaleBodyV1ToV2(base);
  return spawnCharacter({ config, registry, loader });
}

export async function spawnAnyaV2(registry: AssetRegistry, loader: AssetLoader) {
  const config = createDefaultCharacterConfig('female', 'female_slim');
  config.body.assetId = 'body_female_anya_v2';
  config.body.assetVersion = '2.0.0';
  config.body.morphs = { ...config.body.morphs, neckThickness: 0.4 };
  config.slots.upperClothing = { assetId: 'anya_hoodie_v2', assetVersion: '2.0.0' };
  config.slots.lowerClothing = { assetId: 'anya_shorts_v2', assetVersion: '2.0.0' };
  config.slots.hair = { assetId: 'anya_low_twins', assetVersion: '1.0.0' };
  return spawnCharacter({ config, registry, loader });
}

export const DEFAULT_BRUSH: BrushSettings = {
  radius: 0.06,
  strength: 0.75,
  falloff: 'smooth',
  hardness: 0.25,
  spacing: 0.15,
  pressureSensitivity: false,
  inverted: false,
  frontFacingOnly: false,
  connectedOnly: true,
  axisConstraint: 'free',
  precisionMode: false,
};

export const DEFAULT_SYM: SymmetrySettings = {
  enabled: true,
  toleranceMm: 8.0,
  centerlineLock: true,
  centerlineThresholdMm: 2.0,
};

