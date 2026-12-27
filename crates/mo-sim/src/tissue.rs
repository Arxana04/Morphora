//! Game-level soft tissue: three linked masses a side. The spring, support and ligament model follows jiggle-sim by
//! gcnai (MIT, see THIRD_PARTY_NOTICES.md).
//!
//! `packages/mo-engine/src/tissue.ts` is the reference and explains the model. This does the same arithmetic in the same
//! order, and `tests/unit/engine-parity.test.ts` compares them.

use std::f64::consts::PI;

pub const STEP_RATE: f64 = 960.0;
const MAX_GAP: f64 = 0.1;
const TELEPORT_METERS: f64 = 0.5;
const G: f64 = 9.81;
const NODE_Y: [f64; 3] = [0.006, 0.0, -0.008];
const NODE_M: [f64; 3] = [0.35, 0.4, 0.25];
const WALL: [f64; 3] = [4.0, 1.4, 0.7];
const LINK: [f64; 2] = [3.0, 2.0];
const WALL_Y: [f64; 3] = [1.0, 0.35, 0.35];
const Z_IN: [f64; 3] = [2.0, 1.2, 0.8];
const Z_OUT: [f64; 3] = [1.2, 0.6, 0.45];
const STATIC_RATIO: f64 = 0.35;
const CREEP_SECONDS: f64 = 1.5;
const SLACK: f64 = 0.008;
const TIGHTEN: f64 = 0.03;
const WALL_SLIDE: f64 = 1.4;
const SPREAD: f64 = 0.035;
const LINK_MIN: f64 = 0.45;
const LIG_STIFF: f64 = 0.65;
const LIG_LOAD: f64 = 0.45;
const VOLUME_REF: f64 = 731e-6;
const CHAIN_LAMBDA: f64 = 4.925858752038966;
const FIELD_CORE: f64 = 0.25;

/// Per side: base, middle and front offsets (9), stretch axis (3), cross-section change (1).
pub const SIDE_VALUES: usize = 13;
pub const OUTPUT_VALUES: usize = 2 * SIDE_VALUES;

type V3 = [f64; 3];
type M3 = [f64; 9];

#[derive(Clone, Copy, Debug)]
pub struct Shape {
    pub centre: V3,
    pub radius: V3,
    pub depth: f64,
    pub volume: f64,
}

#[derive(Clone, Copy, Debug)]
pub struct Params {
    pub frequency: f64,
    pub damping: f64,
    pub axial: f64,
    pub upper: f64,
    pub inner: f64,
    pub lower: f64,
    pub gain: f64,
}

impl Default for Params {
    fn default() -> Self {
        Params { frequency: 2.0, damping: 0.5, axial: 0.2, upper: 2.15, inner: 0.0, lower: 1.0, gain: 1.0 }
    }
}

pub struct SideInput {
    pub shape: Shape,
    /// Skin points and triangles in the region frame. The volume is held on exactly these. May be empty.
    pub points: Vec<V3>,
    pub triangles: Vec<[u32; 3]>,
}

fn smooth(t: f64) -> f64 {
    let c = t.clamp(0.0, 1.0);
    c * c * (3.0 - 2.0 * c)
}

/// The offset of a rest point without the volume correction, and the direction the correction moves it.
pub fn field_at(shape: &Shape, side: &[f64; SIDE_VALUES], point: V3) -> (V3, V3) {
    let [rx, ry, rz] = [point[0] - shape.centre[0], point[1] - shape.centre[1], point[2] - shape.centre[2]];
    let (qx, qy) = (rx / shape.radius[0], ry / shape.radius[1]);
    let qz = if rz < 0.0 { rz / shape.radius[2] } else { 0.0 };
    let q = (qx * qx + qy * qy + qz * qz).sqrt();
    if q >= 1.0 {
        return ([0.0; 3], [0.0; 3]);
    }
    let t = smooth((rz / shape.depth + 0.15) / 1.15);
    let hump = 2.0 * t * (1.0 - t);
    let base = (1.0 - t) * 0.5;
    let mask = 1.0 - smooth((q - FIELD_CORE) / (1.0 - FIELD_CORE));
    let moved = [
        mask * (t * side[6] + hump * (side[3] - 0.6 * side[6]) + base * side[0]),
        mask * (t * side[7] + hump * (side[4] - 0.6 * side[7]) + base * side[1]),
        mask * (t * side[8] + hump * (side[5] - 0.6 * side[8])),
    ];
    let (kx, ky, kz) = (side[9], side[10], side[11]);
    let along = kx * rx + ky * ry + kz * rz;
    (moved, [mask * (rx - along * kx), mask * (ry - along * ky), mask * (rz - along * kz)])
}

