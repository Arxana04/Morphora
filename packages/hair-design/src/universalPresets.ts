import {
  universalHairDesignSchema,
  type HairLockDefinition,
  type UniversalHairDesign,
  type Vec3Tuple,
} from '@character-studio/shared-types';
import { sculptedProfileKnots } from './frame.js';

function lock(
  id: string,
  tier: HairLockDefinition['tier'],
  controlPoints: Vec3Tuple[],
  halfW: number,
  halfD: number,
  opts: Partial<HairLockDefinition> & { rootScale?: number; peakAt?: number; crescent?: number; twistTip?: number; blunt?: boolean } = {},
): HairLockDefinition {
  const { rootScale, peakAt, crescent, twistTip, blunt, ...rest } = opts;
  return {
    id,
    tier,
    curveType: rest.curveType ?? 'catmullRom',
    controlPoints,
    crossSection: rest.crossSection ?? {
      knots: sculptedProfileKnots(halfW, halfD, { rootScale, peakAt, crescent, twistTip, blunt }),
      sides: 8,
      edgeSharpness: 0.28,
    },
    tipStyle: rest.tipStyle ?? 'tapered',
    anchor: rest.anchor ?? 0.2,
    colorRole: rest.colorRole ?? 'base',
    shadeWeight: rest.shadeWeight ?? 0.55,
    layerDepth: rest.layerDepth ?? 0.5,
    mirror: rest.mirror ?? false,
    ...rest,
  };
}

/**
 * Pure-data universal blueprint for the Gaby hairstyle benchmark.
 * Uses zero character-specific code paths in UHCE V2.
 * All coordinates are in metres in the head joint's bind frame (+X left, +Y up, +Z forward).
 */
