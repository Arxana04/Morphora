// Turns a photo analysis into character settings. This is the only file that
// knows how the character schema spells them.
import { sternness } from './faceMarks';
import {
  CharacterConfigSchema,
  editHairDesign,
  hairControls,
  hairPreset,
  hairStyles,
  type CharacterConfig,
  type Gender,
  type HairDesign,
  type HairFringeId,
  type HairStyleId,
} from '@character-studio/shared-types';
import type { PhotoAnalysis } from './analyze';
import { hexToLab, labToHex } from './color';
import { faceDifference, faceMeasureNames } from './compare';
import type { FaceRatios, HairShape } from './measure';
import type { OutfitDesign } from './outfit';

/** Every number is -1 to 1, where 0 keeps the authored face. */
export interface FaceDesign {
  version: 1;
  jawWidth: number;
  chinLength: number;
  cheekWidth: number;
  eyeSize: number;
  eyeSpacing: number;
  eyeTilt: number;
  noseLength: number;
  noseWidth: number;
  mouthWidth: number;
  mouthWidthGain?: number;
  lipFullness: number;
  browHeight: number;
  eyeStyle?: 'angular_portrait';
  irisSize?: number;
  /** 1: tall and round. */
  eyeOpen?: number;
  chinWidth?: number;
  chinFlatness?: number;
  chinTaper?: number;
  neckWidth?: number;
  /** 1: outer ends high. */
  browAngle: number;
  browThickness: number;
  /** 1: corners up. */
  mouthCurve: number;
  irisColor?: string;
  browColor?: string;
  marks?: { kind: 'underEye' | 'scar' | 'eyeScar' | 'mole'; side: 'left' | 'right' | 'both'; color: string }[];
  eyesClosed?: 'left' | 'right' | 'both';
  earrings?: { side: 'left' | 'right' | 'both'; color: string; count?: number; style?: 'drop' | 'stud' };
}