struct Ligament {
    node: usize,
    at: V3,
    l0: f64,
    kt: f64,
    xr: f64,
}

fn ligament_tension(kt: f64, xr: f64, x: f64) -> f64 {
    if x <= 0.0 {
        return 0.0;
    }
    let mut tension = if x < SLACK { (kt * x * x) / (2.0 * SLACK) } else { kt * (x - SLACK / 2.0) };
    if x > xr {
        tension += (kt * (x - xr) * (x - xr)) / TIGHTEN;
    }
    tension
}

fn to_world(r: &M3, x: f64, y: f64, z: f64) -> V3 {
    [r[0] * x + r[1] * y + r[2] * z, r[3] * x + r[4] * y + r[5] * z, r[6] * x + r[7] * y + r[8] * z]
}
fn to_region(r: &M3, x: f64, y: f64, z: f64) -> V3 {
    [r[0] * x + r[3] * y + r[6] * z, r[1] * x + r[4] * y + r[7] * z, r[2] * x + r[5] * y + r[8] * z]
}

/// How a mass, link or spring answers: stiffness when still, the two losses, and how fast each follows.
#[derive(Default)]
struct Material {
    size: f64,
    stiffness: f64,
    k_inf: f64,
    k1: f64,
    k2: f64,
    fast: f64,
    slow: f64,
    viscous: f64,
    axial: f64,
}

struct Side {
    sign: f64,
    shape: Shape,
    points: Vec<V3>,
    triangles: Vec<[u32; 3]>,
    moved: Vec<(V3, V3)>,
    p: M3,
    v: M3,
    base: M3,
    u: M3,
    w: M3,
    f: M3,
    wall: M3,
    wall_slow: M3,
    link: [f64; 6],
    link_slow: [f64; 6],
    rest: M3,
    hold: M3,
    depth: V3,
    tilt: M3,
    ligaments: Vec<Ligament>,
    mat: Material,
    started: bool,
}

impl Side {
    fn new(sign: f64, input: SideInput) -> Self {
        let (cx, sx) = ((-0.1f64).cos(), (-0.1f64).sin());
        let (cz, sz) = ((0.1 * sign).cos(), (0.1 * sign).sin());
        let SideInput { shape, points, mut triangles } = input;
        triangles.retain(|t| t.iter().all(|&i| (i as usize) < points.len()));
        Side {
            sign,
            shape,
            moved: vec![([0.0; 3], [0.0; 3]); points.len()],
            points,
            triangles,
            p: [0.0; 9],
            v: [0.0; 9],
            base: [0.0; 9],
            u: [0.0; 9],
            w: [0.0; 9],
            f: [0.0; 9],
            wall: [0.0; 9],
            wall_slow: [0.0; 9],
            link: [0.0; 6],
            link_slow: [0.0; 6],
            rest: [0.0; 9],
            hold: [0.0; 9],
            depth: [0.0; 3],
            tilt: [cz, cx * sz, sx * sz, -sz, cx * cz, sx * cz, 0.0, -sx, cx],
            ligaments: Vec::new(),
            mat: Material::default(),
            started: false,
        }
    }

