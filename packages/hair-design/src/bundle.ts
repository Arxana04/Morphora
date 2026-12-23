import * as T from 'three';
import type { HairBundle, HairLockDefinition, ProfileKnot } from '@character-studio/shared-types';
import { computeTransportFrames, sampleCenterline, sculptedProfileKnots } from './frame.js';
import type { HairField } from './field.js';
import { resolveAttachment } from './scalp.js';

const V = T.Vector3;
const { clamp, lerp, smoothstep } = T.MathUtils;

export interface BundleTieBand {
  center: T.Vector3;
  axis: T.Vector3;
  radius: number;
  colorHex?: string;
}

export interface GeneratedBundle {
  locks: HairLockDefinition[];
  tieBands: BundleTieBand[];
}

function evalEnvelope(env: readonly [number, number, number][], t: number): { w: number; d: number } {
  const ct = clamp(t, 0, 1);
  if (ct <= env[0]![0]) return { w: env[0]![1], d: env[0]![2] };
  const last = env[env.length - 1]!;
  if (ct >= last[0]) return { w: last[1], d: last[2] };
  for (let i = 1; i < env.length; i++) {
    const e1 = env[i]!;
    if (ct <= e1[0]) {
      const e0 = env[i - 1]!;
      const u = clamp((ct - e0[0]) / Math.max(1e-6, e1[0] - e0[0]), 0, 1);
      const s = u * u * (3 - 2 * u);
      return { w: lerp(e0[1], e1[1], s), d: lerp(e0[2], e1[2], s) };
    }
  }
  return { w: last[1], d: last[2] };
}

/** Deterministic PRNG matching grow.ts. */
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

/**
 * Generates coherent, sculpted locks constrained to a shared bundle centerline and envelope.
 * Supports ponytails, twin tails, low/high/side ties, compact layered ties (Gaby), buns and braids.
 */
