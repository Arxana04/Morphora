import * as T from 'three';
import {cropFill} from './cropped.js';
import type { HairLockDefinition, HairMaterialDefinition, UniversalHairDesign } from '@character-studio/shared-types';
import { buildBundleLocks, type BundleTieBand } from './bundle.js';
import { direction, type HairField } from './field.js';
import { relaxRestingCurve, sculptedProfileKnots } from './frame.js';
import { constrainPointToMass, evaluateMasses } from './mass.js';
import { evaluateGrowthTangent, evaluateHairline, resolveAttachment } from './scalp.js';
import { evaluateScalpCoverage } from './scalpFlow.js';
import {
  createUniversalMesher,
  finalizeGeometry,
  stylizedMassNormal,
  sweepUniversalLock,
  type UniversalMesher,
} from './universalLock.js';

import {editedGrowth} from './transfer.js';
import {buildHair} from './index.js';
const V = T.Vector3;
const { clamp, lerp, smoothstep } = T.MathUtils;
const RAD = Math.PI / 180;
const SHADOW_TINT = new T.Color(0.46, 0.36, 0.62);

export interface UniversalHairBuild {
  geometry: T.BufferGeometry;
  profile: UniversalHairDesign['animation']['profile'];
  primaryLocks: number;
  secondaryLocks: number;
  decorativeLocks: number;
  totalLocks: number;
  triangles: number;
  quads: number;
  tieBands: number;
  /** True if any generated lock point required torso/face fitting adjustment. */
  fittedPoints: number;
  /** Fraction of intended scalp area covered by evaluated hair geometry [0..1]. */
  coverageRatio: number;
  /** Total resolved lock blueprints (explicit + bundle-generated + region-generated). */
  resolvedLocks: HairLockDefinition[];
}

function seededRng(seed: number) {
  let s = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Thin under-cap conforming to the editable hairline so partings never expose bare scalp. */
function buildScalpCap(
  out: UniversalMesher,
  field: HairField,
  design: UniversalHairDesign,
): void {
  const cols = 48;
  const rows = 10;
  const base = out.count;
  const p = new V();
  const n = new V();
  const col = new T.Color(design.material.rootColor ?? design.material.baseColor).multiplyScalar(0.72);
  col.lerp(col.clone().multiply(SHADOW_TINT), design.material.shade * 0.5);

  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    for (let a = 0; a <= cols; a++) {
      const az = (a / cols) * 2 * Math.PI;
      const lineEl = evaluateHairline(design.hairline, az);
      const el = lerp(Math.PI / 2, lineEl, v);
      direction(az, el, n);
      field.scalp(n, r === rows ? -0.0015 : design.scalpCapOffset, p);
      out.vertex(p, stylizedMassNormal(field, p, n), col, a / cols, v * 0.25, 0);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let a = 0; a < cols; a++) {
      const i = base + r * (cols + 1) + a;
      const d = i + cols + 1;
      if (r > 0) out.index.push(i, d, i + 1);
      out.index.push(i + 1, d, d + 1);
      out.quadCount++;
    }
  }
}

/** Continuous sculpted crown mass conforming to the hairline and softly shaded top-to-bottom. */
function buildCrownMass(
  out: UniversalMesher,
  field: HairField,
  design: UniversalHairDesign,
): void {
  const cols = design.cropFit?96:64;
  const rows = 18;
  const base = out.count;
  const p = new V();
  const n = new V();
  const baseCol = new T.Color(design.material.baseColor).multiplyScalar(0.84);
  const darkCol = baseCol.clone().multiply(SHADOW_TINT);
  const ink = new T.Color();

  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    for (let a = 0; a <= cols; a++) {
      const az = (a / cols) * 2 * Math.PI;
      const lineEl = evaluateHairline(design.hairline, az);
      const el = lerp(Math.PI / 2, lineEl, v);
      // Keep the continuous mass strictly underneath sculpted locks as a subtle anti-gap backing
      // (previously 0.014m, which swallowed crown & temple locks and looked like a smooth bald cap).
      const lift = r === rows
        ? (design.cropFit?.lift ? .0006 : -.0015)
        : 0.0015 + design.crownMassThickness * (design.cropFit?.lift ? .53 : .32) * Math.sqrt(smoothstep(el - lineEl, -0.04, 0.58));
      const compact=design.cropFit;
      const side=Math.abs(Math.sin(az));
      const contour=(.0065+.001*side**2+.0015*Math.max(0,-Math.cos(az)))*(1-.32*Math.sin(Math.max(0,el))**4);
      const backing=compact?.lift ? .0006+contour*smoothstep(el-lineEl,0,.32) : lift;
      field.scalp(direction(az, el, n), backing, p);
      const shade = Math.min(1, design.material.shade) * smoothstep(v, 0.65, 0.96);
      ink.copy(baseCol).lerp(darkCol, shade);
      out.vertex(p, stylizedMassNormal(field, p, n), ink, (a / cols) * 6, 0.25 * v, 0);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let a = 0; a < cols; a++) {
      const i = base + r * (cols + 1) + a;
      const d = i + cols + 1;
      if (r > 0) out.index.push(i, d, i + 1);
      out.index.push(i + 1, d, d + 1);
      out.quadCount++;
    }
  }
}