    fn configure(&mut self, params: &Params, h: f64) {
        let (shape, s) = (self.shape, self.sign);
        let size = (shape.volume / VOLUME_REF).cbrt();
        let omega = ((2.0 * PI * params.frequency) / size.sqrt()) * if s > 0.0 { 1.03 } else { 1.0 };
        let ks = (omega * omega) / CHAIN_LAMBDA;
        let loss = (0.6 * params.damping).min(0.25);
        let k1 = 4.0 * loss;
        self.mat = Material {
            size,
            stiffness: ks,
            k1,
            k_inf: STATIC_RATIO,
            k2: (1.0 - STATIC_RATIO - k1 / 2.0).max(0.0),
            fast: 1.0 - (-h * omega).exp(),
            slow: 1.0 - (-h / CREEP_SECONDS).exp(),
            viscous: (2.0 * (params.damping - loss)) / omega,
            axial: params.axial,
        };
        self.depth = [-0.03 * size, 0.4 * shape.depth, 0.75 * shape.depth];
        let [cx, cy, cz] = shape.centre;
        for i in 0..3 {
            self.rest[3 * i] = cx;
            self.rest[3 * i + 1] = cy + NODE_Y[i] * size;
            self.rest[3 * i + 2] = cz + self.depth[i];
        }
        let (front, back) = (self.depth[2] - 0.035 * size, self.depth[1]);
        let attach = [
            [cx - s * 0.026 * size, cy + 0.105 * size, cz - 0.075 * size + 0.5 * (back + front)],
            [cx, cy + 0.02 * size, cz - 0.075 * size + front],
            [cx, cy - 0.075 * size, cz - 0.004 * size + back],
        ];
        for (i, m) in NODE_M.iter().enumerate() {
            self.hold[3 * i] = 0.0;
            self.hold[3 * i + 1] = m * G;
            self.hold[3 * i + 2] = 0.0;
        }
        let strength = [params.upper, params.inner, params.lower];
        self.ligaments.clear();
        for (node, kind) in [(1, 0), (2, 0), (2, 1), (1, 2)] {
            let at: V3 = attach[kind];
            let d = [at[0] - self.rest[3 * node], at[1] - self.rest[3 * node + 1], at[2] - self.rest[3 * node + 2]];
            let length = (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt().max(0.01);
            let up = d[1] / length;
            let weight = NODE_M[node] * G;
            let pull = strength[kind];
            if pull <= 0.0 {
                continue;
            }
            let (mut kt, mut carried) = match kind {
                0 => ((LIG_STIFF * ks * WALL[node]) / (up * up).max(0.3), (LIG_LOAD * weight) / up.max(0.3)),
                1 => (0.3 * ks * WALL[node], 0.15 * weight),
                _ => (0.4 * ks * WALL[node], 0.0),
            };
            kt *= pull;
            let (mut xr, mut l0) = (0.02, length + 0.003);
            if carried > 0.0 {
                xr = if carried / kt >= SLACK / 2.0 {
                    carried / kt + SLACK / 2.0
                } else {
                    ((2.0 * SLACK * carried) / kt).sqrt()
                };
                if xr > 0.7 * length {
                    xr = 0.7 * length;
                    carried = ligament_tension(kt, xr, xr);
                }
                l0 = length - xr;
            }
            for (a, v) in d.iter().enumerate() {
                self.hold[3 * node + a] -= (v / length) * carried;
            }
            self.ligaments.push(Ligament { node, at, l0, kt, xr });
        }
    }

    fn reset(&mut self) {
        for a in [&mut self.v, &mut self.u, &mut self.w, &mut self.wall, &mut self.wall_slow] {
            a.fill(0.0);
        }
        self.link.fill(0.0);
        self.link_slow.fill(0.0);
        self.started = false;
    }

    fn step(&mut self, at: V3, r: &M3, h: f64) {
        for i in [0, 3, 6] {
            let turned = to_world(r, self.rest[i], self.rest[i + 1], self.rest[i + 2]);
            let now = [at[0] + turned[0], at[1] + turned[1], at[2] + turned[2]];
            if !self.started {
                self.p[i..i + 3].copy_from_slice(&now);
                self.base[i..i + 3].copy_from_slice(&now);
            }
            let (mut d, mut e) = ([0.0; 3], [0.0; 3]);
            for a in 0..3 {
                d[a] = self.p[i + a] - now[a];
                e[a] = self.v[i + a] - (now[a] - self.base[i + a]) / h;
            }
            self.base[i..i + 3].copy_from_slice(&now);
            self.u[i..i + 3].copy_from_slice(&to_region(r, d[0], d[1], d[2]));
            self.w[i..i + 3].copy_from_slice(&to_region(r, e[0], e[1], e[2]));
        }
        self.started = true;
        self.f = self.hold;
        for i in 0..3 {
            self.wall_force(i);
        }
        for j in 0..2 {
            self.link_force(j);
        }
        for l in &self.ligaments {
            ligament_force(l, &self.u, &self.w, &self.rest, self.mat.viscous, &mut self.f);
        }
        let back = r[5] * G;
        if back > 0.0 {
            for (i, m) in NODE_M.iter().enumerate() {
                self.f[3 * i] += self.sign * WALL_SLIDE * m * back;
            }
        }
        for i in [0, 3, 6] {
            let m = NODE_M[i / 3];
            let g = to_world(r, self.f[i], self.f[i + 1], self.f[i + 2]);
            self.v[i] += (g[0] / m) * h;
            self.v[i + 1] += (g[1] / m - G) * h;
            self.v[i + 2] += (g[2] / m) * h;
            let mut d = [0.0; 3];
            for a in 0..3 {
                self.p[i + a] += self.v[i + a] * h;
                d[a] = self.p[i + a] - self.base[i + a];
            }
            self.u[i..i + 3].copy_from_slice(&to_region(r, d[0], d[1], d[2]));
        }
    }

    fn wall_force(&mut self, i: usize) {
        let (q, m, o) = (&self.tilt, &self.mat, 3 * i);
        let k = WALL[i] * m.stiffness;
        let (mut square, mut spread) = (0.0, 0.0);
        let (mut e, mut rate, mut force) = ([0.0; 3], [0.0; 3], [0.0; 3]);
        for a in 0..3 {
            e[a] = q[3 * a] * self.u[o] + q[3 * a + 1] * self.u[o + 1] + q[3 * a + 2] * self.u[o + 2];
            rate[a] = q[3 * a] * self.w[o] + q[3 * a + 1] * self.w[o + 1] + q[3 * a + 2] * self.w[o + 2];
            square += e[a] * e[a];
            spread += (e[a] - self.wall_slow[o + a]) * (e[a] - self.wall_slow[o + a]);
        }
        let reach = 0.07 * m.size;
        let harder = 1.0 + (3.0 * square) / (reach * reach);
        let kd = m.k2 + (m.k_inf * 4.0 * spread) / (SPREAD * SPREAD * m.size * m.size);
        let out = Z_IN[i] + (Z_OUT[i] - Z_IN[i]) * smooth((e[2] + 0.003) / 0.006);
        let across = [1.5, WALL_Y[i], out];
        for a in 0..3 {
            let n = o + a;
            self.wall[n] += (e[a] - self.wall[n]) * m.fast;
            self.wall_slow[n] += (e[a] - self.wall_slow[n]) * m.slow;
            force[a] = -k
                * across[a]
                * (m.k_inf * harder * e[a]
                    + m.k1 * (e[a] - self.wall[n])
                    + kd * (e[a] - self.wall_slow[n])
                    + m.viscous * rate[a]);
        }
        for a in 0..3 {
            self.f[o + a] += q[a] * force[0] + q[3 + a] * force[1] + q[6 + a] * force[2];
        }
    }

    fn link_force(&mut self, j: usize) {
        let (m, a, b) = (&self.mat, 3 * j, 3 * j + 3);
        let k = LINK[j] * m.stiffness;
        let mut square = 0.0;
        let (mut e, mut force) = ([0.0; 3], [0.0; 3]);
        for c in 0..3 {
            e[c] = self.u[b + c] - self.u[a + c];
            square += e[c] * e[c];
        }
        let reach = 0.05 * m.size;
        let harder = 1.0 + (3.0 * square) / (reach * reach);
        let ry = (NODE_Y[j + 1] - NODE_Y[j]) * m.size;
        let rz = self.depth[j + 1] - self.depth[j];
        let length = (ry * ry + rz * rz).sqrt();
        let (ay, az) = (ry / length, rz / length);
        for c in 0..3 {
            let n = a + c;
            self.link_slow[n] += (e[c] - self.link_slow[n]) * m.slow;
            self.link[n] += (e[c] - self.link[n]) * m.fast;
            force[c] = -k
                * (m.k_inf * harder * e[c]
                    + m.k1 * (e[c] - self.link[n])
                    + m.k2 * (e[c] - self.link_slow[n])
                    + m.viscous * (self.w[b + c] - self.w[a + c]));
        }
        let mut along = -(1.0 - m.axial) * (force[1] * ay + force[2] * az);
        let crushed = -(e[1] * ay + e[2] * az) - (1.0 - LINK_MIN) * length;
        if crushed > 0.0 {
            along += k * 4.0 * crushed * (1.0 + crushed / (0.05 * length));
        }
        force[1] += ay * along;
        force[2] += az * along;
        for (c, v) in force.iter().enumerate() {
            self.f[b + c] += v;
            self.f[a + c] -= v;
        }
    }

    fn write(&mut self, gain: f64) -> [f64; SIDE_VALUES] {
        let shape = self.shape;
        let limit = 0.3 * shape.depth.min(shape.radius[0]).min(shape.radius[1]);
        let mut out = [0.0; SIDE_VALUES];
        for i in [0, 3, 6] {
            let (x, y, z) = (self.u[i] * gain, self.u[i + 1] * gain, self.u[i + 2] * gain);
            let m = (x * x + y * y + z * z).sqrt() / limit;
            let k = 1.0 / (1.0 + m * m * m * m).sqrt().sqrt();
            out[i] = x * k;
            out[i + 1] = y * k;
            out[i + 2] = z * k;
        }
        let (kx, ky, kz) = (out[6], out[7], 0.75 * shape.depth + out[8]);
        let length = (kx * kx + ky * ky + kz * kz).sqrt();
        out[9] = kx / length;
        out[10] = ky / length;
        out[11] = kz / length;
        out[12] = self.keep_volume(&out);
        out
    }

    /// The volume is a cubic in the correction, so its four numbers give an exact answer.
    fn keep_volume(&mut self, out: &[f64; SIDE_VALUES]) -> f64 {
        for (point, moved) in self.points.iter().zip(&mut self.moved) {
            let (offset, turned) = field_at(&self.shape, out, *point);
            *moved = ([point[0] + offset[0], point[1] + offset[1], point[2] + offset[2]], turned);
        }
        let (mut c0, mut c1, mut c2, mut c3) = (0.0, 0.0, 0.0, 0.0);
        for t in &self.triangles {
            let [a, b, c] = t.map(|i| i as usize);
            let ((p, d), (q, e), (s, f)) = (self.moved[a], self.moved[b], self.moved[c]);
            c0 += det(p, q, s) - det(self.points[a], self.points[b], self.points[c]);
            c1 += det(d, q, s) + det(p, e, s) + det(p, q, f);
            c2 += det(p, e, f) + det(d, q, f) + det(d, e, s);
            c3 += det(d, e, f);
        }
        let mut s = 0.0f64;
        for _ in 0..6 {
            let slope: f64 = c1 + s * (2.0 * c2 + 3.0 * s * c3);
            // Written so that a slope that is not a number also stops here.
            if slope.abs() > 1e-12 {
                s -= (c0 + s * (c1 + s * (c2 + s * c3))) / slope;
                s = s.clamp(-0.35, 0.35);
            } else {
                return 0.0;
            }
        }
        s
    }
}

fn ligament_force(l: &Ligament, u: &M3, w: &M3, rest: &M3, viscous: f64, f: &mut M3) {
    let o = 3 * l.node;
    let d = [l.at[0] - rest[o] - u[o], l.at[1] - rest[o + 1] - u[o + 1], l.at[2] - rest[o + 2] - u[o + 2]];
    let length = (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt();
    let x = length - l.l0;
    if x <= 0.0 {
        return;
    }
    let closing = (viscous * l.kt * (d[0] * w[o] + d[1] * w[o + 1] + d[2] * w[o + 2])) / length;
    let pull = (ligament_tension(l.kt, l.xr, x) - closing).max(0.0) / length;
    for (a, v) in d.iter().enumerate() {
        f[o + a] += v * pull;
    }
}

fn det(a: V3, b: V3, c: V3) -> f64 {
    a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])
}

