import * as T from 'three';
import type { CurlParams, ProfileKnot, Vec3Tuple } from '@character-studio/shared-types';

const V = T.Vector3;
const { clamp, lerp, smoothstep } = T.MathUtils;

export interface TransportedFrame {
  position: T.Vector3;
  tangent: T.Vector3;
  u: T.Vector3;
  v: T.Vector3;
  /** Normalized arc-length coordinate [0..1]. */
  t: number;
  /** Cumulative arc length in metres. */
  s: number;
}

/** Evaluates a cubic Bézier curve at u in [0, 1]. */
export function evalCubicBezier(p0: T.Vector3, p1: T.Vector3, p2: T.Vector3, p3: T.Vector3, u: number, out = new V()): T.Vector3 {
  const m = 1 - u;
  const m2 = m * m;
  const u2 = u * u;
  return out
    .set(0, 0, 0)
    .addScaledVector(p0, m2 * m)
    .addScaledVector(p1, 3 * m2 * u)
    .addScaledVector(p2, 3 * m * u2)
    .addScaledVector(p3, u2 * u);
}

/**
 * Samples a centerline curve (either cubic Bézier / piecewise cubic Bézier or centripetal Catmull-Rom)
 * with arc-length parameterization and optional adaptive curvature density.
 */
export function sampleCenterline(
  rawPoints: readonly (Vec3Tuple | T.Vector3)[],
  curveType: 'bezier' | 'catmullRom',
  manualSegments?: number,
): T.Vector3[] {
  const pts = rawPoints.map((p) => (p instanceof T.Vector3 ? p.clone() : new V(p[0], p[1], p[2])));
  if (pts.length < 2) return pts;

  // Dense initial sampling for arc-length parameterization and curvature estimation
  const denseCount = Math.max(48, pts.length * 16);
  const dense: T.Vector3[] = [];

  if (curveType === 'bezier' && pts.length === 4) {
    for (let i = 0; i <= denseCount; i++) {
      dense.push(evalCubicBezier(pts[0]!, pts[1]!, pts[2]!, pts[3]!, i / denseCount));
    }
  } else if (curveType === 'bezier' && pts.length === 3) {
    // Elevate quadratic Bézier to cubic
    const q1 = pts[0]!.clone().lerp(pts[1]!, 2 / 3);
    const q2 = pts[2]!.clone().lerp(pts[1]!, 2 / 3);
    for (let i = 0; i <= denseCount; i++) {
      dense.push(evalCubicBezier(pts[0]!, q1, q2, pts[2]!, i / denseCount));
    }
  } else {
    const curve = new T.CatmullRomCurve3(pts, false, 'centripetal');
    for (let i = 0; i <= denseCount; i++) dense.push(curve.getPoint(i / denseCount));
  }

  // Compute cumulative arc length and total turning angle (curvature integral)
  const arc = new Float64Array(dense.length);
  let totalTurn = 0;
  const d0 = new V();
  const d1 = new V();
  for (let i = 1; i < dense.length; i++) {
    arc[i] = arc[i - 1]! + dense[i]!.distanceTo(dense[i - 1]!);
    if (i > 1) {
      d0.subVectors(dense[i - 1]!, dense[i - 2]!);
      d1.subVectors(dense[i]!, dense[i - 1]!);
      if (d0.lengthSq() > 1e-12 && d1.lengthSq() > 1e-12) {
        d0.normalize();
        d1.normalize();
        totalTurn += Math.acos(clamp(d0.dot(d1), -1, 1));
      }
    }
  }
  const totalLen = arc[dense.length - 1]!;
  if (totalLen < 1e-6) return [pts[0]!.clone(), pts[pts.length - 1]!.clone()];

  const segs = manualSegments ?? clamp(Math.round(7 + totalLen * 32 + totalTurn * 4.5), 8, 36);
  const out: T.Vector3[] = [];
  let cursor = 0;
  for (let k = 0; k <= segs; k++) {
    const target = (k / segs) * totalLen;
    while (cursor < dense.length - 2 && arc[cursor + 1]! < target) cursor++;
    const s0 = arc[cursor]!;
    const s1 = arc[cursor + 1]!;
    const f = s1 > s0 ? clamp((target - s0) / (s1 - s0), 0, 1) : 0;
    out.push(dense[cursor]!.clone().lerp(dense[cursor + 1]!, f));
  }
  return out;
}

