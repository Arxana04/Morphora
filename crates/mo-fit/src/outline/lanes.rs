//! The two inner loops of the outline renderer, four rows or samples at a time. The WebAssembly version uses 128-bit SIMD
//! by name, because the compiler does not find it. Both do the same arithmetic, and a test compares them with TypeScript.
use super::{Edges, Spans};

/// Rows, and samples, that are worked on together.
pub const LANES: usize = 4;

// The standard min and max also handle values that are not numbers, which costs more than the comparison.
#[inline(always)]
pub fn larger(a: f64, b: f64) -> f64 {
    if a > b { a } else { b }
}
#[inline(always)]
pub fn smaller(a: f64, b: f64) -> f64 {
    if a < b { a } else { b }
}

#[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
pub use portable::{nearer, spans};
#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
pub use simd::{nearer, spans};

#[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
mod portable {
    use super::*;

    #[inline(always)]
    pub fn spans(e: &Edges, start: f64, across: &[f64; LANES]) -> Spans {
        let mut out = Spans { left: [0; LANES], right: [0; LANES], q0: [0.0; LANES] };
        for (k, ox) in across.iter().enumerate() {
            let j = start + k as f64;
            let v0 = e.ax + (j - e.ay) * e.long;
            let v1 = if j < e.by { e.ax + (j - e.ay) * e.upper } else { e.bx + (j - e.by) * e.lower };
            let (l, r) = if e.turned { (v1, v0) } else { (v0, v1) };
            out.left[k] = smaller(larger((l - ox).ceil(), 0.0), e.wide) as i32;
            out.right[k] = smaller((r - ox).ceil(), e.wide) as i32;
            out.q0[k] = e.aq + e.qx * (ox - e.ax) + e.qy * (j - e.ay);
        }
        out
    }

    /// Keeps the nearer surface for the first `count` samples from `at`, at most one group.
    #[inline(always)]
    pub fn nearer(row: &mut [f32], at: usize, count: i32, q0: f64, qx: f64) {
        let Some(group) = row.get_mut(at..at + LANES) else { return };
        for (n, d) in group.iter_mut().enumerate() {
            let q = if (n as i32) < count { (q0 + qx * (at + n) as f64) as f32 } else { 0.0 };
            *d = if q > *d { q } else { *d };
        }
    }
}

#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
mod simd {
    use super::*;
    use core::arch::wasm32::*;

    #[inline(always)]
    pub fn spans(e: &Edges, start: f64, across: &[f64; LANES]) -> Spans {
        let s = f64x2_splat;
        let pair = |k: usize| {
            let (j, ox) = (f64x2(start + k as f64, start + k as f64 + 1.0), f64x2(across[k], across[k + 1]));
            let down = f64x2_sub(j, s(e.ay));
            let v0 = f64x2_add(s(e.ax), f64x2_mul(down, s(e.long)));
            let above = f64x2_add(s(e.ax), f64x2_mul(down, s(e.upper)));
            let below = f64x2_add(s(e.bx), f64x2_mul(f64x2_sub(j, s(e.by)), s(e.lower)));
            let v1 = v128_bitselect(above, below, f64x2_lt(j, s(e.by)));
            let (l, r) = if e.turned { (v1, v0) } else { (v0, v1) };
            let l = f64x2_pmin(s(e.wide), f64x2_pmax(s(0.0), f64x2_ceil(f64x2_sub(l, ox))));
            let r = f64x2_pmin(s(e.wide), f64x2_ceil(f64x2_sub(r, ox)));
            let q = f64x2_add(f64x2_add(s(e.aq), f64x2_mul(s(e.qx), f64x2_sub(ox, s(e.ax)))), f64x2_mul(s(e.qy), down));
            (i32x4_trunc_sat_f64x2_zero(l), i32x4_trunc_sat_f64x2_zero(r), q)
        };
        let ((l0, r0, q0), (l1, r1, q1)) = (pair(0), pair(2));
        let mut out = Spans { left: [0; LANES], right: [0; LANES], q0: [0.0; LANES] };
        let (low, high) = out.q0.split_at_mut(2);
        store(&mut out.left, both(l0, l1));
        store(&mut out.right, both(r0, r1));
        store(low, q0);
        store(high, q1);
        out
    }

    /// Keeps the nearer surface for the first `count` samples from `at`, at most one group.
    #[inline(always)]
    pub fn nearer(row: &mut [f32], at: usize, count: i32, q0: f64, qx: f64) {
        let Some(group) = row.get_mut(at..at + LANES) else { return };
        let (q0, qx, at) = (f64x2_splat(q0), f64x2_splat(qx), f64x2_splat(at as f64));
        let q = |n: v128| f32x4_demote_f64x2_zero(f64x2_add(q0, f64x2_mul(qx, f64x2_add(at, n))));
        let q = both(q(f64x2(0.0, 1.0)), q(f64x2(2.0, 3.0)));
        let wanted = v128_and(q, i32x4_lt(i32x4(0, 1, 2, 3), i32x4_splat(count)));
        let kept = f32x4_pmax(load(group), wanted);
        store(group, kept);
    }

    /// The low halves of two vectors. Written as a shuffle, the compiler would take the work before it apart.
    #[inline(always)]
    fn both(low: v128, high: v128) -> v128 {
        let up = i8x16(-1, -1, -1, -1, -1, -1, -1, -1, 0, 1, 2, 3, 4, 5, 6, 7);
        v128_or(low, i8x16_swizzle(high, up))
    }

    #[inline(always)]
    #[allow(unsafe_code)]
    fn load(from: &[f32]) -> v128 {
        assert!(from.len() >= 4);
        // SAFETY: four values of four bytes are there, and any alignment is allowed.
        unsafe { v128_load(from.as_ptr().cast()) }
    }

    #[inline(always)]
    #[allow(unsafe_code)]
    fn store<T: Copy>(to: &mut [T], value: v128) {
        assert!(size_of_val(to) >= 16);
        // SAFETY: sixteen bytes are there, and any alignment is allowed. T is i32, f32 or f64, which take any bits.
        unsafe { v128_store(to.as_mut_ptr().cast(), value) }
    }
}
