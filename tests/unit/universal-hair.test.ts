import { describe, expect, it } from 'vitest';
import * as T from 'three';
import {
  applyUniversalHairControl,
  buildUniversalHair,
  computeTransportFrames,
  countFlippedArea,
  createGabyBenchmarkBlueprint,
  evaluateBarycentricRoot,
  evaluateGrowthTangent,
  evaluateHairline,
  evaluateProfile,
  evaluateScalpCoverage,
  HairField,
  reconstructHairFromViews,
  relaxRestingCurve,
  sampleCenterline,
  sculptedProfileKnots,
  universalHairPresets,
} from '@character-studio/hair-design';
import {
  hairPreset,
  migrateHairDesignToUniversal,
  universalHairDesignSchema,
  type UniversalHairDesign,
} from '@character-studio/shared-types';

function makeHeadField(radiusX = 0.088, radiusY = 0.105, radiusZ = 0.095, centerY = 0.09): HairField {
  const s = new T.SphereGeometry(1, 32, 24);
  const pos = s.attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) * radiusX, pos.getY(i) * radiusY + centerY, pos.getZ(i) * radiusZ);
  }
  return new HairField({
    positions: [...pos.array],
    indices: [...s.index!.array],
    head: new Array<number>(s.index!.count / 3).fill(1),
  });
}

function validateGeometry(design: UniversalHairDesign, field: HairField) {
  const built = buildUniversalHair(design, field);
  const g = built.geometry;
  const pos = g.getAttribute('position')!;
  const norm = g.getAttribute('normal')!;
  const flex = g.getAttribute('_hairflex')!;
  const idx = g.getIndex()!;

  expect(pos.count).toBeGreaterThan(20);
  expect(built.triangles).toBeGreaterThan(20);
  expect(built.quads).toBeGreaterThan(10);
  expect(Array.from(pos.array).every(Number.isFinite)).toBe(true);
  expect(Array.from(norm.array).every(Number.isFinite)).toBe(true);
  expect(Array.from(flex.array).every((v) => Number.isFinite(v) && v >= 0 && v <= 1)).toBe(true);
  // Canonical Morphora hair attributes matching hair_iris_v1.glb & alex_eclipse_hair_v2.glb
  expect(g.getAttribute('_hairlayer')).toBeDefined();
  expect(g.getAttribute('_hairregion')).toBeDefined();
  expect(g.getAttribute('_hairglint')).toBeDefined();
  expect(Array.from(idx.array).every((i) => i >= 0 && i < pos.count)).toBe(true);

  const { flippedRatio, totalArea } = countFlippedArea(g);
  expect(totalArea).toBeGreaterThan(0);
  expect(flippedRatio).toBeLessThan(0.06);

  g.dispose();
  return built;
}