/** Emits a sculpted tie band torus around a bundle attachment. */
function buildTieBand(out: UniversalMesher, tie: BundleTieBand, mat: HairMaterialDefinition): void {
  const base = out.count;
  const around = 20;
  const tube = 6;
  const u = new V(0, 0, 1).cross(tie.axis);
  if (u.lengthSq() < 0.01) u.set(1, 0, 0);
  u.normalize();
  const w = new V().crossVectors(tie.axis, u).normalize();
  const col = new T.Color(tie.colorHex ?? mat.accentColor);
  const p = new V();
  const n = new V();
  const spoke = new V();

  for (let i = 0; i < around; i++) {
    for (let k = 0; k < tube; k++) {
      const a = (i / around) * 2 * Math.PI;
      const b = (k / tube) * 2 * Math.PI;
      spoke.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a));
      n.copy(spoke).multiplyScalar(Math.cos(b)).addScaledVector(tie.axis, Math.sin(b)).normalize();
      p.copy(tie.center).addScaledVector(spoke, tie.radius).addScaledVector(n, 0.0048);
      out.vertex(p, n, col, 0.5, 0.5, 0);
    }
  }
  for (let i = 0; i < around; i++) {
    for (let k = 0; k < tube; k++) {
      const a = base + i * tube + k;
      const b = base + i * tube + ((k + 1) % tube);
      const c = base + ((i + 1) % around) * tube + k;
      const d = base + ((i + 1) % around) * tube + ((k + 1) % tube);
      out.index.push(a, c, b, b, c, d);
      out.quadCount++;
    }
  }
}

/**
 * Generates regional fill locks guided by the blended tangent growth field and hairline.
 * Used when a blueprint defines regions without manually listing every lock.
 */
