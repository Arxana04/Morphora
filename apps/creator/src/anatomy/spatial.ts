// Zero-dependency AABB Bounding Volume Hierarchy and geometric query utilities
// built specifically for Morphora's Developer Anatomy View.

export interface TriangleBVHNode {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  left: number; // child node index or -1 for leaf
  right: number;
  start: number; // start offset in triOrder
  count: number; // triangle count in leaf
}

export interface ClosestPointResult {
  distance: number;
  distSq: number;
  triangleIndex: number;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  baryU: number;
  baryV: number;
  baryW: number;
}

/**
 * Computes exact closest point on triangle (a, b, c) to query point p.
 * Writes coordinates into `out` array `[x, y, z, u, v, w]` and returns squared distance.
 */
export function closestPointOnTriangle(
  px: number, py: number, pz: number,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
  out: Float64Array,
): number {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;

  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) {
    out[0] = ax; out[1] = ay; out[2] = az; out[3] = 1; out[4] = 0; out[5] = 0;
    return apx * apx + apy * apy + apz * apz;
  }

  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) {
    out[0] = bx; out[1] = by; out[2] = bz; out[3] = 0; out[4] = 1; out[5] = 0;
    return bpx * bpx + bpy * bpy + bpz * bpz;
  }

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    const qx = ax + v * abx, qy = ay + v * aby, qz = az + v * abz;
    out[0] = qx; out[1] = qy; out[2] = qz; out[3] = 1 - v; out[4] = v; out[5] = 0;
    const dx = px - qx, dy = py - qy, dz = pz - qz;
    return dx * dx + dy * dy + dz * dz;
  }

  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) {
    out[0] = cx; out[1] = cy; out[2] = cz; out[3] = 0; out[4] = 0; out[5] = 1;
    return cpx * cpx + cpy * cpy + cpz * cpz;
  }

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    const qx = ax + w * acx, qy = ay + w * acy, qz = az + w * acz;
    out[0] = qx; out[1] = qy; out[2] = qz; out[3] = 1 - w; out[4] = 0; out[5] = w;
    const dx = px - qx, dy = py - qy, dz = pz - qz;
    return dx * dx + dy * dy + dz * dz;
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    const qx = bx + w * (cx - bx), qy = by + w * (cy - by), qz = bz + w * (cz - bz);
    out[0] = qx; out[1] = qy; out[2] = qz; out[3] = 0; out[4] = 1 - w; out[5] = w;
    const dx = px - qx, dy = py - qy, dz = pz - qz;
    return dx * dx + dy * dy + dz * dz;
  }

  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  const qx = ax + abx * v + acx * w;
  const qy = ay + aby * v + acy * w;
  const qz = az + abz * v + acz * w;
  out[0] = qx; out[1] = qy; out[2] = qz; out[3] = 1 - v - w; out[4] = v; out[5] = w;
  const dx = px - qx, dy = py - qy, dz = pz - qz;
  return dx * dx + dy * dy + dz * dz;
}

function distSqToAabb(px: number, py: number, pz: number, node: TriangleBVHNode): number {
  let dx = 0;
  if (px < node.minX) dx = node.minX - px;
  else if (px > node.maxX) dx = px - node.maxX;
  let dy = 0;
  if (py < node.minY) dy = node.minY - py;
  else if (py > node.maxY) dy = py - node.maxY;
  let dz = 0;
  if (pz < node.minZ) dz = node.minZ - pz;
  else if (pz > node.maxZ) dz = pz - node.maxZ;
  return dx * dx + dy * dy + dz * dz;
}

function rayHitsAabb(
  ox: number, oy: number, oz: number,
  invDx: number, invDy: number, invDz: number,
  node: TriangleBVHNode,
): boolean {
  const tx1 = (node.minX - ox) * invDx;
  const tx2 = (node.maxX - ox) * invDx;
  let tmin = Math.min(tx1, tx2);
  let tmax = Math.max(tx1, tx2);

  const ty1 = (node.minY - oy) * invDy;
  const ty2 = (node.maxY - oy) * invDy;
  tmin = Math.max(tmin, Math.min(ty1, ty2));
  tmax = Math.min(tmax, Math.max(ty1, ty2));

  const tz1 = (node.minZ - oz) * invDz;
  const tz2 = (node.maxZ - oz) * invDz;
  tmin = Math.max(tmin, Math.min(tz1, tz2));
  tmax = Math.min(tmax, Math.max(tz1, tz2));

  return tmax >= Math.max(0, tmin);
}

