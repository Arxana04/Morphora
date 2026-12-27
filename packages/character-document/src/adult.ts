import { z } from 'zod';
import { ADULT_BODIES } from './adultBodies.js';

/**
 * Adult-only rules. Soft-tissue motion and detailed chest, hip and glute values are refused unless a person has
 * confirmed that the character is an adult. Everything here fails closed: missing, unknown or malformed is a no.
 */
export const AgeGroupSchema = z.enum(['adult', 'minor', 'unknown']);
export type AgeGroup = z.infer<typeof AgeGroupSchema>;

/** A person's statement, with where they know it from. Agents and importers never write one. */
export const AdultConfirmationSchema = z.object({
  by: z.literal('user'),
  source: z.string().trim().min(3, 'Say where the age comes from').max(200),
  at: z.string().datetime(),
  /** The body it was given for. Changing the body asks again. */
  gender: z.enum(['male', 'female']),
});
export type AdultConfirmation = z.infer<typeof AdultConfirmationSchema>;

export const IdentitySchema = z.object({
  name: z.string().min(1).max(64),
  ageGroup: AgeGroupSchema.default('unknown'),
  adultConfirmation: AdultConfirmationSchema.optional(),
  source: z.enum(['original', 'library', 'unknown']).default('unknown'),
  /** Set for a character from a built-in collection. */
  libraryId: z.string().min(1).max(128).optional(),
  /** Made from a picture of a real person. `null`: nobody has answered. */
  realPerson: z.boolean().nullable().default(null),
}).strict();
export type Identity = z.infer<typeof IdentitySchema>;

/**
 * Built-in characters whose recorded age is adult, with the source. Only a reviewed change to this file adds one.
 * Every other built-in character counts as a minor or unclear, and nobody can confirm that away in the studio.
 */
export const ADULT_LIBRARY: Readonly<Record<string, string>> = {};

/** Names and ids of the characters Morphora ships. A test keeps this in step with the rosters. */
const BUILT_IN_NAMES = [
  'Naruto', 'Naruto Uzumaki', 'Sasuke', 'Sasuke Uchiha', 'Sakura', 'Sakura Haruno', 'Kakashi', 'Kakashi Hatake', 'Itachi', 'Itachi Uchiha',
  'Hinata', 'Hinata Hyuga', 'Neji', 'Neji Hyuga', 'Tsunade', 'Luffy', 'Monkey D. Luffy', 'Rob Lucci', 'Rob_Lucci', 'Kaku', 'Kalifa', 'Blueno',
  'Jabra', 'Kumadori', 'Fukurou', 'Spandam', 'Nero', 'Annie', 'Annie Leonhart', 'Tanjiro Kamado', 'Nezuko Kamado', 'Zenitsu Agatsuma',
  'Inosuke Hashibira', 'Kyojuro Rengoku', 'Muichiro Tokito', 'Tengen Uzui', 'Shinobu Kocho', 'Mitsuri Kanroji', 'Obanai Iguro',
  'Gyomei Himejima', 'Giyu Tomioka', 'Sanemi Shinazugawa', 'Tessa Quill', 'Tessa Quill · Antigravity', 'Maren Voss', 'Gaby V1', 'Gaby V2',
];
const plain = (name: string) => name.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const builtIn = new Set(BUILT_IN_NAMES.map(plain));
/** "Naruto (Copy)" is still Naruto. */
export function isBuiltInName(name: string): boolean {
  // One ending at a time, from the last bracket. One expression for all of them would be slow on hostile names.
  for (let left = name.trimEnd(); ; ) {
    const open = left.endsWith(')') ? left.lastIndexOf('(') : -1, inside = open < 0 ? '' : left.slice(open + 1, -1);
    if (!/^(?:copy|\d+)$/i.test(inside)) return builtIn.has(plain(left));
    left = left.slice(0, open).trimEnd();
  }
}

export type TissueRefusal = 'minor' | 'unknown-age' | 'not-confirmed' | 'body-changed' | 'real-person' | 'library' | 'body';

const REASONS: Record<TissueRefusal, string> = {
  minor: 'Soft-tissue motion is for adult characters only. This character is under 18.',
  'unknown-age': 'Soft-tissue motion is for adult characters only. This character has no age group.',
  'not-confirmed': 'Soft-tissue motion needs a person to confirm that this character is an adult, with a source.',
  'body-changed': 'The body changed after this character was confirmed as an adult. Confirm it again.',
  'real-person': 'Soft-tissue motion is off until you confirm that the character is not made from a picture of a real person.',
  library: 'Soft-tissue motion stays off for built-in characters, and for characters that carry their names.',
  body: 'Soft-tissue motion is for adult characters only. This body has no recorded adult age, so it stays off.',
};

export interface TissueAccess { allowed: boolean; refusal?: TissueRefusal; reason?: string }
const refuse = (refusal: TissueRefusal): TissueAccess => ({ allowed: false, refusal, reason: REASONS[refusal] });

/** The body a character stands on. */
export interface BodyInUse { gender: unknown; template: unknown; version: unknown }

/** The one question every caller asks: document, studio, file import, agents and the solver session. */
export function tissueAccess(identity: unknown, body: BodyInUse, library = ADULT_LIBRARY): TissueAccess {
  const parsed = IdentitySchema.safeParse(identity);
  if (!parsed.success) return refuse('unknown-age');
  const { name, ageGroup, adultConfirmation, source, libraryId, realPerson } = parsed.data;
  if (ageGroup === 'minor') return refuse('minor');
  const shipped = source === 'library' || libraryId !== undefined || isBuiltInName(name);
  if (shipped && !(libraryId !== undefined && Object.hasOwn(library, libraryId))) return refuse('library');
  if (!Object.hasOwn(ADULT_BODIES, `${body.template}@${body.version}`)) return refuse('body');
  if (ageGroup !== 'adult') return refuse('unknown-age');
  if (!adultConfirmation) return refuse('not-confirmed');
  if (adultConfirmation.gender !== body.gender) return refuse('body-changed');
  if (realPerson !== false) return refuse('real-person');
  return { allowed: true };
}

/** Plain garment-fit measurements anyone may have. Every other chest, hip or glute value is adult only. */
const GARMENT_FIT = new Set(['chest.girth', 'hip.girth', 'hips.girth']);
const DETAILED = /^(chest|bust|breast|underbust|hips?|glutes?|buttocks?|pelvis)(\.|$)/i;
export const isAdultOnlyMeasurement = (key: string): boolean => DETAILED.test(key) && !GARMENT_FIT.has(key);
