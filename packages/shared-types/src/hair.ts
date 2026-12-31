import { z } from 'zod';

/** Generated cuts. `custom` draws only the locks listed in the design. */
export const hairStyles = [
  'spiky', 'tousled', 'layered', 'wolf', 'bob', 'hime', 'long', 'ponytail', 'twinTails', 'custom',
] as const;
export const hairFringes = ['none', 'spikes', 'swept', 'curtain', 'blunt', 'parted'] as const;
export const hairFlows = ['down', 'forward', 'backward', 'sideways'] as const;
export type HairStyleId = (typeof hairStyles)[number];
export type HairFringeId = (typeof hairFringes)[number];
export type HairFlowId = (typeof hairFlows)[number];

/** One slider definition drives validation, the panel and the MCP documentation. */
export const hairControls = {
  frontLength: { label: 'Fringe length', min: 1, max: 30, step: 0.5, unit: 'cm', group: 'Length' },
  sideLength: { label: 'Side length', min: 1, max: 60, step: 0.5, unit: 'cm', group: 'Length' },
  backLength: { label: 'Back length', min: 1, max: 90, step: 0.5, unit: 'cm', group: 'Length' },
  volume: { label: 'Volume', min: 0, max: 1, step: 0.02, unit: '', group: 'Shape' },
  spike: { label: 'Spikiness', min: 0, max: 1, step: 0.02, unit: '', group: 'Shape' },
  lockWidth: { label: 'Lock width', min: 0.5, max: 2, step: 0.05, unit: '×', group: 'Shape' },
  density: { label: 'Lock count', min: 0.5, max: 1.6, step: 0.05, unit: '×', group: 'Shape' },
  part: { label: 'Parting', min: -1, max: 1, step: 0.05, unit: '', group: 'Shape' },
  variation: { label: 'Variation', min: 0, max: 1, step: 0.02, unit: '', group: 'Shape' },
  tieHeight: { label: 'Tie height', min: 0, max: 1, step: 0.02, unit: '', group: 'Shape' },
  ahoge: { label: 'Loose top strands', min: 0, max: 4, step: 1, unit: '', group: 'Shape' },
  curlRadius: { label: 'Curl size', min: 0, max: 30, step: 0.5, unit: 'mm', group: 'Curl' },
  curlPitch: { label: 'Curl spacing', min: 40, max: 220, step: 2, unit: 'mm', group: 'Curl' },
  curlStart: { label: 'Curl start', min: 0, max: 0.9, step: 0.02, unit: '', group: 'Curl' },
  tipBlend: { label: 'Tip color reach', min: 0, max: 1, step: 0.02, unit: '', group: 'Color' },
  accentAmount: { label: 'Accent locks', min: 0, max: 1, step: 0.02, unit: '', group: 'Color' },
  shade: { label: 'Painted shading', min: 0, max: 1, step: 0.02, unit: '', group: 'Color' },
  bulk: { label: 'Volume mass', min: 0, max: 1, step: 0.05, unit: '', group: 'Shape' },
  sideburns: { label: 'Sideburns', min: 0, max: 1, step: 0.05, unit: '', group: 'Shape' },
  stiffness: { label: 'Stiffness', min: 0, max: 1, step: 0.02, unit: '', group: 'Advanced' },
  gravity: { label: 'Gravity influence', min: 0, max: 1, step: 0.02, unit: '', group: 'Advanced' },
  thickness: { label: 'Thickness', min: 0.4, max: 2.5, step: 0.05, unit: '×', group: 'Advanced' },
  taper: { label: 'Taper', min: 0, max: 1, step: 0.02, unit: '', group: 'Advanced' },
  layering: { label: 'Layering', min: 0, max: 1, step: 0.02, unit: '', group: 'Advanced' },
} as const;
export type HairControl = keyof typeof hairControls;

const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const control = (key: HairControl) =>
  z.number().finite().min(hairControls[key].min).max(hairControls[key].max);

export const MAX_CUSTOM_LOCKS = 96;
/**
 * A hand-placed lock. Points are centimetres in the head joint's frame:
 * +X the character's left, +Y up, +Z forward. The first point snaps to the scalp.
 */