function generateRegionLocks(
  design: UniversalHairDesign,
  field: HairField,
): HairLockDefinition[] {
  const rnd = seededRng(design.seed + 1337);
  const generated: HairLockDefinition[] = [];

  for (const r of design.regions) {
    // BUG 4 FIX: Never disable an entire region just because one explicit lock exists.
    // Explicit locks serve as primary constraints; skip only near-duplicate fill roots (< 8°).
    if (r.density <= 0.05) continue;
    const explicitRoots = design.locks
      .filter((l) => l.regionId === r.id && l.root)
      .map((l) => l.root!);

    const isFringe = r.id.toLowerCase().includes('fringe') || Math.abs(r.azCenterDeg) < 42;
    const isSide = !isFringe && Math.abs(r.azCenterDeg) < 120;
    const spanArc = (r.azHalfSpanDeg * 2) / (isFringe ? 24 : 28);
    // Construct meaningful multi-layer depth (underlayer for coverage + outer sculpted layer for silhouette).
    const layers: { id: string; tier: 'primary' | 'secondary'; countScale: number; lenScale: number; liftOffset: number; widthScale: number; depthOffset: number; shadeBoost: number }[] = isFringe
      ? [
          { id: 'under', tier: 'secondary', countScale: 0.72, lenScale: 0.84, liftOffset: 0.0, widthScale: 0.72, depthOffset: 0.001, shadeBoost: 0.14 },
          { id: 'outer', tier: 'primary', countScale: 0.92, lenScale: 1.0, liftOffset: 0.005, widthScale: 0.88, depthOffset: 0.005, shadeBoost: 0.0 },
        ]
      : [
          { id: 'under', tier: 'secondary', countScale: 0.8, lenScale: 0.84, liftOffset: 0.001, widthScale: 0.84, depthOffset: 0.001, shadeBoost: 0.15 },
          { id: 'outer', tier: 'primary', countScale: 0.95, lenScale: 1.0, liftOffset: 0.005, widthScale: 0.9, depthOffset: 0.005, shadeBoost: 0.0 },
        ];

    for (const layer of layers) {
      const baseCount = Math.round(spanArc * r.density * (isFringe ? 1.35 : 1.7) * layer.countScale);
      const count = clamp(baseCount, isFringe ? (layer.id === 'outer' ? 5 : 4) : 2, isFringe ? 7 : 12);
      for (let i = 0; i < count; i++) {
        const u = (i + 0.5) / count;
        const stagger = layer.id === 'under' ? (0.42 / count) * r.azHalfSpanDeg : 0;
        const azDeg = r.azCenterDeg + lerp(-r.azHalfSpanDeg * 0.88, r.azHalfSpanDeg * 0.88, u) + stagger + (isFringe ? 0 : (rnd() - 0.5) * 2.2);
        const elDeg = isFringe
          ? lerp(r.elMinDeg, r.elMaxDeg, layer.id === 'outer' ? 0.7 : 0.52)
          : lerp(r.elMinDeg, r.elMaxDeg, layer.id === 'outer' ? 0.62 : 0.36);
        const att = resolveAttachment(field, { azDeg, elDeg, clearance: design.scalp.defaultClearance + layer.depthOffset + r.layerDepth * 0.004 });
        // Skip only if an explicit lock root already occupies this exact spot
        if (explicitRoots.some((er) => Math.hypot(((er.azDeg - azDeg + 540) % 360) - 180, er.elDeg - elDeg) < 8)) continue;
        // BUG 1 FIX: Actually consume evaluateGrowthTangent() to steer the scalp-following trajectory!
        const rootTangent = evaluateGrowthTangent(azDeg, elDeg, att.normal, design.regions, design.partings);
        const tangentAzBias = clamp(Math.atan2(rootTangent.x, Math.abs(rootTangent.z) + 0.35) * 4.2, -5.5, 5.5);

        // Varied asymmetric lengths avoid flat horizontal rows and sawtooth silhouettes.
        const centerHero = isFringe && layer.id === 'outer' && Math.abs(u - 0.5) < 0.16;
        const lenVar = isFringe
          ? (centerHero ? 1.16 : lerp(0.84, 1.04, 1 - Math.abs(u - 0.46) * 1.55) + (i % 2 === 0 ? 0.05 : -0.04))
          : (isSide ? (layer.id === 'outer' ? 1.06 : 0.82) * (0.94 + 0.14 * (i % 2)) : (0.9 + 0.18 * rnd()));
        const len = r.length * layer.lenScale * lenVar;
        const steps = 12;
        const rawPts: T.Vector3[] = [];
        const partBias = design.partings[0]?.curve[0]?.[0] ?? 0;
        const sideSign = Math.sign(azDeg || 1);
        // Center hero lock sweeps gently across the midline so no inverted-V parting gap forms.
        const sweepSign = centerHero ? -1 : isFringe ? (azDeg >= partBias ? 1 : -1) : sideSign;
        const rootOffset = design.scalp.defaultClearance + layer.depthOffset + r.layerDepth * 0.004;
        const freeClearance = rootOffset + (centerHero ? 0.011 : isFringe ? 0.008 : 0.007) + r.lift * 0.018;
        // Release elevation where hair leaves the curved scalp and hangs freely under gravity.
        const releaseEl = isFringe ? 18 : isSide ? 8 : -20;

        let curAz = azDeg;
        let curEl = elDeg;
        const startPt = resolveAttachment(field, { azDeg: curAz, elDeg: curEl, clearance: rootOffset }).point;
        rawPts.push(startPt.clone());
        let arcSoFar = 0;

        for (let k = 1; k <= steps; k++) {
          const t = k / steps;
          const stepLen = len / steps;
          const prev = rawPts[k - 1]!;

          // Phase 1: Wrap smoothly along the actual curved scalp surface (zero visor / dog-ear flying!)
          if (curEl > releaseEl) {
            const skullR = Math.max(0.07, field.radius(direction(curAz * RAD, curEl * RAD)));
            const dElDeg = -(stepLen / skullR) / RAD * (isFringe ? 0.96 : 0.92);
            const nextEl = Math.max(releaseEl, curEl + dElDeg);
            // Integrate the local evaluated growth tangent field along the scalp-following section
            const localN = direction(curAz * RAD, curEl * RAD);
            const localT = evaluateGrowthTangent(curAz, curEl, localN, design.regions, design.partings);
            const fieldSteer = clamp(localT.x * 3.8, -5.0, 5.0);
            const sweepDeg = isFringe
              ? sweepSign * (centerHero ? 0.9 + 1.2 * smoothstep(t, 0.1, 0.7) : 1.1 + 1.6 * smoothstep(t, 0.08, 0.65)) + (tangentAzBias * 0.35)
              : fieldSteer + (isSide ? -sideSign * 0.9 * smoothstep(t, 0.1, 0.6) : 0);
            curAz += sweepDeg;
            curEl = nextEl;
            const liftNow = lerp(rootOffset, freeClearance, Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5));
            const nextPt = resolveAttachment(field, { azDeg: curAz, elDeg: curEl, clearance: liftNow }).point;
            // Enforce exact segment length along wrap
            const seg = nextPt.sub(prev);
            if (seg.lengthSq() > 1e-8) seg.setLength(stepLen);
            else seg.set(0, -stepLen, 0);
            rawPts.push(prev.clone().add(seg));
            arcSoFar += stepLen;
          } else {
            // Phase 2: Released free lock curves smoothly downward under gravity & frames the face/neck
            const freeT = clamp((arcSoFar / Math.max(1e-4, len) - 0.35) / 0.65, 0, 1);
            const prevDir = k >= 2 ? new V().subVectors(prev, rawPts[k - 2]!).normalize() : new V(0, -1, 0);
            const targetDir = new V(0, -1, 0);
            if (isFringe) {
              // Soft S-curve lateral sweep across brow + gentle inward tuck near tips
              targetDir.x = sweepSign * (centerHero ? 0.14 * (1 - freeT * 1.25) : 0.2 * (1 - freeT * 1.15));
              targetDir.z = -0.14 * smoothstep(freeT, 0.25, 1.0);
            } else if (isSide) {
              // Gently hug inward beside cheek & jaw without flaring outward
              targetDir.x = -Math.sign(prev.x || sideSign) * 0.22 * smoothstep(freeT, 0.1, 0.9);
              targetDir.z = 0.08 * (1 - freeT);
            } else {
              // Rear hair gathers smoothly toward the neck/shoulders
              targetDir.x = -Math.sign(prev.x || 1) * 0.12 * smoothstep(freeT, 0.2, 1.0);
              targetDir.z = -0.06;
            }
            targetDir.normalize();
            const blendRate = lerp(0.55, 0.22, clamp(1 - r.gravity, 0, 1));
            const moveDir = prevDir.lerp(targetDir, blendRate).normalize();
            const nextPt = prev.clone().addScaledVector(moveDir, stepLen);
            // Resolve cleanly against actual face/head/neck/torso field
            field.resolve(nextPt, isFringe ? design.fitting.faceClearance : design.fitting.scalpClearance, design.fitting.torsoClearance, Math.abs(curAz) < 88);
            rawPts.push(nextPt);
            arcSoFar += stepLen;
          }
        }

        // Smooth interior points gently while keeping root anchored for seamless C/S-curves
        const relaxed = relaxRestingCurve(rawPts, {
          stiffness: clamp(1 - r.gravity * 0.5, 0.2, 0.85),
          gravity: r.gravity,
          iterations: 6,
          resolveCollision: (q, t) => {
            field.resolve(q, (isFringe ? design.fitting.faceClearance : design.fitting.scalpClearance) + 0.002 * t, design.fitting.torsoClearance, Math.abs(curAz) < 88);
          },
        });
        const pts: [number, number, number][] = relaxed.map((q) => [q.x, q.y, q.z]);

        const halfW = r.width * layer.widthScale * (centerHero ? 1.04 : 0.82 + 0.18 * rnd());
        const halfD = Math.max(0.0022, r.thickness * (isFringe ? 0.88 : 0.84));
        const asym = isFringe ? (centerHero ? -0.26 : sweepSign * 0.24) : sideSign * 0.14;
        generated.push({
          id: `region_${r.id}_${layer.id}_${i}`,
          regionId: r.id,
          tier: layer.tier,
          curveType: 'catmullRom',
          // BUG 3 FIX: Store persistent root attachment binding on every generated scalp lock.
          root: { azDeg, elDeg, clearance: rootOffset },
          controlPoints: pts,
          crossSection: {
            knots: sculptedProfileKnots(halfW, halfD, { rootScale: isFringe ? 0.56 : 0.58, peakAt: 0.32 }),
            sides: 8,
            edgeSharpness: isFringe ? 0.2 : 0.22,
            asymmetry: asym,
          },
          tipStyle: 'tapered',
          anchor: clamp(r.hug * 0.85, 0.12, 0.72),
          colorRole: 'base',
          shadeWeight: clamp((isFringe ? 0.36 : 0.44 + 0.2 * r.layerDepth) + layer.shadeBoost, 0, 1),
          layerDepth: clamp(r.layerDepth + (layer.id === 'outer' ? 0.15 : -0.1), 0, 1),
          mirror: false,
        });
      }
    }
  }
  return generated;
}

