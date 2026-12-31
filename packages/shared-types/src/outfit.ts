import { z } from 'zod';

export const topKinds = ['jacket', 'shirt', 'coat'] as const;
export const topCollars = ['none', 'crew', 'stand', 'high', 'cowl'] as const;
export const topClosures = ['hidden', 'buttons', 'zip', 'open', 'side', 'wrap'] as const;
export const topUnderlayers = ['shirt', 'none'] as const;
export const bottomKinds = ['trousers', 'shorts', 'skirt'] as const;
export const shoeKinds = ['dress', 'boots', 'sneakers'] as const;

const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const unit = z.number().finite().min(0).max(1);

/**
 * Generated clothing. Every number runs 0..1. `cowl` is a deep folded collar, like a lowered hood.
 * `side` fastens beside the chest with buttons. `wrap` shows a deep V down to the waist and meets below it, like a robe.
 * top.length: hem from the waist to the upper thigh (coat: thigh to ankle).
 * top.sleeve: sleeveless to wrist. fit: slim to oversized.
 * bottom.length: shortest cut of that kind to its longest (trousers: calf to shoe).
 */
export const topDesignSchema = z.strictObject({
  kind: z.enum(topKinds),
  color: hex,
  /** Fold highlights and edge trim. Also the zip and the layer under an open front. */
  accentColor: hex,
  collar: z.enum(topCollars),
  collarHeight: unit,
  sleeve: unit,
  length: unit,
  fit: unit,
  closure: z.enum(topClosures),
  /** Defaults to `color`. */
  collarColor: hex.optional(),
  /** Adds an inner cuff that shows past the sleeve. */
  cuffColor: hex.optional(),
  /** Defaults to `accentColor`. */
  buttonColor: hex.optional(),
  /** Open and wrap closures only: how far the two sides stand apart. Absent: a narrow gap. */
  opening: unit.optional(),
  /** Open and wrap closures only: what shows in the gap. Absent: a plain layer in `accentColor`. */
  underlayer: z.enum(topUnderlayers).optional(),
  /** Independent L1 shirt. Legacy open designs without this field keep their original construction. */
  innerColor: hex.optional(),
  innerCrop: unit.optional(),
  sleeveVolume: unit.optional(),
  outerOff: z.boolean().optional(),
  /** Coats only: how far the hem swings out. Absent: a straight fall. */
  flare: unit.optional(),
  /** Adds a cloth sash around the waist with a hanging tail. */
  sashColor: hex.optional(),
  bandHeight: unit.optional(),
  /** Sash only: one broad tail, from hip length to below the knee. Absent: two narrow tails. */
  sashTail: unit.optional(),
  /** Ties a cloth band around an upper arm. */
  armband: z.strictObject({ side: z.enum(['left', 'right']), color: hex }).optional(),
});
export const bottomDesignSchema = z.strictObject({
  kind: z.enum(bottomKinds),
  color: hex,
  length: unit,
  fit: unit,
  flare: unit,
  /** Adds socks. */
  sockColor: hex.optional(),
  /** From calf socks to tights that end under the skirt. Absent: calf socks. */
  sockHeight: unit.optional(),
  /** Skirts only: a band of another color along the hem. */
  hemColor: hex.optional(),
  /** With `hemColor`: from a narrow trim to half of the skirt. Absent: a narrow band. */
  hemWidth: unit.optional(),
});
export const shoeDesignSchema = z.strictObject({
  kind: z.enum(shoeKinds),
  color: hex,
  soleColor: hex,
  /** Boots only: shaft from the ankle to just below the knee. Absent: ankle boots. */
  height: unit.optional(),
  /** Boots only: false for a plain shaft. Absent: laced. */
  laces: z.boolean().optional(),
});
export const equipmentSchema = z.strictObject({
  kind:z.enum(['sheathedSword','belt','pouch','choker','wristband']),
  side:z.enum(['left','right']), color:hex, trim:hex, grip:hex,
  size:z.number().min(.35).max(1.6), angle:z.number().min(-1.5).max(1.5),
  offset:z.number().min(-.2).max(.2),
});
export type EquipmentDesign=z.infer<typeof equipmentSchema>;

