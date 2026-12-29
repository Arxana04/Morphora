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

/** The picker and the editor must resolve exactly the same body and slots. */
export function selectedStudioConfig(gender: Gender, assetId?: string, version?: string) {
  const fresh = newStudioConfig(gender);
  if (assetId) fresh.body.assetId = assetId;
  if (version) fresh.body.assetVersion = version;
  if (assetId === 'body_female_anya_v2') {
    fresh.body.morphs = { ...fresh.body.morphs, neckThickness: 0.4 };
    fresh.slots.hair = { assetId: 'anya_low_twins', assetVersion: '1.0.0' };
    fresh.slots.upperClothing = { assetId: 'anya_crew_tee_v2', assetVersion: '2.0.0' };
    fresh.slots.lowerClothing = { assetId: 'anya_shorts_v2', assetVersion: '2.0.0' };
  }
  if (assetId && isAdultTemplate(assetId)) Object.assign(fresh, onBody(fresh, assetId, fresh.body.assetVersion));
  return fresh;
}

export const pickerBodies = { male: 'body_male_alex_v2', female: 'body_female_anya_v2' } as const;