/**
 * Generates coherent, overlapping sculpted locks combed smoothly along the evaluated HairField
 * from the crown, temples, sides and lower rear scalp straight into each bundle tie attachment.
 * Reuses the spherical slerp path principle from grow.ts's comb().
 */
function generateBundleCrownSweeps(
  design: UniversalHairDesign,
  field: HairField,
): HairLockDefinition[] {
  const rnd = seededRng(design.seed + 4242);
  const generated: HairLockDefinition[] = [];
  const bundle = design.bundles[0]!;
  const sides: (1 | -1)[] = bundle.mirror ? [1, -1] : [1];
  const tieDirs = sides.map((s) =>
    direction(bundle.attachment.azDeg * s * RAD, bundle.attachment.elDeg * RAD).normalize(),
  );

  // Three staggered overlapping rings seated cleanly OUTSIDE the inner backing mass
  // (Alex V2-style sculpted full locks covering crown, temples, sides and occipital scalp).
  const rings: { count: number; elMin: number; elMax: number; azMin: number; width: number; lift: number; tier: 'primary' | 'secondary' }[] = [
    { count: 16, elMin: 56, elMax: 78, azMin: 14, width: 0.025, lift: 0.016, tier: 'primary' },
    { count: 18, elMin: 24, elMax: 54, azMin: 44, width: 0.022, lift: 0.014, tier: 'primary' },
    { count: 14, elMin: -12, elMax: 20, azMin: 98, width: 0.019, lift: 0.011, tier: 'secondary' },
  ];

  const steps = 10;
  rings.forEach((ring, rIdx) => {
    for (let i = 0; i < ring.count; i++) {
      const u = (i + (rIdx % 2) * 0.5) / ring.count;
      const signedAz = lerp(-180, 180, u);
      if (Math.abs(signedAz) < ring.azMin) continue;
      // Avoid duplicate lock directly on the tie attachment center
      if (rIdx === 1 && Math.abs(Math.abs(signedAz) - Math.abs(bundle.attachment.azDeg)) < 16) continue;

      const elDeg = lerp(ring.elMin, ring.elMax, 0.25 + 0.65 * rnd());
      const rootDir = direction(signedAz * RAD, elDeg * RAD).normalize();
      const targetDir = tieDirs.reduce((best, d) => (d.angleTo(rootDir) < best.angleTo(rootDir) ? d : best));
      const angle = rootDir.angleTo(targetDir);
      if (angle < 0.14) continue;

      const sinA = Math.sin(angle);
      const pts: [number, number, number][] = [];
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const d = sinA < 1e-4
          ? targetDir.clone()
          : rootDir.clone().multiplyScalar(Math.sin((1 - t) * angle) / sinA)
              .addScaledVector(targetDir, Math.sin(t * angle) / sinA)
              .normalize();
        // Smooth sculpted arch cleanly outside the backing mass, tucking into the tie band at t=1
        const archLift = ring.lift * (0.45 + 0.55 * Math.sin(t * Math.PI)) + 0.005 * t;
        const clearance = lerp(0.006, archLift, smoothstep(t, 0, 0.16));
        const p = field.scalp(d, clearance);
        pts.push([p.x, p.y, p.z]);
      }

      const halfW = ring.width * (0.88 + 0.24 * rnd());
      const halfD = Math.max(0.006, halfW * 0.44);
      // BUG 4 FIX: Skip only if an explicit crown lock occupies this exact root (< 10°)
      const explicitCrown = design.locks.filter((l) => l.regionId === 'crown' && l.root).map((l) => l.root!);
      if (explicitCrown.some((er) => Math.hypot(((er.azDeg - signedAz + 540) % 360) - 180, er.elDeg - elDeg) < 10)) continue;
      generated.push({
        id: `crown_sweep_${rIdx}_${i}`,
        regionId: 'crown',
        bundleId: bundle.id,
        tier: ring.tier,
        curveType: 'catmullRom',
        // BUG 3 FIX: Store persistent root attachment binding.
        root: { azDeg: signedAz, elDeg, clearance: 0.006 },
        controlPoints: pts,
        crossSection: {
          knots: sculptedProfileKnots(halfW, halfD, { rootScale: 0.72, peakAt: 0.44, blunt: true }),
          sides: 8,
          edgeSharpness: 0.2,
        },
        tipStyle: 'blunt',
        anchor: 1,
        colorRole: 'base',
        shadeWeight: ring.tier === 'primary' ? 0.38 + 0.16 * (rIdx * 0.5) : 0.62,
        layerDepth: 0.2 + rIdx * 0.22,
        mirror: false,
      });
    }
  });

  if (design.renderCrownTufts === false) return generated;
  // Two subtle compact upward-curved crown tufts break up the flat apex silhouette
  for (let k = 0; k < 2; k++) {
    const sign = k === 0 ? 1 : -1;
    const base = field.scalp(direction((k === 0 ? 12 : -18) * RAD, 82 * RAD), 0.008);
    const mid = base.clone().add(new V(sign * 0.012, 0.026, k === 0 ? 0.012 : -0.018));
    const tip = mid.clone().add(new V(sign * 0.014, 0.008, k === 0 ? 0.016 : -0.018));
    generated.push({
      id: `crown_tuft_${k}`,
      regionId: 'crown',
      tier: 'decorative',
      curveType: 'catmullRom',
      controlPoints: [[base.x, base.y, base.z], [mid.x, mid.y, mid.z], [tip.x, tip.y, tip.z]],
      crossSection: { knots: sculptedProfileKnots(0.0075, 0.0036, { rootScale: 0.65, peakAt: 0.35 }), sides: 6, edgeSharpness: 0.25 },
      tipStyle: 'hooked',
      anchor: 0.12,
      colorRole: 'base',
      shadeWeight: 0.32,
      layerDepth: 0.8,
      mirror: false,
    });
  }

  return generated;
}