export const outfitDesignSchema = z.strictObject({
  version: z.literal(1),
  top: topDesignSchema.optional(),
  bottom: bottomDesignSchema.optional(),
  shoes: shoeDesignSchema.optional(),
  equipment:z.array(equipmentSchema).max(16).optional(),
});
export type TopDesign = z.infer<typeof topDesignSchema>;
export type BottomDesign = z.infer<typeof bottomDesignSchema>;
export type ShoeDesign = z.infer<typeof shoeDesignSchema>;
export type OutfitDesign = z.infer<typeof outfitDesignSchema>;
export type OutfitPiece = 'top' | 'bottom' | 'shoes';

/** The wardrobe slot each designed piece stands in for. */
export const OUTFIT_PIECE_SLOT = {
  top: 'upperClothing',
  bottom: 'lowerClothing',
  shoes: 'footwear',
} as const;

const tops: Record<(typeof topKinds)[number], TopDesign> = {
  jacket: { kind: 'jacket', color: '#23263A', accentColor: '#4A4F78', collar: 'stand', collarHeight: 0.5, sleeve: 1, length: 0.5, fit: 0.35, closure: 'buttons' },
  shirt: { kind: 'shirt', color: '#E9E6EF', accentColor: '#A9A3BD', collar: 'crew', collarHeight: 0.4, sleeve: 0.3, length: 0.35, fit: 0.45, closure: 'hidden' },
  coat: { kind: 'coat', color: '#3B3230', accentColor: '#6E5C52', collar: 'stand', collarHeight: 0.6, sleeve: 1, length: 0.4, fit: 0.45, closure: 'buttons' },
};
const bottoms: Record<(typeof bottomKinds)[number], BottomDesign> = {
  trousers: { kind: 'trousers', color: '#23263A', length: 1, fit: 0.3, flare: 0.1 },
  shorts: { kind: 'shorts', color: '#4B5468', length: 0.55, fit: 0.5, flare: 0.3 },
  skirt: { kind: 'skirt', color: '#3A3F5C', length: 0.25, fit: 0.4, flare: 0.5 },
};
const shoes: Record<(typeof shoeKinds)[number], ShoeDesign> = {
  dress: { kind: 'dress', color: '#17151A', soleColor: '#0C0B0E' },
  boots: { kind: 'boots', color: '#3A2A22', soleColor: '#17120F' },
  sneakers: { kind: 'sneakers', color: '#D8D6DE', soleColor: '#F4F3F7' },
};
export const outfitPresets = { top: tops, bottom: bottoms, shoes };

/** Switches a piece to another kind. Colors belong to the character and stay. */
export function restyleOutfitPiece<P extends OutfitPiece>(
  piece: P,
  kind: string,
  current?: OutfitDesign[P],
): NonNullable<OutfitDesign[P]> {
  const presets = outfitPresets[piece] as Record<string, object>;
  if (!Object.hasOwn(presets, kind)) throw new Error(`Unknown ${piece} kind "${kind}". Use ${Object.keys(presets).join(', ')}.`);
  const kept = Object.fromEntries(Object.entries(current ?? {}).filter(([key]) => /color/i.test(key)));
  return { ...presets[kind], ...kept } as NonNullable<OutfitDesign[P]>;
}

/**
 * Applies a partial edit per piece. `null` removes a piece, a new `kind` starts from that
 * kind's defaults. Values outside the contract are rejected, never adjusted.
 */
export function editOutfitDesign(current: OutfitDesign | undefined, patch: Record<string, unknown>): OutfitDesign | null {
  const next: Record<string, unknown> = { ...current, version: 1 };
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'version') continue;
    if (key !== 'top' && key !== 'bottom' && key !== 'shoes') throw new Error(`Unknown outfit piece "${key}". Use top, bottom or shoes.`);
    if (value === undefined) continue;
    if (value === null) {
      delete next[key];
      continue;
    }
    if (typeof value !== 'object' || Array.isArray(value)) throw new Error(`"${key}" must be an object, or null to remove it.`);
    const worn = current?.[key];
    const { kind } = value as { kind?: unknown };
    const base = kind !== undefined && kind !== worn?.kind
      ? restyleOutfitPiece(key, String(kind), worn)
      : (worn ?? Object.values(outfitPresets[key])[0]);
    // `null` clears an optional color such as cuffColor.
    next[key] = Object.fromEntries(Object.entries({ ...base, ...value }).filter(([, v]) => v !== null));
  }
  const parsed = outfitDesignSchema.safeParse(next);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    throw new Error(`Invalid outfit setting ${issue.path.join('.') || 'design'}: ${issue.message}`);
  }
  const { top, bottom, shoes: worn } = parsed.data;
  return top || bottom || worn || parsed.data.equipment?.length ? parsed.data : null;
}
