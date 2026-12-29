//! Which pixels a figure covers, and where a second part (hair) is in front of it.
//!
//! `packages/mo-engine/src/outline.ts` is the reference and explains the samples. It keeps bits. Here the figure and the
//! second part each get a depth picture, and they are compared at the end: spans are only two or three pixels wide, so
//! what counts is having nothing to decide for each of them. The masks are equal pixel for pixel, which
//! `tests/unit/engine-parity.test.ts` checks.

mod lanes;

use lanes::{LANES, larger, smaller};

const NEAR: f64 = 0.1;
/// Twice, so that four rows from any start can be taken in one piece.
const ACROSS: [f64; 8] = [0.625, 0.125, 0.875, 0.375, 0.625, 0.125, 0.875, 0.375];

/// A square window on the scene. The angles come as cosine and sine, so that every platform draws the same.
#[derive(Clone, Copy, Debug)]
pub struct Camera {
    pub at: [f64; 3],
    pub half: f64,
    pub distance: f64,
    /// Cosine, then sine.
    pub yaw: [f64; 2],
    pub pitch: [f64; 2],
    /// Steps a pixel that corners are rounded to. 0 is off.
    pub snap: f64,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Part {
    All,
    Front,
}

/// One over the distance of the nearest surface at each sample, 0 where there is none.
struct Depth {
    samples: Vec<f32>,
    /// Rows that may hold something.
    from: usize,
    to: usize,
}

pub struct Canvas {
    size: usize,
    /// Samples from one row to the next. Room for one group more than the picture is wide.
    stride: usize,
    figure: Depth,
    second: Depth,
    points: Vec<[f64; 3]>,
    pixels: Vec<u8>,
}

/// A triangle, as what is needed to find the span of each row and the depth along it.
struct Edges {
    ax: f64,
    ay: f64,
    aq: f64,
    bx: f64,
    by: f64,
    qx: f64,
    qy: f64,
    long: f64,
    upper: f64,
    lower: f64,
    turned: bool,
    wide: f64,
}

/// For each row the first sample, the one after the last, and the depth at the left edge of the picture.
struct Spans {
    left: [i32; LANES],
    right: [i32; LANES],
    q0: [f64; LANES],
}

/// JavaScript's Math.round.
fn round(v: f64) -> f64 {
    (v + 0.5).floor()
}

impl Depth {
    fn new(rows: usize, stride: usize) -> Self {
        Depth { samples: vec![0.0; rows * stride], from: usize::MAX, to: 0 }
    }

    fn clear(&mut self, stride: usize) {
        if self.from < self.to {
            self.samples[self.from * stride..self.to * stride].fill(0.0);
        }
        (self.from, self.to) = (usize::MAX, 0);
    }

    #[inline]
    fn triangle(&mut self, size: usize, stride: usize, mut a: [f64; 3], mut b: [f64; 3], mut c: [f64; 3]) {
        // A corner behind the camera has 0 here.
        if !(a[2] > 0.0 && b[2] > 0.0 && c[2] > 0.0) {
            return;
        }
        // From top to bottom, so each row meets the long side a to c and one short side.
        if a[1] > b[1] {
            std::mem::swap(&mut a, &mut b);
        }
        if b[1] > c[1] {
            std::mem::swap(&mut b, &mut c);
        }
        if a[1] > b[1] {
            std::mem::swap(&mut a, &mut b);
        }
        let ([ax, ay, aq], [bx, by, bq], [cx, cyy, cq]) = (a, b, c);
        let j0 = larger(ay, 0.0).ceil();
        let j1 = smaller(cyy, 4.0 * size as f64).ceil();
        let area = (bx - ax) * (cyy - ay) - (cx - ax) * (by - ay);
        if j0 >= j1 || area == 0.0 {
            return;
        }
        let qx = ((bq - aq) * (cyy - ay) - (cq - aq) * (by - ay)) / area;
        let qy = ((cq - aq) * (bx - ax) - (bq - aq) * (cx - ax)) / area;
        let long = (cx - ax) / (cyy - ay);
        let upper = if by > ay { (bx - ax) / (by - ay) } else { 0.0 };
        let lower = if cyy > by { (cx - bx) / (cyy - by) } else { 0.0 };
        let (first, end, wide, turned) = (j0 as usize, j1 as usize, size as f64, area < 0.0);
        self.from = self.from.min(first);
        self.to = self.to.max(end);
        let across: &[f64; LANES] = ACROSS[first & 3..].first_chunk().expect("the table repeats");
        let edges = Edges { ax, ay, aq, bx, by, qx, qy, long, upper, lower, turned, wide };
        let mut start = first;
        while start < end {
            let Spans { left, right, q0 } = lanes::spans(&edges, start as f64, across);
            for k in 0..LANES.min(end - start) {
                let (at, count) = (left[k] as usize, right[k] - left[k]);
                let row = &mut self.samples[(start + k) * stride..][..stride];
                // Most spans fit one group. An empty one goes through it too, because skipping it costs more.
                lanes::nearer(row, at, count, q0[k], qx);
                let mut done = LANES as i32;
                while done < count {
                    lanes::nearer(row, at + done as usize, count - done, q0[k], qx);
                    done += LANES as i32;
                }
            }
            start += LANES;
        }
    }
}

impl Canvas {
    pub fn new(size: usize) -> Self {
        let stride = size + LANES;
        Canvas {
            size,
            stride,
            figure: Depth::new(4 * size, stride),
            second: Depth::new(4 * size, stride),
            points: Vec::new(),
            pixels: vec![0; size * size],
        }
    }