/**
 * Main Universal Hair Construction Engine V2 builder.
 * Derives native editable, animatable, exportable Three.js BufferGeometry from a UniversalHairDesign blueprint.
 */
function emitHair(
  design: UniversalHairDesign,
  field: HairField,
  options: { includeDecorative?: boolean } = {},
) {
  const includeDecorative = options.includeDecorative ?? true;
  const out = createUniversalMesher();
  const masses = evaluateMasses(design.masses);
  const massById = new Map(masses.map((m) => [m.def.id, m]));

  if (design.renderScalpCap) buildScalpCap(out, field, design);
  if (design.renderCrownMass) buildCrownMass(out, field, design);
  // BUG 5 FIX: Track where sculpted lock vertices begin so under-cap never counts as lock coverage.
  const lockStartVertex = out.count;

  const resolvedLocks: HairLockDefinition[] = [];
  const tieBands: BundleTieBand[] = [];

  // 1. Expand regional fill locks (explicit locks remain primary constraints, never disabling fill)
  if (!design.reconstruction) {
    const measured=design.locks.some(l=>l.id.startsWith('observed_frontFringe'));
    resolvedLocks.push(...generateRegionLocks(design,field).filter(l=>!measured||l.regionId!=='frontFringe'));
  }

  // 1b. For gathered/tied region-driven hairstyles, generate combed sculpted locks sweeping
  //     across the crown, temples, sides and occipital scalp into the bundle tie attachment
  //     (BUG 4 FIX: never disabled just because one explicit crown lock exists).
  if (design.bundles.length > 0 && design.regions.length > 0) {
    resolvedLocks.push(...generateBundleCrownSweeps(design, field));
  }

  // 2. Expand universal bundles (ponytails, twin tails, buns, braids, compact layered ties)
  for (const bundle of design.bundles) {
    const b = buildBundleLocks(bundle, field, design.seed);
    resolvedLocks.push(...b.locks);
    tieBands.push(...b.tieBands);
  }

  // 3. Add explicit authored locks
  for (const lock of design.locks) {
    if (!includeDecorative && lock.tier === 'decorative') continue;
    if(design.referenceLine&&lock.root){
      const a=lock.root.azDeg*Math.PI/180;
      const before=evaluateHairline(design.referenceLine,a);
      const shift=evaluateHairline(design.hairline,a)-before;
      const weight=1-smoothstep(lock.root.elDeg*Math.PI/180-before,0,.65);
      if(weight>0&&Math.abs(shift)>1e-7){
        const root={...lock.root,elDeg:clamp(lock.root.elDeg+weight*shift*180/Math.PI,-89,89)};
        resolvedLocks.push({...lock,root});
        continue;
      }
    }
    resolvedLocks.push(lock);
  }

  if(design.cropFit) resolvedLocks.push(...cropFill(design,field));

  let primaryLocks = 0;
  let secondaryLocks = 0;
  let decorativeLocks = 0;
  let fittedPoints = 0;

  resolvedLocks.forEach((lock, index) => {
    const sides: (1 | -1)[] = lock.mirror ? [1, -1] : [1];
    const seed = ((index * 0.61803399 + design.seed * 0.013) % 1 + 1) % 1;

    for (const sideSign of sides) {
      let effectiveLock = lock;

      // Softly constrain locks assigned to a primary hair mass
      const mass = lock.massId ? massById.get(lock.massId) : undefined;
      if (mass || design.fitting.adaptToHead) {
        const pts = lock.controlPoints.map(([x, y, z], i) => {
          let pt = new V(x * sideSign, y, z);
          if (mass && i > 0) {
            pt = constrainPointToMass(pt, mass, 0.55);
          }
          if (design.fitting.adaptToHead && i > 0 && lock.tier !== 'decorative') {
            const isFront = Math.abs(Math.atan2(pt.x, pt.z)) < 1.15;
            const clearance = isFront ? design.fitting.faceClearance : design.fitting.scalpClearance;
            if (field.resolve(pt, clearance, design.fitting.torsoClearance, isFront)) {
              fittedPoints++;
            }
          }
          return [pt.x * sideSign, pt.y, pt.z] as [number, number, number];
        });
        effectiveLock = { ...lock, controlPoints: pts };
      }

      sweepUniversalLock(out, effectiveLock, field, design.material, sideSign, seed);

      // Optional split tip emits a compact secondary fork near the end of the lock
      if (lock.tipStyle === 'split' && effectiveLock.controlPoints.length >= 3) {
        const pts = effectiveLock.controlPoints;
        const n = pts.length;
        const forkStart = pts[Math.max(0, n - 2)]!;
        const tip = pts[n - 1]!;
        const splitPt: [number, number, number] = [
          tip[0] + (sideSign >= 0 ? 0.008 : -0.008),
          tip[1] + 0.002,
          tip[2] + 0.004,
        ];
        const forkLock: HairLockDefinition = {
          ...effectiveLock,
          id: `${lock.id}_split`,
          tier: 'decorative',
          tipStyle: 'tapered',
          controlPoints: [forkStart, [(forkStart[0] + splitPt[0]) * 0.5, (forkStart[1] + splitPt[1]) * 0.5, (forkStart[2] + splitPt[2]) * 0.5], splitPt],
          crossSection: {
            knots: sculptedProfileKnots(
              Math.max(0.0025, effectiveLock.crossSection.knots[0]!.w * 0.55),
              Math.max(0.0015, effectiveLock.crossSection.knots[0]!.d * 0.55),
            ),
            sides: 6,
            edgeSharpness: 0.3,
          },
          root: undefined,
          mirror: false,
        };
        sweepUniversalLock(out, forkLock, field, design.material, sideSign, (seed + 0.31) % 1);
      }

      if (lock.tier === 'primary') primaryLocks++;
      else if (lock.tier === 'secondary') secondaryLocks++;
      else decorativeLocks++;
    }
  });

  // 4. Emit tie bands
  for (const band of tieBands) {
    buildTieBand(out, band, design.material);
  }

  return {out,primaryLocks,secondaryLocks,decorativeLocks,fittedPoints,resolvedLocks,tieBands,lockStartVertex};
}