export const hairLockSchema = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  points: z
    .array(z.tuple([
      z.number().finite().min(-60).max(60),
      z.number().finite().min(-110).max(60),
      z.number().finite().min(-60).max(60),
    ]))
    .min(2)
    .max(16),
  width: z.number().finite().min(0.2).max(8).default(2.2),
  accent: z.boolean().optional(),
  mirror: z.boolean().optional(),
});
export type HairLock = z.infer<typeof hairLockSchema>;

export const hairDesignSchema = z.object({
  version: z.literal(1),
  style: z.enum(hairStyles),
  fringe: z.enum(hairFringes),
  seed: z.number().int().min(0).max(99999),
  frontLength: control('frontLength'),
  sideLength: control('sideLength'),
  backLength: control('backLength'),
  volume: control('volume'),
  spike: control('spike'),
  lockWidth: control('lockWidth'),
  density: control('density'),
  part: control('part'),
  variation: control('variation'),
  tieHeight: control('tieHeight'),
  ahoge: control('ahoge').int(),
  curlRadius: control('curlRadius'),
  curlPitch: control('curlPitch'),
  curlStart: control('curlStart'),
  tipBlend: control('tipBlend'),
  accentAmount: control('accentAmount'),
  /** Designs saved before this setting existed have none, and keep their flat look. */
  shade: control('shade').optional(),
  /** Extra thickness of a tousled mass, for full hair with short tufts. Absent: none. */
  bulk: control('bulk').optional(),
  /** Hair in front of the ears, down to the earlobe at 1. Absent: none. */
  sideburns: control('sideburns').optional(),
  /** Natural growth controls (all optional so legacy saves keep identical geometry). */
  stiffness: control('stiffness').optional(),
  gravity: control('gravity').optional(),
  flow: z.enum(hairFlows).optional(),
  thickness: control('thickness').optional(),
  taper: control('taper').optional(),
  layering: control('layering').optional(),
  baseColor: hex,
  tipColor: hex,
  accentColor: hex,
  /** Short, close-lying sides and nape in this color, below the main mass. Absent: no undercut. */
  undercutColor: hex.optional(),
  locks: z.array(hairLockSchema).max(MAX_CUSTOM_LOCKS),
});
export type HairDesign = z.infer<typeof hairDesignSchema>;

const base: HairDesign = {
  version: 1,
  style: 'layered',
  fringe: 'spikes',
  seed: 7,
  frontLength: 7.5,
  sideLength: 9,
  backLength: 9,
  volume: 0.45,
  spike: 0.3,
  lockWidth: 1,
  density: 1,
  part: 0,
  variation: 0.5,
  tieHeight: 0.55,
  ahoge: 0,
  curlRadius: 0,
  curlPitch: 120,
  curlStart: 0.4,
  tipBlend: 0,
  accentAmount: 0,
  shade: 0.6,
  baseColor: '#2B2438',
  tipColor: '#5B4B8A',
  accentColor: '#E040FB',
  locks: [],
};

export const hairPresets: Record<HairStyleId, { label: string; design: HairDesign }> = {
  spiky: { label: 'Spiky', design: { ...base, style: 'spiky', spike: 0.85, volume: 0.7, sideLength: 7, backLength: 10, lockWidth: 1.2, variation: 0.6 } },
  tousled: { label: 'Tousled', design: { ...base, style: 'tousled', spike: 0.55, volume: 0.55, frontLength: 8, sideLength: 5.5, backLength: 5, variation: 0.6 } },
  layered: { label: 'Layered', design: { ...base } },
  wolf: { label: 'Wolf cut', design: { ...base, style: 'wolf', fringe: 'swept', sideLength: 13, backLength: 20, spike: 0.45, volume: 0.6, frontLength: 8.5 } },
  bob: { label: 'Bob', design: { ...base, style: 'bob', fringe: 'blunt', sideLength: 14, backLength: 14, spike: 0, volume: 0.6, variation: 0.2, frontLength: 7 } },
  hime: { label: 'Hime cut', design: { ...base, style: 'hime', fringe: 'blunt', sideLength: 15, backLength: 55, spike: 0, volume: 0.35, variation: 0.12, frontLength: 7 } },
  long: { label: 'Long', design: { ...base, style: 'long', fringe: 'curtain', sideLength: 32, backLength: 48, spike: 0.08, volume: 0.45, variation: 0.35, frontLength: 10 } },
  ponytail: { label: 'Ponytail', design: { ...base, style: 'ponytail', fringe: 'swept', sideLength: 13, backLength: 42, spike: 0.15, volume: 0.4, frontLength: 8, tieHeight: 0.7 } },
  twinTails: { label: 'Twin tails', design: { ...base, style: 'twinTails', fringe: 'spikes', sideLength: 13, backLength: 48, spike: 0.12, volume: 0.45, tieHeight: 0.6 } },
  custom: { label: 'Hand-placed', design: { ...base, style: 'custom', fringe: 'none' } },
};

