import * as T from 'three';

/** Triangles in the head joint's bind frame (metres). `head` marks skull triangles. */
export interface HairSurface {
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
  head: ArrayLike<number | boolean>;
}

const AZ = 36;
const EL = 19;
const TORSO_STEP = 0.02;
const TORSO_ROWS = 44;
const RAD = Math.PI / 180;

/** Unit direction. Azimuth 0 faces forward and grows toward the character's left. */
export function direction(az: number, el: number, out = new T.Vector3()) {
  const c = Math.cos(el);
  return out.set(Math.sin(az) * c, Math.sin(el), Math.cos(az) * c);
}

/**
 * Radial distance fields measured from the mesh the character really has, so
 * roots and lengths follow head cuts, sculpts, body builds and clothing.
 */
export class HairField {
  readonly center = new T.Vector3();
  /** Evaluated scalp surface triangles (retained for persistent barycentric root lookup). */
  readonly surface: HairSurface;
  private readonly skull = new Float32Array(AZ * EL);
  private readonly torso = new Float32Array(AZ * TORSO_ROWS);
  /** Top of the torso field, just under the skull centre. */
  private readonly top: number;

  constructor(surface: HairSurface) {
    this.surface = surface;
    const { positions: p, indices, head } = surface;
    const box = new T.Box3();
    const v = new T.Vector3();
    const skull: number[] = [];
    const body: number[] = [];
    for (let t = 0; t < indices.length; t += 3) {
      const inHead = !!head[t / 3];
      (inHead ? skull : body).push(t);
      if (inHead) for (let k = 0; k < 3; k++) box.expandByPoint(v.fromArray(p as number[], indices[t + k]! * 3));
    }
    if (skull.length < 40) throw new Error('This body has no usable head surface for hair.');
    box.getCenter(this.center);
    this.center.x = 0;
    // Weight the origin toward the cranium instead of the chin.
    this.center.y = box.max.y - 0.45 * (box.max.y - box.min.y);
    this.top = this.center.y - 0.04;

    const dir = new T.Vector3();
    for (let e = 0; e < EL; e++) for (let a = 0; a < AZ; a++) {
      direction((a / AZ) * 2 * Math.PI, (-90 + e * 10) * RAD, dir);
      this.skull[e * AZ + a] = farthest(p, indices, skull, this.center, dir);
    }
    fillGaps(this.skull, EL);
    const origin = new T.Vector3();
    for (let r = 0; r < TORSO_ROWS; r++) {
      origin.set(0, this.top - r * TORSO_STEP, this.center.z - 0.012);
      const near = body.concat(skull).filter((t) => {
        const a = p[indices[t]! * 3 + 1]!, b = p[indices[t + 1]! * 3 + 1]!, c = p[indices[t + 2]! * 3 + 1]!;
        return Math.min(a, b, c) <= origin.y && Math.max(a, b, c) >= origin.y;
      });
      for (let a = 0; a < AZ; a++) {
        direction((a / AZ) * 2 * Math.PI, 0, dir);
        this.torso[r * AZ + a] = farthest(p, indices, near, origin, dir);
      }
    }
  }

  /** Skull radius along a unit direction, bilinearly interpolated. */
  radius(dir: T.Vector3): number {
    const el = (Math.asin(T.MathUtils.clamp(dir.y, -1, 1)) / RAD + 90) / 10;
    return sample(this.skull, EL, Math.atan2(dir.x, dir.z), el);
  }

  /** Point on the scalp along `dir`, lifted by `offset` metres. */
  scalp(dir: T.Vector3, offset = 0, out = new T.Vector3()): T.Vector3 {
    return out.copy(this.center).addScaledVector(dir, this.radius(dir) + offset);
  }

  /** Like `scalp`, without the bulge that the ears and jaw add to the measured skull below the temples. */
  close(az: number, el: number, offset = 0, out = new T.Vector3()): T.Vector3 {
    let r = this.radius(direction(az, el, out));
    if (el < -6 * RAD) r = Math.min(r, this.radius(direction(az, -6 * RAD, tmp)) * 1.02);
    return out.multiplyScalar(r + offset).add(this.center);
  }

  /** Point on the back of the head or neck at a height, which elevation cannot address below the skull. */
  nape(az: number, y: number, offset: number, out = new T.Vector3()): T.Vector3 {
    let low = -Math.PI / 2, high = Math.PI / 2;
    for (let i = 0; i < 18; i++) {
      const el = (low + high) / 2;
      if (this.close(az, el, 0, out).y < y) low = el; else high = el;
    }
    this.close(az, low, offset, out);
    // The skull mesh is open at the bottom. Ease onto the measured neck.
    const wall = sample(this.torso, TORSO_ROWS, az, Math.max(0, (this.top - y) / TORSO_STEP)) + offset;
    return out.lerp(tmp.set(Math.sin(az) * wall, y, Math.cos(az) * wall + this.center.z - 0.012),
      T.MathUtils.smoothstep(this.center.y - y, 0.028, 0.052));
  }

