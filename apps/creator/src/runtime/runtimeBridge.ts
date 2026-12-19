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
let sharedLoader = new AssetLoader();

export function withAlexPreview(registry: AssetRegistry): AssetRegistry {
  const variants = [
    ['body_male_alex', 'body_male_alex_v2', 'male_base_v2', 'Alex v2', 'body'],
    ['alex_crew_tee', 'alex_crew_tee_v2', 'crew_tee', 'White crew-neck T-shirt', 'upperClothing'],
    ['alex_academy_shirt', 'alex_academy_shirt_v2', 'academy_shirt', 'Ivory vest & green tie', 'upperClothing'],
    ['alex_charcoal', 'alex_charcoal_v2', 'charcoal', 'Charcoal plaid overshirt', 'upperClothing'],
    ['alex_gakuran', 'alex_gakuran_v2', 'gakuran', 'Gakuran with white shirt', 'upperClothing'],
    ['alex_hoodie', 'alex_hoodie_v2', 'hoodie', 'Black pullover hoodie', 'upperClothing'],
    ['alex_trousers', 'alex_trousers_v2', 'trousers', 'Relaxed charcoal trousers', 'lowerClothing'],
    ['alex_crew_tee', 'alex_shorts_v2', 'shorts', 'Black shorts', 'lowerClothing'],
  ] as const;
  const assets = variants.map(([source, id, file, name, category]) => {
    const base = registry.getById(source, '1.0.0')!;
    // Keep the academy vest on its original v2 model and wardrobe thumbnail.
    const revisedTop = category === 'upperClothing' && file !== 'academy_shirt';
    const path = '/assets/alex-preview/' + (revisedTop || file === 'trousers' ? 'upper-r1/' : '') + file;
    return {
      ...base, id, name, category, version: '2.0.0',
      modelUrl: path + '.glb',
      thumbnailUrl: revisedTop ? path + '-icon.png' : id === 'alex_shorts_v2' ? '/assets/clothing/male/baseShorts.png' : base.thumbnailUrl,
      supportedMorphs: ['academy_shirt', 'charcoal', 'trousers'].includes(file) ? base.supportedMorphs : [...base.supportedMorphs, 'neckThickness'],
      assetQuality: 'temporary_dev',
      limitations: ['Local preview. The lean body and fitted outfit are under review.'],
    };
  });
  return new AssetRegistry({
    libraryVersion: registry.getLibraryVersion(),
    rigVersion: 'humanoid_v1',

    assets: [...assets.map(a=>({...a,shared:registry.getById(a.id)?.shared})), ...registry.getAllAssets().filter(item=>!assets.some(a=>a.id===item.id))],
  });
}

export async function getCreatorRuntime(): Promise<CharacterRuntime> {
  if (!runtimePromise) {
    runtimePromise = AssetRegistry.fromUrl('/assets/registry.json').then(
      async (registry) => {
        if (import.meta.env.DEV) {
          const { NativeLoader, registerCast } = await import('../animeModels/native');
          sharedLoader = new NativeLoader();
          const { registerArticulation } = await import('./articulation');
          return new CharacterRuntime(registerArticulation(registerCast(withAlexPreview(registry))), sharedLoader);
        }
        return new CharacterRuntime(registry, sharedLoader);
      },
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
