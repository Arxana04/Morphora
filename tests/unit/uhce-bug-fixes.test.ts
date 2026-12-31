import { describe, expect, it } from 'vitest';
import * as T from 'three';
import {
  applyUniversalHairControl,
  buildUniversalHair,
  computeTransportFrames,
  countFlippedArea,
  HairField,
  resolveAttachment,
  sampleCenterline,
  sculptedProfileKnots,
  universalHairPresets,
} from '@character-studio/hair-design';
import { universalHairDesignSchema } from '@character-studio/shared-types';

function makeHeadField(rx = 0.088, ry = 0.105, rz = 0.095, cy = 0.09): HairField {
  const s = new T.SphereGeometry(1, 28, 22);
  const pos = s.attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) * rx, pos.getY(i) * ry + cy, pos.getZ(i) * rz);
  }
  return new HairField({
    positions: [...pos.array],
    indices: [...s.index!.array],
    head: new Array<number>(s.index!.count / 3).fill(1),
  });
}

describe('UHCE critical bug-fix regression suite (BUG 1–7)', () => {
  const field = makeHeadField();

  it('BUG 1: regional growth direction visibly changes generated lock paths', () => {
    const base = universalHairDesignSchema.parse({
      version: 2, id: 'dir_test', seed: 7,
      regions: [{ id: 'leftSide', azCenterDeg: 75, azHalfSpanDeg: 30, elMinDeg: 10, elMaxDeg: 50, direction: [0.6, -0.8, 0.6], length: 0.14, density: 1.0 }],
    });
    const opp = universalHairDesignSchema.parse({
      ...base,
      regions: [{ ...base.regions[0]!, direction: [-0.8, -0.6, -0.6] }],
    });
    const b1 = buildUniversalHair(base, field);
    const b2 = buildUniversalHair(opp, field);
    expect(Array.from(b1.geometry.attributes.position!.array)).not.toEqual(
      Array.from(b2.geometry.attributes.position!.array),
    );
    b1.geometry.dispose();
    b2.geometry.dispose();
  });

  it('BUG 2: resolveAttachment uses real barycentric triangle interpolation when bound', () => {
    const triField = new HairField({
      positions: [
        ...Array.from(new T.SphereGeometry(0.1, 16, 12).translate(0, 0.09, 0).attributes.position!.array),
        0, 0.5, 0, 1, 0.5, 0, 0, 0.5, 1,
      ],
      indices: [
        ...Array.from(new T.SphereGeometry(0.1, 16, 12).index!.array),
        // Extra test triangle at end
        221, 222, 223,
      ],
      head: new Array<number>(500).fill(1),
    });
    const triIndex = triField.surface.indices.length / 3 - 1;
    const res = resolveAttachment(triField, {
      triangleIndex: triIndex,
      barycentric: [0.25, 0.5, 0.25],
      azDeg: 0,
      elDeg: 0,
      clearance: 0.01,
    });
    expect(res.point.x).toBeCloseTo(0.5, 4);
    expect(res.point.z).toBeCloseTo(0.25, 4);
    expect(Math.abs(res.point.y - 0.5)).toBeCloseTo(0.01, 4);
  });

  it('BUG 3 & 4: single explicit lock does NOT disable regional or crown secondary coverage', () => {
    const withExplicit = universalHairDesignSchema.parse({
      ...universalHairPresets.highPonytail!(),
      regions: [
        { id: 'frontFringe', azCenterDeg: 0, azHalfSpanDeg: 45, elMinDeg: 35, elMaxDeg: 65, direction: [0, -0.9, 0.3], length: 0.12, density: 1.0 },
      ],
      locks: [
        {
          id: 'single_crown_lock',
          regionId: 'crown',
          tier: 'primary',
          root: { azDeg: 0, elDeg: 70, clearance: 0.006 },
          controlPoints: [[0, 0.19, 0.02], [0, 0.2, -0.04], [0, 0.16, -0.09]],
          crossSection: { knots: sculptedProfileKnots(0.018, 0.007), sides: 8, edgeSharpness: 0.2 },
          tipStyle: 'tapered',
          anchor: 0.8,
          colorRole: 'base',
          shadeWeight: 0.4,
          layerDepth: 0.5,
          mirror: false,
        },
        {
          id: 'single_fringe_lock',
          regionId: 'frontFringe',
          tier: 'primary',
          root: { azDeg: 0, elDeg: 52, clearance: 0.006 },
          controlPoints: [[0, 0.17, 0.06], [0, 0.12, 0.1], [0, 0.07, 0.09]],
          crossSection: { knots: sculptedProfileKnots(0.018, 0.007), sides: 8, edgeSharpness: 0.2 },
          tipStyle: 'tapered',
          anchor: 0.3,
          colorRole: 'base',
          shadeWeight: 0.4,
          layerDepth: 0.5,
          mirror: false,
        },
      ],
    });
    const built = buildUniversalHair(withExplicit, field);
    // Secondary region fill + crown sweeps must STILL exist!
    expect(built.resolvedLocks.some((l) => l.id.startsWith('region_frontFringe_'))).toBe(true);
    expect(built.resolvedLocks.some((l) => l.id.startsWith('crown_sweep_'))).toBe(true);
    // Every generated scalp lock retains a persistent root binding!
    const regionLocks = built.resolvedLocks.filter((l) => l.id.startsWith('region_'));
    expect(regionLocks.length).toBeGreaterThan(0);
    expect(regionLocks.every((l) => l.root !== undefined)).toBe(true);
    built.geometry.dispose();
  });

  it('BUG 5: sculpted-lock coverage triggers bounded corrective pass when scalp is exposed', () => {
    const sparse = universalHairDesignSchema.parse({
      version: 2, id: 'sparse_test', seed: 3,
      renderScalpCap: true, renderCrownMass: true,
      regions: [{ id: 'frontFringe', azCenterDeg: 0, azHalfSpanDeg: 35, elMinDeg: 40, elMaxDeg: 65, length: 0.08, density: 0.6 }],
    });
    const built = buildUniversalHair(sparse, field);
    expect(built.resolvedLocks.some((l) => l.id.startsWith('coverage_fill_'))).toBe(true);
    expect(built.coverageRatio).toBeGreaterThan(0);
    built.geometry.dispose();
  });

  it('BUG 6: strongly curved S-shaped lock preserves continuous frame orientation with zero 180° flips', () => {
    const sPts = sampleCenterline([[0, 0.16, 0.05], [0.06, 0.08, 0.1], [-0.06, 0.0, 0.06], [0.05, -0.09, 0.02]], 'bezier', 24);
    const frames = computeTransportFrames(sPts, new T.Vector3(0, 0, 1));
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i]!.v.dot(frames[i - 1]!.v)).toBeGreaterThan(0.4);
      expect(frames[i]!.u.dot(frames[i - 1]!.u)).toBeGreaterThan(0.4);
    }
    const design = universalHairDesignSchema.parse({
      version: 2, id: 's_lock', seed: 5,
      renderScalpCap: false, renderCrownMass: false,
      locks: [{
        id: 's_curve', tier: 'primary', curveType: 'bezier',
        controlPoints: [[0, 0.16, 0.05], [0.06, 0.08, 0.1], [-0.06, 0.0, 0.06], [0.05, -0.09, 0.02]],
        crossSection: { knots: sculptedProfileKnots(0.018, 0.008), sides: 8, edgeSharpness: 0.2 },
        tipStyle: 'tapered', anchor: 0.2, colorRole: 'base', shadeWeight: 0.4, layerDepth: 0.5, mirror: true,
      }],
    });
    const built = buildUniversalHair(design, field);
    expect(countFlippedArea(built.geometry).flippedRatio).toBeLessThan(0.04);
    built.geometry.dispose();
  });

  it('BUG 7: moving thickness slider through multiple values and returning restores exact geometry deterministically', () => {
    const baseline = universalHairPresets.gaby!();
    const startVal = 0.006;
    const d1 = applyUniversalHairControl(baseline, 'all', 'thickness', 0.011, baseline);
    const d2 = applyUniversalHairControl(d1, 'all', 'thickness', 0.0035, baseline);
    const dBack = applyUniversalHairControl(d2, 'all', 'thickness', startVal, baseline);

    const bOrig = buildUniversalHair(baseline, field);
    const bBack = buildUniversalHair(dBack, field);
    expect(Array.from(bBack.geometry.attributes.position!.array)).toEqual(
      Array.from(bOrig.geometry.attributes.position!.array),
    );
    bOrig.geometry.dispose();
    bBack.geometry.dispose();
  });
});
