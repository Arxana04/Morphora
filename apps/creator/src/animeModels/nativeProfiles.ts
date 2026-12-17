import { characters, type CastName } from './catalog';

// Source height multipliers and skin palette. Trunk width and depth are
// reconstructed fit estimates, independent of the editor's morph channels.
function fit(gender: 'male' | 'female', size: number, skin: string, width: number, depth: number) {
  return { gender, size, skin, width, depth };
}
export const profiles = {
  Naruto: fit('male', 0.963, '#FFBF91', 0.96, 0.96),
  Sasuke: fit('male', 0.988, '#FFD2B3', 0.98, 0.93),
  Kakashi: fit('male', 1.034, '#F6C39E', 1.04, 1.03),
  Sakura: fit('female', 0.931, '#FFD1B1', 0.88, 0.92),
  Itachi: fit('male', 1.01, '#F7C8AA', 1, 0.95),
  Hinata: fit('female', 0.925, '#FFDFC9', 0.92, 0.98),
  Tsunade: fit('female', 0.976, '#FFD5B1', 1, 1.06),
  Annie: fit('female', 0.91, '#FFD9BF', 0.91, 0.94),
} satisfies Record<CastName, ReturnType<typeof fit>>;

export const wardrobe = {
  hair: 'Hair',
  upperClothing: 'Upper outfit',
  lowerClothing: 'Lower outfit',
  footwear: 'Footwear',
};
export type WardrobeSlot = keyof typeof wardrobe;
export const castNames = Object.keys(characters) as CastName[];
export const extras = { protector: 'Forehead protector', mask: 'Face covering' };
export type Extra = keyof typeof extras;
export function accessories(name: CastName): Extra[] {
  if (name === 'Kakashi') return ['protector', 'mask'];
  return name === 'Naruto' || name === 'Itachi' ? ['protector'] : [];
}
export function nativeId(name: CastName, slot: WardrobeSlot | Extra | 'body' = 'body') {
  return 'cast_' + profiles[name].gender + '_' + name.toLowerCase() + '_' + slot;
}
export const identify = (id: string) => castNames.find((name) => nativeId(name) === id);
export const version = '0.1.0';
export function outfit(name: CastName) {
  const ref = (slot: WardrobeSlot | Extra) => ({ assetId: nativeId(name, slot), assetVersion: version });
  return {
    accessories: accessories(name).map(ref),
    hair: ref('hair'),
    upperClothing: ref('upperClothing'),
    lowerClothing: ref('lowerClothing'),
    footwear: ref('footwear'),
  };
}
