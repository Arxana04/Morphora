import { describe, expect, it } from 'vitest';
import * as T from 'three';
import {
  buildUniversalHair,
  HairField,
  reconstructHairFromViews,
  type ReferenceHairObservation,
} from '@character-studio/hair-design';

function makeHeadField(): HairField {
  const s = new T.SphereGeometry(0.092, 24, 18).translate(0, 0.09, 0);
  return new HairField({
    positions: [...s.attributes.position!.array],
    indices: [...s.index!.array],
    head: new Array<number>(s.index!.count / 3).fill(1),
  });
}

describe('Image → Hair multi-view reconstruction pipeline', () => {
  const field = makeHeadField();

  const cases: { name: string; obs: ReferenceHairObservation[]; expectBundle: boolean; expectProfile: string }[] = [
    {
      name: 'compact high-tied hairstyle (Gaby-like)',
      obs: [
        { view: 'front', confidence: 0.88, relativeLength: 1.05, widthRatio: 1.15, fringeCoverage: 0.72, partingOffset: 0.12, colors: { base: '#483444', root: '#2B1F29', tip: '#664B5E' } },
        { view: 'back', confidence: 0.86, relativeLength: 1.08, widthRatio: 1.2, tieLocation: { azDeg: 180, elDeg: 32, compact: true } },
        { view: 'left', confidence: 0.85, relativeLength: 1.06, tieLocation: { azDeg: 180, elDeg: 30, compact: true } },
        { view: 'right', confidence: 0.85, relativeLength: 1.06, tieLocation: { azDeg: 180, elDeg: 30, compact: true } },
        { view: 'left45', confidence: 0.84, relativeLength: 1.05 },
        { view: 'right45', confidence: 0.84, relativeLength: 1.05 },
      ],
      expectBundle: true,
      expectProfile: 'ponytail',
    },
    {
      name: 'short spiky hair',
      obs: [
        { view: 'front', confidence: 0.85, relativeLength: 0.92, widthRatio: 1.28, fringeCoverage: 0.55, colors: { base: '#252936', root: '#151821', tip: '#3F475E' } },
        { view: 'back', confidence: 0.82, relativeLength: 0.9 },
        { view: 'left', confidence: 0.8, relativeLength: 0.92 },
        { view: 'right', confidence: 0.8, relativeLength: 0.92 },
      ],
      expectBundle: false,
      expectProfile: 'short',
    },
    {
      name: 'long straight hair',
      obs: [
        { view: 'front', confidence: 0.9, relativeLength: 2.8, widthRatio: 1.15, fringeCoverage: 0.65, partingOffset: 0, colors: { base: '#1E1B24', tip: '#342F3E' } },
        { view: 'back', confidence: 0.88, relativeLength: 2.9 },
        { view: 'left', confidence: 0.86, relativeLength: 2.85 },
        { view: 'right', confidence: 0.86, relativeLength: 2.85 },
      ],
      expectBundle: false,
      expectProfile: 'long',
    },
    {
      name: 'twin tails',
      obs: [
        { view: 'front', confidence: 0.88, relativeLength: 2.2, widthRatio: 1.45, colors: { base: '#3B2846', tip: '#7C4B94' } },
        { view: 'back', confidence: 0.87, relativeLength: 2.3, tieLocation: { azDeg: 128, elDeg: 22, compact: false } },
        { view: 'left', confidence: 0.84, relativeLength: 2.2 },
        { view: 'right', confidence: 0.84, relativeLength: 2.2 },
      ],
      expectBundle: true,
      expectProfile: 'twins',
    },
  ];

  it.each(cases)('reconstructs valid editable geometry for $name', ({ obs, expectBundle, expectProfile }) => {
    const res = reconstructHairFromViews(obs);
    // Honest confidence: < 5 views stays flagged as a draft until all 6 angles are verified.
    expect(res.draft).toBe(obs.length < 5);
    expect(res.resemblance).toBeNull();
    expect(res.blueprint.bundles.length > 0).toBe(expectBundle);
    expect(res.blueprint.animation.profile).toBe(expectProfile);
    expect(res.energy.total).toBeGreaterThan(0);
    expect(res.energy.total).toBeLessThan(0.5);

    const built = buildUniversalHair(res.blueprint, field);
    expect(built.triangles).toBeGreaterThan(100);
    expect(built.totalLocks).toBeGreaterThan(4);
    expect(Array.from(built.geometry.attributes.position!.array).every(Number.isFinite)).toBe(true);
    built.geometry.dispose();
  });

  it('flags uncertain single-view references as drafts with warnings', () => {
    const res = reconstructHairFromViews([{ view: 'front', confidence: 0.35 }]);
    expect(res.draft).toBe(true);
    expect(res.warnings.length).toBeGreaterThan(0);
  });
});
