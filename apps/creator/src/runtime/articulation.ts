import { AssetRegistry } from '@character-studio/asset-registry';
import type { CharacterConfig } from '@character-studio/shared-types';

export const articulationVersion = '2.1.0';
const files = new Map([
  ['body_male_alex_v2', 'male_base_v2'],
  ...['crew_tee', 'academy_shirt', 'hoodie', 'charcoal', 'gakuran'].map(
    (file) => ['alex_' + file + '_v2', file] as const,
  ),
]);

// These assets are explicitly selected as a matched set. Keep the ordinary
// gallery and the shared library on their original, pinned revisions.
class PreviewRegistry extends AssetRegistry {
  override listAvailableByCategory(...args: Parameters<AssetRegistry['listAvailableByCategory']>) {
    return super
      .listAvailableByCategory(...args)
      .filter((a) => !files.has(a.id) || a.version !== articulationVersion);
  }
}

export function registerArticulation(registry: AssetRegistry) {
  const assets = registry.getAllAssets();
  return new PreviewRegistry({
    libraryVersion: registry.getLibraryVersion(),
    rigVersion: 'humanoid_v1',
    assets: [
      ...assets,
      ...Array.from(files, ([id, file]) => ({
        ...registry.getById(id, '2.0.0')!,
        shared: undefined,
        version: articulationVersion,
        modelUrl: '/assets/alex-preview/articulation-r1/' + file + '.glb',
        limitations: ['Experimental pose correctives. Visual review pending.'],
      })),
    ],
  });
}

export function switchArticulation(config: CharacterConfig) {
  const next = structuredClone(config);
  if (next.body.assetId !== 'body_male_alex_v2') return next;
  const version = next.body.assetVersion === articulationVersion ? '2.0.0' : articulationVersion;
  next.body.assetVersion = version;
  const shirt = next.slots.upperClothing;
  if (shirt && files.has(shirt.assetId)) shirt.assetVersion = version;
  return next;
}