export function hairPreset(style: HairStyleId): HairDesign {
  return structuredClone(hairPresets[style].design);
}

/** Switches the cut. Colors, seed and hand-placed locks belong to the character and stay. */
export function restyleHair(style: HairStyleId, current?: HairDesign): HairDesign {
  const next = hairPreset(style);
  if (!current) return next;
  const { baseColor, tipColor, accentColor, tipBlend, accentAmount, shade = next.shade, undercutColor, locks, seed } = current;
  return { ...next, baseColor, tipColor, accentColor, tipBlend, accentAmount, shade, ...(undercutColor && { undercutColor }), locks, seed };
}

/** Applies a partial edit, clamping sliders to their range. Unknown keys are reported. */
export function editHairDesign(current: HairDesign, patch: Record<string, unknown>) {
  const warnings: string[] = [];
  const next: Record<string, unknown> = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'version') continue;
    if (key === 'undercutColor' && value === null) {
      delete next[key];
      continue;
    }
    if (!Object.hasOwn(hairDesignSchema.shape, key)) {
      warnings.push(`ignored unknown hair setting "${key}"`);
      continue;
    }
    const range = Object.hasOwn(hairControls, key) ? hairControls[key as HairControl] : undefined;
    if (range && typeof value === 'number' && Number.isFinite(value)) {
      const fitted = Math.min(range.max, Math.max(range.min, key === 'ahoge' ? Math.round(value) : value));
      if (fitted !== value) warnings.push(`${key} adjusted to ${fitted}`);
      next[key] = fitted;
    } else next[key] = value;
  }
  const parsed = hairDesignSchema.safeParse(next);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    throw new Error(`Invalid hair setting ${issue.path.join('.') || 'design'}: ${issue.message}`);
  }
  return { design: parsed.data, warnings };
}

/**
 * Non-destructive customization parameters applied on top of any existing
 * authored wardrobe hairstyle (Alex V2, Anya, anime cast, etc.).
 * At neutral defaults, the original geometry, normals and materials remain byte-identical.
 */
export const authoredHairEditSchema = z.object({
  frontLength: z.number().finite().min(-0.8).max(2).default(0),
  sideLength: z.number().finite().min(-0.8).max(2).default(0),
  backLength: z.number().finite().min(-0.8).max(2).default(0),
  volume: z.number().finite().min(-0.4).max(1.2).default(0),
  thickness: z.number().finite().min(0.5).max(2).default(1),
  stiffness: z.number().finite().min(0).max(1).default(0.5),
  gravity: z.number().finite().min(0).max(1).default(0.45),
  flow: z.enum(hairFlows).default('down'),
  taper: z.number().finite().min(-0.5).max(1).default(0),
  tintColor: hex.optional(),
});
export type AuthoredHairEdit = z.infer<typeof authoredHairEditSchema>;

export const neutralAuthoredHairEdit: AuthoredHairEdit = {
  frontLength: 0,
  sideLength: 0,
  backLength: 0,
  volume: 0,
  thickness: 1,
  stiffness: 0.5,
  gravity: 0.45,
  flow: 'down',
  taper: 0,
};

export function isNeutralAuthoredHairEdit(edit?: AuthoredHairEdit | null): boolean {
  if (!edit) return true;
  return (
    Math.abs(edit.frontLength) < 1e-4 &&
    Math.abs(edit.sideLength) < 1e-4 &&
    Math.abs(edit.backLength) < 1e-4 &&
    Math.abs(edit.volume) < 1e-4 &&
    Math.abs(edit.thickness - 1) < 1e-4 &&
    Math.abs(edit.taper) < 1e-4 &&
    edit.flow === 'down' &&
    !edit.tintColor
  );
}
