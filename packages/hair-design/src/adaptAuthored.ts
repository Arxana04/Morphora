import * as T from 'three';
import {
  isNeutralAuthoredHairEdit,
  type AuthoredHairEdit,
} from '@character-studio/shared-types';
import type { HairField } from './field.js';
import { CANONICAL_HAIR_RECIPE_V1 } from './canonicalRecipe.js';

const V = T.Vector3;
const { clamp, lerp, smoothstep } = T.MathUtils;

interface LockVertexMeta {
  /** Normalized root-to-tip position [0 = pinned root, 1 = free tip]. */
  s: number;
  /** Direction pointing from root toward tip in mesh local frame. */
  axis: T.Vector3;
  /** Local centerline reference point for this vertex's cross-section. */
  center: T.Vector3;
  /** Outward radial direction from skull center. */
  outward: T.Vector3;
  /** Regional blend weights [front, side, back] summing to 1. */
  frontW: number;
  sideW: number;
  backW: number;
}

interface OriginalHairSnapshot {
  positions: Float32Array;
  normals: Float32Array | null;
  skullCenter: T.Vector3;
  skullRadius: number;
  meta: LockVertexMeta[];
  materialColors: Map<T.Material, T.Color>;
}

const snapshots = new WeakMap<T.BufferGeometry, OriginalHairSnapshot>();

function findConnectedComponents(g: T.BufferGeometry): number[][] {
  const pos = g.getAttribute('position');
  if (!pos) return [];
  const n = pos.count;
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]!]!;
      x = parent[x]!;
    }
    return x;
  };
  const idx = g.getIndex();
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const a = find(idx.getX(i));
      parent[find(idx.getX(i + 1))] = a;
      parent[find(idx.getX(i + 2))] = a;
    }
  } else {
    for (let i = 0; i + 2 < n; i += 3) {
      const a = find(i);
      parent[find(i + 1)] = a;
      parent[find(i + 2)] = a;
    }
  }
  const map = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    let list = map.get(r);
    if (!list) {
      list = [];
      map.set(r, list);
    }
    list.push(i);
  }
  return [...map.values()];
}

function captureSnapshot(mesh: T.Mesh, field?: HairField): OriginalHairSnapshot {
  const g = mesh.geometry;
  const existing = snapshots.get(g);
  if (existing) return existing;

  const posAttr = g.getAttribute('position');
  const normAttr = g.getAttribute('normal');
  const positions = new Float32Array(posAttr.array as Float32Array);
  const normals = normAttr ? new Float32Array(normAttr.array as Float32Array) : null;

  const box = new T.Box3().setFromBufferAttribute(posAttr as T.BufferAttribute);
  const skullCenter = field
    ? field.center.clone()
    : box.getCenter(new V()).setX(0);
  const skullRadius = Math.max(0.06, Math.min(0.14, 0.42 * (box.max.y - box.min.y)));

  const meta: LockVertexMeta[] = new Array(posAttr.count);
  const components = findConnectedComponents(g);
  const v = new V();
  const rootPos = new V();
  const tipPos = new V();

  for (const comp of components) {
    // Estimate lock root (closest to skull center) and tip (farthest from root)
    let rootIdx = comp[0]!;
    let bestRootDist = Infinity;
    for (const id of comp) {
      v.fromArray(positions, id * 3);
      const d = v.distanceToSquared(skullCenter);
      if (d < bestRootDist) {
        bestRootDist = d;
        rootIdx = id;
      }
    }
    rootPos.fromArray(positions, rootIdx * 3);

    let tipIdx = rootIdx;
    let bestTipDist = 0;
    for (const id of comp) {
      v.fromArray(positions, id * 3);
      const d = v.distanceToSquared(rootPos);
      if (d > bestTipDist) {
        bestTipDist = d;
        tipIdx = id;
      }
    }
    tipPos.fromArray(positions, tipIdx * 3);

    const axis = new V().subVectors(tipPos, rootPos);
    const len = axis.length();
    if (len < 1e-4) axis.set(0, -1, 0);
    else axis.divideScalar(len);

    // Regional ownership from the lock's root azimuth relative to skull center
    const rel = new V().subVectors(rootPos, skullCenter);
    const azDeg = Math.abs(Math.atan2(rel.x, rel.z) * (180 / Math.PI));
    const frontW = 1 - smoothstep(azDeg, 42, 74);
    const backW = smoothstep(azDeg, 102, 138);
    const sideW = Math.max(0, 1 - frontW - backW);
    const wSum = Math.max(1e-5, frontW + sideW + backW);

    for (const id of comp) {
      v.fromArray(positions, id * 3);
      const proj = new V().subVectors(v, rootPos).dot(axis);
      const s = len > 1e-4 ? clamp(proj / len, 0, 1) : 0;
      const center = rootPos.clone().addScaledVector(axis, clamp(proj, 0, len));
      const outward = new V().subVectors(v, skullCenter);
      if (outward.lengthSq() < 1e-8) outward.set(0, 1, 0);
      else outward.normalize();
      meta[id] = {
        s,
        axis: axis.clone(),
        center,
        outward,
        frontW: frontW / wSum,
        sideW: sideW / wSum,
        backW: backW / wSum,
      };
    }
  }

  // Fill any unvisited vertices safely
  for (let i = 0; i < posAttr.count; i++) {
    if (!meta[i]) {
      v.fromArray(positions, i * 3);
      const outward = new V().subVectors(v, skullCenter).normalize();
      meta[i] = { s: 0, axis: new V(0, -1, 0), center: v.clone(), outward, frontW: 0, sideW: 0, backW: 1 };
    }
  }

  const materialColors = new Map<T.Material, T.Color>();
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const m of mats) {
    if (m && 'color' in m && (m as T.MeshStandardMaterial).color instanceof T.Color) {
      materialColors.set(m, (m as T.MeshStandardMaterial).color.clone());
    }
  }

  const snap: OriginalHairSnapshot = { positions, normals, skullCenter, skullRadius, meta, materialColors };
  snapshots.set(g, snap);
  return snap;
}

