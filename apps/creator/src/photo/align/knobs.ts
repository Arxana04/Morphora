// The body sliders that show in an outline, as settings the fit can turn.
import { bodyMorphDefinitions, type CharacterConfig } from '@character-studio/shared-types';
import type { CharacterAssembler } from '@character-studio/character-assembler';
import type { BodyShape } from '../../store/useCreatorStore';
import type { Knob, Values } from './body';

const PROPORTIONS = ['torsoProportion', 'legProportion', 'armProportion', 'neckProportion', 'handSize'] as const;
/** Depth and muscle definition do not show from the front. */
const MORPHS = ['shoulderWidth', 'shoulderSlope', 'chestWidth', 'waistWidth', 'hipWidth', 'bodyMass'];
/** Clothes hide the body, so its shape only moves this far from the preset. */
const REACH = 0.35;

/** Generated clothes keep their cut: tailoring them anew takes seconds, far too long for hundreds of trials. */
export function bodyKnobs(assembler: CharacterAssembler, config: CharacterConfig, supported: readonly string[]) {
  const { proportions, morphs, height } = structuredClone(config.body);
  const knobs: Knob[] = [
    ...PROPORTIONS.map((key) => ({ key, start: proportions[key], min: 0.85, max: 1.15, unit: 0.005 })),
    ...bodyMorphDefinitions(config.body.assetId).filter(({ key }) => MORPHS.includes(key) && supported.includes(key)).map(({ key, min, max, defaultValue }) => {
      const start = morphs[key] ?? defaultValue;
      return { key, start, min: Math.max(min, start - REACH), max: Math.min(max, start + REACH), unit: 0.01 };
    }),
  ].filter((k) => k.start >= k.min && k.start <= k.max);
  const now = Object.fromEntries(knobs.map((k) => [k.key, k.start])) as Values;
  const inProportions = (key: string) => (PROPORTIONS as readonly string[]).includes(key);
  const proportionsOf = (values: Values) => ({ ...proportions, ...Object.fromEntries(Object.entries(values).filter(([k]) => inProportions(k))) });
  const apply = (values: Values) => {
    let sized = false;
    for (const { key } of knobs) if (values[key] !== now[key]) {
      if (inProportions(key)) sized = true;
      else assembler.setMorph(key, values[key]!);
      now[key] = values[key]!;
    }
    if (sized) assembler.setProportions(proportionsOf(values));
  };
  const shapeOf = (values: Values): BodyShape => ({
    height, proportions: proportionsOf(values),
    morphs: { ...morphs, ...Object.fromEntries(Object.entries(values).filter(([k]) => !inProportions(k))) },
  });
  return { knobs, apply, shapeOf };
}