describe('UHCE V2 — mathematical core', () => {
  it('computes stable rotation-minimizing parallel transport frames along an inflection curve', () => {
    const pts = sampleCenterline([[0, 0, 0], [0, 0.1, 0.05], [0, 0.2, -0.05], [0, 0.3, 0.02]], 'bezier', 20);
    const frames = computeTransportFrames(pts, new T.Vector3(0, 0, 1));
    expect(frames.length).toBe(pts.length);
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i]!;
      expect(f.u.length()).toBeCloseTo(1, 5);
      expect(f.v.length()).toBeCloseTo(1, 5);
      expect(f.tangent.length()).toBeCloseTo(1, 5);
      expect(Math.abs(f.u.dot(f.v))).toBeLessThan(1e-5);
      expect(Math.abs(f.u.dot(f.tangent))).toBeLessThan(1e-5);
      if (i > 0) {
        // Adjacent frame U axes must not flip suddenly
        expect(f.u.dot(frames[i - 1]!.u)).toBeGreaterThan(0.5);
      }
    }
  });

  it('interpolates independent cross-sectional profile knots smoothly', () => {
    const knots = sculptedProfileKnots(0.02, 0.007, { rootScale: 0.6, peakAt: 0.35, crescent: 0.005, twistTip: 0.4 });
    const p0 = evaluateProfile(knots, 0);
    const pMid = evaluateProfile(knots, 0.35);
    const pEnd = evaluateProfile(knots, 1);
    expect(p0.w).toBeCloseTo(0.012, 4);
    expect(pMid.w).toBeCloseTo(0.02, 4);
    expect(pMid.c).toBeCloseTo(0.005, 4);
    expect(pEnd.w).toBeLessThan(0.001);
    expect(pEnd.r).toBeCloseTo(0.4, 4);
  });

  it('preserves arc length and pinned root in elastic-rod resting curve relaxation', () => {
    const straight = Array.from({ length: 10 }, (_, i) => new T.Vector3(0.08 + i * 0.03, 0.16, 0));
    const soft = relaxRestingCurve(straight, { stiffness: 0.12, gravity: 0.9, iterations: 16 });
    const stiff = relaxRestingCurve(straight, { stiffness: 0.92, gravity: 0.25, iterations: 16 });

    // Root and root tangent remain strictly anchored
    expect(soft[0]!.distanceTo(straight[0]!)).toBeLessThan(1e-5);
    expect(soft[1]!.distanceTo(straight[1]!)).toBeLessThan(1e-5);

    // Total arc length strictly preserved
    const arcLen = (pts: T.Vector3[]) => pts.slice(1).reduce((s, p, i) => s + p.distanceTo(pts[i]!), 0);
    expect(arcLen(soft)).toBeCloseTo(arcLen(straight), 4);
    expect(arcLen(stiff)).toBeCloseTo(arcLen(straight), 4);

    // Soft curve bends significantly lower than stiff curve
    expect(soft[soft.length - 1]!.y).toBeLessThan(stiff[stiff.length - 1]!.y - 0.01);
  });

  it('evaluates editable hairlines and parting-influenced tangent growth fields', () => {
    const std = evaluateHairline({ kind: 'rounded', elevationOffsetDeg: 0 }, 0);
    const peak = evaluateHairline({ kind: 'widowsPeak', elevationOffsetDeg: 0 }, 0);
    expect(peak).toBeLessThan(std); // Widow's peak dips lower at forehead center

    const n = new T.Vector3(0, 0, 1);
    const tLeft = evaluateGrowthTangent(10, 45, n, [], [{ id: 'p', kind: 'center', curve: [[0, 50]], strength: 0.9, falloffDeg: 40, swirl: 0 }]);
    const tRight = evaluateGrowthTangent(-10, 45, n, [], [{ id: 'p', kind: 'center', curve: [[0, 50]], strength: 0.9, falloffDeg: 40, swirl: 0 }]);
    expect(tLeft.x).toBeGreaterThan(0);
    expect(tRight.x).toBeLessThan(0);
    expect(Math.abs(tLeft.dot(n))).toBeLessThan(1e-5);
  });
});

