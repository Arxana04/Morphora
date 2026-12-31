// Game-level soft tissue: three linked masses a side. The spring, support and ligament model follows jiggle-sim by
// gcnai (MIT, see THIRD_PARTY_NOTICES.md). The frame stepper, the shape field and the volume solve are ours.
//
// This file is the reference. crates/mo-sim does the same arithmetic in the same order, and a test compares them.
// Region frame: x to the character's left, y up, z forward, in meters. World: y up.

export const STEP_RATE = 960;
/** Longer gaps than this are a pause, not motion. */
const MAX_GAP = 0.1;
const TELEPORT_METERS = 0.5;
/** cos of half the largest turn in one frame, 100 degrees. */
const TELEPORT_TURN = Math.cos((50 * Math.PI) / 180);

const G = 9.81;
const NODE_Y = [0.006, 0, -0.008], NODE_M = [0.35, 0.4, 0.25], WALL = [4, 1.4, 0.7], LINK = [3, 2], WALL_Y = [1, 0.35, 0.35];
const Z_IN = [2, 1.2, 0.8], Z_OUT = [1.2, 0.6, 0.45];
const STATIC_RATIO = 0.35, CREEP_SECONDS = 1.5, SLACK = 0.008, TIGHTEN = 0.03, WALL_SLIDE = 1.4, SPREAD = 0.035, LINK_MIN = 0.45;
const LIG_STIFF = 0.65, LIG_LOAD = 0.45;
/** Volume whose tissue swings at the given frequency, in cubic meters. */
const VOLUME_REF = 731e-6;
/** Smallest eigenvalue of the three-mass chain, so that `frequency` is the frequency seen. */
export const CHAIN_LAMBDA = 4.925858752038966;

export interface TissueShape {
  /** Middle of the tissue on the wall behind it. */
  centre: [number, number, number];
  radius: [number, number, number];
  /** Wall to front. */
  depth: number;
  volume: number;
}
export interface TissueParams {
  /** Hz at the reference volume. */
  frequency: number;
  damping: number;
  /** Stiffness along the tissue compared with across it. */
  axial: number;
  upper: number; inner: number; lower: number;
  /** Output size. 1 is what the masses do. */
  gain: number;
}
export const DEFAULT_PARAMS: TissueParams = { frequency: 2, damping: 0.5, axial: 0.2, upper: 2.15, inner: 0, lower: 1, gain: 1 };

/** Skin triangles of one side, in the region frame. The volume is held on exactly these. */
export interface TissueSkin { positions: ArrayLike<number>; triangles: ArrayLike<number> }

/** Per side: base, middle and front offsets (9), stretch axis (3), cross-section change (1). */
export const SIDE_VALUES = 13;

const smooth = (t: number) => { const c = t < 0 ? 0 : t > 1 ? 1 : t; return c * c * (3 - 2 * c); };
/** The part of each radius that moves fully. Beyond it the motion fades to nothing at the edge. */
export const FIELD_CORE = 0.25;

/**
 * Moves a rest point. The shader runs the same lines. `out` gets the offset without the volume correction (0..2) and
 * the direction the correction moves it (3..5).
 */
export function fieldAt(shape: TissueShape, side: ArrayLike<number>, o: number, x: number, y: number, z: number, out: Float64Array): boolean {
  const rx = x - shape.centre[0], ry = y - shape.centre[1], rz = z - shape.centre[2];
  const qx = rx / shape.radius[0], qy = ry / shape.radius[1], qz = rz < 0 ? rz / shape.radius[2] : 0;
  const q = Math.sqrt(qx * qx + qy * qy + qz * qz);
  if (q >= 1) { out.fill(0, 0, 6); return false; }
  const t = smooth((rz / shape.depth + 0.15) / 1.15), hump = 2 * t * (1 - t), base = (1 - t) * 0.5;
  const mask = 1 - smooth((q - FIELD_CORE) / (1 - FIELD_CORE));
  out[0] = mask * (t * side[o + 6]! + hump * (side[o + 3]! - 0.6 * side[o + 6]!) + base * side[o]!);
  out[1] = mask * (t * side[o + 7]! + hump * (side[o + 4]! - 0.6 * side[o + 7]!) + base * side[o + 1]!);
  out[2] = mask * (t * side[o + 8]! + hump * (side[o + 5]! - 0.6 * side[o + 8]!));
  const kx = side[o + 9]!, ky = side[o + 10]!, kz = side[o + 11]!, along = kx * rx + ky * ry + kz * rz;
  out[3] = mask * (rx - along * kx); out[4] = mask * (ry - along * ky); out[5] = mask * (rz - along * kz);
  return true;
}

