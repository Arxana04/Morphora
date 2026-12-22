import {
  createDefaultCharacterConfig,
  migrateMaleBodyV1ToV2,
  type Gender,
} from '@character-studio/shared-types';

export function newStudioConfig(gender: Gender) {
  const fresh = createDefaultCharacterConfig(gender);
  if (gender !== 'male') return fresh;
  const alex = migrateMaleBodyV1ToV2(fresh).config;
  alex.appearance.alexEyes = 'composed';
  return alex;
}
