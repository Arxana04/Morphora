import { z } from 'zod';
import { adultBodies, isAdultTemplate } from './bodies.ts';

/** One slider definition drives validation, the panel and the MCP documentation. 0 is the authored face. */
export const faceControls = {
  jawWidth: { label: 'Jaw width', group: 'Face shape', low: 'Narrow', high: 'Wide' },
  chinLength: { label: 'Chin length', group: 'Face shape', low: 'Short', high: 'Long' },
  chinTaper: { label: 'Chin sides', group: 'Face shape', low: 'Narrow', high: 'Wide' },
  chinFlatness: { label: 'Chin base', group: 'Face shape', low: 'Pointed', high: 'Flat' },
  chinWidth: { label: 'Chin width', group: 'Face shape', low: 'Narrow, flat', high: 'Broad' },
  cheekWidth: { label: 'Cheek width', group: 'Face shape', low: 'Slim', high: 'Full' },
  earSize: { label: 'Ears', group: 'Face shape', low: 'Small, flat', high: 'Large, standing out' },
  neckWidth: { label: 'Neck width', group: 'Face shape', low: 'Slim', high: 'Thick' },
  eyeSize: { label: 'Eye size', group: 'Eyes & brows', low: 'Small', high: 'Large' },
  eyeOpen: { label: 'Eye opening', group: 'Eyes & brows', low: 'Narrow', high: 'Tall, round' },
  eyeSpacing: { label: 'Eye spacing', group: 'Eyes & brows', low: 'Close', high: 'Wide' },
  eyeTilt: { label: 'Eye tilt', group: 'Eyes & brows', low: 'Droopy', high: 'Upturned' },
  eyeHeight: { label: 'Eye height', group: 'Eyes & brows', low: 'Low', high: 'High' },
  irisSize: { label: 'Iris size', group: 'Eyes & brows', low: 'Small', high: 'Large' },
  lashWeight: { label: 'Upper lash', group: 'Eyes & brows', low: 'Light, short', high: 'Heavy' },
  browHeight: { label: 'Brow height', group: 'Eyes & brows', low: 'Low', high: 'High' },
  browAngle: { label: 'Brow angle', group: 'Eyes & brows', low: 'Worried', high: 'Stern' },
  browThickness: { label: 'Brow thickness', group: 'Eyes & brows', low: 'Thin', high: 'Thick' },
  noseLength: { label: 'Nose length', group: 'Nose', low: 'Short', high: 'Long' },
  noseWidth: { label: 'Nose width', group: 'Nose', low: 'Narrow', high: 'Wide' },
  mouthWidth: { label: 'Mouth width', group: 'Mouth', low: 'Small', high: 'Wide' },
  mouthCurve: { label: 'Mouth curve', group: 'Mouth', low: 'Stern', high: 'Smile' },
  lipFullness: { label: 'Lip fullness', group: 'Mouth', low: 'Thin', high: 'Full' },
} as const;
export type FaceControl = keyof typeof faceControls;
export const faceControlKeys = Object.keys(faceControls) as FaceControl[];

/** Bodies whose head can be shaped. */
export const faceDesignBodies = ['body_male_alex_v2', 'body_female_anya_v2', adultBodies.female, adultBodies.male] as const;
export const supportsFaceDesign = (bodyAssetId: string) =>
  faceDesignBodies.some((id) => id === bodyAssetId);

/** Modeled faces have no portrait to draw marks on, and their neck has its own body slider. */
export const faceControlsOf = (bodyAssetId: string) => faceControlKeys.filter((key) => !isAdultTemplate(bodyAssetId) || (key !== 'neckWidth' && key !== 'chinFlatness' && key !== 'chinTaper'));
export const supportsFaceMarks = (bodyAssetId: string) => supportsFaceDesign(bodyAssetId) && !isAdultTemplate(bodyAssetId);

export const faceMarkKinds = { underEye: 'Under-eye line', scar: 'Cheek scar', eyeScar: 'Scar over the eye', mole: 'Mole', nostrils: 'Nostrils' } as const;
export type FaceMarkKind = keyof typeof faceMarkKinds;
export const faceMarkSides = ['left', 'right', 'both'] as const;
export const MAX_FACE_MARKS = 8;