interface Ligament { node: number; ax: number; ay: number; az: number; l0: number; kt: number; xr: number }

function ligamentTension(kt: number, xr: number, x: number) {
  if (x <= 0) return 0;
  let tension = x < SLACK ? (kt * x * x) / (2 * SLACK) : kt * (x - SLACK / 2);
  if (x > xr) tension += (kt * (x - xr) * (x - xr)) / TIGHTEN;
  return tension;
}

/** One side. Arrays hold three masses, or two links, of three values. */
class Side {
  readonly p = new Float64Array(9); readonly v = new Float64Array(9); readonly base = new Float64Array(9);
  readonly u = new Float64Array(9); readonly w = new Float64Array(9); readonly f = new Float64Array(9);
  readonly wall = new Float64Array(9); readonly wallSlow = new Float64Array(9);
  readonly link = new Float64Array(6); readonly linkSlow = new Float64Array(6);
  readonly rest = new Float64Array(9); readonly hold = new Float64Array(9); readonly depth = new Float64Array(3);
  /** Columns of the wall's tilt. */
  readonly tilt: Float64Array;
  ligaments: Ligament[] = [];
  size = 1; stiffness = 1; kInf = 0; k1 = 0; k2 = 0; fast = 0; slow = 0; viscous = 0;
  skin: { points: Float64Array; index: Uint32Array; moved: Float64Array; turned: Float64Array } | null = null;
  started = false;
  squeeze = 0;

  constructor(readonly sign: number, readonly shape: TissueShape, skin?: TissueSkin) {
    // The wall leans forward a little and rolls outward: Rx(-0.1) · Rz(0.1 · sign).
    const cx = Math.cos(-0.1), sx = Math.sin(-0.1), cz = Math.cos(0.1 * sign), sz = Math.sin(0.1 * sign);
    this.tilt = Float64Array.of(cz, cx * sz, sx * sz, -sz, cx * cz, sx * cz, 0, -sx, cx);
    if (skin) {
      const points = Float64Array.from(skin.positions), index = Uint32Array.from(skin.triangles);
      this.skin = { points, index, moved: new Float64Array(points.length), turned: new Float64Array(points.length) };
    }
  }

