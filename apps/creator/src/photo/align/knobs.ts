// The body sliders that show in an outline, as settings the fit can turn.
import { bodyMorphDefinitions, type CharacterConfig } from '@character-studio/shared-types';
import type { CharacterAssembler } from '@character-studio/character-assembler';
import type { BodyShape } from '../../store/useCreatorStore';
import type { OutfitDesign } from '../outfit';
import type { Knob, Values } from './body';

const PROPORTIONS = ['torsoProportion', 'legProportion', 'armProportion', 'neckProportion', 'handSize'] as const;
/** Depth and muscle definition do not show from the front. */
const MORPHS = ['shoulderWidth', 'shoulderSlope', 'chestWidth', 'waistWidth', 'hipWidth', 'bodyMass'];
/** Clothes hide the body, so its shape only moves this far from the preset. */
const REACH = 0.35;

/** The parts of generated clothes that change the outline. They explain loose cloth better than the body does. */
const CLOTHES = ['top.fit', 'bottom.fit', 'bottom.flare', 'bottom.length'] as const;
type Tailor = CharacterAssembler & { setOutfitDesign?: (design: OutfitDesign) => void };

export function bodyKnobs(assembler: Tailor, config: CharacterConfig, supported: readonly string[], outfit: OutfitDesign | null) {
  const worn = outfit && assembler.setOutfitDesign && structuredClone(outfit) as OutfitDesign & Record<string, Record<string, number> | undefined>;
  const { proportions, morphs, height } = structuredClone(config.body);
  const knobs: Knob[] = [
    ...PROPORTIONS.map((key) => ({ key, start: proportions[key], min: 0.85, max: 1.15, unit: 0.005 })),
    ...bodyMorphDefinitions(config.body.assetId).filter(({ key }) => MORPHS.includes(key) && supported.includes(key)).map(({ key, min, max, defaultValue }) => {
      const start = morphs[key] ?? defaultValue;
      return { key, start, min: Math.max(min, start - REACH), max: Math.min(max, start + REACH), unit: 0.01 };
    }),
    ...(worn ? CLOTHES.flatMap((key) => {
      const [piece, field] = key.split('.') as [string, string], start = worn[piece]?.[field];
      return start === undefined ? [] : [{ key, start, min: 0, max: 1, unit: 0.02 }];
    }) : []),
  ].filter((k) => k.start >= k.min && k.start <= k.max);
  const now = Object.fromEntries(knobs.map((k) => [k.key, k.start])) as Values;
  const inProportions = (key: string) => (PROPORTIONS as readonly string[]).includes(key);
  const proportionsOf = (values: Values) => ({ ...proportions, ...Object.fromEntries(Object.entries(values).filter(([k]) => inProportions(k))) });
  const outfitOf = (values: Values) => {
    if (!worn) return null;
    const next = structuredClone(worn);
    for (const [key, value] of Object.entries(values)) if (key.includes('.')) next[key.split('.')[0]!]![key.split('.')[1]!] = value;
    return next as OutfitDesign;
  };
  /** Returns true if garments were cut anew. */
  const apply = (values: Values) => {
    let sized = false, tailored = false;
    for (const { key } of knobs) if (values[key] !== now[key]) {
      if (inProportions(key)) sized = true;
      else if (key.includes('.')) tailored = true;
      else assembler.setMorph(key, values[key]!);
      now[key] = values[key]!;
    }
    if (sized) assembler.setProportions(proportionsOf(values));
    if (tailored) assembler.setOutfitDesign!(outfitOf(values)!);
    return tailored;
  };
  const shapeOf = (values: Values): BodyShape => ({
    height, proportions: proportionsOf(values),
    morphs: { ...morphs, ...Object.fromEntries(Object.entries(values).filter(([k]) => !inProportions(k) && !k.includes('.'))) },
  });
  return { knobs, apply, shapeOf, outfitOf };
}