    pub fn clear(&mut self) {
        self.figure.clear(self.stride);
        self.second.clear(self.stride);
    }

    /// Keeps the figure and takes the second part away.
    pub fn clear_front(&mut self) {
        self.second.clear(self.stride);
    }

    pub fn draw_solid(&mut self, positions: &[f32], triangles: &[u32], camera: &Camera) {
        self.place(positions, camera);
        fill(&mut self.figure, self.size, self.stride, &self.points, triangles);
    }

    /// Draws the second part, which shows where it is in front of the figure.
    pub fn draw_front(&mut self, positions: &[f32], triangles: &[u32], camera: &Camera) {
        self.place(positions, camera);
        fill(&mut self.second, self.size, self.stride, &self.points, triangles);
    }

    /// Pixels, 1 or 0, row by row. `mirror` swaps left and right.
    pub fn read(&mut self, part: Part, mirror: bool) -> &[u8] {
        let (size, stride) = (self.size, self.stride);
        let (mut from, mut to) = (self.second.from, self.second.to);
        if part == Part::All {
            (from, to) = (from.min(self.figure.from), to.max(self.figure.to));
        }
        for (j, out) in self.pixels.chunks_exact_mut(size).enumerate() {
            if 4 * j + 4 <= from || 4 * j >= to {
                out.fill(0);
                continue;
            }
            let figure = rows(&self.figure.samples, j, size, stride);
            let second = rows(&self.second.samples, j, size, stride);
            // Two of the four samples are enough.
            match part {
                Part::All => vote(out, figure, second, |f, s| (f > 0.0) | (s > 0.0)),
                Part::Front => vote(out, figure, second, |f, s| s > f),
            }
            if mirror {
                out.reverse();
            }
        }
        &self.pixels
    }