  configure(params: TissueParams, h: number) {
    const { shape, sign: s, rest, depth } = this, size = (this.size = Math.cbrt(shape.volume / VOLUME_REF));
    const omega = ((2 * Math.PI * params.frequency) / Math.sqrt(size)) * (s > 0 ? 1.03 : 1), ks = (this.stiffness = (omega * omega) / CHAIN_LAMBDA);
    const loss = Math.min(0.6 * params.damping, 0.25);
    this.k1 = 4 * loss; this.kInf = STATIC_RATIO; this.k2 = Math.max(0, 1 - this.kInf - this.k1 / 2);
    this.fast = 1 - Math.exp(-h * omega); this.slow = 1 - Math.exp(-h / CREEP_SECONDS); this.viscous = (2 * (params.damping - loss)) / omega;
    depth[0] = -0.03 * size; depth[1] = 0.4 * shape.depth; depth[2] = 0.75 * shape.depth;
    for (let i = 0; i < 3; i++) { rest[3 * i] = shape.centre[0]; rest[3 * i + 1] = shape.centre[1] + NODE_Y[i]! * size; rest[3 * i + 2] = shape.centre[2] + depth[i]!; }
    const [cx, cy, cz] = shape.centre, front = depth[2]! - 0.035 * size, back = depth[1]!;
    // Attachments: collarbone, breastbone and lower fold.
    const attach = [
      [cx - s * 0.026 * size, cy + 0.105 * size, cz - 0.075 * size + 0.5 * (back + front)],
      [cx, cy + 0.02 * size, cz - 0.075 * size + front],
      [cx, cy - 0.075 * size, cz - 0.004 * size + back],
    ];
    const hold = this.hold;
    for (let i = 0; i < 3; i++) { hold[3 * i] = 0; hold[3 * i + 1] = NODE_M[i]! * G; hold[3 * i + 2] = 0; }
    const strength = [params.upper, params.inner, params.lower];
    this.ligaments = [];
    for (const [node, kind] of [[1, 0], [2, 0], [2, 1], [1, 2]] as const) {
      const at = attach[kind]!, dx = at[0]! - rest[3 * node]!, dy = at[1]! - rest[3 * node + 1]!, dz = at[2]! - rest[3 * node + 2]!;
      const length = Math.max(0.01, Math.sqrt(dx * dx + dy * dy + dz * dz)), up = dy / length, weight = NODE_M[node]! * G, pull = strength[kind]!;
      if (pull <= 0) continue;
      let kt = 0, carried = 0;
      if (kind === 0) { kt = (LIG_STIFF * ks * WALL[node]!) / Math.max(up * up, 0.3); carried = (LIG_LOAD * weight) / Math.max(up, 0.3); }
      else if (kind === 1) { kt = 0.3 * ks * WALL[node]!; carried = 0.15 * weight; }
      else kt = 0.4 * ks * WALL[node]!;
      kt *= pull;
      let xr = 0.02, l0 = length + 0.003;
      if (carried > 0) {
        xr = carried / kt >= SLACK / 2 ? carried / kt + SLACK / 2 : Math.sqrt((2 * SLACK * carried) / kt);
        if (xr > 0.7 * length) { xr = 0.7 * length; carried = ligamentTension(kt, xr, xr); }
        l0 = length - xr;
      }
      hold[3 * node]! -= (dx / length) * carried; hold[3 * node + 1]! -= (dy / length) * carried; hold[3 * node + 2]! -= (dz / length) * carried;
      this.ligaments.push({ node, ax: at[0]!, ay: at[1]!, az: at[2]!, l0, kt, xr });
    }
  }

  reset() {
    for (const a of [this.v, this.u, this.w, this.wall, this.wallSlow, this.link, this.linkSlow]) a.fill(0);
    this.started = false;
  }

