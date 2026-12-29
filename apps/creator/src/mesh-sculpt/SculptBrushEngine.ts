import * as THREE from 'three';
import type { SculptGeometry } from './SculptGeometry';
import type { SculptMask } from './SculptMask';
import type { SculptSymmetry } from './SculptSymmetry';
import type {
  AxisConstraint,
  BrushFalloffType,
  BrushSettings,
  RestoreReferenceKind,
  SculptLayerData,
  SculptToolId,
  SymmetrySettings,
} from './types';

export function evaluateFalloff(tNormalized: number, type: BrushFalloffType, hardness = 0.25): number {
  const t = Math.max(0, Math.min(1, tNormalized));
  if (t >= 1) return 0;
  // Apply hardness plateau before falloff curve
  const h = Math.max(0, Math.min(0.95, hardness));
  const u = t <= h ? 0 : (t - h) / (1 - h);

  switch (type) {
    case 'constant':
      return 1;
    case 'linear':
      return 1 - u;
    case 'sharp':
      return Math.pow(1 - u, 3);
    case 'spherical':
      return Math.sqrt(Math.max(0, 1 - u * u));
    case 'smooth':
    default:
      return 1 - u * u * (3 - 2 * u);
  }
}

function applyAxisLock(vec: THREE.Vector3, axis: AxisConstraint, normalWorld?: THREE.Vector3): THREE.Vector3 {
  switch (axis) {
    case 'x':
      return vec.set(vec.x, 0, 0);
    case 'y':
      return vec.set(0, vec.y, 0);
    case 'z':
      return vec.set(0, 0, vec.z);
    case 'normal':
      if (normalWorld) {
        const proj = vec.dot(normalWorld);
        return vec.copy(normalWorld).multiplyScalar(proj);
      }
      return vec;
    case 'free':
    default:
      return vec;
  }
}

export interface BrushStrokeState {
  tool: SculptToolId;
  active: boolean;
  startHitWorld: THREE.Vector3;
  startHitNormal: THREE.Vector3;
  lastStampWorld: THREE.Vector3;
  /** Captured at grab start: logicalId -> falloff weight [0..1] */
  grabWeights: Map<number, number>;
  /** Snapshot of active layer deltas before stroke (for Grab & undo) */
  preStrokeDeltas: Float32Array;
  touchedRawVertices: Set<number>;
  lastFlattenCenter: THREE.Vector3;
  lastFlattenNormal: THREE.Vector3;
}

export interface BrushStampInput {
  tool: SculptToolId;
  hitPointWorld: THREE.Vector3;
  hitNormalWorld: THREE.Vector3;
  seedRawVertex: number;
  dragDeltaWorld: THREE.Vector3;
  cameraDirWorld: THREE.Vector3;
  pressure: number;
  brush: BrushSettings;
  symmetry: SymmetrySettings;
  layer: SculptLayerData;
  restoreTargetKind: RestoreReferenceKind;
  restoreTargetBindPositions?: Float32Array;
}

/**
 * Genuine 3D mesh sculpting brush engine operating in character space,
 * converting displacements cleanly into active layer bind-space deltas,
 * respecting surface-connected geodesic locality, masks, symmetry, and
 * adaptive edge-collapse/spike safety clamping.
 */
export class SculptBrushEngine {
  readonly geometry: SculptGeometry;
  readonly symmetry: SculptSymmetry;
  readonly mask: SculptMask;

  constructor(geometry: SculptGeometry, symmetry: SculptSymmetry, mask: SculptMask) {
    this.geometry = geometry;
    this.symmetry = symmetry;
    this.mask = mask;
  }