    fn place(&mut self, positions: &[f32], camera: &Camera) {
        let s = self.size as f64 / 2.0;
        let scale = (s * camera.distance) / camera.half;
        let ([cy, sy], [cp, sp], snap) = (camera.yaw, camera.pitch, camera.snap);
        let fine = snap / 4.0;
        self.points.clear();
        self.points.extend(positions.as_chunks::<3>().0.iter().map(|v| {
            let dx = f64::from(v[0]) - camera.at[0];
            let dy = f64::from(v[1]) - camera.at[1];
            let dz = f64::from(v[2]) - camera.at[2];
            let across = cy * dx + sy * dz;
            let back = -sy * dx + cy * dz;
            let up = cp * dy - sp * back;
            let near = sp * dy + cp * back;
            let away = camera.distance - near;
            // Also leaves out a point that is not a number.
            if away >= NEAR {
                let q = 1.0 / away;
                let (mut x, mut y) = (s + across * scale * q, 4.0 * (s - up * scale * q) - 0.5);
                if snap > 0.0 {
                    x = round(x * snap) / snap;
                    y = round((y + 0.5) * fine) / fine - 0.5;
                }
                [x, y, q]
            } else {
                [0.0; 3]
            }
        }));
    }
}

/// The four sample rows of a pixel row.
#[inline(always)]
fn rows(samples: &[f32], j: usize, size: usize, stride: usize) -> [&[f32]; 4] {
    [0, 1, 2, 3].map(|k| &samples[(4 * j + k) * stride..][..size])
}

#[inline(always)]
fn vote(out: &mut [u8], figure: [&[f32]; 4], second: [&[f32]; 4], on: impl Fn(f32, f32) -> bool) {
    let n = out.len();
    let ([a, b, c, d], [e, f, g, h]) = (figure.map(|r| &r[..n]), second.map(|r| &r[..n]));
    for i in 0..n {
        let votes = on(a[i], e[i]) as i32 + on(b[i], f[i]) as i32 + on(c[i], g[i]) as i32 + on(d[i], h[i]) as i32;
        out[i] = (votes >= 2) as u8;
    }
}

fn fill(depth: &mut Depth, size: usize, stride: usize, points: &[[f64; 3]], triangles: &[u32]) {
    let get = |i: u32| points.get(i as usize).copied().unwrap_or([0.0; 3]);
    for t in triangles.as_chunks::<3>().0 {
        depth.triangle(size, stride, get(t[0]), get(t[1]), get(t[2]));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const CAMERA: Camera =
        Camera { at: [0.0; 3], half: 0.5, distance: 7.0, yaw: [1.0, 0.0], pitch: [1.0, 0.0], snap: 0.0 };

    /// A square of half width `h`.
    fn square(x: f32, y: f32, z: f32, h: f32) -> [f32; 12] {
        [x - h, y - h, z, x + h, y - h, z, x + h, y + h, z, x - h, y + h, z]
    }
    const TWO: [u32; 6] = [0, 1, 2, 0, 2, 3];

    fn count(pixels: &[u8]) -> usize {
        pixels.iter().filter(|&&v| v == 1).count()
    }

    #[test]
    fn covers_the_right_pixels_and_hides_what_is_behind() {
        let mut canvas = Canvas::new(100);
        canvas.draw_solid(&square(0.0, 0.0, 0.0, 0.25), &TWO, &CAMERA);
        assert_eq!(count(canvas.read(Part::All, false)), 2500);
        canvas.draw_front(&square(0.0, 0.0, -0.1, 0.1), &TWO, &CAMERA);
        assert_eq!(count(canvas.read(Part::Front, false)), 0);
        canvas.draw_front(&square(0.0, 0.0, 0.1, 0.1), &TWO, &CAMERA);
        assert!(count(canvas.read(Part::Front, false)) >= 400);
        assert_eq!(count(canvas.read(Part::All, false)), 2500);
        canvas.clear_front();
        assert_eq!(count(canvas.read(Part::Front, false)), 0);
        canvas.clear();
        assert_eq!(count(canvas.read(Part::All, false)), 0);
    }

    #[test]
    fn mirrors_and_ignores_what_it_cannot_draw() {
        let mut canvas = Canvas::new(70);
        canvas.draw_solid(&square(0.3, 0.0, 0.0, 0.1), &TWO, &CAMERA);
        let right = canvas.read(Part::All, false).to_vec();
        let mirrored = canvas.read(Part::All, true).to_vec();
        assert!(right[35 * 70 + 56] == 1 && right[35 * 70 + 13] == 0);
        assert!(mirrored[35 * 70 + 56] == 0 && mirrored[35 * 70 + 13] == 1);
        canvas.clear();
        canvas.draw_solid(&square(0.0, 0.0, 8.0, 0.1), &TWO, &CAMERA);
        canvas.draw_solid(&square(f32::NAN, 0.0, 0.0, 0.1), &TWO, &CAMERA);
        canvas.draw_solid(&square(0.0, 0.0, 0.0, 0.1), &[0, 1, 99], &CAMERA);
        canvas.draw_solid(&square(9.0, 0.0, 0.0, 0.1), &TWO, &CAMERA);
        assert_eq!(count(canvas.read(Part::All, false)), 0);
    }
}
