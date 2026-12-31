import { studioCatalog } from '../../../../scripts/studio-catalog'
import { AssetLoader } from '@character-studio/asset-loader';
import { AssetRegistry } from '@character-studio/asset-registry';
import { CharacterAssembler, CharacterInstance } from '@character-studio/character-assembler';
import { exportCharacterGlb, GlbExportResult } from '@character-studio/character-exporter';
import { CharacterRuntime } from '@character-studio/character-runtime';
import { propManager } from './props';

let runtimePromise: Promise<CharacterRuntime> | null = null;
let sharedAssembler: CharacterAssembler | null = null;
const sharedLoader = new AssetLoader();

export function withAlexPreview(registry: AssetRegistry): AssetRegistry {
  return new AssetRegistry({
    libraryVersion: registry.getLibraryVersion(),
    rigVersion: 'humanoid_v1',
    assets: studioCatalog(registry.getAllAssets()),
  });
}

export async function getCreatorRuntime(): Promise<CharacterRuntime> {
  if (!runtimePromise) {
    const pending = AssetRegistry.fromUrl('/assets/registry.json').then(
      (registry) => new CharacterRuntime(withAlexPreview(registry), sharedLoader),
    );
    runtimePromise = pending;
    // A transient registry fetch failure must not poison the studio until reload.
    pending.catch(() => {
      if (runtimePromise === pending) runtimePromise = null;
    });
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

// Promote the selected card without reloading its skinned meshes or textures.
export function adoptPreview(assembler: CharacterAssembler) {
  if (assembler === sharedAssembler) return;
  sharedAssembler?.dispose();
  sharedAssembler = assembler;
}

export function getActiveCharacterInstance(): CharacterInstance | null {
  return sharedAssembler?.getInstance() ?? null;
}

export async function exportCurrentCharacterGlb(): Promise<GlbExportResult> {
  const instance = getActiveCharacterInstance();
  if (!instance) {
    throw new Error('No character is currently loaded to export.');
  }
  const body = instance.dependencies().find((a) => a.slot === 'body')!;
  const library = await import('./alexMotion');
  const attachments = propManager.attachedClips();
  const idleClips=library.selectedIdles(instance.object3D);
  if(idleClips) return exportCharacterGlb(instance,{mode:'review',idleClips});
  const reviewMotion = library.activeMotion(instance.object3D);
  const { posedMotion, withHands } = await import('./posing');
  if (reviewMotion) return exportCharacterGlb(instance, { mode: 'review', reviewMotion: withHands(instance, reviewMotion), attachments });
  // A hand-made animation or pose goes first. The clip library still comes along.
  const posed = posedMotion(instance);
  const motion = await library.motionFor(body);
  return exportCharacterGlb(instance, { mode: 'review', motion, adapted: await library.adaptedFor(body), attachments, ...(posed && { reviewMotion: posed }) });
}

export function getLoaderCacheStats() {
  return sharedLoader.getCacheStats();
}

export function evictUnusedCachedAssets(): number {
  return sharedLoader.evictUnused();
}