export function createGabyBenchmarkBlueprint(): UniversalHairDesign {
  const bangs: HairLockDefinition[] = [
    // Prominent central flowy asymmetric bang: elevated root -> forehead arch -> gentle S-sweep -> soft tucked tip
    lock('bang_center_hero', 'primary', [
      [0.014, 0.19, 0.036],
      [0.016, 0.168, 0.078],
      [0.008, 0.132, 0.098],
      [-0.006, 0.092, 0.096],
      [-0.012, 0.056, 0.084],
    ], 0.024, 0.0074, {
      regionId: 'frontFringe',
      root: { azDeg: 10, elDeg: 60, clearance: 0.006 },
      rootScale: 0.78,
      peakAt: 0.38,
      crescent: 0.0062,
      shadeWeight: 0.38,
      anchor: 0.3,
    }),
    // Left inner flowy sweeping bang (gentle outward arc then inward feather)
    lock('bang_left_inner', 'primary', [
      [0.022, 0.186, 0.034],
      [0.034, 0.162, 0.074],
      [0.044, 0.126, 0.088],
      [0.038, 0.09, 0.085],
      [0.024, 0.064, 0.074],
    ], 0.021, 0.0068, {
      regionId: 'frontFringe',
      root: { azDeg: 22, elDeg: 58, clearance: 0.005 },
      crescent: 0.0054,
      shadeWeight: 0.44,
      anchor: 0.3,
    }),
    // Right inner flowy sweeping bang (balances center lock asymmetrically)
    lock('bang_right_inner', 'primary', [
      [-0.014, 0.186, 0.034],
      [-0.03, 0.162, 0.074],
      [-0.044, 0.126, 0.086],
      [-0.042, 0.09, 0.082],
      [-0.028, 0.06, 0.072],
    ], 0.021, 0.0068, {
      regionId: 'frontFringe',
      root: { azDeg: -18, elDeg: 58, clearance: 0.005 },
      crescent: 0.0054,
      shadeWeight: 0.44,
      anchor: 0.3,
    }),
    // Left outer brow-framing curved lock (sweeps smoothly around brow arch)
    lock('bang_left_outer', 'secondary', [
      [0.04, 0.176, 0.024],
      [0.058, 0.148, 0.062],
      [0.068, 0.114, 0.072],
      [0.064, 0.078, 0.066],
      [0.052, 0.054, 0.058],
    ], 0.017, 0.0058, {
      regionId: 'frontFringe',
      root: { azDeg: 40, elDeg: 50, clearance: 0.004 },
      crescent: 0.0044,
      shadeWeight: 0.52,
      anchor: 0.32,
    }),
    // Right outer brow-framing curved lock
    lock('bang_right_outer', 'secondary', [
      [-0.04, 0.176, 0.024],
      [-0.058, 0.148, 0.062],
      [-0.068, 0.114, 0.072],
      [-0.064, 0.078, 0.066],
      [-0.052, 0.054, 0.058],
    ], 0.017, 0.0058, {
      regionId: 'frontFringe',
      root: { azDeg: -40, elDeg: 50, clearance: 0.004 },
      crescent: 0.0044,
      shadeWeight: 0.52,
      anchor: 0.32,
    }),
    // Upper layered sweeping locks bridging rounded crown seamlessly into bangs
    lock('bang_layer_top_L', 'secondary', [
      [0.01, 0.194, 0.024],
      [0.028, 0.178, 0.068],
      [0.046, 0.144, 0.084],
      [0.05, 0.106, 0.078],
      [0.042, 0.078, 0.068],
    ], 0.019, 0.0058, {
      regionId: 'frontFringe',
      root: { azDeg: 14, elDeg: 64, clearance: 0.011 },
      shadeWeight: 0.32,
      anchor: 0.38,
    }),
    lock('bang_layer_top_R', 'secondary', [
      [-0.008, 0.194, 0.024],
      [-0.026, 0.178, 0.068],
      [-0.044, 0.144, 0.084],
      [-0.048, 0.106, 0.078],
      [-0.04, 0.078, 0.068],
    ], 0.019, 0.0058, {
      regionId: 'frontFringe',
      root: { azDeg: -12, elDeg: 64, clearance: 0.011 },
      shadeWeight: 0.32,
      anchor: 0.38,
    }),
    // Soft flowing accent wisp curving across center-right brow
    lock('bang_wisp_L', 'decorative', [
      [0.018, 0.184, 0.044],
      [0.02, 0.156, 0.086],
      [0.01, 0.122, 0.096],
      [-0.002, 0.09, 0.092],
      [-0.008, 0.068, 0.082],
    ], 0.0095, 0.0036, {
      regionId: 'frontFringe',
      root: { azDeg: 16, elDeg: 60, clearance: 0.01 },
      shadeWeight: 0.34,
      anchor: 0.25,
    }),
  ];

  // Face-framing chin-length side locks hugging cheeks closely (ears stay partially visible)
  const sideLocks: HairLockDefinition[] = [
    lock('side_frame_main', 'primary', [
      [0.052, 0.158, 0.032],
      [0.072, 0.11, 0.058],
      [0.074, 0.05, 0.056],
      [0.056, -0.008, 0.046],
    ], 0.0175, 0.006, {
      regionId: 'leftSide',
      root: { azDeg: 54, elDeg: 40, clearance: 0.005 },
      crescent: 0.0046,
      shadeWeight: 0.52,
      mirror: true,
      anchor: 0.24,
    }),
    lock('side_frame_back', 'secondary', [
      [0.06, 0.144, 0.01],
      [0.076, 0.1, 0.03],
      [0.078, 0.05, 0.028],
      [0.066, 0.006, 0.022],
    ], 0.0135, 0.0048, {
      regionId: 'leftSide',
      root: { azDeg: 68, elDeg: 32, clearance: 0.004 },
      shadeWeight: 0.62,
      mirror: true,
      anchor: 0.28,
    }),
  ];

  // Swept-back broad crown locks hugging skull tightly toward the high rear tie
  const crownSweeps: HairLockDefinition[] = [
    lock('crown_top_center', 'primary', [
      [0, 0.188, 0.038],
      [0, 0.204, -0.008],
      [0, 0.192, -0.062],
      [0, 0.156, -0.09],
    ], 0.028, 0.0072, {
      regionId: 'crown',
      root: { azDeg: 0, elDeg: 64, clearance: 0.005 },
      rootScale: 0.8,
      peakAt: 0.45,
      crescent: 0.005,
      shadeWeight: 0.34,
      anchor: 0.88,
    }),
    lock('crown_sweep_inner', 'primary', [
      [0.026, 0.182, 0.03],
      [0.04, 0.192, -0.014],
      [0.038, 0.178, -0.062],
      [0.012, 0.156, -0.092],
    ], 0.024, 0.0068, {
      regionId: 'crown',
      root: { azDeg: 30, elDeg: 58, clearance: 0.005 },
      crescent: 0.0044,
      shadeWeight: 0.38,
      mirror: true,
      anchor: 0.9,
    }),
    lock('crown_sweep_side', 'secondary', [
      [0.05, 0.156, 0.02],
      [0.068, 0.162, -0.016],
      [0.062, 0.158, -0.062],
      [0.018, 0.154, -0.092],
    ], 0.019, 0.0058, {
      regionId: 'crown',
      root: { azDeg: 64, elDeg: 38, clearance: 0.004 },
      shadeWeight: 0.5,
      mirror: true,
      anchor: 0.92,
    }),
    lock('temple_sweep_low', 'secondary', [
      [0.06, 0.126, -0.002],
      [0.072, 0.136, -0.04],
      [0.058, 0.146, -0.074],
      [0.016, 0.15, -0.092],
    ], 0.016, 0.0052, {
      regionId: 'leftTemple',
      root: { azDeg: 88, elDeg: 22, clearance: 0.003 },
      shadeWeight: 0.6,
      mirror: true,
      anchor: 0.94,
    }),
  ];

  // Compact upward-curved decorative tufts near the crown apex
  const crownTufts: HairLockDefinition[] = [
    lock('tuft_apex_main', 'decorative', [
      [0.004, 0.198, -0.006],
      [0.014, 0.228, 0.008],
      [0.028, 0.236, 0.02],
    ], 0.008, 0.0034, {
      regionId: 'crown',
      tipStyle: 'hooked',
      shadeWeight: 0.28,
      anchor: 0.1,
    }),
    lock('tuft_apex_back', 'decorative', [
      [-0.008, 0.196, -0.022],
      [-0.016, 0.22, -0.036],
      [-0.022, 0.224, -0.052],
    ], 0.007, 0.003, {
      regionId: 'crown',
      shadeWeight: 0.36,
      anchor: 0.12,
    }),
  ];

  // Short overlapping layered nape locks hugging the rear skull & neck
  const napeLocks: HairLockDefinition[] = [
    lock('nape_center', 'primary', [
      [0, 0.088, -0.088],
      [0, 0.052, -0.082],
      [0, 0.02, -0.064],
    ], 0.018, 0.0052, {
      regionId: 'nape',
      root: { azDeg: 180, elDeg: -10, clearance: 0.003 },
      shadeWeight: 0.72,
      anchor: 0.78,
    }),
    lock('nape_mid', 'secondary', [
      [0.03, 0.084, -0.08],
      [0.038, 0.048, -0.072],
      [0.03, 0.022, -0.054],
    ], 0.0155, 0.0046, {
      regionId: 'nape',
      root: { azDeg: 152, elDeg: -14, clearance: 0.003 },
      shadeWeight: 0.76,
      mirror: true,
      anchor: 0.82,
    }),
    lock('nape_outer', 'secondary', [
      [0.056, 0.086, -0.054],
      [0.064, 0.052, -0.042],
      [0.054, 0.026, -0.03],
    ], 0.013, 0.004, {
      regionId: 'nape',
      root: { azDeg: 126, elDeg: -12, clearance: 0.002 },
      shadeWeight: 0.8,
      mirror: true,
      anchor: 0.84,
    }),
  ];

  return universalHairDesignSchema.parse({
    version: 2,
    id: 'gaby_benchmark_v2',
    label: 'Gaby (UHCE V2 Benchmark)',
    canonicalFrame: 'head_bind_m',
    seed: 42,
    renderScalpCap: true,
    scalpCapOffset: 0.004,
    renderCrownMass: true,
    crownMassThickness: 0.01,
    hairline: {
      kind: 'rounded',
      elevationOffsetDeg: -5,
    },
    partings: [
      {
        id: 'front_soft_part',
        kind: 'left',
        curve: [[8, 62], [10, 44]],
        strength: 0.35,
        falloffDeg: 28,
        swirl: 0,
      },
    ],
    regions: [],
    masses: [
      {
        id: 'rear_tie_mass',
        centerline: [
          [0, 0.156, -0.094],
          [0, 0.172, -0.148],
          [0, 0.122, -0.178],
          [0, 0.056, -0.158],
        ],
        halfWidth: 0.068,
        halfDepth: 0.056,
        renderShell: false,
        shellOffset: 0.004,
        layerDepth: 0.3,
        envelopeMargin: 0.022,
        colorRole: 'base',
      },
    ],
    bundles: [
      {
        id: 'gaby_high_tie',
        kind: 'highTie',
        attachment: { azDeg: 180, elDeg: 34, clearance: 0.012 },
        axis: [0, 0.22, -1],
        tieRadius: 0.018,
        showTieBand: true,
        tieColor: '#241B26',
        // Wide, rounded, compact high-tie dome terminating near rear skull / upper neck
        centerline: [
          [0, 0.156, -0.092],
          [0, 0.172, -0.146],
          [0, 0.122, -0.176],
          [0, 0.056, -0.158],
        ],
        envelope: [
          [0, 0.02, 0.018],
          [0.25, 0.068, 0.044],
          [0.62, 0.07, 0.046],
          [1, 0.024, 0.016],
        ],
        compression: 0.72,
        expansion: 1.24,
        twist: 0,
        tipSeparation: 0.4,
        tipFlick: 0.15,
        gravity: 0.24,
        primaryLockCount: 12,
        outerLockCount: 10,
        lockWidthScale: 1.28,
        lockThicknessScale: 1.15,
        braidStrands: 3,
        braidPitch: 0.055,
        bunTurns: 1.75,
        tipStyle: 'tapered',
        mirror: false,
      },
    ],
    locks: [
      ...bangs,
      ...sideLocks,
      ...crownSweeps,
      ...crownTufts,
      ...napeLocks,
    ],
    material: {
      baseColor: '#483444',
      rootColor: '#2B1F29',
      tipColor: '#664B5E',
      accentColor: '#3A2A37',
      highlightColor: '#7B5C72',
      tipBlend: 0.32,
      shade: 0.72,
      highlightIntensity: 0.32,
      highlightWidth: 0.26,
      highlightDirection: 0.1,
      outlineThickness: 1,
      outlineColor: '#1E1520',
    },
    animation: {
      profile: 'ponytail',
      stiffness: 1.25,
      damping: 1.15,
      gravity: 0.75,
      wind: 0.85,
      inertia: 0.9,
      bundleCohesion: 0.85,
    },
    fitting: {
      adaptToHead: true,
      scalpClearance: 0.0025,
      faceClearance: 0.0045,
      torsoClearance: 0.01,
      preserveBangsCoverage: true,
    },
  });
}