  /** `r` is the region's rotation, row by row. */
  step(px: number, py: number, pz: number, r: Float64Array, h: number) {
    const { p, v, base, u, w, f, rest, hold, sign } = this;
    for (let i = 0; i < 9; i += 3) {
      const x = px + r[0]! * rest[i]! + r[1]! * rest[i + 1]! + r[2]! * rest[i + 2]!;
      const y = py + r[3]! * rest[i]! + r[4]! * rest[i + 1]! + r[5]! * rest[i + 2]!;
      const z = pz + r[6]! * rest[i]! + r[7]! * rest[i + 1]! + r[8]! * rest[i + 2]!;
      if (!this.started) { p[i] = base[i] = x; p[i + 1] = base[i + 1] = y; p[i + 2] = base[i + 2] = z; }
      const dx = p[i]! - x, dy = p[i + 1]! - y, dz = p[i + 2]! - z;
      const ex = v[i]! - (x - base[i]!) / h, ey = v[i + 1]! - (y - base[i + 1]!) / h, ez = v[i + 2]! - (z - base[i + 2]!) / h;
      base[i] = x; base[i + 1] = y; base[i + 2] = z;
      u[i] = r[0]! * dx + r[3]! * dy + r[6]! * dz; u[i + 1] = r[1]! * dx + r[4]! * dy + r[7]! * dz; u[i + 2] = r[2]! * dx + r[5]! * dy + r[8]! * dz;
      w[i] = r[0]! * ex + r[3]! * ey + r[6]! * ez; w[i + 1] = r[1]! * ex + r[4]! * ey + r[7]! * ez; w[i + 2] = r[2]! * ex + r[5]! * ey + r[8]! * ez;
    }
    this.started = true;
    f.set(hold);
    for (let i = 0; i < 3; i++) this.wallForce(i);
    for (let j = 0; j < 2; j++) this.linkForce(j);
    for (const l of this.ligaments) this.ligamentForce(l);
    // Lying back, the curved wall lets the weight slide outward.
    const back = r[5]! * G;
    if (back > 0) for (let i = 0; i < 3; i++) f[3 * i]! += sign * WALL_SLIDE * NODE_M[i]! * back;
    for (let i = 0; i < 9; i += 3) {
      const m = NODE_M[i / 3]!, fx = f[i]!, fy = f[i + 1]!, fz = f[i + 2]!;
      v[i]! += ((r[0]! * fx + r[1]! * fy + r[2]! * fz) / m) * h;
      v[i + 1]! += ((r[3]! * fx + r[4]! * fy + r[5]! * fz) / m - G) * h;
      v[i + 2]! += ((r[6]! * fx + r[7]! * fy + r[8]! * fz) / m) * h;
      p[i]! += v[i]! * h; p[i + 1]! += v[i + 1]! * h; p[i + 2]! += v[i + 2]! * h;
      const dx = p[i]! - base[i]!, dy = p[i + 1]! - base[i + 1]!, dz = p[i + 2]! - base[i + 2]!;
      u[i] = r[0]! * dx + r[3]! * dy + r[6]! * dz; u[i + 1] = r[1]! * dx + r[4]! * dy + r[7]! * dz; u[i + 2] = r[2]! * dx + r[5]! * dy + r[8]! * dz;
    }
  }

  private wallForce(i: number) {
    const { tilt: q, u, w, wall, wallSlow, f, size } = this, o = 3 * i, k = WALL[i]! * this.stiffness;
    let square = 0, spread = 0;
    const e = [0, 0, 0], rate = [0, 0, 0];
    for (let a = 0; a < 3; a++) {
      e[a] = q[3 * a]! * u[o]! + q[3 * a + 1]! * u[o + 1]! + q[3 * a + 2]! * u[o + 2]!;
      rate[a] = q[3 * a]! * w[o]! + q[3 * a + 1]! * w[o + 1]! + q[3 * a + 2]! * w[o + 2]!;
      square += e[a]! * e[a]!; spread += (e[a]! - wallSlow[o + a]!) * (e[a]! - wallSlow[o + a]!);
    }
    const reach = 0.07 * size, harder = 1 + (3 * square) / (reach * reach), kd = this.k2 + (this.kInf * 4 * spread) / (SPREAD * SPREAD * size * size);
    // The ribs push back harder than the skin pulls.
    const out = Z_IN[i]! + (Z_OUT[i]! - Z_IN[i]!) * smooth((e[2]! + 0.003) / 0.006);
    const force = [0, 0, 0];
    for (let a = 0; a < 3; a++) {
      const n = o + a;
      wall[n]! += (e[a]! - wall[n]!) * this.fast; wallSlow[n]! += (e[a]! - wallSlow[n]!) * this.slow;
      force[a] = -k * (a === 0 ? 1.5 : a === 1 ? WALL_Y[i]! : out) * (this.kInf * harder * e[a]! + this.k1 * (e[a]! - wall[n]!) + kd * (e[a]! - wallSlow[n]!) + this.viscous * rate[a]!);
    }
    for (let a = 0; a < 3; a++) f[o + a]! += q[a]! * force[0]! + q[3 + a]! * force[1]! + q[6 + a]! * force[2]!;
  }

