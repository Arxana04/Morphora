export const characters = {
  Naruto: 'Naruto Uzumaki',
  Sasuke: 'Sasuke Uchiha',
  Kakashi: 'Kakashi Hatake',
  Sakura: 'Sakura Haruno',
  Itachi: 'Itachi Uchiha',
  Hinata: 'Hinata Hyuga',
  Tsunade: 'Tsunade',
  Annie: 'Annie Leonhart · Human',
} as const;

export type CastName = keyof typeof characters;
export const universes = {
  'Naruto Universe': ['Naruto', 'Sasuke', 'Kakashi', 'Sakura', 'Itachi', 'Hinata', 'Tsunade'],
  'Attack on Titan Universe': ['Annie'],
} as const satisfies Record<string, readonly CastName[]>;
