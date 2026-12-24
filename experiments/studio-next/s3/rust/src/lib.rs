//! Experiment S3. Ports of `apps/creator/src/photo/score.ts` (board, boardOverlap, partCells,
//! colorScores) and an outline renderer for a morphed body. Throwaway code.

pub struct Grid { pub x0: f64, pub x1: f64, pub y0: f64, pub y1: f64, pub step: f64 }
pub const BODY: Grid = Grid { x0: -0.62, x1: 0.62, y0: 1.28, y1: -0.02, step: 0.004 };
impl Grid {
    pub fn size(&self) -> (usize, usize) {
        (((self.x1 - self.x0) / self.step).round() as usize, ((self.y1 - self.y0).abs() / self.step).round() as usize)
    }
    fn down(&self) -> f64 { (self.y1 - self.y0).signum() }
    fn place(&self, w: usize, k: usize) -> (f64, f64) {
        (self.x0 + ((k % w) as f64 + 0.5) * self.step, self.y0 + self.down() * ((k / w) as f64 + 0.5) * self.step)
    }
}
pub struct Board { pub w: usize, pub h: usize, pub lab: Vec<f32>, pub mask: Vec<u8>, pub labels: Vec<u8> }

/// `m` maps the grid to pixels: px = m0*x + m1, py = m2*y + m3.
pub fn board(width: usize, height: usize, lab: &[f32], mask: &[u8], labels: &[u8], m: [f64; 4]) -> Board {
    let g = &BODY; let (w, h) = g.size();
    let mut o = Board { w, h, lab: vec![0.0; w * h * 3], mask: vec![2; w * h], labels: vec![0; w * h] };
    for j in 0..h {
        let y = (m[2] * (g.y0 + g.down() * (j as f64 + 0.5) * g.step) + m[3]).floor();
        if y < 0.0 || y >= height as f64 { continue; }
        for i in 0..w {
            let x = (m[0] * (g.x0 + (i as f64 + 0.5) * g.step) + m[1]).floor();
            if x < 0.0 || x >= width as f64 { continue; }
            let (k, s) = (j * w + i, y as usize * width + x as usize);
            o.mask[k] = (mask[s] != 0) as u8;
            o.labels[k] = labels[s];
            o.lab[3 * k..3 * k + 3].copy_from_slice(&lab[3 * s..3 * s + 3]);
        }
    }
    o
}
/// (both, either)
pub fn overlap(a: &[u8], b: &[u8]) -> (u32, u32) {
    let (mut both, mut either) = (0u32, 0u32);
    for (a, b) in a.chunks(128).zip(b.chunks(128)) {
        let (mut p, mut q) = (0u8, 0u8);
        for (&a, &b) in a.iter().zip(b) {
            let ok = (a != 2) as u8 & (b != 2) as u8;
            p += a & b & ok; q += (a | b) & ok;
        }
        both += p as u32; either += q as u32;
    }
    (both, either)
}
type Lab = [f32; 3];
fn dist(p: Lab, q: Lab, light: f64) -> f64 {
    let d = |i: usize| p[i] as f64 - q[i] as f64;
    ((d(0) * light).powi(2) + d(1).powi(2) + d(2).powi(2)).sqrt()
}
fn at(lab: &[f32], k: usize) -> Lab { [lab[3 * k], lab[3 * k + 1], lab[3 * k + 2]] }