export interface PhotoPatch {
  skinTone: string;
  hairDesign: HairDesign & { undercutColor?: string };
  faceDesign: FaceDesign;
  look: 'anime' | 'realistic';
  outfitDesign: OutfitDesign;
  /** Body sliders the pictures speak for clearly. */
  build?: Record<string, number>;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / Math.max(1, v.length);
function between(x: number, table: readonly (readonly [number, number])[]): number {
  for (let i = 1; i < table.length; i++) {
    const [x0, y0] = table[i - 1]!, [x1, y1] = table[i]!;
    if (x <= x1) return y0 + (y1 - y0) * clamp((x - x0) / (x1 - x0), 0, 1);
  }
  return table[table.length - 1]![1];
}

// Measured by running the analyzer on studio renders of Alex and Anya, and on
// MediaPipe's canonical face for photographs.
const AUTHORED: Record<Gender, FaceRatios> = {
  male: { jawWidth: 0.742, chinLength: 0.34, cheekWidth: 1.38, eyeSize: 0.385, eyeSpacing: 0.245, eyeTilt: 0.15, noseLength: 0.465, noseWidth: 0.256, mouthWidth: 0.24, lipFullness: 0.183, browHeight: 0.24 },
  female: { jawWidth: 0.772, chinLength: 0.358, cheekWidth: 1.4, eyeSize: 0.385, eyeSpacing: 0.265, eyeTilt: 0.155, noseLength: 0.49, noseWidth: 0.25, mouthWidth: 0.29, lipFullness: 0.163, browHeight: 0.236 },
};
const PHOTOGRAPH: FaceRatios = { jawWidth: 0.775, chinLength: 0.349, cheekWidth: 1.265, eyeSize: 0.27, eyeSpacing: 0.242, eyeTilt: 0.05, noseLength: 0.448, noseWidth: 0.25, mouthWidth: 0.34, lipFullness: 0.148, browHeight: 0.195 };
const AUTHORED_STROKES = { browAngle: 0.053, browThickness: 0.046, mouthCurve: -0.03 };

export function faceDesignFrom(analysis: PhotoAnalysis, body: Gender): FaceDesign {
  const ratios = analysis.ratios.value;
  const rest = analysis.look.value === 'realistic' ? PHOTOGRAPH : AUTHORED[body];
  // A turned head hides one side, so its ratios fade towards the authored face.
  const trust = clamp(1 - 1.3 * analysis.face.turned, 0, 1);
  const strokes = analysis.strokes.value;
  const goal = { ...(ratios ?? {}), ...(ratios && analysis.look.value === 'anime' ? strokes : {}) };
  const differs = faceDifference(goal, { ...rest, ...AUTHORED_STROKES });
  const values = Object.fromEntries(faceMeasureNames.map((key) => {
    const raw = differs[key] ?? 0;
    // A fifth of a slider is measurement noise.
    const clear = Math.sign(raw) * Math.max(0, Math.abs(raw) - 0.2);
    return [key, Math.round(clamp(clear, -1, 1) * trust * 100) / 100 || 0];
  })) as Record<(typeof faceMeasureNames)[number], number>;
  const {lowerFace,...eyes}=analysis.sheetEyes??{};
  const mouth=lowerFace?.mouth;
  // The atlas stroke is shorter than the anatomical lip span. Use its
  // painted length for sizing, and preserve overflow at the positive end.
  const mouthScale=mouth ? mouth.width/(rest.mouthWidth*.88) : 1;
  const slider=(v:number)=>Math.round(100*clamp(v,-1,1))/100;
  const seen = analysis.marks;
  // A brow drawn as one slanted line says more about the slope than its average direction.
  values.browAngle = Math.max(values.browAngle, Math.round(sternness(seen?.frown) * 100) / 100);
  // A pinpoint pupil in a white eye is an iris without color.
  const pinpoint = seen?.pupil != null && seen.pupil < 0.4;
  const marks = [
    ...(analysis.underEye && !seen?.scar ? [{ kind: 'underEye' as const, ...analysis.underEye }] : []),
    ...(seen?.scar ? [{ kind: 'eyeScar' as const, ...seen.scar }] : []),
  ];
  return {
    version: 1,
    ...values,
    // No ratio measures these. They start at the authored face for the fit to turn.
    ...(ratios ? { irisSize: 0, eyeOpen: 0, chinWidth: 0 } : {}),
    ...(pinpoint ? { irisColor: '#14110F', irisSize: Math.round(clamp((seen!.pupil! - 0.4) / 0.25, -1, 0) * 100) / 100 } : analysis.iris.value ? { irisColor: analysis.iris.value } : {}),
    ...(analysis.brows.color.value ? { browColor: analysis.brows.color.value } : {}),
    ...(marks.length ? { marks } : {}),
    ...(strength(analysis) >= 0.2 ? { neckWidth: Math.round(strength(analysis) * 100) / 100 } : {}),
    ...(seen?.closed ? { eyesClosed: seen.closed } : {}),
    ...eyes,
    ...(lowerFace?{
      jawWidth:slider((lowerFace.jaw-rest.jawWidth)/.11),
      cheekWidth:slider((lowerFace.cheek-rest.cheekWidth)/.15),
      chinWidth:slider((lowerFace.chin-.28)/.12),
      ...(lowerFace.taper!=null?{chinTaper:slider((lowerFace.taper-.72)/.48)}:{}),
      ...(lowerFace.flatness!=null?{chinFlatness:slider(lowerFace.flatness)}:{}),
    }:{}),
    ...(mouth?{
      mouthWidth:slider((mouthScale-1)/(mouthScale>1?.8:.38)),
      ...(mouthScale>1.8?{mouthWidthGain:Math.min(1.4,mouthScale-1)}:{}),
      mouthCurve:slider((mouth.curve-AUTHORED_STROKES.mouthCurve)/.12),
      lipFullness:slider((mouth.thickness-.028)/.034),
      chinLength:slider((mouth.height-rest.chinLength)/.1),
    }:{}),
    ...(seen?.earrings ? { earrings: seen.earrings } : {}),
  };
}

/** The hair shader lights a color about this much, in linear light. Store the darker color so the render matches. */
const HAIR_LIGHT = 1.75;
/** Builds with painted shading take the brightening out of the shader again. */
const SHADED_LIGHT = 1.08;
/** Settings that came later than the first hair designs. */
const canShade = 'shade' in hairControls, hasTousled = (hairStyles as readonly string[]).includes('tousled');
export function hairPigment(seen: string, light = canShade ? SHADED_LIGHT : HAIR_LIGHT): string {
  const n = parseInt(seen.slice(1), 16);
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    const linear = (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) / light;
    return Math.round(255 * (linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0');
  }).join('').toUpperCase();
}

const SPIKE = [[0.008, 0.04], [0.019, 0.3], [0.033, 0.45], [0.057, 0.62], [0.1, 0.85], [0.13, 1]] as const;

// The tousled style measured at different settings, on studio renders of Alex.
const TOUSLED = {
  front: [[0.31, 10], [0.374, 8], [0.423, 7], [0.504, 6], [0.608, 5], [0.693, 4], [0.744, 3], [0.79, 2]],
  reach: [[1, 2], [1.08, 4], [1.16, 5.5], [1.21, 6], [1.36, 8], [1.63, 12]],
  drop: [[0.16, 6], [0.71, 8], [1.08, 12]],
  crown: [[1.57, 0], [1.64, 0.25], [1.7, 0.5], [1.76, 0.75], [1.82, 1]],
  spike: [[0.017, 0], [0.027, 0.25], [0.045, 0.5], [0.059, 0.75], [0.07, 1]],
} as const;
/** `scale` turns lengths in drawn faces, often longer than ours, into ours. */
export function tousledFrom(shape: HairShape, scale = 1): Record<string, number> {
  const seen = shape.fringe.filter((v): v is number => v !== null && v < 0.8), drop = Math.max(...shape.drop) * scale;
  const side = Math.max(between(shape.reach * scale, TOUSLED.reach), drop > 0.16 ? between(drop, TOUSLED.drop) : 0);
  return {
    // Longer than this hangs over the eyes, and a face was found, so they are free in the picture.
    frontLength: Math.min(7, seen.length ? between(mean(seen) * scale, TOUSLED.front) : 3),
    sideLength: side, backLength: side,
    // A tilted head hides its crown, so a low reading is no proof of flat hair.
    volume: clamp(between(shape.crown * scale, TOUSLED.crown), 0.5, 1),
    spike: between(shape.jagged * scale, TOUSLED.spike),
  };
}

/**
 * No bangs: from a parting high on the forehead the edge of the hair falls to both temples in one smooth line, and long
 * hair hangs beside the face. A sweeping fringe ends in strands and leaves no high point on both sides.
 */
export function isParted({ fringe, jagged, drop, overSkin }: HairShape): boolean {
  const edges = fringe.map((v) => v ?? 1), top = edges.indexOf(Math.max(...edges));
  const falls = edges.every((v, i) => i === 0 || (i <= top ? v >= edges[i - 1]! - 0.03 : v <= edges[i - 1]! + 0.03));
  return falls && edges[top]! > 0.62 && edges[0]! < edges[top]! - 0.2 && edges.at(-1)! < edges[top]! - 0.2 && jagged < 0.02 && overSkin > 0.6 && Math.min(...drop) > 0.6;
}

export function fringeFrom(shape: HairShape): { fringe: HairFringeId; part: number; length: number } {
  const edges = shape.fringe.map((v) => v ?? 1);
  const covered = edges.filter((v) => v < 0.8);
  const n = edges.length, average = mean(edges);
  const spread = Math.sqrt(mean(edges.map((v) => (v - average) ** 2)));
  const left = mean(edges.slice(0, n / 3)), middle = mean(edges.slice(Math.floor(n / 3) + 1, Math.ceil((2 * n) / 3) - 1)), right = mean(edges.slice(-Math.floor(n / 3)));
  const highest = edges.indexOf(Math.max(...edges));
  const part = Math.round(clamp((highest / (n - 1)) * 2 - 1, -0.8, 0.8) * 20) / 20;
  const reachesBrows = edges.filter((v) => v < 0.33).length > n * 0.6;
  const length = reachesBrows ? 8.5 : clamp(7 + (0.42 - mean(covered)) * 12, 4, 11);
  if (covered.length < n * 0.35) return { fringe: 'none', part: 0, length: 6 };
  // Something sits on the forehead, so the hair edge there is not a parting.
  if (shape.overSkin < 0.4) return { fringe: 'spikes', part: 0, length: 5 };
  if (isParted(shape)) return { fringe: 'parted', part: clamp(part, -0.6, 0.6), length: Math.round(2 * clamp(2 + (0.62 - Math.min(left, right)) * 40, 2, 20)) / 2 };
  if (middle > 0.55 && middle - left > 0.15 && middle - right > 0.15) return { fringe: 'curtain', part: clamp(part, -0.4, 0.4), length: 10 };
  // One gap does not make a straight fringe a swept one.
  const usual = [...edges].sort((a, b) => a - b)[n >> 1]!, level = edges.filter((v) => Math.abs(v - usual) < 0.09).length > n * 0.65;
  if (level && usual < 0.42 && shape.jagged < 0.02) return { fringe: 'blunt', part: 0, length };
  if (Math.abs(left - right) > 0.18) return { fringe: 'swept', part: left > right ? -0.4 : 0.4, length: Math.max(length, 8) };
  if (spread < 0.07 && shape.jagged < 0.035) return { fringe: 'blunt', part: 0, length };
  return { fringe: 'spikes', part: 0, length };
}

/** Cropped all around: the forehead is free and nothing hangs beside the face. */
export const isCropped = (shape: HairShape) => Math.max(...shape.drop) < 0.3 && shape.fringe.filter((v) => v === null || v > 0.66).length > shape.fringe.length * 0.8;
export function hairStyleFrom(shape: HairShape, fringe: HairFringeId): HairStyleId {
  const drop = Math.max(...shape.drop);
  // Short strands stand up on their own. Any longer cut would lie flat like a cap.
  if (hasTousled && isCropped(shape) && shape.jagged > 0.015) return 'tousled' as HairStyleId;
  // Bilateral ends can belong to one rear bundle or loose hair.
  if (shape.tail) return 'ponytail';
  if (drop > 1.9) return fringe === 'blunt' ? 'hime' : 'long';
  if (shape.jagged > 0.045) return drop > 1.5 ? 'wolf' : hasTousled ? ('tousled' as HairStyleId) : 'spiky';
  if (drop > 0.8 && shape.jagged < 0.02) return 'bob';
  if (drop > 1.05) return shape.jagged > 0.025 ? 'wolf' : 'bob';
  return 'layered';
}

export function hairDesignFrom(analysis: PhotoAnalysis): HairDesign {
  const { hair } = analysis;
  const base = hairPigment(hair.base.value);
  // Without a second color, tips only catch a little more light.
  const [L, a, b] = hexToLab(base);
  const colors = {
    baseColor: base,
    tipColor: hair.tip.value ? hairPigment(hair.tip.value) : labToHex([Math.min(96, L + 8), a, b]),
    tipBlend: hair.tip.value ? 0.7 : 0,
    ...(hair.accent.value ? { accentColor: hairPigment(hair.accent.value), accentAmount: clamp(hair.accentShare, 0.05, 0.4) } : { accentColor: base, accentAmount: 0 }),
  };
  if (canShade && hair.shade.value) {
    // Shaded hair runs from the lit color into the shadow, so the shadow takes the tip's place.
    const depth = hexToLab(hair.base.value)[0] - hexToLab(hair.shade.value)[0];
    Object.assign(colors, { shade: Math.round(clamp(depth / 38, 0.3, 0.9) * 20) / 20, tipColor: hairPigment(hair.shade.value), tipBlend: 0.5 });
  }
  if (!hair.found) return editHairDesign(hairPreset('layered'), colors).design;
  const shape = hair.shape.value;
  const cropped = isCropped(shape), { part, length, ...cut } = fringeFrom(shape);
  const fringe = cropped && shape.jagged > 0.015 ? 'spikes' : cut.fringe;
  const style = hairStyleFrom(shape, fringe);
  const drop = Math.max(...shape.drop);
  const side = clamp(13.7 * drop - 1, 5, 60);
  const wide = 0.25 + (shape.reach - 1) / 0.6, tall = 0.45 + (shape.crown - 1.3) / 0.45;
  const settings: Record<string, number> = {
    frontLength: length,
    sideLength: side,
    backLength: side,
    volume: clamp(Math.max(wide, (wide + tall) / 2), 0.15, 1),
    spike: between(shape.jagged, SPIKE),
    part,
  };
  if (style === 'long') settings.backLength = clamp(side * 1.35, 30, 90);
  if (style === 'hime') Object.assign(settings, { sideLength: 15, backLength: clamp(side * 1.35, 30, 90), spike: 0 });
  if (style === 'wolf') settings.backLength = clamp(side * 1.3, 12, 40);
  if (style === 'bob') settings.spike = Math.min(settings.spike!, 0.15);
  if (fringe === 'blunt') settings.density = Math.max(settings.density ?? 1, 1.2);
  if (style === 'twinTails') Object.assign(settings, { sideLength: 12, backLength: clamp(13.7 * drop + 6, 25, 80), tieHeight: shape.lowTails ? 0.08 : 0.6, volume: 0.45 });
  if (style === 'ponytail' && shape.tail) {
    // The tie sits on a head about 1.1 face units in radius, a little above the point where the tail leaves it.
    const angle = (Math.asin(clamp((shape.tail.tie + 0.25) / 1.1, -1, 1)) * 180) / Math.PI;
    Object.assign(settings, { tieHeight: clamp((angle + 22) / 84, 0, 1), sideLength: 13, backLength: clamp(13.7 * shape.tail.length + 8, 15, 90), volume: Math.min(settings.volume!, 0.4) });
  }
  if ((style as string) === 'tousled') {
    const wide = analysis.ratios.value?.cheekWidth;
    // Only a face seen from the front says how long it is for its width.
    Object.assign(settings, tousledFrom(shape, wide && analysis.face.turned < 0.3 ? clamp(AUTHORED.male.cheekWidth / wide, 0.8, 1.25) : 1));
    if (cropped) Object.assign(settings, { frontLength: Math.min(settings.frontLength!, 2.5), sideLength: 2.5, backLength: 2.5, spike: 0.9, volume: 0.8, density: 1.4, lockWidth: 1.1, bulk: 0.4, sideburns: analysis.marks?.sideburns ?? 0 });
  }
  const rounded = Object.fromEntries(Object.entries(settings).map(([k, v]) => [k, Math.round(v * 20) / 20]));
  return editHairDesign(hairPreset(style), { ...colors, ...rounded, fringe }).design;
}

/** 0 for a usual neck, 1 for one as wide as the face. Only trained bodies are drawn like that. */
const strength = (analysis: PhotoAnalysis) => clamp(((analysis.marks?.neck ?? 0) - 0.7) / 0.22, 0, 1);
export function buildFrom(analysis: PhotoAnalysis): Record<string, number> | undefined {
  const much = strength(analysis);
  if (much < 0.2) return undefined;
  const part = (v: number) => Math.round(v * much * 100) / 100;
  return { muscularity: part(0.7), shoulderWidth: part(0.35), chestWidth: part(0.35), neckThickness: part(1) };
}

export function patchFrom(analysis: PhotoAnalysis, body: Gender): PhotoPatch {
  return {
    skinTone: analysis.skin.value,
    hairDesign: { ...hairDesignFrom(analysis), ...(analysis.hair.undercut.value ? { undercutColor: hairPigment(analysis.hair.undercut.value) } : {}) },
    faceDesign: {...faceDesignFrom(analysis, body),...(analysis.outfit.sheet?.earrings?{earrings:analysis.outfit.sheet.earrings}:{})},
    look: analysis.look.value,
    outfitDesign: analysis.outfit.design,
    build: buildFrom(analysis),
  };
}

type Appearance = CharacterConfig['appearance'];
const LABELS = { skinTone: 'Skin tone', hairDesign: 'Hair', faceDesign: 'Face shape and eye color', look: 'Look', outfitDesign: 'Generated outfit' } as const;

interface Schema {
  safeParse: (value: unknown) => { success: true; data: unknown } | { success: false; data?: undefined; error: { issues: { code?: string; path: PropertyKey[]; keys?: string[] }[] } };
}
const appearanceFields = () => CharacterConfigSchema.shape.appearance.shape as Record<string, Schema>;
export const canApply = (field: keyof typeof LABELS) => field in appearanceFields();
/** "top.cuffColor" reads as "top cuff color". */
const plain = (path: string) => path.replace(/[.]/g, ' ').replace(/([A-Z])/g, (c) => ' ' + c.toLowerCase());

/** Fits a value to a schema that may not know every setting yet. Lists what had to go. */
function accept(schema: Schema, value: object): { data: unknown; dropped: string[] } | null {
  const data = structuredClone(value) as Record<string, unknown>;
  const dropped: string[] = [];
  const parent = (path: PropertyKey[]) => path.reduce<Record<PropertyKey, unknown> | undefined>((o, k) => o?.[k] as Record<PropertyKey, unknown> | undefined, data);
  for (let round = 0; round < 6; round++) {
    const parsed = schema.safeParse(data);
    if (parsed.success) {
      const compare = (before: object, after: object, path: string) => {
        for (const [k, v] of Object.entries(before)) {
          const next = (after as Record<string, unknown>)[k];
          if (next === undefined) dropped.push(path + k);
          else if (v && typeof v === 'object' && !Array.isArray(v)) compare(v, next as object, `${path}${k}.`);
        }
      };
      compare(data, parsed.data as object, '');
      return { data: parsed.data, dropped };
    }
    for (const issue of parsed.error.issues) {
      if (issue.code === 'unrecognized_keys') for (const key of issue.keys ?? []) {
        delete parent(issue.path)?.[key];
        dropped.push([...issue.path, key].join('.'));
      } else if (issue.path.at(-1) === 'closure') {
        // Older builds have no side fastening. Buttons in front come closest.
        parent(issue.path.slice(0, -1))!.closure = 'buttons';
        dropped.push('side fastening');
      } else if (issue.path.at(-1) === 'collar') {
        parent(issue.path.slice(0, -1))!.collar = 'high';
        dropped.push('hood');
      } else return null;
    }
  }
  return null;
}

/**
 * Fits the patch to the appearance fields this build has. Fields the schema does
 * not know yet are reported instead of being stored where they would do nothing.
 */
export function connectAppearance(current: Appearance, patch: PhotoPatch, locked?: ReadonlySet<keyof PhotoPatch>): { appearance: Appearance; applied: string[]; unavailable: string[] } {
  const fields = appearanceFields();
  const next: Record<string, unknown> = { ...current };
  const applied: string[] = [], unavailable: string[] = [];
  for (const key of Object.keys(LABELS) as (keyof typeof LABELS)[]) {
    if (locked?.has(key)) continue;
    const schema = fields[key], value = patch[key];
    if (!schema) {
      unavailable.push(LABELS[key]);
      continue;
    }
    const fitted = typeof value === 'string' ? { data: schema.safeParse(value).data, dropped: [] } : accept(schema, value);
    if (fitted?.data === undefined) unavailable.push(LABELS[key]);
    else {
      next[key] = fitted.data;
      applied.push(LABELS[key]);
      unavailable.push(...fitted.dropped.map((path) => `${LABELS[key]}: ${plain(path)}`));
    }
  }
  return { appearance: next as Appearance, applied, unavailable };
}
/** True once generated outfits exist. Until then the closest wardrobe item is worn. */
export const hasOutfitDesign = () => 'outfitDesign' in CharacterConfigSchema.shape.appearance.shape;
