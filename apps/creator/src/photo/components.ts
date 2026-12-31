import type { PhotoPatch } from './character';

// A native design is the smallest independently replaceable unit in CharacterConfig.
export const components = [
  { field: 'build', label: 'Body', editor: 'body' },
  { field: 'skinTone', label: 'Skin', editor: 'skin' },
  { field: 'faceDesign', label: 'Face & eyes', editor: 'face' },
  { field: 'hairDesign', label: 'Hair', editor: 'hair' },
  { field: 'outfitDesign', label: 'Outfit & shoes', editor: 'outfits' },
  { field: 'look', label: 'Look', editor: 'skin' },
] as const satisfies readonly { field: keyof PhotoPatch; label: string; editor: string }[];

export type Field = typeof components[number]['field'];