const color = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
/** Sides are the character's own left and right. */
export const faceMarkSchema = z.object({
  kind: z.enum(Object.keys(faceMarkKinds) as [FaceMarkKind, ...FaceMarkKind[]]),
  side: z.enum(faceMarkSides),
  color,
}).strict();
export type FaceMark = z.infer<typeof faceMarkSchema>;
/** Hanging drops, or round studs that sit on the lobe. */
export const earringSchema = z.object({ hidden: z.array(z.number().int().min(0).max(2)).max(3).optional(), side: z.enum(faceMarkSides), color, count: z.number().int().min(1).max(3).optional(), style: z.enum(['drop', 'stud']).optional() }).strict();

const amount = z.number().finite().min(-1).max(1);
export const faceDesignSchema = z.object({
  version: z.literal(1),
  jawWidth: amount,
  chinLength: amount,
  cheekWidth: amount,
  eyeSize: amount,
  eyeSpacing: amount,
  eyeTilt: amount,
  noseLength: amount,
  noseWidth: amount,
  mouthWidth: amount,
  /** Positive width response for unusually wide measured portrait strokes.
   * Neutral and negative slider positions retain the original face. */
  mouthWidthGain: z.number().finite().min(.8).max(1.4).optional(),
  lipFullness: amount,
  browHeight: amount,
  irisSize: amount.optional(),
  earSize: amount.optional(),
  eyeOpen: amount.optional(),
  chinWidth: amount.optional(),
  chinFlatness: amount.optional(),
  chinTaper: amount.optional(),
  neckWidth: amount.optional(),
  eyeHeight: amount.optional(),
  lashWeight: amount.optional(),
  browAngle: amount.optional(),
  browThickness: amount.optional(),
  mouthCurve: amount.optional(),
  irisShiftX: amount.optional(),
  irisShiftY: amount.optional(),
  irisSpacing: amount.optional(),
  orbitalShadow: amount.optional(),
  lidShadow: amount.optional(),
  underEyeShadow: amount.optional(),
  cornerAccent: amount.optional(),
  eyeStyle: z.enum(['female_ruby_doll_v1', 'female_pink_doll_v1', 'male_ash_half_lidded_v1', 'male_ocean_blue_half_lidded_v1', 'angular_portrait']).optional(),
  irisColor: color.optional(),
  browColor: color.optional(),
  marks: z.array(faceMarkSchema).max(MAX_FACE_MARKS).optional(),
  /** Eyes that stay shut. */
  eyesClosed: z.enum(faceMarkSides).optional(),
  earrings: earringSchema.optional(),
});
export type FaceDesign = z.infer<typeof faceDesignSchema>;

export function neutralFace(): FaceDesign {
  return {
    version: 1, jawWidth: 0, chinLength: 0, cheekWidth: 0, eyeSize: 0, eyeSpacing: 0, eyeTilt: 0,
    noseLength: 0, noseWidth: 0, mouthWidth: 0, lipFullness: 0, browHeight: 0,
  };
}

/** Applies a partial edit, clamping sliders to -1..1. Null removes a color, the marks, earrings or closed eyes. */
export function editFaceDesign(current: FaceDesign | undefined, patch: Record<string, unknown>) {
  const warnings: string[] = [];
  const next: Record<string, unknown> = { ...(current ?? neutralFace()) };
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'version') continue;
    if (key === 'eyeStyle' || key === 'irisColor' || key === 'browColor' || key === 'marks' || key === 'eyesClosed' || key === 'earrings') {
      if (value === null || value === undefined || (Array.isArray(value) && !value.length)) delete next[key];
      else next[key] = value;
    } else if (!Object.hasOwn(faceControls, key)) {
      warnings.push(`ignored unknown face setting "${key}"`);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      const fitted = Math.min(1, Math.max(-1, value));
      if (fitted !== value) warnings.push(`${key} adjusted to ${fitted}`);
      next[key] = fitted;
    } else next[key] = value;
  }
  const parsed = faceDesignSchema.safeParse(next);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    throw new Error(`Invalid face setting ${issue.path.join('.') || 'design'}: ${issue.message}`);
  }
  return { design: parsed.data, warnings };
}
