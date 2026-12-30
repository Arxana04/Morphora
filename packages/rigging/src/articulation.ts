import type { FacePose } from '@character-studio/shared-types';

// Aperture, width, jaw rotation, tongue and lip seal. Values are normalized
// articulation targets, independent of the current mood and caption cursor.
export const visemes = {
  rest: [0, 0, 0, 0, 0],
  A: [0.58, 0.08, 0.34, 0.08, 0],
  E: [0.34, 0.36, 0.16, 0.04, 0],
  I: [0.2, 0.48, 0.09, 0, 0],
  O: [0.48, -0.52, 0.28, 0.02, 0],
  U: [0.23, -0.69, 0.13, 0, 0],
  MBP: [0, 0, 0, 0, 1],
  FV: [0.09, 0.12, 0.02, 0, 0.42],
  L: [0.24, 0.08, 0.12, 0.52, 0],
  ST: [0.11, 0.27, 0.05, 0.02, 0],
  TDN: [0.15, 0.08, 0.08, 0.35, 0],
  SH: [0.19, -0.28, 0.09, 0.05, 0],
  R: [0.22, -0.24, 0.11, 0.14, 0],
} as const;
export type Sound = keyof typeof visemes;
export function shape(token: string): Sound {
  const s = token.toUpperCase();
  if (/^(SH|CH|J)$/.test(s)) return 'SH';
  if (/^(EE|EA|Y)$/.test(s)) return 'I';
  if (/^(OO|OU)$/.test(s)) return 'U';
  if (/^(AY|EY|AI)$/.test(s)) return 'E';
  if (/^(OW|OA)$/.test(s)) return 'O';
  if (/^[MBP]$/.test(s)) return 'MBP';
  if (/^[FV]$/.test(s)) return 'FV';
  if (/^(TH|[TDN])$/.test(s)) return 'TDN';
  if (/^[SZCX]$/.test(s)) return 'ST';
  return /^[AEIOULR]$/.test(s) ? (s as Sound) : 'rest';
}
export type Articulation = { sound: Sound; next: Sound; mix: number };
export function speechTrack(text: string, interval: number) {
  let duration = 0;
  const keys = (text.match(/sh|ch|th|ee|ea|oo|ou|ay|ey|ai|ow|oa|[a-z]|[.!?,;]|\s+/gi) ?? []).map((token) => {
    const sound = shape(token);
    const span = /[.!?]/.test(token)
      ? 0.21
      : /[,;]/.test(token)
        ? 0.14
        : interval * (/^[aeiouy]/i.test(token) ? 2.05 : sound === 'rest' ? 0.75 : 1.24);
    duration += span;
    return { sound, end: duration, span };
  });
  return {
    duration,
    at(t: number): Articulation {
      const i = keys.findIndex((k) => t < k.end);
      const key = keys[i];
      if (!key || t < 0) return { sound: 'rest', next: 'rest', mix: 0 };
      const u = Math.max(0, 1 - (key.end - t) / Math.min(0.055, key.span * 0.6));
      return { sound: key.sound, next: keys[i + 1]?.sound ?? 'rest', mix: u * u * (3 - 2 * u) };
    },
  };
}

export const calibration = {
  body_male_alex_v2: { jaw: 1, aperture: 1, curve: 1.08, cheek: 0.84, lift: 0.94, wrist: 1, shoulder: 9 },
  body_female_anya_v2: {
    jaw: 0.82,
    aperture: 0.92,
    curve: 1.22,
    cheek: 0.97,
    lift: 0.63,
    wrist: 0.91,
    shoulder: 7,
  },
};
export function profileFor(id: string) {
  return Object.hasOwn(calibration, id) ? calibration[id as keyof typeof calibration] : undefined;
}
export function articulate(face: FacePose, voice: Sound | Articulation, id: string) {
  const profile = profileFor(id);
  const { sound, next, mix } = typeof voice === 'string' ? { sound: voice, next: voice, mix: 0 } : voice;
  const sample = (key: Sound) =>
    key === 'rest'
      ? [face.mouthOpen ?? 0, face.mouthWide ?? 0, face.jawOpen ?? 0, face.tongue ?? 0, 0]
      : visemes[key];
  const a = sample(sound),
    b = sample(next);
  const value = (i: number) => a[i]! + (b[i]! - a[i]!) * mix;
  // A spoken vowel releases an emotional lip press without losing the brows or smile.
  const restWeight=(sound==='rest'?1-mix:0)+(next==='rest'?mix:0);
  if(face.lipPress)face.lipPress*=restWeight;
  const seal = value(4),
    open = value(0) * (1 - seal),
    width = value(1);
  const smile = (v = 0) =>
    Math.sign(v) *
    Math.pow(Math.abs(v), profile?.curve ?? 1) *
    (profile?.lift ?? 1) *
    (1 - 0.45 * open - 0.37 * Math.max(0, -width) - 0.2 * seal);
  face.mouthSmileLeft = smile(face.mouthSmileLeft);
  face.mouthSmileRight = smile(face.mouthSmileRight);
  face.cheekLift = (face.cheekLift ?? 0) * (profile?.cheek ?? 0);
  face.mouthOpen = open * (profile?.aperture ?? 1);
  face.jawOpen = value(2) * (profile?.jaw ?? 1) * (1 - seal);
  face.mouthWide = width * (1 - seal);
  face.tongue = value(3) * Math.min(1, open * 6);
  if (face.eyeWide)
    face.eyeWide *= 1 - Math.max(face.eyeCloseLeft ?? 0, face.eyeCloseRight ?? 0, face.eyeSquint ?? 0);
}