function rayTriangleHitT(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
): number {
  const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
  const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
  const hx = dy * e2z - dz * e2y;
  const hy = dz * e2x - dx * e2z;
  const hz = dx * e2y - dy * e2x;
  const a = e1x * hx + e1y * hy + e1z * hz;
  if (a > -1e-9 && a < 1e-9) return -1;
  const f = 1 / a;
  const sx = ox - ax, sy = oy - ay, sz = oz - az;
  const u = f * (sx * hx + sy * hy + sz * hz);
  if (u < -1e-6 || u > 1 + 1e-6) return -1;
  const qx = sy * e1z - sz * e1y;
  const qy = sz * e1x - sx * e1z;
  const qz = sx * e1y - sy * e1x;
  const v = f * (dx * qx + dy * qy + dz * qz);
  if (v < -1e-6 || u + v > 1 + 1e-6) return -1;
  const t = f * (e2x * qx + e2y * qy + e2z * qz);
  return t > 1e-7 ? t : -1;
}

function aabbOverlaps(a: TriangleBVHNode, b: TriangleBVHNode): boolean {
  return (
    a.minX <= b.maxX && a.maxX >= b.minX &&
    a.minY <= b.maxY && a.maxY >= b.minY &&
    a.minZ <= b.maxZ && a.maxZ >= b.minZ
  );
}

export class TriangleBVH {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  readonly triNormals: Float32Array;
  readonly triOrder: Int32Array;
  readonly nodes: TriangleBVHNode[] = [];
  private readonly centroids: Float32Array;
  private readonly tmpClosest = new Float64Array(6);

  constructor(positions: Float32Array, indices: Uint32Array, maxLeafSize = 8) {
    this.positions = positions;
    this.indices = indices;
    const triCount = Math.floor(indices.length / 3);
    this.triOrder = new Int32Array(triCount);
    this.triNormals = new Float32Array(triCount * 3);
    this.centroids = new Float32Array(triCount * 3);

    for (let t = 0; t < triCount; t++) {
      this.triOrder[t] = t;
      const i0 = indices[t * 3]! * 3;
      const i1 = indices[t * 3 + 1]! * 3;
      const i2 = indices[t * 3 + 2]! * 3;
      const ax = positions[i0]!, ay = positions[i0 + 1]!, az = positions[i0 + 2]!;
      const bx = positions[i1]!, by = positions[i1 + 1]!, bz = positions[i1 + 2]!;
      const cx = positions[i2]!, cy = positions[i2 + 1]!, cz = positions[i2 + 2]!;
      this.centroids[t * 3] = (ax + bx + cx) / 3;
      this.centroids[t * 3 + 1] = (ay + by + cy) / 3;
      this.centroids[t * 3 + 2] = (az + bz + cz) / 3;

      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      const len = Math.hypot(nx, ny, nz) || 1;
      this.triNormals[t * 3] = nx / len;
      this.triNormals[t * 3 + 1] = ny / len;
      this.triNormals[t * 3 + 2] = nz / len;
    }

    if (triCount > 0) {
      this.buildNode(0, triCount, maxLeafSize, 0);
    }
  }

