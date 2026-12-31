import * as T from 'three';
import { direction, type HairField } from './field.js';
import { computeTransportFrames, evaluateProfile, sculptedProfileKnots } from './frame.js';
import {
  createUniversalMesher,
  finalizeGeometry,
  stylizedMassNormal,
} from './universalLock.js';

const V = T.Vector3;
const { clamp, lerp, smoothstep } = T.MathUtils;
const RAD = Math.PI / 180;

/**
 * Universal Authored-Lock Hair Template reverse-engineered from:
 *   - Alex V2 (`AlexBody_Hair`):  88 sculpted full locks, W/D = 1.34, shingled crown whorl, zero bald cap
 *   - Anya Iris (`hair_iris_v1`): 3-stop vertex-color gradient, _hairlayer/_hairregion/_hairflex/_hairglint streams
 *
 * Purely parametric and universal — any short, spiky, layered, wolf-cut, medium or long hairstyle
 * can be generated from one template config + evaluated character HairField.
 */
export interface HairTemplateConfig {
  id: string;
  seed: number;
  /** Color palette (3-stop gradient matching Iris/Alex V2). */
  rootColor: string;
  baseColor: string;
  tipColor: string;
  /** Tip blend reach [0..1]. */
  tipBlend: number;
  /** Painted ambient occlusion strength [0..1]. */
  shade: number;
  /** Outward lift / spikiness [0..1] (0 = flat drape, 1 = bold anime burst). */
  flare: number;
  /** Gravity pull along free lock portion [0..1]. */
  gravity: number;
  /** Base length scale multiplier (1 = Alex/Luffy short-medium). */
  lengthScale: number;
  /** Lock fullness / width multiplier. */
  widthScale: number;
  /** Cross-sectional depth/width ratio (Alex V2 ≈ 0.50, Iris ≈ 0.42). */
  depthRatio: number;
  /** Slight upward/outward tip flick [-0.5..1]. */
  tipFlick: number;
  /** Asymmetric whorl offset (azDeg, elDeg). */
  whorlAzDeg: number;
  whorlElDeg: number;
  /** Optional custom ring definitions; defaults to Alex V2's 4-tier shingled whorl. */
  rings?: {
    count: number;
    elDeg: number;
    lengthM: number;
    widthM: number;
    flareScale: number;
    dropBias: number;
    azSkipFrontDeg?: number;
    layer: number;
  }[];
  /** Front fringe configuration. */
  fringe: {
    count: number;
    startElDeg: number;
    spanAzDeg: number;
    lengthM: number;
    widthM: number;
    asymmetry: number;
  };
  /** Optional small crown apex tufts. */
  apexTufts: number;
  profile: 'rigidShort' | 'short' | 'medium' | 'long' | 'ponytail' | 'twins' | 'braid' | 'bun';
}