  private linkForce(j: number) {
    const { u, w, link, linkSlow, f, size, depth } = this, a = 3 * j, b = a + 3, k = LINK[j]! * this.stiffness;
    let square = 0;
    const e = [0, 0, 0], force = [0, 0, 0];
    for (let c = 0; c < 3; c++) { e[c] = u[b + c]! - u[a + c]!; square += e[c]! * e[c]!; }
    const reach = 0.05 * size, harder = 1 + (3 * square) / (reach * reach);
    const ry = (NODE_Y[j + 1]! - NODE_Y[j]!) * size, rz = depth[j + 1]! - depth[j]!, length = Math.sqrt(ry * ry + rz * rz), ay = ry / length, az = rz / length;
    for (let c = 0; c < 3; c++) {
      const n = a + c;
      linkSlow[n]! += (e[c]! - linkSlow[n]!) * this.slow; link[n]! += (e[c]! - link[n]!) * this.fast;
      force[c] = -k * (this.kInf * harder * e[c]! + this.k1 * (e[c]! - link[n]!) + this.k2 * (e[c]! - linkSlow[n]!) + this.viscous * (w[b + c]! - w[a + c]!));
    }
    let along = -(1 - this.axial) * (force[1]! * ay + force[2]! * az);
    const crushed = -(e[1]! * ay + e[2]! * az) - (1 - LINK_MIN) * length;
    if (crushed > 0) along += k * 4 * crushed * (1 + crushed / (0.05 * length));
    force[1]! += ay * along; force[2]! += az * along;
    for (let c = 0; c < 3; c++) { f[b + c]! += force[c]!; f[a + c]! -= force[c]!; }
  }
  axial = 0.2;

  private ligamentForce(l: Ligament) {
    const { u, w, rest, f } = this, o = 3 * l.node;
    const dx = l.ax - rest[o]! - u[o]!, dy = l.ay - rest[o + 1]! - u[o + 1]!, dz = l.az - rest[o + 2]! - u[o + 2]!;
    const length = Math.sqrt(dx * dx + dy * dy + dz * dz), x = length - l.l0;
    if (x <= 0) return;
    const pull = Math.max(0, ligamentTension(l.kt, l.xr, x) - (this.viscous * l.kt * (dx * w[o]! + dy * w[o + 1]! + dz * w[o + 2]!)) / length) / length;
    f[o]! += dx * pull; f[o + 1]! += dy * pull; f[o + 2]! += dz * pull;
  }

  /** Limits the offsets so the skin cannot fold, then finds the cross-section that keeps the volume. */
  write(gain: number, out: Float64Array, o: number, scratch: Float64Array) {
    const { u, shape } = this, limit = 0.3 * Math.min(shape.depth, shape.radius[0], shape.radius[1]);
    for (let i = 0; i < 9; i += 3) {
      const x = u[i]! * gain, y = u[i + 1]! * gain, z = u[i + 2]! * gain, m = Math.sqrt(x * x + y * y + z * z) / limit, k = 1 / Math.sqrt(Math.sqrt(1 + m * m * m * m));
      out[o + i] = x * k; out[o + i + 1] = y * k; out[o + i + 2] = z * k;
    }
    const kx = out[o + 6]!, ky = out[o + 7]!, kz = 0.75 * shape.depth + out[o + 8]!, length = Math.sqrt(kx * kx + ky * ky + kz * kz);
    out[o + 9] = kx / length; out[o + 10] = ky / length; out[o + 11] = kz / length; out[o + 12] = 0;
    if (this.skin) out[o + 12] = this.squeeze = this.keepVolume(this.skin, out, o, scratch);
  }

