import * as T from 'three';
import type { HairLockDefinition, HairMaterialDefinition } from '@character-studio/shared-types';
import { applyUniversalCurl, computeTransportFrames, evaluateProfile, sampleCenterline } from './frame.js';
import type { HairField } from './field.js';
import { resolveAttachment } from './scalp.js';

const V = T.Vector3;
const { clamp, lerp, smoothstep } = T.MathUtils;

/** Cool anime shadow tint (linear), consistent with Morphora's established V1/Alex hair shading. */
const SHADOW_TINT = new T.Color(0.46, 0.36, 0.62);
const MASS_GAIN = 0.56;

export interface UniversalMesher {
  position: number[];
  normal: number[];
  color: number[];
  uv: number[];
  flex: number[];
  layer: number[];
  region: number[];
  glint: number[];
  index: number[];
  /** Preserved logical quad face count for authoring/export inspection. */
  quadCount: number;
  count: number;
  vertex(
    p: T.Vector3,
    n: T.Vector3,
    c: T.Color,
    u: number,
    v: number,
    flex: number,
    layer?: number,
    region?: number,
    glint?: number,
  ): void;
}

export function createUniversalMesher(): UniversalMesher {
  const m: UniversalMesher = {
    position: [],
    normal: [],
    color: [],
    uv: [],
    flex: [],
    layer: [],
    region: [],
    glint: [],
    index: [],
    quadCount: 0,
    get count() {
      return this.position.length / 3;
    },
    vertex(p, n, c, u, v, flex, layer = 0.5, region = 0, glint = 0) {
      this.position.push(p.x, p.y, p.z);
      this.normal.push(n.x, n.y, n.z);
      this.color.push(c.r, c.g, c.b);
      this.uv.push(u, v);
      this.flex.push(flex);
      this.layer.push(layer);
      this.region.push(region);
      this.glint.push(glint);
    },
  };
  return m;
}