  beginStroke(
    tool: SculptToolId,
    hitPointWorld: THREE.Vector3,
    hitNormalWorld: THREE.Vector3,
    seedRawVertex: number,
    brush: BrushSettings,
    layer: SculptLayerData,
  ): BrushStrokeState {
    const grabWeights = new Map<number, number>();
    if (tool === 'grab') {
      const worldPositions = this.geometry.computeWorldSpacePositions();
      const charScale = this.geometry.getCharacterScale();
      const radiusWorld = brush.radius * charScale;
      const nearby = this.geometry.collectLogicalVerticesWithinRadius(
        seedRawVertex,
        hitPointWorld,
        radiusWorld,
        worldPositions,
        brush.connectedOnly,
      );
      for (const item of nearby) {
        const w = evaluateFalloff(item.geodesicDist / Math.max(1e-5, radiusWorld), brush.falloff, brush.hardness);
        if (w > 1e-4) grabWeights.set(item.logicalId, w);
      }
    }

    return {
      tool,
      active: true,
      startHitWorld: hitPointWorld.clone(),
      startHitNormal: hitNormalWorld.clone().normalize(),
      lastStampWorld: hitPointWorld.clone(),
      grabWeights,
      preStrokeDeltas: new Float32Array(layer.deltas),
      touchedRawVertices: new Set<number>(),
      lastFlattenCenter: hitPointWorld.clone(),
      lastFlattenNormal: hitNormalWorld.clone().normalize(),
    };
  }