  /** The volume is a cubic in the correction, so its four numbers give an exact answer. */
  private keepVolume(skin: NonNullable<Side['skin']>, out: Float64Array, o: number, scratch: Float64Array) {
    const { points, index, moved, turned } = skin;
    for (let i = 0; i < points.length; i += 3) {
      fieldAt(this.shape, out, o, points[i]!, points[i + 1]!, points[i + 2]!, scratch);
      for (let a = 0; a < 3; a++) { moved[i + a] = scratch[a]!; turned[i + a] = scratch[3 + a]!; }
    }
    let c0 = 0, c1 = 0, c2 = 0, c3 = 0;
    for (let i = 0; i < index.length; i += 3) {
      const a = 3 * index[i]!, b = 3 * index[i + 1]!, c = 3 * index[i + 2]!;
      const ax = points[a]!, ay = points[a + 1]!, az = points[a + 2]!, bx = points[b]!, by = points[b + 1]!, bz = points[b + 2]!, cx = points[c]!, cy = points[c + 1]!, cz = points[c + 2]!;
      const px = ax + moved[a]!, py = ay + moved[a + 1]!, pz = az + moved[a + 2]!, qx = bx + moved[b]!, qy = by + moved[b + 1]!, qz = bz + moved[b + 2]!, sx = cx + moved[c]!, sy = cy + moved[c + 1]!, sz = cz + moved[c + 2]!;
      const dx = turned[a]!, dy = turned[a + 1]!, dz = turned[a + 2]!, ex = turned[b]!, ey = turned[b + 1]!, ez = turned[b + 2]!, fx = turned[c]!, fy = turned[c + 1]!, fz = turned[c + 2]!;
      c0 += det(px, py, pz, qx, qy, qz, sx, sy, sz) - det(ax, ay, az, bx, by, bz, cx, cy, cz);
      c1 += det(dx, dy, dz, qx, qy, qz, sx, sy, sz) + det(px, py, pz, ex, ey, ez, sx, sy, sz) + det(px, py, pz, qx, qy, qz, fx, fy, fz);
      c2 += det(px, py, pz, ex, ey, ez, fx, fy, fz) + det(dx, dy, dz, qx, qy, qz, fx, fy, fz) + det(dx, dy, dz, ex, ey, ez, sx, sy, sz);
      c3 += det(dx, dy, dz, ex, ey, ez, fx, fy, fz);
    }
    let s = 0;
    for (let n = 0; n < 6; n++) {
      const slope = c1 + s * (2 * c2 + 3 * s * c3);
      if (!(Math.abs(slope) > 1e-12)) return 0;
      s -= (c0 + s * (c1 + s * (c2 + s * c3))) / slope;
      s = Math.min(0.35, Math.max(-0.35, s));
    }
    return s;
  }
}

const det = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number) =>
  ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);

export interface TissueSolver {
  /** 13 values for each side, in the region frame. See SIDE_VALUES. */
  readonly output: Float64Array;
  setParams(params: TissueParams): void;
  /** Moves the region to a world pose, `seconds` after the last call. Returns the steps taken, 0 after a reset. */
  advance(position: ArrayLike<number>, rotation: ArrayLike<number>, seconds: number): number;
  reset(): void;
  dispose(): void;
}
export interface SideInput { shape: TissueShape; skin?: TissueSkin }

/** Sides in order: the character's right, then left. */
export function createTissueSolver(sides: readonly [SideInput, SideInput], params: TissueParams = DEFAULT_PARAMS): TissueSolver {
  return new ScriptSolver(sides, params);
}

class ScriptSolver implements TissueSolver {
  readonly output = new Float64Array(2 * SIDE_VALUES);
  private readonly sides: Side[];
  private gain = 1; private owed = 0; private known = 0; private gap = 0;
  // Pose: position (3) then rotation xyzw (4). Last, the one before, and their speed.
  private readonly last = new Float64Array(7); private readonly before = new Float64Array(7); private readonly speed = new Float64Array(7);
  private readonly now = new Float64Array(7); private readonly next = new Float64Array(7);
  private readonly rotation = new Float64Array(9); private readonly scratch = new Float64Array(6);