export function finalizeGeometry(m: UniversalMesher): T.BufferGeometry {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(m.position, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(m.normal, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(m.color, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(m.uv, 2));
  // Canonical Morphora hair attributes matching hair_iris_v1.glb & alex_eclipse_hair_v2.glb
  g.setAttribute('_hairflex', new T.Float32BufferAttribute(m.flex, 1));
  g.setAttribute('_hairlayer', new T.Float32BufferAttribute(m.layer, 1));
  g.setAttribute('_hairregion', new T.Float32BufferAttribute(m.region, 1));
  g.setAttribute('_hairglint', new T.Float32BufferAttribute(m.glint, 1));
  g.setIndex(m.index);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/**
 * Stylized spherical-blended normal so neighboring locks shade as a coherent anime hair mass.
 * Elevation is softly clamped into the studio high-key light band so the crown and back never go black.
 */
export function stylizedMassNormal(field: HairField, at: T.Vector3, out = new V()): T.Vector3 {
  out.subVectors(at, field.center).normalize();
  const el = lerp(28, 62, smoothstep(Math.asin(clamp(out.y, -1, 1)), -0.65, 0.72)) * (Math.PI / 180);
  const flat = Math.hypot(out.x, out.z);
  if (flat < 1e-6) return out.set(0, 1, 0);
  return out.set((out.x / flat) * Math.cos(el), Math.sin(el), (out.z / flat) * Math.cos(el));
}

function pickColor(lock: HairLockDefinition, mat: HairMaterialDefinition): T.Color {
  if (lock.colorOverride) return new T.Color(lock.colorOverride);
  switch (lock.colorRole) {
    case 'accent': return new T.Color(mat.accentColor);
    case 'tip': return new T.Color(mat.tipColor);
    case 'undercut': return new T.Color(mat.undercutColor ?? mat.baseColor);
    default: return new T.Color(mat.baseColor);
  }
}

/**
 * Builds a single universal sculpted 3D hair lock mesh:
 *   P(t, a) = C(t) + w(t) cos(a) U'(t) + d(t) sin(a) V'(t) - c(t) cos²(a) V'(t)
 * Uses parallel transport frames + independent twist + validated profile knots + non-degenerate tips.
 */
export function sweepUniversalLock(
  out: UniversalMesher,
  lock: HairLockDefinition,
  field: HairField,
  mat: HairMaterialDefinition,
  sideSign: 1 | -1,
  seed: number,
): void {
  const controlPts = lock.controlPoints.map(([x, y, z]) => new V(x * sideSign, y, z));
  if (lock.root) {
    const att = resolveAttachment(field, { ...lock.root, azDeg: lock.root.azDeg * sideSign });
    const shift = new V().subVectors(att.point, controlPts[0]!);
    // Avoid double transformation on paths already generated in the current evaluated scalp frame.
    if (shift.lengthSq() > 1e-8) {
      controlPts[0]!.copy(att.point);
      for (let i = 1; i < controlPts.length; i++) {
        const f = i / Math.max(1, controlPts.length - 1);
        controlPts[i]!.addScaledVector(shift, lock.id.startsWith('crop_') ? 1 : lerp(0.85, 0.25, f));
      }
    }
  }

  let path = sampleCenterline(controlPts, lock.curveType, lock.segments);
  if (lock.curl && lock.curl.amplitude > 1e-5) {
    path = applyUniversalCurl(path, {
      ...lock.curl,
      phase: lock.curl.phase + (sideSign < 0 ? Math.PI : 0),
    });
  }

  // Optional gentle hooked tip curl on the centerline
  if (lock.tipStyle === 'hooked' && path.length >= 4) {
    const last = path[path.length - 1]!;
    const prev = path[path.length - 2]!;
    const tang = new V().subVectors(last, prev).normalize();
    const outDir = new V().subVectors(last, field.center).normalize();
    const bend = outDir.multiplyScalar(0.012);
    for (let i = Math.floor(path.length * 0.72); i < path.length; i++) {
      const u = (i - Math.floor(path.length * 0.72)) / Math.max(1, path.length - 1 - Math.floor(path.length * 0.72));
      path[i]!.addScaledVector(bend, u * u).addScaledVector(tang, -0.002 * u * u);
    }
  }

  // Reference outward vector from scalp center at the root keeps ribbons wrapping the skull naturally
  const refOut = new V().subVectors(path[0]!, field.center);
  if (refOut.lengthSq() < 1e-6) refOut.set(0, 0, 1);
  refOut.normalize();

  const frames = computeTransportFrames(path, refOut);
  if (frames.length < 2) return;

  const sides = lock.crossSection.sides ?? 8;
  const edgeSharp = lock.crossSection.edgeSharpness ?? 0.25;
  const ring = Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * 2 * Math.PI;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    // Optional ridge sharpening narrows sin(a) near the ribbon edges (|cos(a)| -> 1)
    const pinch = 1 - edgeSharp * 0.42 * ca * ca;
    return [ca, sa * pinch] as const;
  });

  const baseIdx = out.count;
  const baseColor = pickColor(lock, mat);
  const rootColor = mat.rootColor ? new T.Color(mat.rootColor) : baseColor.clone().multiplyScalar(0.84);
  const tipColor = new T.Color(mat.tipColor);
  const shadeAmt = clamp(mat.shade * lock.shadeWeight, 0, 1);
  // Consistent directional side fold avoids alternating zigzag shading across neighboring bangs.
  const tilt = sideSign >= 0 ? 1 : -1;

  const uRot = new V();
  const vRot = new V();
  const p = new V();
  const geoN = new V();
  const massN = new V();
  const col = new T.Color();
  const dim = new T.Color();
  const ink = new T.Color();

  const rows = frames.length;
  for (let j = 0; j < rows; j++) {
    const f = frames[j]!;
    const prof = evaluateProfile(lock.crossSection.knots, f.t);

    // Clamp terminal radii to prevent zero-area degenerate triangles
    let w = Math.max(0.00025, prof.w);
    let d = Math.max(0.0002, prof.d);
    let c = prof.c;

    if (lock.tipStyle === 'rounded' && f.t > 0.85) {
      const u = (f.t - 0.85) / 0.15;
      const cap = Math.sqrt(Math.max(0.04, 1 - u * u));
      w = Math.max(0.0004, w * cap);
      d = Math.max(0.0003, d * cap);
    } else if (lock.tipStyle === 'blunt' && f.t > 0.92) {
      const u = (f.t - 0.92) / 0.08;
      w = Math.max(0.0006, w * lerp(1, 0.72, u));
      d = Math.max(0.0004, d * lerp(1, 0.65, u));
    }

    // Apply authored twist separately from transported frame rotation
    const cr = Math.cos(prof.r);
    const sr = Math.sin(prof.r);
    uRot.copy(f.u).multiplyScalar(cr).addScaledVector(f.v, sr).normalize();
    vRot.copy(f.v).multiplyScalar(cr).addScaledVector(f.u, -sr).normalize();

    // Rotation-minimizing parallel transport frames maintain continuous cross-sectional orientation.
    // Discontinuous per-ring 180-degree axis flipping has been removed to prevent twists/reversals.

    // Iris-calibrated 3-stop gradient: deep root -> base mid -> luminous tip with inner-layer occlusion
    const innerLayerShade = lerp(0.84, 1.0, clamp(lock.layerDepth, 0, 1));
    col.copy(rootColor).lerp(baseColor, smoothstep(f.t, 0, 0.34));
    if (lock.colorRole === 'base' && mat.tipBlend > 0) {
      col.lerp(tipColor, mat.tipBlend * smoothstep(f.t, 1 - 0.85 * mat.tipBlend, 1));
    }
    const lockTone = (0.93 + 0.14 * seed) * innerLayerShade;
    col.multiplyScalar(lerp(1, MASS_GAIN + 0.25, Math.min(1, shadeAmt * 0.45)) * lockTone);

    const flex = lock.anchor >= 1 ? 0 : clamp((f.t - lock.anchor) / (1 - lock.anchor), 0, 1);
    const regionIdNum = lock.regionId === 'frontFringe' ? 1
      : lock.regionId === 'leftSide' || lock.regionId === 'rightSide' ? 2
      : lock.regionId === 'upperRear' || lock.regionId === 'nape' ? 3
      : lock.bundleId ? 4 : 0;
    // Asymmetric left/right edge profile: creates curved leaf-like silhouettes instead of symmetric triangles.
    const asym = clamp(lock.crossSection.asymmetry ?? 0, -0.45, 0.45);
    const bulge = Math.sin(f.t * Math.PI);

    for (let m = 0; m < sides; m++) {
      const [rx, ry] = ring[m]!;
      const edgeScale = 1 + asym * rx * bulge;
      p.copy(f.position)
        .addScaledVector(uRot, rx * w * edgeScale)
        .addScaledVector(vRot, ry * d - rx * rx * c);

      geoN.copy(uRot).multiplyScalar(rx * Math.max(0.25, d / Math.max(1e-5, w)))
        .addScaledVector(vRot, ry + 0.0001)
        .normalize();

      // Painted anime lock occlusion: soft root shade, underside shade, and gentle continuous side fold
      const rootDark = (1 - smoothstep(f.t, 0.0, 0.34)) * 0.32;
      const underDark = smoothstep(-geoN.y, 0.22, 0.8) * 0.3;
      const foldDark = smoothstep(rx * tilt, 0.35, 0.9) * 0.14 * smoothstep(f.t, 0.18, 0.7);
      const dark = clamp(shadeAmt * (rootDark + underDark + foldDark), 0, 0.65);
      ink.copy(col).lerp(dim.copy(col).multiply(SHADOW_TINT), dark);

      // Break up continuous forehead highlight band using per-lock normal micro-tilt and UV offset
      stylizedMassNormal(field, p, massN);
      const blendAmt = lock.id.startsWith("crop_") ? .74 : lerp(0.58, 0.28, smoothstep(f.t, 0.2, 0.92));
      const finalN = geoN.clone().lerp(massN, blendAmt).normalize();
      if (finalN.dot(geoN) < 0.38) {
        finalN.addScaledVector(geoN, 0.38 - finalN.dot(geoN)).normalize();
      }

      // Directional glint crest following individual lock curvature (matches Iris _hairglint)
      const glint = clamp(
        Math.sin(f.t * Math.PI) * Math.max(0, 1 - Math.abs(rx) * 0.55) * Math.max(0, finalN.y * 0.6 + 0.4) * (0.75 + 0.25 * seed),
        0,
        1,
      );

      // Consistent outward winding matching V1 hairInk/cel shader expectations
      out.vertex(p, finalN, ink, ((seed * 3.17) % 1) + rx * 0.09, f.t, flex, lock.layerDepth, regionIdNum, glint*Math.min(1,mat.highlightIntensity/.35));
    }
  }

  // Quad strips deterministically triangulated (consistent outward winding)
  for (let j = 0; j < rows - 1; j++) {
    for (let m = 0; m < sides; m++) {
      const a = baseIdx + j * sides + m;
      const b = baseIdx + j * sides + ((m + 1) % sides);
      out.index.push(a, a + sides, b, b, a + sides, b + sides);
      out.quadCount++;
    }
  }

  // Closed non-degenerate caps at root and tip
  const endIdx = baseIdx + (rows - 1) * sides;
  for (let m = 1; m < sides - 1; m++) {
    out.index.push(baseIdx, baseIdx + m, baseIdx + m + 1);
    out.index.push(endIdx, endIdx + m + 1, endIdx + m);
  }
}

/** Ensures every generated triangle matches outward winding relative to its vertex normals. */
export function countFlippedArea(g: T.BufferGeometry): { flippedRatio: number; totalArea: number } {
  const pos = g.getAttribute('position');
  const norm = g.getAttribute('normal');
  const idx = g.getIndex();
  if (!pos || !norm || !idx) return { flippedRatio: 0, totalArea: 0 };
  const a = new V(), b = new V(), c = new V(), u = new V(), v = new V(), m = new V();
  let flipped = 0, area = 0;
  for (let i = 0; i < idx.count; i += 3) {
    const x = idx.getX(i), y = idx.getX(i + 1), z = idx.getX(i + 2);
    a.fromBufferAttribute(pos, x);
    b.fromBufferAttribute(pos, y);
    c.fromBufferAttribute(pos, z);
    u.subVectors(b, a).cross(v.subVectors(c, a));
    m.fromBufferAttribute(norm, x).add(v.fromBufferAttribute(norm, y)).add(v.fromBufferAttribute(norm, z));
    const len = u.length();
    area += len;
    if (u.dot(m) < 0) flipped += len;
  }
  return { flippedRatio: area > 0 ? flipped / area : 0, totalArea: area };
}