/**
 * Applies smooth variable-pitch spiral curl or S-wave around a transported centerline frame.
 * Preserves segment lengths to avoid unnatural stretching.
 */
export function applyUniversalCurl(points: readonly T.Vector3[], curl?: CurlParams): T.Vector3[] {
  if (!curl || curl.amplitude <= 1e-5 || points.length < 4) return points.map((p) => p.clone());
  const frames = computeTransportFrames(points);
  const totalLen = frames[frames.length - 1]!.s;
  const onset = Math.max(0.008, totalLen * curl.start);
  if (totalLen - onset < 0.008) return points.map((p) => p.clone());

  const out: T.Vector3[] = [points[0]!.clone()];
  const prevOffset = new V();
  const offset = new V();
  const step = new V();
  let phase = curl.phase;

  for (let i = 1; i < frames.length; i++) {
    const f = frames[i]!;
    const ds = f.s - frames[i - 1]!.s;
    const origStep = new V().subVectors(points[i]!, points[i - 1]!);
    if (f.s <= onset) {
      out.push(out[i - 1]!.clone().add(origStep));
      continue;
    }
    const reach = smoothstep(f.s - onset, 0, Math.min(curl.pitch * 0.4, (totalLen - onset) * 0.65));
    const amp = curl.amplitude * reach;
    phase += (2 * Math.PI * ds) / Math.max(0.015, curl.pitch);
    offset
      .copy(f.u).multiplyScalar(amp * Math.cos(phase))
      .addScaledVector(f.v, amp * curl.roundness * Math.sin(phase));

    step.copy(origStep).add(offset).sub(prevOffset);
    if (step.lengthSq() < 1e-14) step.copy(origStep);
    const segLen = origStep.length();
    if (segLen > 1e-8) step.setLength(segLen);
    out.push(out[i - 1]!.clone().add(step));
    prevOffset.copy(offset);
  }
  return out;
}

export interface RestingCurveOptions {
  /** Bending stiffness [0 = soft hanging, 1 = rigid stylized]. */
  stiffness: number;
  /** Gravity strength [0 = weightless, 1 = natural hanging]. */
  gravity: number;
  /** Number of relaxation iterations (default 14). */
  iterations?: number;
  /** Optional collision resolver returning true if point moved. */
  resolveCollision?: (p: T.Vector3, t: number) => void;
}

/**
 * Physically informed arc-length-preserving elastic-rod resting curve relaxation.
 * Keeps root point P[0] and root tangent P[1]-P[0] anchored while balancing:
 *   E = bending energy (stiffness) + gravity potential + collision penalty.
 * Longer softer locks settle into natural C/S-curves without stretching or kinking.
 */