describe('UHCE V2 — universal presets and Gaby benchmark', () => {
  const field = makeHeadField();

  it.each(Object.keys(universalHairPresets))('builds valid geometry for preset "%s"', (name) => {
    const design = universalHairPresets[name]!();
    const parsed = universalHairDesignSchema.parse(JSON.parse(JSON.stringify(design)));
    const built = validateGeometry(parsed, field);
    expect(built.totalLocks).toBeGreaterThan(2);
  });

  it('keeps Gaby compact, high-tied, and deterministic', () => {
    const gaby = createGabyBenchmarkBlueprint();
    const b1 = buildUniversalHair(gaby, field);
    const b2 = buildUniversalHair(gaby, field);
    expect(Array.from(b1.geometry.attributes.position!.array)).toEqual(
      Array.from(b2.geometry.attributes.position!.array),
    );
    expect(b1.tieBands).toBe(1);
    expect(b1.primaryLocks).toBeGreaterThan(10);
    expect(b1.secondaryLocks).toBeGreaterThan(10);
    expect(b1.decorativeLocks).toBeGreaterThan(0);

    // Compact rear high-tie must NOT hang to waist/chest
    const box = b1.geometry.boundingBox!;
    expect(box.min.y).toBeGreaterThan(-0.08);
    expect(box.max.y).toBeLessThan(0.28);

    // Disabling decorative strands keeps primary silhouette intact
    const noDeco = buildUniversalHair(gaby, field, { includeDecorative: false });
    expect(noDeco.decorativeLocks).toBe(0);
    expect(noDeco.primaryLocks).toBe(b1.primaryLocks);

    b1.geometry.dispose();
    b2.geometry.dispose();
    noDeco.geometry.dispose();
  });

  it('adapts hair roots cleanly across different head shapes', () => {
    const narrow = makeHeadField(0.075, 0.1, 0.085, 0.09);
    const wide = makeHeadField(0.105, 0.115, 0.108, 0.09);
    const gaby = createGabyBenchmarkBlueprint();
    const a = buildUniversalHair(gaby, narrow);
    const b = buildUniversalHair(gaby, wide);
    const sizeA = a.geometry.boundingBox!.getSize(new T.Vector3());
    const sizeB = b.geometry.boundingBox!.getSize(new T.Vector3());
    expect(sizeB.x).toBeGreaterThan(sizeA.x * 1.08);
    expect(sizeB.z).toBeGreaterThan(sizeA.z * 1.02);
    a.geometry.dispose();
    b.geometry.dispose();
  });

  it('computes barycentric roots, scalp coverage ratio and regional slider overrides', () => {
    const tri = {
      positions: [0, 0, 0, 1, 0, 0, 0, 0, 1],
      indices: [0, 1, 2],
      head: [1],
    };
    const root = evaluateBarycentricRoot(tri, 0, [0.2, 0.3, 0.5], 0.01);
    expect(root.position.x).toBeCloseTo(0.3, 4);
    expect(root.position.z).toBeCloseTo(0.5, 4);
    expect(Math.abs(root.position.y)).toBeCloseTo(0.01, 4);

    const gaby = createGabyBenchmarkBlueprint();
    const built = buildUniversalHair(gaby, field);
    expect(built.coverageRatio).toBeGreaterThan(0.85);
    const cov = evaluateScalpCoverage(built.geometry, field, gaby.hairline);
    // Including the under-cap is always >= sculpted-lock-only coverage (BUG 5 fix).
    expect(cov.coverageRatio).toBeGreaterThanOrEqual(built.coverageRatio);
    built.geometry.dispose();

    const spiky = universalHairPresets.shortSpiky!();
    const longer = applyUniversalHairControl(spiky, 'frontFringe', 'length', 0.22);
    expect(longer.regions.find((r) => r.id === 'frontFringe')!.length).toBeCloseTo(0.22, 4);
    expect(longer.regions.find((r) => r.id === 'nape')!.length).toBe(spiky.regions.find((r) => r.id === 'nape')!.length);
  });

  it('migrates V1 HairDesign non-destructively to V2 UniversalHairDesign', () => {
    for (const style of ['layered', 'ponytail', 'twinTails', 'long', 'tousled'] as const) {
      const v1 = hairPreset(style);
      const v2 = migrateHairDesignToUniversal(v1, `test_${style}`);
      expect(v2.version).toBe(2);
      const built = validateGeometry(v2, field);
      expect(built.totalLocks).toBeGreaterThan(0);
    }
  });
});

describe('UHCE V2 — multi-view Image → Hair reconstruction', () => {
  it('reconstructs an editable blueprint from six reference views', () => {
    const res = reconstructHairFromViews([
      { view: 'front', confidence: 0.9, relativeLength: 1.05, widthRatio: 1.18, partingOffset: 0.15, fringeCoverage: 0.72, colors: { base: '#483444', root: '#2B1F29', tip: '#664B5E' } },
      { view: 'back', confidence: 0.88, relativeLength: 1.08, widthRatio: 1.2, tieLocation: { azDeg: 180, elDeg: 32, compact: true } },
      { view: 'left', confidence: 0.86, relativeLength: 1.06, tieLocation: { azDeg: 180, elDeg: 30, compact: true } },
      { view: 'right', confidence: 0.85, relativeLength: 1.04, tieLocation: { azDeg: 180, elDeg: 31, compact: true } },
      { view: 'left45', confidence: 0.87, relativeLength: 1.06 },
      { view: 'right45', confidence: 0.86, relativeLength: 1.05 },
    ], { id: 'recon_gaby' });

    expect(res.draft).toBe(false);
    expect(res.confidence).toBeGreaterThan(0.6);
    expect(res.confidence).toBeLessThanOrEqual(0.75);
    expect(res.extractionConfidence).toBeGreaterThan(0.7);
    expect(res.structuralConfidence).toBeGreaterThan(0.6);
    expect(res.resemblance).toBeNull();
    expect(res.blueprint.bundles.length).toBe(1);
    expect(res.blueprint.material.baseColor).toBe('#483444');
    expect(res.energy.total).toBeGreaterThan(0);
    expect(res.energy.total).toBeLessThan(0.5);

    const field = makeHeadField();
    const built = validateGeometry(res.blueprint, field);
    expect(built.tieBands).toBe(1);
  });

  it('flags low-confidence / single-view inputs as reviewable drafts', () => {
    const res = reconstructHairFromViews([{ view: 'front', confidence: 0.45 }]);
    expect(res.draft).toBe(true);
    expect(res.warnings.length).toBeGreaterThan(0);
  });
});