/// Position, then rotation as x, y, z, w.
pub type Pose = [f64; 7];

#[derive(Clone, Copy, PartialEq)]
enum Known {
    Nothing,
    Pose,
    Speed,
}

/// Both sides of one character.
pub struct Solver {
    sides: [Side; 2],
    output: [f64; OUTPUT_VALUES],
    gain: f64,
    owed: f64,
    known: Known,
    gap: f64,
    last: Pose,
    before: Pose,
    speed: Pose,
}

impl Solver {
    /// Sides in order: the character's right, then left.
    pub fn new([right, left]: [SideInput; 2], params: &Params) -> Self {
        let mut solver = Solver {
            sides: [Side::new(-1.0, right), Side::new(1.0, left)],
            output: [0.0; OUTPUT_VALUES],
            gain: 1.0,
            owed: 0.0,
            known: Known::Nothing,
            gap: 0.0,
            last: [0.0; 7],
            before: [0.0; 7],
            speed: [0.0; 7],
        };
        solver.set_params(params);
        solver.write();
        solver
    }

    pub fn set_params(&mut self, params: &Params) {
        self.gain = params.gain;
        for side in &mut self.sides {
            side.configure(params, 1.0 / STEP_RATE);
        }
    }

    pub fn reset(&mut self) {
        for side in &mut self.sides {
            side.reset();
        }
        self.known = Known::Nothing;
        self.owed = 0.0;
        self.write();
    }

