import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import {
  CharacterAssembler,
  CharacterInstance,
} from '@character-studio/character-assembler';
import {
  exportCharacterGlb,
  GlbExportResult,
} from '@character-studio/character-exporter';
import { CharacterRuntime } from '@character-studio/character-runtime';

let runtimePromise: Promise<CharacterRuntime> | null = null;
let sharedAssembler: CharacterAssembler | null = null;
const sharedLoader = new AssetLoader();

export async function getCreatorRuntime(): Promise<CharacterRuntime> {
  if (!runtimePromise) {
    runtimePromise = AssetRegistry.fromUrl('/assets/registry.json').then(
      (registry) => new CharacterRuntime(registry, sharedLoader),
    );
  }
  return runtimePromise;
}

export async function getCreatorAssembler(): Promise<CharacterAssembler> {
  if (!sharedAssembler) {
    const runtime = await getCreatorRuntime();
    sharedAssembler = runtime.createAssembler();
  }
  return sharedAssembler;
}

export function getActiveCharacterInstance(): CharacterInstance | null {
  return sharedAssembler?.getInstance() ?? null;
}

export async function exportCurrentCharacterGlb(): Promise<GlbExportResult> {
  const instance = getActiveCharacterInstance();
  if (!instance) {
    throw new Error('No character is currently loaded to export.');
  }
  return exportCharacterGlb(instance);
}

export function getLoaderCacheStats() {
  return sharedLoader.getCacheStats();
}

export function evictUnusedCachedAssets(): number {
  return sharedLoader.evictUnused();
}
