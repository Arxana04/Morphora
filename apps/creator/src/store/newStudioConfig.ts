import {
  createDefaultCharacterConfig,
  hairPreset,
  isAdultTemplate,
  migrateMaleBodyV1ToV2,
  type CharacterConfig,
  type Gender,
} from '@character-studio/shared-types';

export function newStudioConfig(gender: Gender) {
  const fresh = createDefaultCharacterConfig(gender);
  if (gender !== 'male') return fresh;
  const alex = migrateMaleBodyV1ToV2(fresh).config;
  alex.appearance.alexEyes = 'composed';
  return alex;
}

/**
 * The same character on another base mesh. Finished garments and head cuts belong to
 * one mesh, so they are taken off. Designed hair, face and clothes fit every mesh.
 */
export function onBody(prev: CharacterConfig, assetId: string, assetVersion: string): CharacterConfig {
  const next = structuredClone(prev), fresh = newStudioConfig(prev.gender);
  next.body = { ...next.body, assetId, assetVersion };
  const { alexEyes: _eyes, authoredHairEdit: _edit, universalHairDesign: _hair, ...appearance } = next.appearance;
  next.appearance = appearance;
  if (isAdultTemplate(assetId)) {
    next.slots = { face: null, hair: null, eyes: null, upperClothing: null, lowerClothing: null, footwear: null, accessories: [], weapon: null };
    next.appearance.hairDesign ??= prev.gender === 'female' ? hairPreset('long') : { ...hairPreset('tousled'), frontLength: 5 };
    return next;
  }
  if (fresh.appearance.alexEyes) next.appearance.alexEyes = fresh.appearance.alexEyes;
  next.slots = fresh.slots;
  return next;
}