  /**
   * Applies a single brush stamp (or grab update) to `layer.deltas` and returns touched raw vertices.
   */
  applyStamp(stroke: BrushStrokeState, input: BrushStampInput): number[] {
    const { tool, hitPointWorld, hitNormalWorld, seedRawVertex, dragDeltaWorld, cameraDirWorld, pressure, brush, symmetry, layer } = input;
    if (layer.locked || !layer.visible || !layer.enabled) return [];

    const effSym: SymmetrySettings = {
      ...symmetry,
      enabled: symmetry.enabled && layer.symmetryEnabled,
    };

    const charScale = this.geometry.getCharacterScale();
    const radiusWorld = Math.max(0.004, brush.radius * charScale);
    const invScale = 1 / Math.max(0.1, charScale);
    const pressureFactor = brush.pressureSensitivity ? Math.max(0.1, Math.min(1.5, pressure)) : 1.0;
    const precisionMult = brush.precisionMode ? 0.2 : 1.0;
    const sign = brush.inverted ? -1 : 1;
    const strength = brush.strength * pressureFactor * precisionMult;
    const maskWeights = this.mask.getEffectiveMask();
    const worldPositions = this.geometry.computeWorldSpacePositions();

    // Handle Mask Painting separately
    if (tool === 'mask') {
      const nearby = this.geometry.collectLogicalVerticesWithinRadius(
        seedRawVertex,
        hitPointWorld,
        radiusWorld,
        worldPositions,
        brush.connectedOnly,
      );
      const touched: number[] = [];
      for (const item of nearby) {
        const w = evaluateFalloff(item.geodesicDist / radiusWorld, brush.falloff, brush.hardness);
        if (w <= 1e-4) continue;
        const rep = this.geometry.logicalToRaw[item.logicalId]![0]!;
        const cur = this.mask.weights[rep]!;
        const next = Math.max(0, Math.min(1, cur + sign * w * strength * 0.45));
        this.mask.setLogicalMask(item.logicalId, next);
        for (const r of this.geometry.logicalToRaw[item.logicalId]!) touched.push(r);

        if (effSym.enabled) {
          const mLid = this.symmetry.getMirrorLogical(item.logicalId);
          if (mLid >= 0 && mLid !== item.logicalId) {
            const mRep = this.geometry.logicalToRaw[mLid]![0]!;
            const mNext = Math.max(0, Math.min(1, this.mask.weights[mRep]! + sign * w * strength * 0.45));
            this.mask.setLogicalMask(mLid, mNext);
            for (const r of this.geometry.logicalToRaw[mLid]!) touched.push(r);
          }
        }
      }
      for (const r of touched) stroke.touchedRawVertices.add(r);
      return touched;
    }

    // Grab sets absolute offset from preStrokeDeltas using captured grabWeights
    if (tool === 'grab') {
      const totalDragWorld = hitPointWorld.clone().sub(stroke.startHitWorld);
      applyAxisLock(totalDragWorld, brush.axisConstraint, stroke.startHitNormal);
      // Adaptive clamp: prevent absurd single-stroke jump > 0.25m
      if (totalDragWorld.length() > 0.25) totalDragWorld.setLength(0.25);
      const dragBind = totalDragWorld.clone().multiplyScalar(invScale / Math.max(0.05, layer.strength));

      // Reset deltas of grabbed vertices back to preStrokeDeltas before adding new grab displacement
      const logicalDeltas = new Map<number, [number, number, number]>();
      for (const [lid, w] of stroke.grabWeights.entries()) {
        for (const r of this.geometry.logicalToRaw[lid]!) {
          layer.deltas[r * 3] = stroke.preStrokeDeltas[r * 3]!;
          layer.deltas[r * 3 + 1] = stroke.preStrokeDeltas[r * 3 + 1]!;
          layer.deltas[r * 3 + 2] = stroke.preStrokeDeltas[r * 3 + 2]!;
        }
        if (effSym.enabled) {
          const mLid = this.symmetry.getMirrorLogical(lid);
          if (mLid >= 0) {
            for (const mr of this.geometry.logicalToRaw[mLid]!) {
              layer.deltas[mr * 3] = stroke.preStrokeDeltas[mr * 3]!;
              layer.deltas[mr * 3 + 1] = stroke.preStrokeDeltas[mr * 3 + 1]!;
              layer.deltas[mr * 3 + 2] = stroke.preStrokeDeltas[mr * 3 + 2]!;
            }
          }
        }
        const scaleW = w * Math.min(1, strength * 1.2);
        logicalDeltas.set(lid, [dragBind.x * scaleW, dragBind.y * scaleW, dragBind.z * scaleW]);
      }

      const touched = this.symmetry.applySymmetricDeltas(layer.deltas, logicalDeltas, effSym, maskWeights);
      for (const r of touched) stroke.touchedRawVertices.add(r);
      return touched;
    }

    // All other brushes sample vertices within brush radius around hitPointWorld
    const nearby = this.geometry.collectLogicalVerticesWithinRadius(
      seedRawVertex,
      hitPointWorld,
      radiusWorld,
      worldPositions,
      brush.connectedOnly,
    );
    if (nearby.length === 0) return [];

    // Filter front-facing if enabled
    const filtered = brush.frontFacingOnly
      ? nearby.filter((item) => {
          const rep = this.geometry.logicalToRaw[item.logicalId]![0]!;
          const nx = this.geometry.resolvedBindNormals[rep * 3]!;
          const ny = this.geometry.resolvedBindNormals[rep * 3 + 1]!;
          const nz = this.geometry.resolvedBindNormals[rep * 3 + 2]!;
          return nx * -cameraDirWorld.x + ny * -cameraDirWorld.y + nz * -cameraDirWorld.z > -0.18;
        })
      : nearby;
    if (filtered.length === 0) return [];

    // Compute average surface normal inside brush
    const avgNorm = new THREE.Vector3();
    for (const item of filtered) {
      const rep = this.geometry.logicalToRaw[item.logicalId]![0]!;
      avgNorm.x += this.geometry.resolvedBindNormals[rep * 3]!;
      avgNorm.y += this.geometry.resolvedBindNormals[rep * 3 + 1]!;
      avgNorm.z += this.geometry.resolvedBindNormals[rep * 3 + 2]!;
    }
    if (avgNorm.lengthSq() > 1e-8) avgNorm.normalize();
    else avgNorm.copy(hitNormalWorld);

    const logicalDeltas = new Map<number, [number, number, number]>();
    const layerScale = 1 / Math.max(0.05, layer.strength);
    const baseStepBind = radiusWorld * invScale * 0.095 * strength * layerScale;

    if (tool === 'move') {
      const delta = dragDeltaWorld.clone();
      applyAxisLock(delta, brush.axisConstraint, hitNormalWorld);
      if (delta.length() > radiusWorld * 0.45) delta.setLength(radiusWorld * 0.45);
      const dBind = delta.multiplyScalar(invScale * layerScale * Math.min(1, strength * 1.2));
      for (const item of filtered) {
        const w = evaluateFalloff(item.geodesicDist / radiusWorld, brush.falloff, brush.hardness);
        if (w <= 1e-4) continue;
        logicalDeltas.set(item.logicalId, [dBind.x * w, dBind.y * w, dBind.z * w]);
      }
    } else if (tool === 'clayAdd' || tool === 'clayCut' || tool === 'inflate' || tool === 'deflate') {
      const dirSign = (tool === 'deflate' || tool === 'clayCut' ? -1 : 1) * sign;
      const vTmp = new THREE.Vector3();
      for (const item of filtered) {
        const w = evaluateFalloff(item.geodesicDist / radiusWorld, brush.falloff, brush.hardness);
        if (w <= 1e-4) continue;
        const rep = this.geometry.logicalToRaw[item.logicalId]![0]!;
        vTmp.set(
          this.geometry.resolvedBindNormals[rep * 3]!,
          this.geometry.resolvedBindNormals[rep * 3 + 1]!,
          this.geometry.resolvedBindNormals[rep * 3 + 2]!,
        );
        if (vTmp.lengthSq() < 1e-8) vTmp.copy(avgNorm);
        if(tool==='clayAdd'||tool==='clayCut'){
          vTmp.normalize().lerp(avgNorm,0.72).normalize().multiplyScalar(dirSign*w*w*(3-2*w)*baseStepBind);
        } else vTmp.normalize().multiplyScalar(dirSign * w * baseStepBind * 0.65);
        applyAxisLock(vTmp, brush.axisConstraint, hitNormalWorld);
        logicalDeltas.set(item.logicalId, [vTmp.x, vTmp.y, vTmp.z]);
      }
    } else if (tool === 'smooth') {
      // Volume-aware Taubin lambda / mu smoothing (prevents progressive shrinkage!)
      const lambda = Math.min(0.45, 0.35 * strength);
      const mu = -lambda * 1.02; // negative inflate pass preserves volume
      const lidSet = new Set(filtered.map((f) => f.logicalId));
      const tempPos = new Map<number, [number, number, number]>();
      const bp = this.geometry.resolvedBindPositions;

      for (const lid of lidSet) {
        const rep = this.geometry.logicalToRaw[lid]![0]!;
        tempPos.set(lid, [bp[rep * 3]!, bp[rep * 3 + 1]!, bp[rep * 3 + 2]!]);
        for (const nb of this.geometry.logicalNeighbors[lid]!) {
          if (!tempPos.has(nb)) {
            const nr = this.geometry.logicalToRaw[nb]![0]!;
            tempPos.set(nb, [bp[nr * 3]!, bp[nr * 3 + 1]!, bp[nr * 3 + 2]!]);
          }
        }
      }

      const taubinPass = (factor: number) => {
        const nextPass = new Map<number, [number, number, number]>();
        for (const item of filtered) {
          const lid = item.logicalId;
          const nbrs = this.geometry.logicalNeighbors[lid]!;
          if (nbrs.length === 0) continue;
          const cur = tempPos.get(lid)!;
          let ax = 0, ay = 0, az = 0;
          for (const nb of nbrs) {
            const np = tempPos.get(nb)!;
            ax += np[0];
            ay += np[1];
            az += np[2];
          }
          ax /= nbrs.length;
          ay /= nbrs.length;
          az /= nbrs.length;
          const w = evaluateFalloff(item.geodesicDist / radiusWorld, brush.falloff, brush.hardness);
          const f = factor * w;
          nextPass.set(lid, [
            cur[0] + (ax - cur[0]) * f,
            cur[1] + (ay - cur[1]) * f,
            cur[2] + (az - cur[2]) * f,
          ]);
        }
        for (const [lid, val] of nextPass.entries()) tempPos.set(lid, val);
      };

      taubinPass(lambda);
      taubinPass(mu);

      for (const item of filtered) {
        const lid = item.logicalId;
        const rep = this.geometry.logicalToRaw[lid]![0]!;
        const after = tempPos.get(lid);
        if (!after) continue;
        logicalDeltas.set(lid, [
          (after[0] - bp[rep * 3]!) * layerScale,
          (after[1] - bp[rep * 3 + 1]!) * layerScale,
          (after[2] - bp[rep * 3 + 2]!) * layerScale,
        ]);
      }
    } else if (tool === 'relax') {
      // Tangential relaxation: slides vertices toward 1-ring centroid projected onto local tangent plane
      // so topology distributes evenly without losing volume or silhouette!
      const bp = this.geometry.resolvedBindPositions;
      const bn = this.geometry.resolvedBindNormals;
      const factor = Math.min(0.42, 0.32 * strength);
      for (const item of filtered) {
        const lid = item.logicalId;
        const nbrs = this.geometry.logicalNeighbors[lid]!;
        if (nbrs.length < 2) continue;
        const rep = this.geometry.logicalToRaw[lid]![0]!;
        // Protect seam boundary vertices from drifting off UV seam lines
        if (this.geometry.seamVertexMask[rep]) continue;
        const px = bp[rep * 3]!, py = bp[rep * 3 + 1]!, pz = bp[rep * 3 + 2]!;
        const nx = bn[rep * 3]!, ny = bn[rep * 3 + 1]!, nz = bn[rep * 3 + 2]!;
        let ax = 0, ay = 0, az = 0;
        for (const nb of nbrs) {
          const nr = this.geometry.logicalToRaw[nb]![0]!;
          ax += bp[nr * 3]!;
          ay += bp[nr * 3 + 1]!;
          az += bp[nr * 3 + 2]!;
        }
        ax = ax / nbrs.length - px;
        ay = ay / nbrs.length - py;
        az = az / nbrs.length - pz;
        // Remove normal component -> tangential motion only
        const dot = ax * nx + ay * ny + az * nz;
        const tx = ax - dot * nx;
        const ty = ay - dot * ny;
        const tz = az - dot * nz;
        const w = evaluateFalloff(item.geodesicDist / radiusWorld, brush.falloff, brush.hardness);
        logicalDeltas.set(lid, [
          tx * factor * w * layerScale,
          ty * factor * w * layerScale,
          tz * factor * w * layerScale,
        ]);
      }
    } else if (tool === 'flatten') {
      // Fit local plane from weighted neighborhood and project toward plane
      const center = new THREE.Vector3();
      const planeN = new THREE.Vector3();
      let wSum = 0;
      for (const item of filtered) {
        const rep = this.geometry.logicalToRaw[item.logicalId]![0]!;
        const w = evaluateFalloff(item.geodesicDist / radiusWorld, brush.falloff, brush.hardness);
        if (w <= 1e-4) continue;
        center.x += worldPositions[rep * 3]! * w;
        center.y += worldPositions[rep * 3 + 1]! * w;
        center.z += worldPositions[rep * 3 + 2]! * w;
        planeN.x += this.geometry.resolvedBindNormals[rep * 3]! * w;
        planeN.y += this.geometry.resolvedBindNormals[rep * 3 + 1]! * w;
        planeN.z += this.geometry.resolvedBindNormals[rep * 3 + 2]! * w;
        wSum += w;
      }
      if (wSum > 1e-6) {
        center.divideScalar(wSum);
        planeN.normalize();
      } else {
        center.copy(hitPointWorld);
        planeN.copy(avgNorm);
      }

      const factor = Math.min(0.6, 0.35 * strength) * layerScale;
      const pTmp = new THREE.Vector3();
      for (const item of filtered) {
        const rep = this.geometry.logicalToRaw[item.logicalId]![0]!;
        const w = evaluateFalloff(item.geodesicDist / radiusWorld, brush.falloff, brush.hardness);
        if (w <= 1e-4) continue;
        pTmp.set(worldPositions[rep * 3]!, worldPositions[rep * 3 + 1]!, worldPositions[rep * 3 + 2]!);
        const signedDist = pTmp.sub(center).dot(planeN);
        const dWorld = planeN.clone().multiplyScalar(-signedDist * w * factor);
        applyAxisLock(dWorld, brush.axisConstraint, hitNormalWorld);
        dWorld.multiplyScalar(invScale);
        logicalDeltas.set(item.logicalId, [dWorld.x, dWorld.y, dWorld.z]);
      }
    } else if (tool === 'pinch' || tool === 'crease') {
      const pTmp = new THREE.Vector3();
      const dVec = new THREE.Vector3();
      const minEdgeWorld = 0.0018; // prevent collapsed triangles
      for (const item of filtered) {
        if (item.euclideanDist < minEdgeWorld) continue;
        const rep = this.geometry.logicalToRaw[item.logicalId]![0]!;
        const w = evaluateFalloff(item.geodesicDist / radiusWorld, brush.falloff, brush.hardness);
        if (w <= 1e-4) continue;
        pTmp.set(worldPositions[rep * 3]!, worldPositions[rep * 3 + 1]!, worldPositions[rep * 3 + 2]!);
        // Pull toward center
        dVec.subVectors(hitPointWorld, pTmp).multiplyScalar(0.18 * strength * w * sign);
        if (tool === 'crease') {
          // Also indent along surface normal
          dVec.addScaledVector(avgNorm, -baseStepBind * charScale * 0.55 * w * sign);
        }
        applyAxisLock(dVec, brush.axisConstraint, hitNormalWorld);
        dVec.multiplyScalar(invScale * layerScale);
        logicalDeltas.set(item.logicalId, [dVec.x, dVec.y, dVec.z]);
      }
    } else if (tool === 'restore') {
      const refBind = input.restoreTargetBindPositions ?? this.geometry.originalBindPositions;
      const bp = this.geometry.resolvedBindPositions;
      const factor = Math.min(0.85, 0.45 * strength) * layerScale;
      for (const item of filtered) {
        const rep = this.geometry.logicalToRaw[item.logicalId]![0]!;
        const w = evaluateFalloff(item.geodesicDist / radiusWorld, brush.falloff, brush.hardness);
        if (w <= 1e-4) continue;
        logicalDeltas.set(item.logicalId, [
          (refBind[rep * 3]! - bp[rep * 3]!) * w * factor,
          (refBind[rep * 3 + 1]! - bp[rep * 3 + 1]!) * w * factor,
          (refBind[rep * 3 + 2]! - bp[rep * 3 + 2]!) * w * factor,
        ]);
      }
    }

    // Safety clamp: prevent individual vertex step from creating spikes > 0.35 * radius
    const maxStepBind = Math.max(0.002, radiusWorld * invScale * 0.35);
    for (const [lid, d] of logicalDeltas.entries()) {
      const len = Math.hypot(d[0], d[1], d[2]);
      if (!Number.isFinite(len)) {
        logicalDeltas.delete(lid);
        continue;
      }
      if (len > maxStepBind) {
        const s = maxStepBind / len;
        d[0] *= s;
        d[1] *= s;
        d[2] *= s;
      }
    }

    const touched = this.symmetry.applySymmetricDeltas(layer.deltas, logicalDeltas, effSym, maskWeights);
    for (const r of touched) stroke.touchedRawVertices.add(r);
    return touched;
  }