  constructor(inputs: readonly [SideInput, SideInput], params: TissueParams) {
    this.sides = inputs.map(({ shape, skin }, i) => new Side(i === 0 ? -1 : 1, shape, skin));
    this.setParams(params);
    this.write();
  }
  setParams(params: TissueParams) {
    this.gain = params.gain;
    for (const side of this.sides) { side.axial = params.axial; side.configure(params, 1 / STEP_RATE); }
  }
  reset() {
    for (const side of this.sides) side.reset();
    this.known = 0; this.owed = 0;
    this.write();
  }
  dispose() {}

  advance(position: ArrayLike<number>, rotation: ArrayLike<number>, seconds: number): number {
    const { now, last, before, speed, next } = this;
    for (let i = 0; i < 3; i++) now[i] = position[i]!;
    for (let i = 0; i < 4; i++) now[3 + i] = rotation[i]!;
    for (let i = 0; i < 7; i++) if (!Number.isFinite(now[i]!)) { this.reset(); return 0; }
    let dot = 0, far = 0;
    for (let i = 3; i < 7; i++) dot += now[i]! * last[i]!;
    for (let i = 0; i < 3; i++) far += (now[i]! - last[i]!) * (now[i]! - last[i]!);
    if (this.known === 0 || !(seconds >= 0) || seconds > MAX_GAP || far > TELEPORT_METERS * TELEPORT_METERS || Math.abs(dot) < TELEPORT_TURN) {
      this.reset();
      last.set(now); speed.fill(0); this.known = 1;
      return 0;
    }
    if (seconds === 0) return 0;
    if (dot < 0) for (let i = 3; i < 7; i++) now[i] = -now[i]!;
    // Speed at the end of this frame, from three frames. A smooth path keeps the result the same at any frame rate.
    for (let i = 0; i < 7; i++) {
      const d = (now[i]! - last[i]!) / seconds;
      next[i] = this.known < 2 ? d : d + ((d - (last[i]! - before[i]!) / this.gap) * seconds) / (seconds + this.gap);
    }
    if (this.known < 2) {
      // The character may already be walking or falling. The tissue starts with the same speed.
      speed.set(next);
      for (const side of this.sides) for (let i = 0; i < 9; i++) side.v[i] = next[i % 3]!;
    }
    const h = 1 / STEP_RATE;
    let t = h - this.owed, steps = 0;
    for (; t <= seconds + 1e-9; t += h, steps++) {
      const a = Math.min(1, t / seconds), a2 = a * a, a3 = a2 * a;
      const h00 = 2 * a3 - 3 * a2 + 1, h10 = (a3 - 2 * a2 + a) * seconds, h01 = 3 * a2 - 2 * a3, h11 = (a3 - a2) * seconds;
      const at = (i: number) => h00 * last[i]! + h10 * speed[i]! + h01 * now[i]! + h11 * next[i]!;
      const x = at(3), y = at(4), z = at(5), w = at(6), n = 2 / (x * x + y * y + z * z + w * w), r = this.rotation;
      r[0] = 1 - n * (y * y + z * z); r[1] = n * (x * y - z * w); r[2] = n * (x * z + y * w);
      r[3] = n * (x * y + z * w); r[4] = 1 - n * (x * x + z * z); r[5] = n * (y * z - x * w);
      r[6] = n * (x * z - y * w); r[7] = n * (y * z + x * w); r[8] = 1 - n * (x * x + y * y);
      const px = at(0), py = at(1), pz = at(2);
      for (const side of this.sides) side.step(px, py, pz, r, h);
    }
    this.owed = Math.max(0, seconds - (t - h));
    if (this.owed >= h) this.owed = 0;
    before.set(last); last.set(now); speed.set(next); this.gap = seconds; this.known = 2;
    // Never hand on a bad number: start again instead.
    for (const side of this.sides) for (let i = 0; i < 9; i++) if (!Number.isFinite(side.u[i]!)) { this.reset(); return 0; }
    this.write();
    return steps;
  }
  private write() { this.sides.forEach((side, i) => side.write(this.gain, this.output, i * SIDE_VALUES, this.scratch)); }
}