  /** Signed distance above the skull along the ray from its centre. */
  height(point: T.Vector3): number {
    const d = tmp.subVectors(point, this.center);
    const length = d.length();
    return length < 1e-6 ? -this.radius(UP) : length - this.radius(d.divideScalar(length));
  }

  /**
   * Moves a point outside the skull and torso. `front` picks the side of the
   * shoulders it falls on. Returns true if it moved.
   */
  resolve(point: T.Vector3, clearance: number, torsoClearance = clearance, front = point.z > this.center.z): boolean {
    let moved = false;
    if (point.y > this.center.y - 0.16) {
      const h = this.height(point);
      if (h < clearance) {
        const d = tmp.subVectors(point, this.center).normalize();
        point.addScaledVector(d, clearance - h);
        moved = true;
      }
    }
    if (point.y < this.top) {
      const z = this.center.z - 0.012;
      const row = Math.min(TORSO_ROWS - 1, (this.top - point.y) / TORSO_STEP);
      // Ease in below the jaw so locks do not jump where the fields overlap.
      const ease = T.MathUtils.smoothstep(this.top - point.y, 0, 0.05);
      const inside = () => {
        const wall = sample(this.torso, TORSO_ROWS, Math.atan2(point.x, point.z - z), row);
        return wall > 0 && Math.hypot(point.x, point.z - z) < (wall + torsoClearance) * ease;
      };
      // Hair slides off a shoulder to the chest or back. It never rides out along the arm.
      const way = front ? 1 : -1;
      for (let k = 0; k < 60 && inside(); k++) {
        point.z += way * 0.004;
        moved = true;
      }
    }
    return moved;
  }
}

const tmp = new T.Vector3();
const UP = new T.Vector3(0, 1, 0);

function sample(grid: Float32Array, rows: number, az: number, row: number) {
  const a = (((az / (2 * Math.PI)) % 1) + 1) % 1 * AZ;
  const a0 = Math.floor(a) % AZ, a1 = (a0 + 1) % AZ, u = a - Math.floor(a);
  const r = T.MathUtils.clamp(row, 0, rows - 1);
  const r0 = Math.floor(r), r1 = Math.min(rows - 1, r0 + 1), w = r - r0;
  return (grid[r0 * AZ + a0]! * (1 - u) + grid[r0 * AZ + a1]! * u) * (1 - w) +
    (grid[r1 * AZ + a0]! * (1 - u) + grid[r1 * AZ + a1]! * u) * w;
}

/** Farthest hit along a ray, treating faces as two-sided. 0 when nothing is hit. */
function farthest(p: ArrayLike<number>, ix: ArrayLike<number>, faces: number[], o: T.Vector3, d: T.Vector3) {
  let best = 0;
  for (const t of faces) {
    const a = ix[t]! * 3, b = ix[t + 1]! * 3, c = ix[t + 2]! * 3;
    const ax = p[a]!, ay = p[a + 1]!, az = p[a + 2]!;
    const e1x = p[b]! - ax, e1y = p[b + 1]! - ay, e1z = p[b + 2]! - az;
    const e2x = p[c]! - ax, e2y = p[c + 1]! - ay, e2z = p[c + 2]! - az;
    const hx = d.y * e2z - d.z * e2y, hy = d.z * e2x - d.x * e2z, hz = d.x * e2y - d.y * e2x;
    const det = e1x * hx + e1y * hy + e1z * hz;
    if (Math.abs(det) < 1e-14) continue;
    const f = 1 / det;
    const sx = o.x - ax, sy = o.y - ay, sz = o.z - az;
    const u = f * (sx * hx + sy * hy + sz * hz);
    if (u < -1e-6 || u > 1 + 1e-6) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = f * (d.x * qx + d.y * qy + d.z * qz);
    if (v < -1e-6 || u + v > 1 + 1e-6) continue;
    const hit = f * (e2x * qx + e2y * qy + e2z * qz);
    if (hit > best) best = hit;
  }
  return best;
}

/** The skull is open at the neck. Continue the nearest measured radius into the hole. */
function fillGaps(grid: Float32Array, rows: number) {
  for (let a = 0; a < AZ; a++) {
    let last = 0;
    for (let r = rows - 1; r >= 0; r--) {
      const i = r * AZ + a;
      if (grid[i]! > 0) last = grid[i]!;
      else grid[i] = last;
    }
  }
}