/// Parts: skin, hair, undercut, jacket, collar, trousers, boots.
pub fn part_cells(b: &Board, colors: &[Lab; 7], chin: f64) -> [Vec<u32>; 7] {
    let mut out: [Vec<u32>; 7] = Default::default();
    let w = b.w;
    for k in 0..b.mask.len() {
        if b.mask[k] != 1 { continue; }
        let on = |k: Option<usize>| k.and_then(|k| b.mask.get(k)) == Some(&1);
        if !(on(Some(k + 1)) && on(k.checked_sub(1)) && on(Some(k + w)) && on(k.checked_sub(w))) { continue; }
        let (x, y) = BODY.place(w, k); let c = at(&b.lab, k); let l = b.labels[k];
        let near = |p: usize, limit: f64| dist(c, colors[p], 0.5) < limit;
        let part = if l == 1 { 1 } else if l == 2 { 2 }
            else if (l == 3 || l == 0) && near(0, 12.0) { 0 }
            else if y > chin - 0.16 && y < chin + 0.02 && x.abs() < 0.18 && near(4, 20.0) { 4 }
            else if y > 0.58 && y < chin && near(3, 18.0) { 3 }
            else if y > 0.17 && y < 0.42 && near(5, 18.0) { 5 }
            else if y > 0.012 && y < 0.09 && near(6, 20.0) { 6 } else { continue };
        out[part].push(k as u32);
    }
    let least = b.mask.len() as f64 * 0.0004;
    for v in &mut out { if (v.len() as f64) < least { v.clear(); } }
    out
}
fn typical(mut c: Vec<Lab>) -> Lab {
    // Two selections replace the full sort. Ties in lightness are broken by position, as a stable sort does.
    let n = c.len(); let a = (0.1 * n as f64).floor() as usize; let b = ((0.9 * n as f64).ceil() as usize).max(a + 1);
    c.sort_by(|p, q| p[0].total_cmp(&q[0]));
    let part = &c[a..b.min(n)];
    let mid = ((0.5 * (part.len() - 1) as f64) + 0.5).floor() as usize;
    let mut ch: Vec<f32> = Vec::with_capacity(part.len());
    [0, 1, 2].map(|i| { ch.clear(); ch.extend(part.iter().map(|c| c[i])); *ch.select_nth_unstable_by(mid, |a, b| a.total_cmp(b)).1 })
}
pub fn color_scores(goal: &Board, got: &Board, cells: &[Vec<u32>; 7]) -> [f64; 7] {
    let mut out = [-1.0; 7];
    for (i, list) in cells.iter().enumerate() {
        if list.is_empty() { continue; }
        let shared: Vec<usize> = list.iter().map(|&k| k as usize).filter(|&k| got.mask[k] == 1).collect();
        if (shared.len() as f64) < 0.25 * list.len() as f64 || shared.is_empty() { continue; }
        let t = |b: &Board| typical(shared.iter().map(|&k| at(&b.lab, k)).collect());
        out[i] = dist(t(goal), t(got), 1.0);
    }
    out
}

pub struct Mesh { pub base: Vec<f32>, pub targets: Vec<f32>, pub count: usize, pub index: Vec<u32> }
impl Mesh {
    /// Takes xyz xyz and keeps x x y y z z.
    pub fn new(base: &[f32], targets: &[f32], index: Vec<u32>) -> Self {
        let split = |v: &[f32]| (0..3).flat_map(|c| v.iter().skip(c).step_by(3).copied()).collect::<Vec<f32>>();
        Mesh { base: split(base), targets: targets.chunks(base.len()).flat_map(split).collect(), count: targets.len() / base.len(), index }
    }
}
/// Perspective camera on the z axis looking at (x, y, z) with an 8 degree field, as CharacterStage does.
#[derive(Clone, Copy)]
pub struct Window { pub x: f32, pub y: f32, pub z: f32, pub half: f32 }

