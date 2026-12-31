import { createDefaultCharacterConfig } from '@character-studio/shared-types';
import { getCreatorRuntime } from '../runtime/runtimeBridge';
import { useCreatorStore } from '../store/useCreatorStore';

export async function enterBeastStudio(signal: AbortSignal) {
  const runtime = await getCreatorRuntime();
  // Another character may have been opened while the registry was loading. Keep that one.
  if (signal.aborted || useCreatorStore.getState().hasEnteredStudio) return;
  const body = runtime.registry.getById('beast_hybrid_v1', '1.0.0');
  if (!body) throw Error('Beast Hybrid V1 is missing from the asset registry.');
  const config = createDefaultCharacterConfig('male', 'male_lean');
  config.name = body.name;
  config.body.assetId = body.id;
  config.body.assetVersion = body.version;
  config.body.height = 2.2;
  config.body.morphs = { ...body.defaultMorphs };
  config.slots.upperClothing = null;
  config.appearance.skinTone = '#DCC1A9';
  const studio = useCreatorStore.getState();
  studio.setSelectedCategory('body');
  studio.loadNewConfig(config, { clearHistory: true, markSaved: true });
}