export function relaxRestingCurve(
  points: readonly T.Vector3[],
  options: RestingCurveOptions,
): T.Vector3[] {
  const n = points.length;
  if (n < 3) return points.map((p) => p.clone());

  const rest = points.map((p) => p.clone());
  const curr = points.map((p) => p.clone());
  const segLen = new Float64Array(n - 1);
  let totalLen = 0;
  for (let i = 0; i < n - 1; i++) {
    const l = rest[i + 1]!.distanceTo(rest[i]!);
    segLen[i] = Math.max(1e-5, l);
    totalLen += segLen[i]!;
  }

  const stiff = clamp(options.stiffness, 0, 1);
  const grav = clamp(options.gravity, 0, 1);
  const iters = options.iterations ?? 14;
  // Length-dependent flexibility: short stiff locks keep their shape; long soft locks drape naturally.
  const lengthFlex = smoothstep(totalLen, 0.05, 0.34);
  const compliance = lerp(1.0, 0.14, stiff);
  const gravStep = grav * compliance * (0.18 + 0.82 * lengthFlex) * (totalLen * 0.018);
  const bendPull = lerp(0.18, 0.58, stiff);

  for (let iter = 0; iter < iters; iter++) {
    for (let i = 2; i < n; i++) {
      const t = i / (n - 1);
      const freeWeight = smoothstep(t, 0.12, 0.92);
      const p = curr[i]!;

      // Bending energy term: pull softly toward rest shape weighted by stiffness
      p.lerp(rest[i]!, bendPull * 0.12);

      // Laplacian curvature smoothing along interior nodes to prevent angular kinks
      if (i < n - 1) {
        const midX = 0.5 * (curr[i - 1]!.x + curr[i + 1]!.x);
        const midY = 0.5 * (curr[i - 1]!.y + curr[i + 1]!.y);
        const midZ = 0.5 * (curr[i - 1]!.z + curr[i + 1]!.z);
        p.x = lerp(p.x, midX, 0.14);
        p.y = lerp(p.y, midY, 0.14);
        p.z = lerp(p.z, midZ, 0.14);
      }

      // Gravity potential gradient: increases progressively toward the free tip
      p.y -= gravStep * freeWeight * (0.4 + 0.6 * t);

      if (options.resolveCollision) {
        options.resolveCollision(p, t);
      }
    }

    // Exact arc-length preservation (Forward-pass inextensibility constraint)
    curr[0]!.copy(rest[0]!);
    curr[1]!.copy(rest[1]!);
    for (let i = 2; i < n; i++) {
      const prev = curr[i - 1]!;
      const p = curr[i]!;
      const dx = p.x - prev.x;
      const dy = p.y - prev.y;
      const dz = p.z - prev.z;
      const dist = Math.hypot(dx, dy, dz) || 1e-6;
      const scale = segLen[i - 1]! / dist;
      p.set(prev.x + dx * scale, prev.y + dy * scale, prev.z + dz * scale);
    }
  }
  return curr;
}

/**
 * Rotation-minimizing parallel transport frames (Bishop frames) along a sampled polyline.
 * Avoids Frenet flips at inflection points and straight segments.
 * If `referenceOutward` is given, aligns the initial V axis toward it so lock ribbons wrap naturally.
 */
export function computeTransportFrames(
  points: readonly T.Vector3[],
  referenceOutward?: T.Vector3,
): TransportedFrame[] {
  const n = points.length;
  if (n < 2) return [];

  const tangents: T.Vector3[] = [];
  const arc = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (i > 0) arc[i] = arc[i - 1]! + points[i]!.distanceTo(points[i - 1]!);
    const a = points[Math.max(0, i - 1)]!;
    const b = points[Math.min(n - 1, i + 1)]!;
    const t = new V().subVectors(b, a);
    if (t.lengthSq() < 1e-12) t.set(0, -1, 0);
    tangents.push(t.normalize());
  }
  const totalLen = Math.max(1e-8, arc[n - 1]!);

  // Initial orthogonal frame (U = width/rail axis, V = outward/thickness axis)
  const t0 = tangents[0]!;
  let v0 = referenceOutward ? referenceOutward.clone() : new V(0, 0, 1);
  v0.addScaledVector(t0, -v0.dot(t0));
  if (v0.lengthSq() < 1e-6) {
    v0 = new V(1, 0, 0).addScaledVector(t0, -t0.x);
    if (v0.lengthSq() < 1e-6) v0 = new V(0, 1, 0).addScaledVector(t0, -t0.y);
  }
  v0.normalize();
  // U × V = T (right-handed so winding stays consistent with rail × tangent)
  let u0 = new V().crossVectors(t0, v0).normalize();
  v0 = new V().crossVectors(u0, t0).normalize();

  const frames: TransportedFrame[] = [{
    position: points[0]!.clone(),
    tangent: t0.clone(),
    u: u0,
    v: v0,
    t: 0,
    s: 0,
  }];

  const rot = new T.Quaternion();
  for (let i = 1; i < n; i++) {
    const prev = frames[i - 1]!;
    const ti = tangents[i]!;
    // Minimal-rotation quaternion carrying prev.tangent -> ti
    rot.setFromUnitVectors(prev.tangent, ti);
    const ui = prev.u.clone().applyQuaternion(rot);
    // Re-orthonormalize strictly
    ui.addScaledVector(ti, -ui.dot(ti));
    if (ui.lengthSq() < 1e-12) ui.copy(prev.u);
    ui.normalize();
    const vi = new V().crossVectors(ui, ti).normalize();
    frames.push({
      position: points[i]!.clone(),
      tangent: ti.clone(),
      u: ui,
      v: vi,
      t: arc[i]! / totalLen,
      s: arc[i]!,
    });
  }
  return frames;
}