pub fn outline(m: &Mesh, weights: &[f32], win: Window, size: usize, pos: &mut Vec<f32>, mask: &mut Vec<u8>) {
    // One run each of x, y and z, so the compiler can use vector instructions.
    let n = m.base.len(); let c = n / 3;
    pos.clear(); pos.extend_from_slice(&m.base);
    for (t, &w) in weights.iter().enumerate() { if w != 0.0 {
        for (p, d) in pos.iter_mut().zip(&m.targets[t * n..(t + 1) * n]) { *p += w * d; }
    } }
    let d = win.half / (4f32.to_radians()).tan(); let s = size as f32 * 0.5; let near = d / win.half * s;
    let (xs, rest) = pos.split_at_mut(c); let (ys, zs) = rest.split_at_mut(c);
    for ((x, y), z) in xs.iter_mut().zip(ys.iter_mut()).zip(zs.iter()) {
        let k = near / (d + win.z - z);
        *x = (*x - win.x) * k + s; *y = s - (*y - win.y) * k;
    }
    mask.clear(); mask.resize(size * size, 0);
    let (xs, ys) = (&pos[..c], &pos[c..2 * c]);
    for t in m.index.chunks_exact(3) { fill(xs, ys, t, size, mask); }
}
#[inline]
fn fill(x: &[f32], y: &[f32], t: &[u32], size: usize, mask: &mut [u8]) {
    let v = |i: usize| { let k = t[i] as usize; (x[k], y[k]) };
    let (a, b, c) = (v(0), v(1), v(2));
    let y0 = (a.1.min(b.1).min(c.1) - 0.5).ceil().max(0.0); let y1 = (a.1.max(b.1).max(c.1) - 0.5).ceil().min(size as f32);
    let mut y = y0;
    while y < y1 {
        let yc = y + 0.5; let (mut l, mut r) = (f32::MAX, f32::MIN);
        for (p, q) in [(a, b), (b, c), (c, a)] {
            if (p.1 <= yc) != (q.1 <= yc) { let x = p.0 + (yc - p.1) * (q.0 - p.0) / (q.1 - p.1); l = l.min(x); r = r.max(x); }
        }
        let (i0, i1) = ((l - 0.5).ceil().max(0.0) as usize, (r - 0.5).ceil().clamp(0.0, size as f32) as usize);
        if i0 < i1 { let row = y as usize * size; mask[row + i0..row + i1].fill(1); }
        y += 1.0;
    }
}
pub fn fit_error(m: &Mesh, w: &[f32], win: Window, size: usize, goal: &[u8], pos: &mut Vec<f32>, mask: &mut Vec<u8>) -> f64 {
    outline(m, w, win, size, pos, mask);
    let (a, b) = overlap(goal, mask); 1.0 - a as f64 / b.max(1) as f64
}
/// Port of `descend` in search.ts.
pub fn descend(start: &[f64], step: f64, finest: f64, mut error: impl FnMut(&[f64]) -> f64) -> (Vec<f64>, f64, u32) {
    let (mut best, mut tries, mut scale) = (start.to_vec(), 1, vec![step; start.len()]);
    let mut low = error(&best);
    loop {
        let mut moved = false;
        for i in 0..best.len() { for sign in [1.0, -1.0] {
            let (mut reach, mut better) = (scale[i], false);
            loop {
                // Math.round rounds halves up.
                let value = (((best[i] + sign * reach) * 1000.0 + 0.5).floor() / 1000.0).clamp(0.0, 1.0);
                if value == best[i] { break; }
                let mut next = best.clone(); next[i] = value;
                let e = error(&next); tries += 1;
                if !(e < low - 1e-4) { break; }
                best = next; low = e; better = true; moved = true; reach *= 1.5;
            }
            if better { break; }
        } }
        if !moved {
            if scale.iter().all(|&s| s <= finest) { return (best, low, tries); }
            for s in &mut scale { *s = finest.max(*s / 2.0); }
        }
    }
}