/** Universal preset blueprints demonstrating arbitrary short, medium, long, wavy and tied hair. */
export const universalHairPresets: Record<string, () => UniversalHairDesign> = {
  gaby: createGabyBenchmarkBlueprint,

  shortSpiky: () => universalHairDesignSchema.parse({
    version: 2,
    id: 'uhce_short_spiky',
    label: 'Short Spiky',
    seed: 11,
    renderScalpCap: true,
    renderCrownMass: true,
    crownMassThickness: 0.011,
    hairline: { kind: 'rounded' },
    regions: [
      { id: 'crown', azCenterDeg: 0, azHalfSpanDeg: 180, elMinDeg: 35, elMaxDeg: 85, direction: [0, 0.3, -0.7], length: 0.085, width: 0.014, thickness: 0.006, density: 1.4, hug: 0.15, lift: 1.2, gravity: 0.12 },
      { id: 'frontFringe', azCenterDeg: 0, azHalfSpanDeg: 52, elMinDeg: 28, elMaxDeg: 65, direction: [0, -0.85, 0.5], length: 0.075, width: 0.015, thickness: 0.0055, density: 1.2, hug: 0.25, lift: 0.55, gravity: 0.3 },
      { id: 'leftSide', azCenterDeg: 82, azHalfSpanDeg: 32, elMinDeg: -8, elMaxDeg: 45, direction: [0.4, -0.7, -0.2], length: 0.07, width: 0.013, thickness: 0.005, density: 1.1, hug: 0.25, lift: 0.75, gravity: 0.25 },
      { id: 'rightSide', azCenterDeg: -82, azHalfSpanDeg: 32, elMinDeg: -8, elMaxDeg: 45, direction: [-0.4, -0.7, -0.2], length: 0.07, width: 0.013, thickness: 0.005, density: 1.1, hug: 0.25, lift: 0.75, gravity: 0.25 },
      { id: 'nape', azCenterDeg: 180, azHalfSpanDeg: 72, elMinDeg: -46, elMaxDeg: 28, direction: [0, -0.8, -0.5], length: 0.068, width: 0.013, thickness: 0.005, density: 1.3, hug: 0.3, lift: 0.65, gravity: 0.3 },
    ],
    material: { baseColor: '#2A2F3D', rootColor: '#1B1F29', tipColor: '#48526B', accentColor: '#48526B', tipBlend: 0.3, shade: 0.65 },
    animation: { profile: 'short' },
  }),

  mediumLayered: () => universalHairDesignSchema.parse({
    version: 2,
    id: 'uhce_medium_layered',
    label: 'Medium Layered',
    seed: 19,
    renderScalpCap: true,
    renderCrownMass: true,
    crownMassThickness: 0.01,
    hairline: { kind: 'rounded' },
    partings: [{ id: 'center', kind: 'center', curve: [[0, 68], [0, 38]], strength: 0.5, falloffDeg: 30, swirl: 0 }],
    regions: [
      { id: 'frontFringe', azCenterDeg: 0, azHalfSpanDeg: 50, elMinDeg: 30, elMaxDeg: 70, direction: [0, -0.9, 0.35], length: 0.095, width: 0.016, thickness: 0.005, density: 1.2, hug: 0.4, lift: 0.15, gravity: 0.65 },
      { id: 'leftSide', azCenterDeg: 78, azHalfSpanDeg: 35, elMinDeg: -10, elMaxDeg: 60, direction: [0.1, -0.98, 0.05], length: 0.16, width: 0.017, thickness: 0.0055, density: 1.25, hug: 0.48, lift: 0.12, gravity: 0.85 },
      { id: 'rightSide', azCenterDeg: -78, azHalfSpanDeg: 35, elMinDeg: -10, elMaxDeg: 60, direction: [-0.1, -0.98, 0.05], length: 0.16, width: 0.017, thickness: 0.0055, density: 1.25, hug: 0.48, lift: 0.12, gravity: 0.85 },
      { id: 'upperRear', azCenterDeg: 180, azHalfSpanDeg: 78, elMinDeg: 10, elMaxDeg: 72, direction: [0, -0.92, -0.35], length: 0.18, width: 0.019, thickness: 0.006, density: 1.3, hug: 0.5, lift: 0.1, gravity: 0.85 },
      { id: 'nape', azCenterDeg: 180, azHalfSpanDeg: 65, elMinDeg: -45, elMaxDeg: 12, direction: [0, -0.98, -0.15], length: 0.14, width: 0.016, thickness: 0.005, density: 1.2, hug: 0.55, lift: 0.08, gravity: 0.9 },
    ],
    material: { baseColor: '#523A2E', rootColor: '#36241B', tipColor: '#7A5844', accentColor: '#7A5844', tipBlend: 0.28, shade: 0.65 },
    animation: { profile: 'medium' },
  }),

  longStraight: () => universalHairDesignSchema.parse({
    version: 2,
    id: 'uhce_long_straight',
    label: 'Long Straight',
    seed: 23,
    renderScalpCap: true,
    renderCrownMass: true,
    crownMassThickness: 0.009,
    hairline: { kind: 'rounded' },
    partings: [{ id: 'center', kind: 'center', curve: [[0, 72], [0, 42]], strength: 0.65, falloffDeg: 28, swirl: 0 }],
    regions: [
      { id: 'frontFringe', azCenterDeg: 0, azHalfSpanDeg: 48, elMinDeg: 32, elMaxDeg: 68, direction: [0, -0.92, 0.3], length: 0.085, width: 0.018, thickness: 0.005, density: 1.2, hug: 0.42, lift: 0.06, gravity: 0.9 },
      { id: 'leftSide', azCenterDeg: 76, azHalfSpanDeg: 32, elMinDeg: -10, elMaxDeg: 58, direction: [0.05, -0.99, 0.05], length: 0.38, width: 0.02, thickness: 0.006, density: 1.15, hug: 0.45, lift: 0.02, gravity: 1.1 },
      { id: 'rightSide', azCenterDeg: -76, azHalfSpanDeg: 32, elMinDeg: -10, elMaxDeg: 58, direction: [-0.05, -0.99, 0.05], length: 0.38, width: 0.02, thickness: 0.006, density: 1.15, hug: 0.45, lift: 0.02, gravity: 1.1 },
      { id: 'upperRear', azCenterDeg: 180, azHalfSpanDeg: 80, elMinDeg: -20, elMaxDeg: 70, direction: [0, -0.98, -0.18], length: 0.48, width: 0.022, thickness: 0.0065, density: 1.25, hug: 0.48, lift: 0.03, gravity: 1.15 },
    ],
    material: { baseColor: '#23202A', rootColor: '#15131A', tipColor: '#3B3447', accentColor: '#4A4059', tipBlend: 0.25, shade: 0.6 },
    animation: { profile: 'long' },
  }),

  longWavy: () => universalHairDesignSchema.parse({
    version: 2,
    id: 'uhce_long_wavy',
    label: 'Long Wavy',
    seed: 29,
    renderScalpCap: true,
    renderCrownMass: true,
    crownMassThickness: 0.01,
    hairline: { kind: 'rounded' },
    locks: [
      lock('wave_rear', 'primary', [
        [0.025, 0.16, -0.075], [0.038, 0.08, -0.115], [0.042, -0.06, -0.12], [0.035, -0.22, -0.115], [0.028, -0.34, -0.1],
      ], 0.024, 0.007, { mirror: true, curl: { amplitude: 0.014, pitch: 0.14, start: 0.22, phase: 0, roundness: 0.65 }, anchor: 0.18 }),
      lock('wave_rear_mid', 'secondary', [
        [0.065, 0.14, -0.055], [0.088, 0.06, -0.082], [0.095, -0.07, -0.086], [0.084, -0.21, -0.08], [0.072, -0.32, -0.07],
      ], 0.02, 0.006, { mirror: true, curl: { amplitude: 0.012, pitch: 0.13, start: 0.25, phase: 1.4, roundness: 0.7 }, anchor: 0.18 }),
      lock('wave_side', 'primary', [
        [0.065, 0.145, 0.03], [0.095, 0.08, 0.06], [0.098, -0.04, 0.062], [0.082, -0.18, 0.052],
      ], 0.019, 0.006, { mirror: true, curl: { amplitude: 0.01, pitch: 0.12, start: 0.28, phase: 0.8, roundness: 0.55 }, anchor: 0.2 }),
    ],
    material: { baseColor: '#7A4338', rootColor: '#4F2821', tipColor: '#A86250', accentColor: '#A86250', tipBlend: 0.35, shade: 0.65 },
    animation: { profile: 'long' },
  }),

  highPonytail: () => universalHairDesignSchema.parse({
    version: 2,
    id: 'uhce_high_ponytail',
    label: 'High Ponytail',
    seed: 31,
    renderScalpCap: true,
    renderCrownMass: true,
    crownMassThickness: 0.009,
    hairline: { kind: 'rounded' },
    bundles: [{
      id: 'main_ponytail',
      kind: 'ponytail',
      attachment: { azDeg: 180, elDeg: 40, clearance: 0.014 },
      axis: [0, 0.35, -1],
      tieRadius: 0.017,
      showTieBand: true,
      centerline: [[0, 0.155, -0.088], [0, 0.175, -0.15], [0, 0.08, -0.185], [0, -0.12, -0.17], [0, -0.26, -0.14]],
      envelope: [[0, 0.014, 0.014], [0.22, 0.036, 0.03], [0.68, 0.03, 0.026], [1, 0.009, 0.009]],
      compression: 0.78,
      expansion: 1.25,
      twist: 0,
      tipSeparation: 0.32,
      tipFlick: 0.12,
      gravity: 0.65,
      primaryLockCount: 12,
      outerLockCount: 8,
    }],
    material: { baseColor: '#2B2438', rootColor: '#1B1624', tipColor: '#5B4B8A', accentColor: '#E040FB', tipBlend: 0.25, shade: 0.6 },
    animation: { profile: 'ponytail' },
  }),

  twinTails: () => universalHairDesignSchema.parse({
    version: 2,
    id: 'uhce_twin_tails',
    label: 'Twin Tails',
    seed: 37,
    renderScalpCap: true,
    renderCrownMass: true,
    crownMassThickness: 0.009,
    hairline: { kind: 'rounded' },
    bundles: [{
      id: 'twin',
      kind: 'twinTails',
      attachment: { azDeg: 128, elDeg: 24, clearance: 0.014 },
      axis: [0.68, 0.18, -0.7],
      tieRadius: 0.016,
      showTieBand: true,
      centerline: [[0.085, 0.13, -0.075], [0.14, 0.11, -0.1], [0.165, -0.04, -0.1], [0.145, -0.24, -0.08]],
      envelope: [[0, 0.013, 0.013], [0.28, 0.032, 0.026], [0.7, 0.026, 0.022], [1, 0.008, 0.008]],
      compression: 0.76,
      expansion: 1.2,
      twist: 0,
      tipSeparation: 0.3,
      tipFlick: 0.14,
      gravity: 0.55,
      primaryLockCount: 10,
      outerLockCount: 6,
      mirror: true,
    }],
    material: { baseColor: '#3B2846', rootColor: '#24172C', tipColor: '#7C4B94', accentColor: '#FF70C6', tipBlend: 0.3, shade: 0.6 },
    animation: { profile: 'twins' },
  }),

  compactBun: () => universalHairDesignSchema.parse({
    version: 2,
    id: 'uhce_compact_bun',
    label: 'Compact Bun',
    seed: 41,
    renderScalpCap: true,
    renderCrownMass: true,
    crownMassThickness: 0.009,
    hairline: { kind: 'rounded' },
    bundles: [{
      id: 'bun_main',
      kind: 'bun',
      attachment: { azDeg: 180, elDeg: 38, clearance: 0.012 },
      axis: [0, 0.3, -1],
      tieRadius: 0.019,
      showTieBand: true,
      centerline: [[0, 0.155, -0.09], [0, 0.17, -0.145]],
      envelope: [[0, 0.034, 0.03], [0.5, 0.046, 0.038], [1, 0.034, 0.03]],
      bunTurns: 2.0,
      primaryLockCount: 10,
      outerLockCount: 8,
    }],
    material: { baseColor: '#322925', rootColor: '#1E1815', tipColor: '#5C4B42', accentColor: '#C49A6C', tipBlend: 0.2, shade: 0.6 },
    animation: { profile: 'bun' },
  }),

  classicBraid: () => universalHairDesignSchema.parse({
    version: 2,
    id: 'uhce_classic_braid',
    label: 'Classic Braid',
    seed: 43,
    renderScalpCap: true,
    renderCrownMass: true,
    crownMassThickness: 0.009,
    hairline: { kind: 'rounded' },
    bundles: [{
      id: 'braid_main',
      kind: 'braid',
      attachment: { azDeg: 180, elDeg: -10, clearance: 0.01 },
      axis: [0, -0.8, -0.55],
      tieRadius: 0.015,
      showTieBand: true,
      centerline: [[0, 0.08, -0.1], [0, -0.02, -0.118], [0, -0.16, -0.112], [0, -0.29, -0.095]],
      envelope: [[0, 0.024, 0.02], [0.5, 0.021, 0.018], [0.9, 0.014, 0.012], [1, 0.006, 0.006]],
      braidStrands: 3,
      braidPitch: 0.058,
      primaryLockCount: 3,
      outerLockCount: 0,
    }],
    material: { baseColor: '#6E5038', rootColor: '#4A3322', tipColor: '#9C7654', accentColor: '#9C7654', tipBlend: 0.22, shade: 0.62 },
    animation: { profile: 'braid' },
  }),
};