  private buildNode(start: number, count: number, maxLeafSize: number, depth: number): number {
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let cMinX = Infinity, cMinY = Infinity, cMinZ = Infinity;
    let cMaxX = -Infinity, cMaxY = -Infinity, cMaxZ = -Infinity;

    const pos = this.positions;
    const idx = this.indices;

    for (let k = start; k < start + count; k++) {
      const t = this.triOrder[k]!;
      const cx = this.centroids[t * 3]!;
      const cy = this.centroids[t * 3 + 1]!;
      const cz = this.centroids[t * 3 + 2]!;
      if (cx < cMinX) cMinX = cx; if (cx > cMaxX) cMaxX = cx;
      if (cy < cMinY) cMinY = cy; if (cy > cMaxY) cMaxY = cy;
      if (cz < cMinZ) cMinZ = cz; if (cz > cMaxZ) cMaxZ = cz;

      for (let v = 0; v < 3; v++) {
        const p = idx[t * 3 + v]! * 3;
        const x = pos[p]!, y = pos[p + 1]!, z = pos[p + 2]!;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
    }

    const nodeIdx = this.nodes.length;
    const node: TriangleBVHNode = {
      minX, minY, minZ, maxX, maxY, maxZ,
      left: -1, right: -1, start, count,
    };
    this.nodes.push(node);

    if (count <= maxLeafSize || depth >= 28) return nodeIdx;

    const extX = cMaxX - cMinX;
    const extY = cMaxY - cMinY;
    const extZ = cMaxZ - cMinZ;
    let axis = 0;
    if (extY > extX && extY >= extZ) axis = 1;
    else if (extZ > extX && extZ > extY) axis = 2;

    const axisExt = axis === 0 ? extX : axis === 1 ? extY : extZ;
    if (axisExt < 1e-8) return nodeIdx;

    const mid =
      axis === 0 ? (cMinX + cMaxX) * 0.5 : axis === 1 ? (cMinY + cMaxY) * 0.5 : (cMinZ + cMaxZ) * 0.5;

    let i = start;
    let j = start + count - 1;
    while (i <= j) {
      const ti = this.triOrder[i]!;
      const val = this.centroids[ti * 3 + axis]!;
      if (val < mid) {
        i++;
      } else {
        const tj = this.triOrder[j]!;
        this.triOrder[i] = tj;
        this.triOrder[j] = ti;
        j--;
      }
    }

    let leftCount = i - start;
    if (leftCount === 0 || leftCount === count) {
      leftCount = count >> 1;
    }

    node.left = this.buildNode(start, leftCount, maxLeafSize, depth + 1);
    node.right = this.buildNode(start + leftCount, count - leftCount, maxLeafSize, depth + 1);
    return nodeIdx;
  }

  closestPoint(px: number, py: number, pz: number, maxDistSq = Infinity): ClosestPointResult | null {
    if (this.nodes.length === 0) return null;
    let bestSq = maxDistSq;
    let bestTri = -1;
    let bx = 0, by = 0, bz = 0, bu = 0, bv = 0, bw = 0;

    const stack = [0];
    const pos = this.positions;
    const idx = this.indices;
    const tmp = this.tmpClosest;

    while (stack.length > 0) {
      const ni = stack.pop()!;
      const node = this.nodes[ni]!;
      if (distSqToAabb(px, py, pz, node) > bestSq) continue;

      if (node.left === -1) {
        const end = node.start + node.count;
        for (let k = node.start; k < end; k++) {
          const t = this.triOrder[k]!;
          const i0 = idx[t * 3]! * 3;
          const i1 = idx[t * 3 + 1]! * 3;
          const i2 = idx[t * 3 + 2]! * 3;
          const dSq = closestPointOnTriangle(
            px, py, pz,
            pos[i0]!, pos[i0 + 1]!, pos[i0 + 2]!,
            pos[i1]!, pos[i1 + 1]!, pos[i1 + 2]!,
            pos[i2]!, pos[i2 + 1]!, pos[i2 + 2]!,
            tmp,
          );
          if (dSq < bestSq) {
            bestSq = dSq;
            bestTri = t;
            bx = tmp[0]!; by = tmp[1]!; bz = tmp[2]!;
            bu = tmp[3]!; bv = tmp[4]!; bw = tmp[5]!;
          }
        }
      } else {
        const lNode = this.nodes[node.left]!;
        const rNode = this.nodes[node.right]!;
        const dl = distSqToAabb(px, py, pz, lNode);
        const dr = distSqToAabb(px, py, pz, rNode);
        if (dl < dr) {
          if (dr <= bestSq) stack.push(node.right);
          if (dl <= bestSq) stack.push(node.left);
        } else {
          if (dl <= bestSq) stack.push(node.left);
          if (dr <= bestSq) stack.push(node.right);
        }
      }
    }

    if (bestTri === -1) return null;
    return {
      distance: Math.sqrt(bestSq),
      distSq: bestSq,
      triangleIndex: bestTri,
      x: bx, y: by, z: bz,
      nx: this.triNormals[bestTri * 3]!,
      ny: this.triNormals[bestTri * 3 + 1]!,
      nz: this.triNormals[bestTri * 3 + 2]!,
      baryU: bu, baryV: bv, baryW: bw,
    };
  }

  /**
   * Counts intersections along a ray (used for inside/outside parity voting).
   */
  countRayHits(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): number {
    if (this.nodes.length === 0) return 0;
    const invDx = Math.abs(dx) > 1e-12 ? 1 / dx : 1e12;
    const invDy = Math.abs(dy) > 1e-12 ? 1 / dy : 1e12;
    const invDz = Math.abs(dz) > 1e-12 ? 1 / dz : 1e12;
    const stack = [0];
    const pos = this.positions;
    const idx = this.indices;
    let hits = 0;

    while (stack.length > 0) {
      const ni = stack.pop()!;
      const node = this.nodes[ni]!;
      if (!rayHitsAabb(ox, oy, oz, invDx, invDy, invDz, node)) continue;
      if (node.left === -1) {
        const end = node.start + node.count;
        for (let k = node.start; k < end; k++) {
          const t = this.triOrder[k]!;
          const i0 = idx[t * 3]! * 3;
          const i1 = idx[t * 3 + 1]! * 3;
          const i2 = idx[t * 3 + 2]! * 3;
          const hit = rayTriangleHitT(
            ox, oy, oz, dx, dy, dz,
            pos[i0]!, pos[i0 + 1]!, pos[i0 + 2]!,
            pos[i1]!, pos[i1 + 1]!, pos[i1 + 2]!,
            pos[i2]!, pos[i2 + 1]!, pos[i2 + 2]!,
          );
          if (hit > 0) hits++;
        }
      } else {
        stack.push(node.left, node.right);
      }
    }
    return hits;
  }

  /**
   * Returns triangle pairs overlapping between this BVH and `other`.
   * If `other === this`, skips identical and vertex-sharing triangles.
   */
  intersectBVH(
    other: TriangleBVH,
    maxPairs = 200,
    ignoreSharedVertices = false,
  ): Array<[number, number]> {
    if (this.nodes.length === 0 || other.nodes.length === 0) return [];
    const results: Array<[number, number]> = [];
    const stack: Array<[number, number]> = [[0, 0]];
    const self = other === this;

    while (stack.length > 0 && results.length < maxPairs) {
      const [ai, bi] = stack.pop()!;
      const a = this.nodes[ai]!;
      const b = other.nodes[bi]!;
      if (!aabbOverlaps(a, b)) continue;

      const aLeaf = a.left === -1;
      const bLeaf = b.left === -1;
      if (aLeaf && bLeaf) {
        for (let ka = a.start; ka < a.start + a.count && results.length < maxPairs; ka++) {
          const ta = this.triOrder[ka]!;
          for (let kb = b.start; kb < b.start + b.count && results.length < maxPairs; kb++) {
            const tb = other.triOrder[kb]!;
            if (self && ta >= tb) continue;
            if (ignoreSharedVertices && self && trianglesShareVertex(this.indices, ta, other.indices, tb)) {
              continue;
            }
            if (
              trianglesIntersect(
                this.positions, this.indices, ta,
                other.positions, other.indices, tb,
              )
            ) {
              results.push([ta, tb]);
            }
          }
        }
      } else if (aLeaf) {
        stack.push([ai, b.left], [ai, b.right]);
      } else if (bLeaf) {
        stack.push([a.left, bi], [a.right, bi]);
      } else if (self && ai === bi) {
        stack.push([a.left, a.left], [a.left, a.right], [a.right, a.right]);
      } else {
        stack.push([a.left, bi], [a.right, bi]);
      }
    }
    return results;
  }
}

function trianglesShareVertex(
  idxA: Uint32Array, ta: number,
  idxB: Uint32Array, tb: number,
): boolean {
  const a0 = idxA[ta * 3]!, a1 = idxA[ta * 3 + 1]!, a2 = idxA[ta * 3 + 2]!;
  const b0 = idxB[tb * 3]!, b1 = idxB[tb * 3 + 1]!, b2 = idxB[tb * 3 + 2]!;
  return (
    a0 === b0 || a0 === b1 || a0 === b2 ||
    a1 === b0 || a1 === b1 || a1 === b2 ||
    a2 === b0 || a2 === b1 || a2 === b2
  );
}

/**
 * Separating Axis / edge-plane triangle-triangle intersection test.
 * Fast, conservative-free exact test with small epsilon to avoid touching artifacts.
 */
export function trianglesIntersect(
  posA: Float32Array, idxA: Uint32Array, ta: number,
  posB: Float32Array, idxB: Uint32Array, tb: number,
): boolean {
  const a0 = idxA[ta * 3]! * 3, a1 = idxA[ta * 3 + 1]! * 3, a2 = idxA[ta * 3 + 2]! * 3;
  const b0 = idxB[tb * 3]! * 3, b1 = idxB[tb * 3 + 1]! * 3, b2 = idxB[tb * 3 + 2]! * 3;

  const ax0 = posA[a0]!, ay0 = posA[a0 + 1]!, az0 = posA[a0 + 2]!;
  const ax1 = posA[a1]!, ay1 = posA[a1 + 1]!, az1 = posA[a1 + 2]!;
  const ax2 = posA[a2]!, ay2 = posA[a2 + 1]!, az2 = posA[a2 + 2]!;

  const bx0 = posB[b0]!, by0 = posB[b0 + 1]!, bz0 = posB[b0 + 2]!;
  const bx1 = posB[b1]!, by1 = posB[b1 + 1]!, bz1 = posB[b1 + 2]!;
  const bx2 = posB[b2]!, by2 = posB[b2 + 1]!, bz2 = posB[b2 + 2]!;

  // AABB quick reject
  if (
    Math.max(ax0, ax1, ax2) < Math.min(bx0, bx1, bx2) - 1e-6 ||
    Math.min(ax0, ax1, ax2) > Math.max(bx0, bx1, bx2) + 1e-6 ||
    Math.max(ay0, ay1, ay2) < Math.min(by0, by1, by2) - 1e-6 ||
    Math.min(ay0, ay1, ay2) > Math.max(by0, by1, by2) + 1e-6 ||
    Math.max(az0, az1, az2) < Math.min(bz0, bz1, bz2) - 1e-6 ||
    Math.min(az0, az1, az2) > Math.max(bz0, bz1, bz2) + 1e-6
  ) {
    return false;
  }

  // Plane of A vs B vertices
  const e1x = ax1 - ax0, e1y = ay1 - ay0, e1z = az1 - az0;
  const e2x = ax2 - ax0, e2y = ay2 - ay0, e2z = az2 - az0;
  const nAx = e1y * e2z - e1z * e2y;
  const nAy = e1z * e2x - e1x * e2z;
  const nAz = e1x * e2y - e1y * e2x;
  const nALen = Math.hypot(nAx, nAy, nAz);
  if (nALen < 1e-10) return false;
  const epsA = 1e-5 * nALen;

  const db0 = nAx * (bx0 - ax0) + nAy * (by0 - ay0) + nAz * (bz0 - az0);
  const db1 = nAx * (bx1 - ax0) + nAy * (by1 - ay0) + nAz * (bz1 - az0);
  const db2 = nAx * (bx2 - ax0) + nAy * (by2 - ay0) + nAz * (bz2 - az0);
  if ((db0 > epsA && db1 > epsA && db2 > epsA) || (db0 < -epsA && db1 < -epsA && db2 < -epsA)) {
    return false;
  }

  // Plane of B vs A vertices
  const f1x = bx1 - bx0, f1y = by1 - by0, f1z = bz1 - bz0;
  const f2x = bx2 - bx0, f2y = by2 - by0, f2z = bz2 - bz0;
  const nBx = f1y * f2z - f1z * f2y;
  const nBy = f1z * f2x - f1x * f2z;
  const nBz = f1x * f2y - f1y * f2x;
  const nBLen = Math.hypot(nBx, nBy, nBz);
  if (nBLen < 1e-10) return false;
  const epsB = 1e-5 * nBLen;

  const da0 = nBx * (ax0 - bx0) + nBy * (ay0 - by0) + nBz * (az0 - bz0);
  const da1 = nBx * (ax1 - bx0) + nBy * (ay1 - by0) + nBz * (az1 - bz0);
  const da2 = nBx * (ax2 - bx0) + nBy * (ay2 - by0) + nBz * (az2 - bz0);
  if ((da0 > epsB && da1 > epsB && da2 > epsB) || (da0 < -epsB && da1 < -epsB && da2 < -epsB)) {
    return false;
  }

  // Edge-vs-triangle segment tests (clean & handles co-planar-free properly)
  if (
    segmentHitsTri(bx0, by0, bz0, bx1, by1, bz1, db0, db1, ax0, ay0, az0, e1x, e1y, e1z, e2x, e2y, e2z) ||
    segmentHitsTri(bx1, by1, bz1, bx2, by2, bz2, db1, db2, ax0, ay0, az0, e1x, e1y, e1z, e2x, e2y, e2z) ||
    segmentHitsTri(bx2, by2, bz2, bx0, by0, bz0, db2, db0, ax0, ay0, az0, e1x, e1y, e1z, e2x, e2y, e2z) ||
    segmentHitsTri(ax0, ay0, az0, ax1, ay1, az1, da0, da1, bx0, by0, bz0, f1x, f1y, f1z, f2x, f2y, f2z) ||
    segmentHitsTri(ax1, ay1, az1, ax2, ay2, az2, da1, da2, bx0, by0, bz0, f1x, f1y, f1z, f2x, f2y, f2z) ||
    segmentHitsTri(ax2, ay2, az2, ax0, ay0, az0, da2, da0, bx0, by0, bz0, f1x, f1y, f1z, f2x, f2y, f2z)
  ) {
    return true;
  }
  return false;
}

function segmentHitsTri(
  p0x: number, p0y: number, p0z: number,
  p1x: number, p1y: number, p1z: number,
  d0: number, d1: number,
  ax: number, ay: number, az: number,
  e1x: number, e1y: number, e1z: number,
  e2x: number, e2y: number, e2z: number,
): boolean {
  if ((d0 > 0 && d1 > 0) || (d0 < 0 && d1 < 0)) return false;
  const denom = d0 - d1;
  if (Math.abs(denom) < 1e-12) return false;
  const t = d0 / denom;
  if (t <= 1e-4 || t >= 1 - 1e-4) return false;
  const px = p0x + (p1x - p0x) * t - ax;
  const py = p0y + (p1y - p0y) * t - ay;
  const pz = p0z + (p1z - p0z) * t - az;

  // Barycentric coordinates via dot products
  const d00 = e1x * e1x + e1y * e1y + e1z * e1z;
  const d01 = e1x * e2x + e1y * e2y + e1z * e2z;
  const d11 = e2x * e2x + e2y * e2y + e2z * e2z;
  const d20 = px * e1x + py * e1y + pz * e1z;
  const d21 = px * e2x + py * e2y + pz * e2z;
  const inv = d00 * d11 - d01 * d01;
  if (Math.abs(inv) < 1e-14) return false;
  const v = (d11 * d20 - d01 * d21) / inv;
  const w = (d00 * d21 - d01 * d20) / inv;
  return v > 1e-4 && w > 1e-4 && v + w < 1 - 1e-4;
}

/**
 * Spatial position key for coincident vertex checks.
 */
export function quantizeKey(x: number, y: number, z: number, cellSize: number): string {
  return `${Math.round(x / cellSize)},${Math.round(y / cellSize)},${Math.round(z / cellSize)}`;
}

/**
 * Estimates whether a triangle mesh is closed (watertight) by counting boundary edges.
 */
export function countBoundaryEdges(positions: Float32Array, indices: Uint32Array, weldTolerance = 1e-5): {
  boundaryEdges: number;
  nonManifoldEdges: number;
  manifoldEdges: number;
} {
  const vertCount = Math.floor(positions.length / 3);
  const weldMap = new Map<string, number>();
  const remap = new Int32Array(vertCount);
  for (let i = 0; i < vertCount; i++) {
    const key = quantizeKey(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!, weldTolerance);
    let id = weldMap.get(key);
    if (id === undefined) {
      id = i;
      weldMap.set(key, id);
    }
    remap[i] = id;
  }

  const edgeCounts = new Map<string, number>();
  const triCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triCount; t++) {
    const a = remap[indices[t * 3]!]!;
    const b = remap[indices[t * 3 + 1]!]!;
    const c = remap[indices[t * 3 + 2]!]!;
    if (a === b || b === c || c === a) continue;
    const pairs: Array<[number, number]> = [[a, b], [b, c], [c, a]];
    for (const [u, v] of pairs) {
      const k = u < v ? `${u}:${v}` : `${v}:${u}`;
      edgeCounts.set(k, (edgeCounts.get(k) ?? 0) + 1);
    }
  }

  let boundaryEdges = 0;
  let nonManifoldEdges = 0;
  let manifoldEdges = 0;
  for (const c of edgeCounts.values()) {
    if (c === 1) boundaryEdges++;
    else if (c === 2) manifoldEdges++;
    else nonManifoldEdges++;
  }
  return { boundaryEdges, nonManifoldEdges, manifoldEdges };
}
