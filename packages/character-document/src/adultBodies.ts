const MAKEHUMAN_ADULT = 'Built only from MakeHuman "young" shapes, which its apps/human.py fixes at 25 years (MID_AGE = 25.0). See scripts/body-v3/manifest.json.';

/**
 * Bodies whose design is recorded as adult, as `template@version`, with where that is recorded.
 * Only a reviewed change to this file adds one. Every other body counts as "age unclear", which nobody can override.
 *
 * Alex and Anya, both versions, have no recorded age, so they are not listed and soft-tissue motion stays off on them.
 */
export const ADULT_BODIES: Readonly<Record<string, string>> = {
  'body_female_adult_v3@3.0.0': MAKEHUMAN_ADULT,
  'body_male_adult_v3@3.0.0': MAKEHUMAN_ADULT,
};