/**
 * Restores the exact untouched original geometry, normals and material colors
 * of an authored hairstyle mesh.
 */
export function restoreAuthoredHair(mesh: T.Mesh): boolean {
  const snap = snapshots.get(mesh.geometry);
  if (!snap) return false;
  const pos = mesh.geometry.getAttribute('position') as T.BufferAttribute;
  (pos.array as Float32Array).set(snap.positions);
  pos.needsUpdate = true;
  if (snap.normals) {
    const norm = mesh.geometry.getAttribute('normal') as T.BufferAttribute;
    (norm.array as Float32Array).set(snap.normals);
    norm.needsUpdate = true;
  }
  for (const [mat, color] of snap.materialColors) {
    (mat as T.MeshStandardMaterial).color.copy(color);
  }
  mesh.geometry.computeBoundingBox();
  mesh.geometry.computeBoundingSphere();
  return true;
}

/**
 * Non-destructively applies intuitive customization parameters (length, gravity,
 * stiffness, volume, thickness, taper, flow, tint) on top of any authored hair mesh.
 * At neutral settings, restores exact original vertex positions, normals and material colors.
 */
export function applyAuthoredHairEdit(
  mesh: T.Mesh,
  edit: AuthoredHairEdit | null | undefined,
  field?: HairField,
): void {
  const snap = captureSnapshot(mesh, field);
  if (!edit || isNeutralAuthoredHairEdit(edit)) {
    restoreAuthoredHair(mesh);
    return;
  }

  const g = mesh.geometry;
  const pos = g.getAttribute('position') as T.BufferAttribute;
  const outPos = pos.array as Float32Array;
  const srcPos = snap.positions;
  const p = new V();
  const radial = new V();
  const disp = new V();

  const compliance = lerp(1.35, 0.14, clamp(edit.stiffness, 0, 1));
  const gravAmt = clamp(edit.gravity, 0, 1);

  const flowDir = edit.flow === 'forward'
    ? new V(0, -0.35, 0.92).normalize()
    : edit.flow === 'backward'
      ? new V(0, -0.25, -0.95).normalize()
      : edit.flow === 'sideways'
        ? null // computed per-vertex using side sign
        : null;

  for (let i = 0; i < pos.count; i++) {
    const m = snap.meta[i]!;
    p.fromArray(srcPos, i * 3);

    // Roots stay firmly anchored on the scalp (s = 0 -> zero deformation).
    // Uses canonical Eclipse V2 / Iris power-law flex exponent decoded from binary GLB data.
    const free = smoothstep(m.s, 0.06, 0.85);
    const tipCurve = Math.pow(m.s, CANONICAL_HAIR_RECIPE_V1.attributes.flexExponent);

    // 1. Regional length delta (metres scaled naturally relative to skull size)
    const lenDelta = (
      m.frontW * edit.frontLength +
      m.sideW * edit.sideLength +
      m.backW * edit.backLength
    );
    const extMeters = lenDelta * snap.skullRadius * 1.15;

    // 2. Gravity-aware growth path (longer soft hair bends smoothly downward; stiff hair holds style)
    disp.set(0, 0, 0);
    if (Math.abs(extMeters) > 1e-5) {
      const growFactor = extMeters * m.s;
      const sagWeight = extMeters > 0 ? clamp(extMeters / 0.16, 0, 1) * compliance * (0.35 + 0.95 * gravAmt) * tipCurve : 0;
      disp.addScaledVector(m.axis, growFactor * (1 - 0.35 * sagWeight));
      if (extMeters > 0) {
        disp.y -= extMeters * sagWeight * 0.85;
      }
    }

    // Extra gentle gravity sag from global gravity slider even without length extension
    const globalSag = (gravAmt - 0.45) * 0.045 * compliance * tipCurve;
    disp.y -= globalSag;

    // 3. Flow direction bias on free section
    if (flowDir) {
      disp.addScaledVector(flowDir, 0.032 * free * (0.3 + 0.7 * compliance));
    } else if (edit.flow === 'sideways') {
      const side = Math.sign(p.x - snap.skullCenter.x || 1);
      disp.x += side * 0.03 * free * (0.3 + 0.7 * compliance);
    }

    // 4. Coherent volume expansion along outward radial direction (roots pinned)
    if (Math.abs(edit.volume) > 1e-4) {
      disp.addScaledVector(m.outward, edit.volume * 0.038 * smoothstep(m.s, 0.05, 0.72));
    }

    // 5. Cross-sectional thickness & tip taper relative to each lock's local centerline
    if (Math.abs(edit.thickness - 1) > 1e-4 || Math.abs(edit.taper) > 1e-4) {
      radial.subVectors(p, m.center);
      const thickScale = lerp(1, edit.thickness, smoothstep(m.s, 0.08, 0.55));
      const taperScale = Math.max(0.25, 1 - edit.taper * 0.55 * smoothstep(m.s, 0.4, 1));
      const scale = clamp(thickScale * taperScale, 0.25, 2.2);
      disp.addScaledVector(radial, scale - 1);
    }

    p.add(disp);

    // 6. Lightweight anatomical clearance against evaluated head/torso field when available
    if (field) {
      const isFront = Math.abs(Math.atan2(p.x, p.z)) < 1.15;
      field.resolve(p, isFront ? 0.004 : 0.002, 0.008, isFront);
    }

    outPos[i * 3] = p.x;
    outPos[i * 3 + 1] = p.y;
    outPos[i * 3 + 2] = p.z;
  }

  pos.needsUpdate = true;

  // Blend smoothly recomputed normals with authored normals to preserve stylized look
  if (snap.normals) {
    g.computeVertexNormals();
    const norm = g.getAttribute('normal') as T.BufferAttribute;
    const outNorm = norm.array as Float32Array;
    const srcNorm = snap.normals;
    const blend = clamp(
      Math.max(
        Math.abs(edit.frontLength),
        Math.abs(edit.sideLength),
        Math.abs(edit.backLength),
        Math.abs(edit.volume),
        Math.abs(edit.thickness - 1),
        Math.abs(edit.taper),
        edit.flow === 'down' ? 0 : 0.4,
      ) * 0.65,
      0,
      0.7,
    );
    for (let i = 0; i < pos.count * 3; i += 3) {
      const nx = lerp(srcNorm[i]!, outNorm[i]!, blend);
      const ny = lerp(srcNorm[i + 1]!, outNorm[i + 1]!, blend);
      const nz = lerp(srcNorm[i + 2]!, outNorm[i + 2]!, blend);
      const l = Math.hypot(nx, ny, nz) || 1;
      outNorm[i] = nx / l;
      outNorm[i + 1] = ny / l;
      outNorm[i + 2] = nz / l;
    }
    norm.needsUpdate = true;
  }

  // Optional non-destructive tint color
  for (const [mat, origColor] of snap.materialColors) {
    const std = mat as T.MeshStandardMaterial;
    if (edit.tintColor) {
      std.color.copy(origColor).lerp(new T.Color(edit.tintColor), 0.72);
    } else {
      std.color.copy(origColor);
    }
  }

  g.computeBoundingBox();
  g.computeBoundingSphere();
}