export interface ProfileValues {
  w: number;
  d: number;
  r: number;
  c: number;
}

/** Smooth piecewise interpolation across sorted cross-sectional profile knots. */
export function evaluateProfile(knots: readonly ProfileKnot[], t: number): ProfileValues {
  if (knots.length === 0) return { w: 0.01, d: 0.004, r: 0, c: 0 };
  const sorted = knots.length > 1 && knots[0]!.t > knots[knots.length - 1]!.t
    ? [...knots].sort((a, b) => a.t - b.t)
    : knots;
  const ct = clamp(t, 0, 1);
  if (ct <= sorted[0]!.t) return { w: sorted[0]!.w, d: sorted[0]!.d, r: sorted[0]!.r ?? 0, c: sorted[0]!.c ?? 0 };
  const last = sorted[sorted.length - 1]!;
  if (ct >= last.t) return { w: last.w, d: last.d, r: last.r ?? 0, c: last.c ?? 0 };

  for (let i = 1; i < sorted.length; i++) {
    const k1 = sorted[i]!;
    if (ct <= k1.t) {
      const k0 = sorted[i - 1]!;
      const span = Math.max(1e-6, k1.t - k0.t);
      const u = clamp((ct - k0.t) / span, 0, 1);
      // Smooth Hermite ease between knots for sculpted anime transitions
      const s = u * u * (3 - 2 * u);
      return {
        w: lerp(k0.w, k1.w, s),
        d: lerp(k0.d, k1.d, s),
        r: lerp(k0.r ?? 0, k1.r ?? 0, s),
        c: lerp(k0.c ?? 0, k1.c ?? 0, s),
      };
    }
  }
  return { w: last.w, d: last.d, r: last.r ?? 0, c: last.c ?? 0 };
}

/** Creates a classic sculpted anime lock cross-section profile calibrated for broad body & smooth terminal taper. */
export function sculptedProfileKnots(
  maxHalfWidth: number,
  maxHalfDepth: number,
  options: { rootScale?: number; peakAt?: number; crescent?: number; twistTip?: number; blunt?: boolean } = {},
): ProfileKnot[] {
  const root = options.rootScale ?? 0.68;
  const peak = clamp(options.peakAt ?? 0.36, 0.14, 0.68);
  const c = options.crescent ?? maxHalfWidth * 0.22;
  const twist = options.twistTip ?? 0;
  if (options.blunt) {
    return [
      { t: 0, w: maxHalfWidth * root, d: maxHalfDepth * 0.8, r: 0, c: c * 0.75 },
      { t: peak, w: maxHalfWidth, d: maxHalfDepth, r: twist * 0.28, c },
      { t: 0.82, w: maxHalfWidth * 0.94, d: maxHalfDepth * 0.9, r: twist * 0.8, c: c * 0.8 },
      { t: 1, w: maxHalfWidth * 0.56, d: maxHalfDepth * 0.48, r: twist, c: c * 0.35 },
    ];
  }
  // Hold substantial width & thickness through the main body; concentrate taper in the terminal section.
  return [
    { t: 0, w: maxHalfWidth * root, d: maxHalfDepth * 0.78, r: 0, c: c * 0.75 },
    { t: peak, w: maxHalfWidth, d: maxHalfDepth, r: twist * 0.2, c },
    { t: lerp(peak, 1, 0.44), w: maxHalfWidth * 0.86, d: maxHalfDepth * 0.9, r: twist * 0.55, c: c * 0.8 },
    { t: lerp(peak, 1, 0.76), w: maxHalfWidth * 0.52, d: maxHalfDepth * 0.62, r: twist * 0.82, c: c * 0.42 },
    { t: 1, w: 0.0007, d: 0.0005, r: twist, c: 0 },
  ];
}