function rng(seed: number) {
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
 * Generates a single full, thick, sculpted 3D anime lock (Alex V2 / Iris topology)
 * along a smoothly curved compound centerline with canonical Morphora streams.
 */
function emitTemplateLock(
  out: ReturnType<typeof createUniversalMesher>,
  field: HairField,
  pts: T.Vector3[],
  maxW: number,
  maxD: number,
  cfg: HairTemplateConfig,
  opts: { layer: number; region: number; anchor: number; seed: number; asym: number; shadeBoost: number },
) {
  const frames = computeTransportFrames(pts, new V().subVectors(pts[0]!, field.center).normalize());
  if (frames.length < 2) return;

  const knots = sculptedProfileKnots(maxW, maxD, { rootScale: 0.72, peakAt: 0.28, crescent: maxW * 0.22 });
  const sides = 8;
  const ring = Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    // Crisp sculpted anime edge ridge (matches Alex V2 / Iris diamond-rounded silhouette)
    const pinch = 1 - 0.34 * ca * ca;
    return [ca, sa * pinch] as const;
  });

  const rootCol = new T.Color(cfg.rootColor);
  const baseCol = new T.Color(cfg.baseColor);
  const tipCol = new T.Color(cfg.tipColor);
  const shadowTint = new T.Color(0.45, 0.4, 0.52);

  const baseIdx = out.count;
  const p = new V();
  const geoN = new V();
  const massN = new V();
  const col = new T.Color();
  const dim = new T.Color();
  const ink = new T.Color();
  const rows = frames.length;
  const innerShade = lerp(0.78, 1.0, clamp(opts.layer, 0, 1));
  const tone = (0.94 + 0.12 * opts.seed) * innerShade;

  for (let j = 0; j < rows; j++) {
    const f = frames[j]!;
    const prof = evaluateProfile(knots, f.t);
    const w = Math.max(0.0003, prof.w);
    const d = Math.max(0.00025, prof.d);
    const c = prof.c;
    const bulge = Math.sin(f.t * Math.PI);

    col.copy(rootCol)
      .lerp(baseCol, smoothstep(f.t, 0, 0.38))
      .lerp(tipCol, cfg.tipBlend * smoothstep(f.t, 0.55, 1));
    col.multiplyScalar(tone);

    const flex = opts.anchor >= 1 ? 0 : clamp((f.t - opts.anchor) / (1 - opts.anchor), 0, 1);

    for (let m = 0; m < sides; m++) {
      const [rx, ry] = ring[m]!;
      const edgeScale = 1 + opts.asym * rx * bulge;
      p.copy(f.position)
        .addScaledVector(f.u, rx * w * edgeScale)
        .addScaledVector(f.v, ry * d - rx * rx * c);

      geoN.copy(f.u).multiplyScalar(rx * Math.max(0.32, d / Math.max(1e-5, w)))
        .addScaledVector(f.v, ry + 0.0001)
        .normalize();

      const dark = clamp(
        (cfg.shade + opts.shadeBoost) * ((1 - smoothstep(f.t, 0, 0.36)) * 0.42 + smoothstep(-geoN.y, 0.18, 0.8) * 0.28),
        0,
        0.72,
      );
      ink.copy(col).lerp(dim.copy(col).multiply(shadowTint), dark);

      stylizedMassNormal(field, p, massN);
      const finalN = geoN.clone().lerp(massN, lerp(0.5, 0.22, smoothstep(f.t, 0.25, 0.92))).normalize();
      if (finalN.dot(geoN) < 0.38) finalN.addScaledVector(geoN, 0.38 - finalN.dot(geoN)).normalize();

      const glint = clamp(
        Math.sin(f.t * Math.PI) * Math.max(0, 1 - Math.abs(rx) * 0.55) * Math.max(0, finalN.y * 0.55 + 0.45),
        0,
        1,
      );
      out.vertex(p, finalN, ink, ((opts.seed * 3.17) % 1) + rx * 0.09, f.t, flex, opts.layer, opts.region, glint);
    }
  }

  for (let j = 0; j < rows - 1; j++) {
    for (let m = 0; m < sides; m++) {
      const a = baseIdx + j * sides + m;
      const b = baseIdx + j * sides + ((m + 1) % sides);
      out.index.push(a, a + sides, b, b, a + sides, b + sides);
      out.quadCount++;
    }
  }
  const end = baseIdx + (rows - 1) * sides;
  for (let m = 1; m < sides - 1; m++) {
    out.index.push(baseIdx, baseIdx + m, baseIdx + m + 1);
    out.index.push(end, end + m + 1, end + m);
  }
}

/**
 * Builds a complete, zero-bald-cap sculpted anime hairstyle directly from the
 * Universal Authored-Lock Template (reverse-engineered from Alex V2 + Iris Wolfcut).
 */