  /**
   * Applies proportional editing move to currently selected vertices plus geodesic neighborhood.
   */
  applyProportionalEdit(params: {
    selectedRawVertices: number[];
    deltaCharacterSpace: [number, number, number];
    radiusMeters: number;
    falloff: BrushFalloffType;
    hardness: number;
    connectedOnly: boolean;
    symmetry: SymmetrySettings;
    layer: SculptLayerData;
  }): number[] {
    const {
      selectedRawVertices,
      deltaCharacterSpace,
      radiusMeters,
      falloff,
      hardness,
      connectedOnly,
      symmetry,
      layer,
    } = params;
    if (selectedRawVertices.length === 0 || layer.locked) return [];

    const effSym: SymmetrySettings = {
      ...symmetry,
      enabled: symmetry.enabled && layer.symmetryEnabled,
    };
    const charScale = this.geometry.getCharacterScale();
    const invScale = 1 / Math.max(0.1, charScale);
    const layerScale = 1 / Math.max(0.05, layer.strength);
    const maskWeights = this.mask.getEffectiveMask();
    const charPos = this.geometry.computeCharacterSpacePositions();

    const selectedLids = new Set<number>();
    for (const r of selectedRawVertices) {
      const lid = this.geometry.logicalVertexId[r];
      if (lid !== undefined) selectedLids.add(lid);
    }

    // Multi-source BFS from all selected logical vertices in character space
    const bestDist = new Map<number, number>();
    const queue: Array<{ lid: number; dist: number }> = [];
    for (const lid of selectedLids) {
      bestDist.set(lid, 0);
      queue.push({ lid, dist: 0 });
    }

    if (connectedOnly && radiusMeters > 1e-4) {
      let head = 0;
      while (head < queue.length) {
        const cur = queue[head++]!;
        const cr = this.geometry.logicalToRaw[cur.lid]![0]!;
        const cx = charPos[cr * 3]!, cy = charPos[cr * 3 + 1]!, cz = charPos[cr * 3 + 2]!;
        for (const nb of this.geometry.logicalNeighbors[cur.lid]!) {
          const nr = this.geometry.logicalToRaw[nb]![0]!;
          const edgeLen = Math.hypot(charPos[nr * 3]! - cx, charPos[nr * 3 + 1]! - cy, charPos[nr * 3 + 2]! - cz);
          const nextD = cur.dist + edgeLen;
          if (nextD > radiusMeters) continue;
          const prev = bestDist.get(nb);
          if (prev === undefined || nextD < prev) {
            bestDist.set(nb, nextD);
            queue.push({ lid: nb, dist: nextD });
          }
        }
      }
    } else if (!connectedOnly && radiusMeters > 1e-4) {
      const rSq = radiusMeters * radiusMeters;
      for (let lid = 0; lid < this.geometry.logicalCount; lid++) {
        if (selectedLids.has(lid)) continue;
        const rep = this.geometry.logicalToRaw[lid]![0]!;
        const px = charPos[rep * 3]!, py = charPos[rep * 3 + 1]!, pz = charPos[rep * 3 + 2]!;
        let minSq = rSq;
        for (const sLid of selectedLids) {
          const sr = this.geometry.logicalToRaw[sLid]![0]!;
          const dSq = (px - charPos[sr * 3]!) ** 2 + (py - charPos[sr * 3 + 1]!) ** 2 + (pz - charPos[sr * 3 + 2]!) ** 2;
          if (dSq < minSq) minSq = dSq;
        }
        if (minSq < rSq) bestDist.set(lid, Math.sqrt(minSq));
      }
    }

    const dxBind = deltaCharacterSpace[0] * invScale * layerScale;
    const dyBind = deltaCharacterSpace[1] * invScale * layerScale;
    const dzBind = deltaCharacterSpace[2] * invScale * layerScale;

    const logicalDeltas = new Map<number, [number, number, number]>();
    for (const [lid, dist] of bestDist.entries()) {
      const w = dist === 0 ? 1 : evaluateFalloff(dist / Math.max(1e-5, radiusMeters), falloff, hardness);
      if (w <= 1e-4) continue;
      logicalDeltas.set(lid, [dxBind * w, dyBind * w, dzBind * w]);
    }

    return this.symmetry.applySymmetricDeltas(layer.deltas, logicalDeltas, effSym, maskWeights);
  }
}