/** Partial render for the solver. Reconstructed designs do not use coverage fill. */
export function renderFitPart(design: UniversalHairDesign,field: HairField) {
  if(!design.reconstruction && !design.cropFit) throw new Error('Partial rendering requires explicit reconstruction locks');
  return finalizeGeometry(emitHair(design,field).out);
}

export function buildUniversalHair(
  design: UniversalHairDesign,
  field: HairField,
  options: { includeDecorative?: boolean } = {},
): UniversalHairBuild {
  if(design.transfer){
    const growth=editedGrowth(design,field);
    const m=design.material;
    const built=buildHair({...design.transfer.source,baseColor:m.baseColor,tipColor:m.tipColor,accentColor:m.accentColor,
      shade:m.shade,tipBlend:m.tipBlend},field,growth);
    const count=(tier:string)=>design.locks.filter(l=>l.tier===tier).length;
    return {...built,profile:built.profile,primaryLocks:count('primary'),secondaryLocks:count('secondary'),
      decorativeLocks:count('decorative'),totalLocks:growth.locks.length,quads:0,tieBands:growth.ties.length,fittedPoints:0,
      coverageRatio:evaluateScalpCoverage(built.geometry,field,design.hairline).coverageRatio,resolvedLocks:design.locks};
  }
  const emitted=emitHair(design,field,options);
  const {out,primaryLocks,decorativeLocks,fittedPoints,resolvedLocks,tieBands,lockStartVertex}=emitted;
  let {secondaryLocks}=emitted;
  // BUG 5 FIX: Evaluate sculpted-lock coverage (excluding smooth under-cap/mass backing)
  // and run a bounded single corrective secondary fill pass for genuinely uncovered spots.
  let geometry = finalizeGeometry(out);
  let coverage = evaluateScalpCoverage(geometry, field, design.hairline, lockStartVertex);
  if (!design.reconstruction && design.regions.length > 0 && coverage.uncoveredSamples.length > 0 && coverage.coverageRatio < 0.92) {
    const patchCap = Math.min(18, coverage.uncoveredSamples.length);
    const step = Math.max(1, Math.floor(coverage.uncoveredSamples.length / patchCap));
    for (let i = 0; i < coverage.uncoveredSamples.length; i += step) {
      const s = coverage.uncoveredSamples[i]!;
      const p0 = field.scalp(direction(s.azDeg * RAD, s.elDeg * RAD), 0.008);
      const p1 = field.scalp(direction(s.azDeg * RAD, Math.max(-45, s.elDeg - 16) * RAD), 0.011);
      const p2 = field.scalp(direction(s.azDeg * RAD, Math.max(-55, s.elDeg - 32) * RAD), 0.01);
      const patchLock: HairLockDefinition = {
        id: `coverage_fill_${i}`,
        regionId: s.region,
        tier: 'secondary',
        curveType: 'catmullRom',
        root: { azDeg: s.azDeg, elDeg: s.elDeg, clearance: 0.008 },
        controlPoints: [[p0.x, p0.y, p0.z], [p1.x, p1.y, p1.z], [p2.x, p2.y, p2.z]],
        crossSection: { knots: sculptedProfileKnots(0.019, 0.0075, { rootScale: 0.72, peakAt: 0.42 }), sides: 8, edgeSharpness: 0.2 },
        tipStyle: 'tapered',
        anchor: 0.75,
        colorRole: 'base',
        shadeWeight: 0.58,
        layerDepth: 0.35,
        mirror: false,
      };
      sweepUniversalLock(out, patchLock, field, design.material, 1, ((i * 0.61803) % 1 + 1) % 1);
      resolvedLocks.push(patchLock);
      secondaryLocks++;
    }
    geometry.dispose();
    geometry = finalizeGeometry(out);
    coverage = evaluateScalpCoverage(geometry, field, design.hairline, lockStartVertex);
  }
  return {
    geometry,
    profile: design.animation.profile,
    primaryLocks,
    secondaryLocks,
    decorativeLocks,
    totalLocks: primaryLocks + secondaryLocks + decorativeLocks,
    triangles: out.index.length / 3,
    quads: out.quadCount,
    tieBands: tieBands.length,
    fittedPoints,
    coverageRatio: coverage.coverageRatio,
    resolvedLocks,
  };
}