export function buildFromHairTemplate(cfg: HairTemplateConfig, field: HairField) {
  const out = createUniversalMesher();
  const rand = rng(cfg.seed);

  // Subtle inner anti-gap backing seated strictly INSIDE sculpted locks (~1mm inside scalp offset)
  const cols = 48, rows = 10, base = out.count;
  const bp = new V(), bn = new V();
  const backingCol = new T.Color(cfg.rootColor).multiplyScalar(0.88);
  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    for (let a = 0; a <= cols; a++) {
      const az = (a / cols) * Math.PI * 2;
      const absAz = Math.abs(((az / RAD + 540) % 360) - 180);
      const lineDeg = absAz < 48 ? 34 : absAz < 86 ? 20 : absAz < 118 ? -4 : -32;
      const el = lerp(Math.PI / 2, lineDeg * RAD, v);
      field.scalp(direction(az, el, bn), r === rows ? -0.0025 : 0.001, bp);
      out.vertex(bp, stylizedMassNormal(field, bp, bn), backingCol, a / cols, v * 0.2, 0, 0, 0, 0);
    }
  }
  for (let r = 0; r < rows; r++) for (let a = 0; a < cols; a++) {
    const i = base + r * (cols + 1) + a, d = i + cols + 1;
    if (r > 0) out.index.push(i, d, i + 1);
    out.index.push(i + 1, d, d + 1);
    out.quadCount++;
  }

  // Default Alex V2-style dense 6-tier shingled whorl (≈80 sculpted locks wrapping the skull)
  const rings = cfg.rings ?? [
    { count: 10, elDeg: 78, lengthM: 0.068, widthM: 0.024, flareScale: 0.92, dropBias: -0.52, layer: 1.0 },
    { count: 14, elDeg: 62, lengthM: 0.078, widthM: 0.026, flareScale: 0.88, dropBias: -0.68, azSkipFrontDeg: 28, layer: 0.85 },
    { count: 18, elDeg: 44, lengthM: 0.080, widthM: 0.025, flareScale: 0.80, dropBias: -0.80, azSkipFrontDeg: 48, layer: 0.68 },
    { count: 20, elDeg: 24, lengthM: 0.072, widthM: 0.024, flareScale: 0.70, dropBias: -0.90, azSkipFrontDeg: 76, layer: 0.50 },
    { count: 18, elDeg: 4,  lengthM: 0.062, widthM: 0.022, flareScale: 0.54, dropBias: -1.00, azSkipFrontDeg: 112, layer: 0.32 },
    { count: 14, elDeg: -16, lengthM: 0.050, widthM: 0.019, flareScale: 0.38, dropBias: -1.05, azSkipFrontDeg: 128, layer: 0.16 },
  ];

  let lockCount = 0;
  rings.forEach((ring, rIdx) => {
    for (let i = 0; i < ring.count; i++) {
      const stagger = (rIdx % 2) * (180 / ring.count);
      const azDeg = -180 + (i / ring.count) * 360 + stagger + (rand() - 0.5) * 6;
      const absAz = Math.abs(((azDeg + 540) % 360) - 180);
      if (ring.azSkipFrontDeg && absAz < ring.azSkipFrontDeg) continue;

      const elDeg = ring.elDeg + (rand() - 0.5) * 5;
      const len = ring.lengthM * cfg.lengthScale * (0.88 + 0.24 * rand());
      const azJit = (rand() - 0.5) * 14;
      const flare = ring.flareScale * cfg.flare;
      const dropDeg = 20 + cfg.gravity * 24 + Math.abs(ring.dropBias) * 10;

      // Skull-wrapping shingled path: hug scalp at root -> glide down tangent -> flick outward at tip
      const lift0 = 0.002 + ring.layer * 0.004;
      const lift1 = 0.009 + ring.layer * 0.007 + flare * 0.004;
      const lift2 = 0.015 + ring.layer * 0.008 + flare * 0.016;

      const d0 = direction(azDeg * RAD, elDeg * RAD).normalize();
      const d1 = direction((azDeg + azJit * 0.4) * RAD, clamp(elDeg - dropDeg * 0.42, -52, 86) * RAD).normalize();
      const d2 = direction((azDeg + azJit * 0.8) * RAD, clamp(elDeg - dropDeg * 0.82, -58, 82) * RAD).normalize();

      const p0 = field.scalp(d0, lift0);
      const p1 = field.scalp(d1, lift1);
      const p2 = field.scalp(d2, lift2);

      // Smooth tangential continuation flicking gently outward (flame tip, NOT hedgehog spoke)
      const flowDir = new V().subVectors(p2, p1).normalize();
      const tipDir = flowDir.clone()
        .addScaledVector(d2, 0.22 + flare * 0.44)
        .add(new V(0, ring.dropBias * cfg.gravity * 0.18 + cfg.tipFlick * 0.16, 0))
        .normalize();
      const p3 = p2.clone().addScaledVector(tipDir, len * 0.42);
      const p4 = p3.clone().addScaledVector(
        tipDir.clone().addScaledVector(d2, flare * 0.22).add(new V(0, cfg.tipFlick * 0.14 - cfg.gravity * 0.10, 0)).normalize(),
        len * 0.30,
      );

      // Keep ears & nape clean
      for (const q of [p2, p3, p4]) {
        field.resolve(q, 0.004, 0.008, absAz < 86);
      }

      const maxW = ring.widthM * cfg.widthScale * (0.90 + 0.20 * rand());
      const maxD = Math.max(0.0055, maxW * cfg.depthRatio);
      emitTemplateLock(out, field, [p0, p1, p2, p3, p4], maxW, maxD, cfg, {
        layer: ring.layer,
        region: absAz < 52 ? 1 : absAz < 118 ? 2 : 3,
        anchor: 0.38 + ring.layer * 0.18,
        seed: ((lockCount * 0.61803399) % 1 + 1) % 1,
        asym: (rand() < 0.5 ? -1 : 1) * 0.18,
        shadeBoost: (1 - ring.layer) * 0.20,
      });
      lockCount++;
    }
  });

  // Front fringe: broad curved tapered bangs stopping above the eyes with clean center separation
  const { fringe } = cfg;
  for (let i = 0; i < fringe.count; i++) {
    const u = (i + 0.5) / fringe.count;
    const azDeg = lerp(-fringe.spanAzDeg, fringe.spanAzDeg, u);
    const distFromCenter = Math.abs(u - 0.5) * 2;
    const isCenter = distFromCenter < 0.22;
    const sweepSign = isCenter ? -1 : azDeg >= 0 ? 1 : -1;

    const lenFactor = isCenter ? 0.94 : lerp(0.86, 0.78, distFromCenter) + (i % 2 === 0 ? 0.06 : -0.05);
    const len = fringe.lengthM * cfg.lengthScale * lenFactor;
    const startEl = fringe.startElDeg + (i % 2 === 0 ? 3 : -1);

    const p0 = field.scalp(direction(azDeg * RAD, startEl * RAD), 0.008);
    const p1 = field.scalp(direction((azDeg + sweepSign * 3) * RAD, (startEl - 15) * RAD), 0.017 + cfg.flare * 0.004);
    const p2 = field.scalp(direction((azDeg + sweepSign * 5) * RAD, (startEl - 29) * RAD), 0.015 + cfg.flare * 0.005);
    const flowDir = new V().subVectors(p2, p1).normalize();
    const p3 = p2.clone().addScaledVector(
      flowDir.clone().add(new V(sweepSign * 0.18, -0.22, 0.14 + cfg.flare * 0.18)).normalize(),
      len * 0.36,
    );
    const p4 = p3.clone().addScaledVector(
      new V(sweepSign * 0.28, -0.78, 0.14 + cfg.flare * 0.14).normalize(),
      len * 0.26,
    );

    const maxW = fringe.widthM * cfg.widthScale * (isCenter ? 1.18 : lerp(1.04, 0.84, distFromCenter));
    const maxD = Math.max(0.0055, maxW * cfg.depthRatio);
    emitTemplateLock(out, field, [p0, p1, p2, p3, p4], maxW, maxD, cfg, {
      layer: isCenter ? 0.96 : 0.90,
      region: 1,
      anchor: 0.34,
      seed: ((lockCount * 0.61803399) % 1 + 1) % 1,
      asym: sweepSign * fringe.asymmetry,
      shadeBoost: 0,
    });
    lockCount++;
  }

  // Secondary temple-framing bangs bridging front fringe above the ears (keeps ears visible)
  for (const side of [-1, 1]) {
    for (let k = 0; k < 2; k++) {
      const azDeg = side * (50 + k * 14);
      const startEl = 48 - k * 10;
      const len = fringe.lengthM * cfg.lengthScale * (0.76 - k * 0.12);
      const p0 = field.scalp(direction(azDeg * RAD, startEl * RAD), 0.006);
      const p1 = field.scalp(direction((azDeg + side * 4) * RAD, (startEl - 15) * RAD), 0.014);
      const p2 = field.scalp(direction((azDeg + side * 7) * RAD, (startEl - 26) * RAD), 0.012);
      const p3 = p2.clone().add(new V(side * 0.010, -len * 0.32, 0.010));
      field.resolve(p3, 0.005, 0.008, true);
      const maxW = 0.019 * cfg.widthScale;
      emitTemplateLock(out, field, [p0, p1, p2, p3], maxW, maxW * cfg.depthRatio, cfg, {
        layer: 0.78,
        region: 2,
        anchor: 0.38,
        seed: ((lockCount * 0.61803399) % 1 + 1) % 1,
        asym: side * 0.2,
        shadeBoost: 0.04,
      });
      lockCount++;
    }
  }

  // Crown apex pointed flame peaks (clean angled silhouette, no looped nubs)
  for (let k = 0; k < cfg.apexTufts; k++) {
    const azDeg = (k / Math.max(1, cfg.apexTufts)) * 360 + 18;
    const az = azDeg * RAD;
    const p0 = field.scalp(direction(az, 80 * RAD), 0.003);
    const p1 = p0.clone().add(new V(Math.sin(az) * 0.014, 0.022 * cfg.lengthScale, Math.cos(az) * 0.012));
    const p2 = p1.clone().add(new V(Math.sin(az) * 0.022, 0.024 * cfg.lengthScale, Math.cos(az) * 0.020));
    const p3 = p2.clone().add(new V(Math.sin(az) * 0.018, 0.016 * cfg.lengthScale, Math.cos(az) * 0.016));
    emitTemplateLock(out, field, [p0, p1, p2, p3], 0.016 * cfg.widthScale, 0.008 * cfg.widthScale, cfg, {
      layer: 1.0,
      region: 0,
      anchor: 0.20,
      seed: (k * 0.382) % 1,
      asym: 0.16,
      shadeBoost: -0.04,
    });
    lockCount++;
  }

  return { geometry: finalizeGeometry(out), locks: lockCount, triangles: out.index.length / 3 };
}

/**
 * Pure-data Luffy hairstyle template configuration (generated from the Universal Template Engine
 * reverse-engineered from Alex V2 & Iris Wolfcut — zero character-specific geometry code).
 */
export const LUFFY_HAIR_TEMPLATE: HairTemplateConfig = {
  id: 'luffy_template_v1',
  seed: 56,
  rootColor: '#151214',
  baseColor: '#272224',
  tipColor: '#3E3738',
  tipBlend: 0.50,
  shade: 0.52,
  flare: 0.58,
  gravity: 0.58,
  lengthScale: 0.90,
  widthScale: 1.12,
  depthRatio: 0.54,
  tipFlick: 0.20,
  whorlAzDeg: 180,
  whorlElDeg: 74,
  fringe: {
    count: 9,
    startElDeg: 64,
    spanAzDeg: 46,
    lengthM: 0.098,
    widthM: 0.021,
    asymmetry: 0.24,
  },
  apexTufts: 4,
  profile: 'rigidShort',
};
