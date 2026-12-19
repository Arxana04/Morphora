import { z } from 'zod';
export const headCuts = [
  'original',
  'oval',
  'round',
  'square',
  'heart',
  'diamond',
  'oblong',
  'softAngular',
  'sharpAngular',
  'vShaped',
  'broad',
] as const;
export const facialGroups = {
  'Skull & Forehead': [
    'width',
    'height',
    'depth',
    'foreheadHeight',
    'foreheadCurve',
    'templeWidth',
    'skullCurve',
  ],
  'Jaw & Chin': [
    'jawWidth',
    'jawAngle',
    'jawCurve',
    'jawDepth',
    'chinWidth',
    'chinHeight',
    'chinProjection',
    'chinRoundness',
    'chinSharpness',
  ],
  Cheeks: ['cheekHeight', 'cheekVolume'],
  Eyes: ['eyeSpacing', 'eyeSize', 'eyeTilt', 'eyeDepth'],
  Eyelids: ['lidHeight'],
  Eyebrows: ['browHeight'],
  Nose: ['noseWidth', 'noseHeight', 'noseDepth'],
  'Mouth & Lips': ['mouthWidth', 'lipFullness'],
  Ears: ['earSize'],
} as const;
export const headSchema = z.object({
  assetId: z.enum(headCuts),
  assetVersion: z.literal('1.0.0'),
  sculpt: z
    .record(
      z.string().refine((k) =>
        Object.values(facialGroups)
          .flat()
          .some((v) => v === k),
      ),
      z.number().finite().min(-1).max(1),
    )
    .default({}),
});
export type HeadSelection = z.infer<typeof headSchema>;