/** Cache of original unedited knot baselines keyed by blueprint so repeated slider drags never compound! */
const blueprintBaselines = new WeakMap<UniversalHairDesign, Map<string, { w: number; d: number }[]>>();

function getLockBaseline(original: UniversalHairDesign, lockId: string, fallback: { w: number; d: number }[]): { w: number; d: number }[] {
  let map = blueprintBaselines.get(original);
  if (!map) {
    map = new Map();
    blueprintBaselines.set(original, map);
  }
  if (!map.has(lockId)) map.set(lockId, fallback.map((k) => ({ w: k.w, d: k.d })));
  return map.get(lockId)!;
}

/**
 * BUG 7 FIX: Applies manual slider updates non-cumulatively to ALL targeted components
 * (both regions AND explicit authored locks). Returning a slider to its starting value
 * reproduces the exact deterministic geometry regardless of editing history.
 */
export function applyUniversalHairControl(
  design: UniversalHairDesign,
  scope: 'all' | 'frontFringe' | 'leftSide' | 'rightSide' | 'upperRear' | 'bundle',
  control: 'length' | 'width' | 'thickness' | 'density' | 'gravity' | 'lift' | 'hug' | 'tieHeight' | 'tipSeparation',
  value: number,
  baseline?: UniversalHairDesign,
): UniversalHairDesign {
  const next: UniversalHairDesign = structuredClone(design);
  if (scope === 'bundle' || control === 'tieHeight' || control === 'tipSeparation') {
    for (const b of next.bundles) {
      if (control === 'tieHeight') b.attachment.elDeg = lerp(-18, 62, clamp(value, 0, 1));
      else if (control === 'tipSeparation') b.tipSeparation = clamp(value, 0, 1);
      else if (control === 'width') b.lockWidthScale = clamp(value, 0.4, 2.2);
      else if (control === 'thickness') b.lockThicknessScale = clamp(value, 0.4, 2.2);
      else if (control === 'gravity') b.gravity = clamp(value, 0, 1.5);
    }
    return next;
  }

  // Update matching regions cleanly
  const targetRegions = next.regions.filter((r) => scope === 'all' || r.id === scope);
  for (const r of targetRegions) {
    if (control === 'length') r.length = clamp(value, 0.03, 0.75);
    else if (control === 'width') r.width = clamp(value, 0.006, 0.045);
    else if (control === 'thickness') r.thickness = clamp(value, 0.002, 0.02);
    else if (control === 'density') r.density = clamp(value, 0.4, 2.2);
    else if (control === 'gravity') r.gravity = clamp(value, 0, 1.2);
    else if (control === 'lift') r.lift = clamp(value, 0, 1.0);
    else if (control === 'hug') r.hug = clamp(value, 0.1, 0.9);
  }

  // ALWAYS update matching explicit locks too (even when regions exist!) — strictly relative to baseline!
  const ref = baseline ?? design;
  const locks = next.locks.filter((l) => scope === 'all' || l.regionId === scope);
  for (const l of locks) {
    const baseKnots = getLockBaseline(ref, l.id, l.crossSection.knots);
    if (control === 'width') {
      const ratio = clamp(value / 0.018, 0.45, 2.0);
      l.crossSection.knots.forEach((k, idx) => {
        const bk = baseKnots[idx] ?? k;
        k.w = clamp(bk.w * ratio, 0.0005, 0.06);
      });
    } else if (control === 'thickness') {
      const ratio = clamp(value / 0.006, 0.45, 2.0);
      l.crossSection.knots.forEach((k, idx) => {
        const bk = baseKnots[idx] ?? k;
        k.d = clamp(bk.d * ratio, 0.0004, 0.03);
      });
    }
  }
  return next;
}