    pub fn output(&self) -> &[f64; OUTPUT_VALUES] {
        &self.output
    }

    /// Moves the region to a world pose, `seconds` after the last call. Returns the steps taken, 0 after a reset.
    pub fn advance(&mut self, pose: Pose, seconds: f64) -> u32 {
        let mut now = pose;
        if now.iter().any(|v| !v.is_finite()) {
            self.reset();
            return 0;
        }
        let dot: f64 = (3..7).map(|i| now[i] * self.last[i]).sum();
        let far: f64 = (0..3).map(|i| (now[i] - self.last[i]) * (now[i] - self.last[i])).sum();
        let in_time = (0.0..=MAX_GAP).contains(&seconds);
        let teleport_turn = ((50.0 * PI) / 180.0).cos();
        if self.known == Known::Nothing
            || !in_time
            || far > TELEPORT_METERS * TELEPORT_METERS
            || dot.abs() < teleport_turn
        {
            self.reset();
            self.last = now;
            self.speed = [0.0; 7];
            self.known = Known::Pose;
            return 0;
        }
        if seconds == 0.0 {
            return 0;
        }
        if dot < 0.0 {
            for v in &mut now[3..] {
                *v = -*v;
            }
        }
        let mut next = [0.0; 7];
        for i in 0..7 {
            let d = (now[i] - self.last[i]) / seconds;
            next[i] = if self.known == Known::Pose {
                d
            } else {
                d + ((d - (self.last[i] - self.before[i]) / self.gap) * seconds) / (seconds + self.gap)
            };
        }
        if self.known == Known::Pose {
            self.speed = next;
            for side in &mut self.sides {
                for i in 0..9 {
                    side.v[i] = next[i % 3];
                }
            }
        }
        let h = 1.0 / STEP_RATE;
        let mut t = h - self.owed;
        let mut steps = 0;
        while t <= seconds + 1e-9 {
            let a = (t / seconds).min(1.0);
            let (a2, a3) = (a * a, a * a * a);
            let (h00, h10) = (2.0 * a3 - 3.0 * a2 + 1.0, (a3 - 2.0 * a2 + a) * seconds);
            let (h01, h11) = (3.0 * a2 - 2.0 * a3, (a3 - a2) * seconds);
            let at = |i: usize| h00 * self.last[i] + h10 * self.speed[i] + h01 * now[i] + h11 * next[i];
            let (x, y, z, w) = (at(3), at(4), at(5), at(6));
            let n = 2.0 / (x * x + y * y + z * z + w * w);
            let r = [
                1.0 - n * (y * y + z * z),
                n * (x * y - z * w),
                n * (x * z + y * w),
                n * (x * y + z * w),
                1.0 - n * (x * x + z * z),
                n * (y * z - x * w),
                n * (x * z - y * w),
                n * (y * z + x * w),
                1.0 - n * (x * x + y * y),
            ];
            let p = [at(0), at(1), at(2)];
            for side in &mut self.sides {
                side.step(p, &r, h);
            }
            t += h;
            steps += 1;
        }
        self.owed = (seconds - (t - h)).max(0.0);
        if self.owed >= h {
            self.owed = 0.0;
        }
        self.before = self.last;
        self.last = now;
        self.speed = next;
        self.gap = seconds;
        self.known = Known::Speed;
        if self.sides.iter().any(|side| side.u.iter().any(|v| !v.is_finite())) {
            self.reset();
            return 0;
        }
        self.write();
        steps
    }

    fn write(&mut self) {
        for (side, out) in self.sides.iter_mut().zip(self.output.as_chunks_mut::<SIDE_VALUES>().0) {
            *out = side.write(self.gain);
        }
    }
}
