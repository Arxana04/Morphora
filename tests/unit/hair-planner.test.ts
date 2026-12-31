import { describe, expect, it } from 'vitest';
import * as T from 'three';
import {
  HairField, hairCatalog, reconstructHairFromViews, regeneratePhotoHair, planForDesign,
  planHairConstruction,
  validateHairConstructionPlan,
  executeHairConstructionPlan,
  refineHairConstructionPlan,
  exportHairBlueprint,
  importHairBlueprint,
} from '../../packages/hair-design/src/index.js';

function loadSyntheticField(): HairField {
  const s = new T.SphereGeometry(1, 32, 24);
  const pos = s.attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) * 0.088, pos.getY(i) * 0.105 + 0.09, pos.getZ(i) * 0.095);
  }
  const indices = [...(s.index?.array ?? [])];
  return new HairField({
    positions: [...pos.array],
    indices,
    head: Array(indices.length / 3).fill(true),
  });
}

describe('Intelligent Hair Construction Planner (HCP V1)', () => {
  it('generates distinct structured blueprints for windswept, wolfcut, halfTied, and shortSpiky', () => {
    const windswept = planHairConstruction([{ view: 'front', confidence: 0.9 }], { forceFamily: 'windswept' });
    const wolfcut = planHairConstruction([{ view: 'front', confidence: 0.9 }], { forceFamily: 'wolfcut' });
    const halfTied = planHairConstruction([{ view: 'front', confidence: 0.9 }], { forceFamily: 'halfTied' });
    const spiky = planHairConstruction([{ view: 'front', confidence: 0.9 }], { forceFamily: 'shortSpiky' });

    for (const p of [windswept, wolfcut, halfTied, spiky]) {
      expect(validateHairConstructionPlan(p).valid).toBe(true);
      expect(p.canonicalSources.structure).toContain('male_base_v2.glb');
      expect(p.canonicalSources.artistic).toContain('hair_iris_v1.glb');
      expect(p.operations.length).toBeGreaterThanOrEqual(4);
    }

    // Distinct structural decisions (crown origin, density, animation profile, bundles)
    expect(halfTied.blueprint.bundles.length).toBeGreaterThan(0);
    expect(windswept.blueprint.bundles.length).toBe(0);
    expect(halfTied.animationProfile).toBe('ponytail');
    expect(spiky.animationProfile).toBe('short');
    expect(windswept.identity.crownOrigin.azDeg).not.toBe(wolfcut.identity.crownOrigin.azDeg);
    expect(windswept.identity.density).toBe('moderate');
    expect(halfTied.identity.density).toBe('low');
    expect(spiky.identity.density).toBe('high');
  });

  it('rejects Alex V1 provenance and invalid plans', () => {
    const plan = planHairConstruction([{ view: 'front', confidence: 0.8 }], { forceFamily: 'windswept' });
    plan.canonicalSources.structure = 'assets/male_base_v1.glb';
    const check = validateHairConstructionPlan(plan);
    expect(check.valid).toBe(false);
    expect(check.errors.join(' ')).toMatch(/Alex V1/i);
  });

  it('round-trips external blueprint JSON cleanly via exportHairBlueprint / importHairBlueprint', () => {
    const original = planHairConstruction(
      [
        { view: 'front', confidence: 0.9, colors: { base: '#2B2B2F', root: '#1D1D21', tip: '#585861' } },
        { view: 'back', confidence: 0.85 },
      ],
      { forceFamily: 'windswept', id: 'test_windswept_plan' },
    );
    const json = exportHairBlueprint(original);
    const imported = importHairBlueprint(json);
    expect(imported.id).toBe('test_windswept_plan');
    expect(imported.family).toBe('windswept');
    expect(imported.evidence.ambiguities).toEqual([]);
    expect(imported.material.baseColor).toBe('#2B2B2F');
  });

  it('executes a validated Windswept plan through Morphora HairField and emits all canonical streams', () => {
    const field = loadSyntheticField();
    const plan = planHairConstruction(
      [
        { view: 'front', confidence: 0.9, colors: { base: '#2B2B2F', root: '#1D1D21', tip: '#585861' } },
        { view: 'left', confidence: 0.85 },
        { view: 'right', confidence: 0.85 },
        { view: 'back', confidence: 0.82 },
      ],
      { forceFamily: 'windswept', seed: 42 },
    );
    const built = executeHairConstructionPlan(plan, field);
    expect(built.totalLocks).toBeGreaterThan(8);
    expect(built.triangles).toBeGreaterThan(500);
    expect(built.geometry.getAttribute('position')).toBeDefined();
    expect(built.geometry.getAttribute('normal')).toBeDefined();
    expect(built.geometry.getAttribute('_hairflex')).toBeDefined();
    expect(built.geometry.getAttribute('_hairlayer')).toBeDefined();
    expect(built.geometry.getAttribute('_hairregion')).toBeDefined();
    expect(built.geometry.getAttribute('_hairglint')).toBeDefined();
    built.geometry.dispose();
  });

  it('runs bounded local numerical render-and-refine without external APIs', () => {
    const field = loadSyntheticField();
    const initial = planHairConstruction([{ view: 'front', confidence: 0.9 }], { forceFamily: 'windswept', seed: 11 });
    const res = refineHairConstructionPlan(
      initial,
      field,
      { relativeLength: 1.55, widthRatio: 1.45, minCoverage: 0.78 },
      { maxIterations: 3 },
    );
    expect(res.history.length).toBeGreaterThanOrEqual(2);
    expect(res.history.length).toBeLessThanOrEqual(4);
    expect(res.history[res.history.length - 1]!.totalError).toBeLessThanOrEqual(res.history[0]!.totalError + 0.05);
    expect(validateHairConstructionPlan(res.bestPlan).valid).toBe(true);
    res.bestBuild.geometry.dispose();
  });
});

it('persists regional evidence, regenerates native locks and leaves catalog entries unchanged',()=>{
  const before=JSON.stringify(hairCatalog);
  const mask96=new Uint8Array(9216);
  mask96.fill(1,410,2480);
  const silhouettePoints=Array.from({length:35},(_,i):[number,number]=>[(i-17)/16,Math.abs(i-17)>10?0.6:-0.15]);
  const initial=reconstructHairFromViews([{view:'front',confidence:0.86,mask96,silhouettePoints,jagged:0.14}],{id:'test',plan:true}).blueprint;
  const saved=importHairBlueprint(exportHairBlueprint(planForDesign(initial))).blueprint;
  expect(saved).toEqual(JSON.parse(JSON.stringify(initial)));
  const next=regeneratePhotoHair(saved,'second');
  expect(next.construction?.family).toBe('shortSpiky');
  expect(next.construction?.observations[0]?.mask).toBe(initial.construction?.observations[0]?.mask);
  expect(next.id).toBe('second');
  expect(next.seed).not.toBe(initial.seed);
  expect(next.material).toEqual(saved.material);
  expect(next.locks.some(l=>l.regionId==='nape')).toBe(true);
  expect(JSON.stringify(hairCatalog)).toBe(before);
});