export function buildBundleLocks(
  bundle: HairBundle,
  field: HairField,
  seed: number,
): GeneratedBundle {
  const sides: (1 | -1)[] = bundle.mirror ? [1, -1] : [1];
  const locks: HairLockDefinition[] = [];
  const tieBands: BundleTieBand[] = [];
  const rnd = seededRng(seed + bundle.id.split('').reduce((a, c) => a + c.charCodeAt(0) * 31, 0));

  for (const side of sides) {
    const sideSuffix = bundle.mirror ? (side > 0 ? '_L' : '_R') : '';
    const att = resolveAttachment(field, {
      ...bundle.attachment,
      azDeg: bundle.attachment.azDeg * side,
    });
    const rawPts = bundle.centerline.map(([x, y, z]) => new V(x * side, y, z));
    // Anchor bundle origin to the evaluated scalp attachment so it adapts across head shapes.
    const shift = new V().subVectors(att.point, rawPts[0]!);
    const anchoredPts = rawPts.map((p, i) => p.clone().addScaledVector(shift, i === 0 ? 1 : lerp(1, 0.35, i / Math.max(1, rawPts.length - 1))));

    const axis = new V(bundle.axis[0] * side, bundle.axis[1], bundle.axis[2]).normalize();
    if (bundle.showTieBand) {
      tieBands.push({
        center: att.point.clone().addScaledVector(axis, 0.004),
        axis,
        radius: bundle.tieRadius,
        colorHex: bundle.tieColor,
      });
    }

    const sampledCenter = sampleCenterline(anchoredPts, 'catmullRom', bundle.kind === 'braid' ? 28 : 16);
    const frames = computeTransportFrames(sampledCenter, new V(0, 1, 0));

    if (bundle.kind === 'braid') {
      const strands = bundle.braidStrands ?? 3;
      const pitch = Math.max(0.02, bundle.braidPitch ?? 0.055);
      const totalLen = frames[frames.length - 1]!.s;
      for (let s = 0; s < strands; s++) {
        const phaseOffset = (s / strands) * 2 * Math.PI;
        const pts: [number, number, number][] = [];
        for (const f of frames) {
          const env = evalEnvelope(bundle.envelope, f.t);
          const angle = phaseOffset + (2 * Math.PI * f.s) / pitch + bundle.twist * f.t;
          // Figure-8 / oval weaving path keeps crossing order crisp and coherent
          const a = Math.cos(angle) * env.w * 0.78;
          const b = Math.sin(angle * 2) * env.d * 0.42;
          const p = f.position.clone().addScaledVector(f.u, a).addScaledVector(f.v, b);
          pts.push([p.x, p.y, p.z]);
        }
        const avgW = (bundle.envelope[0]![1] + bundle.envelope[1]![1]) * 0.52 * bundle.lockWidthScale;
        locks.push({
          id: `${bundle.id}${sideSuffix}_braid_${s}`,
          bundleId: bundle.id,
          tier: 'primary',
          curveType: 'catmullRom',
          controlPoints: pts,
          crossSection: {
            knots: sculptedProfileKnots(clamp(avgW, 0.005, 0.032), clamp(avgW * 0.55 * bundle.lockThicknessScale, 0.003, 0.02), { rootScale: 0.75, peakAt: 0.4 }),
            sides: 8,
            edgeSharpness: 0.15,
          },
          tipStyle: bundle.tipStyle,
          anchor: 0.08,
          colorRole: 'base',
          shadeWeight: 0.55,
          layerDepth: 0.4,
          mirror: false,
          segments: 28,
        });
      }
      continue;
    }

    if (bundle.kind === 'bun') {
      const turns = bundle.bunTurns ?? 1.75;
      const count = Math.max(4, bundle.primaryLockCount + bundle.outerLockCount);
      const coreCenter = att.point.clone().addScaledVector(axis, bundle.tieRadius * 1.15);
      const coreEnv = evalEnvelope(bundle.envelope, 0.5);
      const tmpFrame = computeTransportFrames([att.point, coreCenter.clone().addScaledVector(axis, 0.04)], new V(0, 1, 0))[0]!;
      for (let i = 0; i < count; i++) {
        const layer = i / Math.max(1, count - 1);
        const startAngle = (i / count) * 2 * Math.PI + (rnd() - 0.5) * 0.3;
        const pts: [number, number, number][] = [];
        const steps = 12;
        for (let k = 0; k <= steps; k++) {
          const u = k / steps;
          const a = startAngle + u * turns * Math.PI * (0.65 + 0.3 * layer) + bundle.twist * u;
          const rW = coreEnv.w * (0.45 + 0.55 * Math.sin(u * Math.PI * 0.85)) * (0.75 + 0.3 * layer);
          const rD = coreEnv.d * (0.5 + 0.5 * Math.sin(u * Math.PI * 0.9)) * (0.75 + 0.25 * layer);
          const along = (u - 0.45) * coreEnv.d * 0.8 + (layer - 0.5) * 0.012;
          const p = coreCenter.clone()
            .addScaledVector(tmpFrame.u, Math.cos(a) * rW)
            .addScaledVector(tmpFrame.v, Math.sin(a) * rD)
            .addScaledVector(tmpFrame.tangent, along);
          pts.push([p.x, p.y, p.z]);
        }
        const halfW = clamp(0.011 * bundle.lockWidthScale * (0.85 + 0.3 * rnd()), 0.006, 0.025);
        locks.push({
          id: `${bundle.id}${sideSuffix}_bun_${i}`,
          bundleId: bundle.id,
          tier: i < bundle.primaryLockCount ? 'primary' : 'secondary',
          curveType: 'catmullRom',
          controlPoints: pts,
          crossSection: {
            knots: sculptedProfileKnots(halfW, halfW * 0.48 * bundle.lockThicknessScale, { rootScale: 0.55, peakAt: 0.45, crescent: halfW * 0.2 }),
            sides: 8,
            edgeSharpness: 0.2,
          },
          tipStyle: bundle.tipStyle,
          anchor: 0.55,
          colorRole: 'base',
          shadeWeight: 0.4 + 0.4 * (1 - layer),
          layerDepth: layer,
          mirror: false,
        });
      }
      continue;
    }

    // Standard coherent gathered bundle (ponytail, twinTails, highTie, lowTie, sidePonytail, custom)
    const generateLayer = (count: number, tier: 'primary' | 'secondary', radialMin: number, radialMax: number, widthBase: number) => {
      for (let i = 0; i < count; i++) {
        // Golden-angle spiral distribution fills the cross-section without gaps or symmetry artifacts
        const golden = i * 2.3999632 + (tier === 'secondary' ? 1.15 : 0);
        const rFrac = lerp(radialMin, radialMax, Math.sqrt((i + 0.4) / Math.max(1, count)));
        const angle = golden + (rnd() - 0.5) * 0.2;
        const lenScale = tier === 'primary' ? (0.86 + 0.22 * rnd()) : (0.62 + 0.3 * rnd());
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);

        const pts: [number, number, number][] = [];
        for (const f of frames) {
          if (f.t > lenScale + 0.08) continue;
          const localT = clamp(f.t / lenScale, 0, 1);
          const env = evalEnvelope(bundle.envelope, f.t);
          // Compress sharply at the tie, expand naturally beyond it, then gather/separate at tips
          const compress = lerp(1 - bundle.compression * 0.62, bundle.expansion, smoothstep(localT, 0.0, 0.32));
          const tipSpread = 1 + bundle.tipSeparation * 0.55 * smoothstep(localT, 0.65, 1.0);
          const twistA = angle + bundle.twist * f.t;
          const ox = Math.cos(twistA) * rFrac * env.w * compress * tipSpread;
          const oy = Math.sin(twistA) * rFrac * env.d * compress * tipSpread;

          const p = f.position.clone()
            .addScaledVector(f.u, ox)
            .addScaledVector(f.v, oy);

          // Apply gentle outward flick near tip (positive flick curves up/outward)
          const flickAmt = bundle.tipFlick * 0.02 * smoothstep(localT, 0.58, 1.0) * (0.3 + 0.7 * rFrac);
          p.addScaledVector(f.u, cosA * flickAmt * 0.9).addScaledVector(f.v, sinA * flickAmt * 0.65);

          // Mild gravity drop proportional to bundle gravity and arc length
          p.y -= bundle.gravity * 0.018 * localT * localT * f.s * 2.6;
          pts.push([p.x, p.y, p.z]);
        }
        if (pts.length < 2) continue;

        const halfW = clamp(widthBase * bundle.lockWidthScale * (0.88 + 0.24 * rnd()), 0.005, 0.036);
        const halfD = clamp(halfW * 0.42 * bundle.lockThicknessScale, 0.0022, 0.015);
        const knots: ProfileKnot[] = sculptedProfileKnots(halfW, halfD, {
          rootScale: 0.62,
          peakAt: 0.36,
          crescent: halfW * 0.22,
          twistTip: (rnd() - 0.5) * 0.35,
          blunt: bundle.tipStyle === 'blunt',
        });

        locks.push({
          id: `${bundle.id}${sideSuffix}_${tier}_${i}`,
          bundleId: bundle.id,
          tier,
          curveType: 'catmullRom',
          controlPoints: pts,
          crossSection: { knots, sides: 8, edgeSharpness: 0.28 },
          tipStyle: bundle.tipStyle,
          curl: bundle.curl,
          anchor: 0.08,
          colorRole: 'base',
          shadeWeight: tier === 'primary' ? 0.35 + 0.25 * (1 - sinA * 0.5) : 0.6 + 0.25 * (1 - sinA * 0.5),
          layerDepth: rFrac,
          mirror: false,
        });
      }
    };

    if (bundle.primaryLockCount > 0) generateLayer(bundle.primaryLockCount, 'primary', 0.15, 0.78, 0.0165);
    if (bundle.outerLockCount > 0) generateLayer(bundle.outerLockCount, 'secondary', 0.55, 1.0, 0.012);
  }

  return { locks, tieBands };
}
