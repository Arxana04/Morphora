// Studio operations shared by the UI and the AI-agent command handlers, so an
// agent edit goes through exactly the same rules as a click.
import { isAdultTemplate, isRiggedBody } from '@character-studio/shared-types';
import type { AssetMetadata, BodyPresetId, CharacterConfig, Gender } from '@character-studio/shared-types';
import { useCreatorStore } from '../store/useCreatorStore';
import { getCreatorRuntime } from './runtimeBridge';

/** Body asset a fresh character of this gender should use. */
export async function preferredBody(gender: Gender): Promise<AssetMetadata | undefined> {
  const runtime = await getCreatorRuntime();
  const bodies = runtime.registry.listAvailableByCategory('body', gender);
  return gender === 'female' ? bodies.find((b) => b.id === 'body_female_anya_v2') ?? bodies[0] : bodies[0];
}

export async function enterStudio(gender: Gender): Promise<void> {
  const { enterStudioWithGender } = useCreatorStore.getState();
  try {
    const body = await preferredBody(gender);
    enterStudioWithGender(gender, body?.id, body?.version);
  } catch {
    enterStudioWithGender(gender);
  }
}

export async function changeGender(gender: Gender): Promise<void> {
  const { setGender } = useCreatorStore.getState();
  try {
    const body = await preferredBody(gender);
    setGender(gender, body?.id, body?.version);
  } catch {
    setGender(gender);
  }
}

export async function changeBodyPreset(presetId: BodyPresetId): Promise<void> {
  const { config, setBodyPreset } = useCreatorStore.getState();
  try {
    const runtime = await getCreatorRuntime();
    const bodies = runtime.registry.listAvailableByCategory('body', config.gender);
    const body =
      (config.gender === 'female'
        && !isAdultTemplate(config.body.assetId)
        ? bodies.find((b) => b.id === 'body_female_anya_v2' && b.compatibleBodyPresets.includes(presetId))
        : bodies.find((b) => b.id === config.body.assetId && b.compatibleBodyPresets.includes(presetId))) ??
      runtime.registry.getBodyAssetForPreset(config.gender, presetId);
    const incompatible = (slot: 'upperClothing' | 'lowerClothing' | 'hair') => {
      const ref = config.slots[slot];
      const item = ref && runtime.registry.getById(ref.assetId, ref.assetVersion);
      return !!item && !runtime.registry.isCompatibleWithPreset(item, presetId);
    };
    setBodyPreset(presetId, body?.id, body?.version, incompatible('upperClothing'),
      { hair: incompatible('hair'), pants: incompatible('lowerClothing') });
  } catch {
    setBodyPreset(presetId);
  }
}

/** Bodies a character of this gender can use, in picker order. The V1 bodies stay for old saves only. */
export async function listBodies(gender: Gender): Promise<AssetMetadata[]> {
  const { registry } = await getCreatorRuntime();
  return registry.listAvailableByCategory('body', gender).filter((b) => isRiggedBody(b.id));
}

/** Moves the character onto another base mesh, keeping its name, shape, hair design, outfit design and pose. */
export async function changeBodyTemplate(body: AssetMetadata): Promise<void> {
  useCreatorStore.getState().setBodyTemplate(body.id, body.version);
}

/** Clothing the current body can wear, in picker order. */
export async function listClothing(
  category: 'upperClothing' | 'lowerClothing' | 'hair' | 'accessories' | 'footwear',
  config: CharacterConfig = useCreatorStore.getState().config,
): Promise<AssetMetadata[]> {
  const { registry } = await getCreatorRuntime();
  const adult = isAdultTemplate(config.body.assetId);
  const alexPreview = config.body.assetId === 'body_male_alex_v2';
  return registry
    .listAvailableByCategory(category, config.gender)
    .filter((item) => registry.isCompatibleWithPreset(item, config.body.preset))
    // Retain the original vest for exact-version saves, but offer the refit on new selections.
    .filter((item) => item.id !== 'alex_academy_shirt_v2' || item.version !== '2.0.0')
    .filter((item) => item.compatibleBodies
      ? item.compatibleBodies.includes(config.body.assetId + '@' + config.body.assetVersion)
      : adult ? false : category === 'hair' || config.gender !== 'male' || alexPreview === item.id.endsWith('_v2'));
}