// ---- Flat interface for WebAssembly ----
use std::cell::RefCell;
#[derive(Default)]
struct State { goal: Option<Board>, got: Option<Board>, cells: [Vec<u32>; 7], mesh: Option<Mesh>, target: Vec<u8>, pos: Vec<f32>, mask: Vec<u8> }
thread_local!(static S: RefCell<State> = RefCell::default());
#[no_mangle] pub extern "C" fn alloc(bytes: usize) -> *mut u8 { let mut v = Vec::<u64>::with_capacity(bytes / 8 + 1); let p = v.as_mut_ptr(); std::mem::forget(v); p as *mut u8 }
/// # Safety: pointers come from `alloc`.
unsafe fn sl<'a, T>(p: *const T, n: usize) -> &'a [T] { std::slice::from_raw_parts(p, n) }
#[no_mangle] pub unsafe extern "C" fn w_board(which: u32, w: usize, h: usize, lab: *const f32, mask: *const u8, labels: *const u8, m0: f64, m1: f64, m2: f64, m3: f64) {
    let b = board(w, h, sl(lab, w * h * 3), sl(mask, w * h), sl(labels, w * h), [m0, m1, m2, m3]);
    S.with_borrow_mut(|s| if which == 0 { s.goal = Some(b) } else { s.got = Some(b) });
}
#[no_mangle] pub extern "C" fn w_overlap() -> f64 { S.with_borrow(|s| { let (a, b) = overlap(&s.goal.as_ref().unwrap().mask, &s.got.as_ref().unwrap().mask); a as f64 / b as f64 }) }
#[no_mangle] pub unsafe extern "C" fn w_cells(colors: *const f32, chin: f64, counts: *mut u32) {
    let c = sl(colors, 21); let c: [Lab; 7] = std::array::from_fn(|i| at(c, i));
    S.with_borrow_mut(|s| { s.cells = part_cells(s.goal.as_ref().unwrap(), &c, chin); for i in 0..7 { *counts.add(i) = s.cells[i].len() as u32; } });
}
#[no_mangle] pub unsafe extern "C" fn w_colors(out: *mut f64) { S.with_borrow(|s| { let r = color_scores(s.goal.as_ref().unwrap(), s.got.as_ref().unwrap(), &s.cells); for (i, v) in r.iter().enumerate() { *out.add(i) = *v; } }) }
#[no_mangle] pub unsafe extern "C" fn w_mesh(base: *const f32, n: usize, targets: *const f32, count: usize, index: *const u32, ni: usize) {
    S.with_borrow_mut(|s| s.mesh = Some(Mesh::new(sl(base, n), sl(targets, n * count), sl(index, ni).to_vec())));
}
#[no_mangle] pub unsafe extern "C" fn w_outline(weights: *const f32, n: usize, x: f32, y: f32, z: f32, half: f32, size: usize) -> *const u8 {
    S.with_borrow_mut(|s| { let s = &mut *s; outline(s.mesh.as_ref().unwrap(), sl(weights, n), Window { x, y, z, half }, size, &mut s.pos, &mut s.mask); s.mask.as_ptr() })
}
#[no_mangle] pub unsafe extern "C" fn w_target(mask: *const u8, n: usize) { S.with_borrow_mut(|s| s.target = sl(mask, n).to_vec()) }
#[no_mangle] pub unsafe extern "C" fn w_step(weights: *const f32, n: usize, x: f32, y: f32, z: f32, half: f32, size: usize) -> f64 {
    S.with_borrow_mut(|s| { let s = &mut *s; fit_error(s.mesh.as_ref().unwrap(), sl(weights, n), Window { x, y, z, half }, size, &s.target, &mut s.pos, &mut s.mask) })
}
/// Fits all weights from zero. Writes the weights, then error and tries.
#[no_mangle] pub unsafe extern "C" fn w_fit(n: usize, x: f32, y: f32, z: f32, half: f32, size: usize, out: *mut f64) {
    S.with_borrow_mut(|s| { let s = &mut *s; let (m, g) = (s.mesh.as_ref().unwrap(), &s.target); let (pos, mask) = (&mut s.pos, &mut s.mask);
        let (v, e, t) = descend(&vec![0.0; n], 0.25, 0.03125, |w| { let w: Vec<f32> = w.iter().map(|&v| v as f32).collect(); fit_error(m, &w, Window { x, y, z, half }, size, g, pos, mask) });
        for (i, v) in v.iter().enumerate() { *out.add(i) = *v; } *out.add(n) = e; *out.add(n + 1) = t as f64; })
}
