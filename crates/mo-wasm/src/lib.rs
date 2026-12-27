//! Browser bindings. `packages/mo-engine/src/engine.ts` is the other side.
//!
//! Plain numbers go in and out, so no binding generator is needed. The page asks for room for its input, writes there, and
//! calls. The only `unsafe` is the attribute that keeps a function's name.
#![allow(unsafe_code)]

use mo_fit::outline::{Camera, Canvas, Part};
use mo_sim::tissue::{OUTPUT_VALUES, Params, Shape, SideInput, Solver};
use std::cell::RefCell;

/// Raise this whenever a function below changes. The page refuses any other number.
const VERSION: u32 = 1;

#[derive(Default)]
struct State {
    numbers: Vec<f64>,
    floats: Vec<f32>,
    indices: Vec<u32>,
    solvers: Vec<Option<Solver>>,
    canvases: Vec<Option<Canvas>>,
}

thread_local!(static STATE: RefCell<State> = RefCell::default());

fn with<T>(run: impl FnOnce(&mut State) -> T) -> T {
    STATE.with_borrow_mut(run)
}

fn put<T>(all: &mut Vec<Option<T>>, item: T) -> usize {
    let free = all.iter().position(Option::is_none).unwrap_or_else(|| {
        all.push(None);
        all.len() - 1
    });
    all[free] = Some(item);
    free
}

fn room<T: Clone + Default>(all: &mut Vec<T>, n: usize) -> *const T {
    all.resize(n, T::default());
    all.as_ptr()
}

fn triples<T: Copy, U>(all: &[T], to: impl Fn([T; 3]) -> U) -> Vec<U> {
    all.as_chunks::<3>().0.iter().map(|v| to(*v)).collect()
}

fn params(n: &[f64]) -> Params {
    Params { frequency: n[0], damping: n[1], axial: n[2], upper: n[3], inner: n[4], lower: n[5], gain: n[6] }
}

#[unsafe(no_mangle)]
pub extern "C" fn version() -> u32 {
    VERSION
}

/// Room for input. It stays valid until the next call to the same function, or until memory grows.
#[unsafe(no_mangle)]
pub extern "C" fn numbers(n: usize) -> *const f64 {
    with(|s| room(&mut s.numbers, n))
}
#[unsafe(no_mangle)]
pub extern "C" fn floats(n: usize) -> *const f32 {
    with(|s| room(&mut s.floats, n))
}
#[unsafe(no_mangle)]
pub extern "C" fn indices(n: usize) -> *const u32 {
    with(|s| room(&mut s.indices, n))
}

/// `numbers`: 7 settings, then for each side centre, radius, depth and volume (8), then the skin points of both sides.
/// `indices`: the triangles of both sides. The arguments say how many values belong to the right side.
#[unsafe(no_mangle)]
pub extern "C" fn tissue_new(right_points: usize, right_triangles: usize) -> usize {
    with(|s| {
        let shape =
            |n: &[f64]| Shape { centre: [n[0], n[1], n[2]], radius: [n[3], n[4], n[5]], depth: n[6], volume: n[7] };
        let (points, triangles) = (s.numbers[23..].split_at(right_points), s.indices.split_at(right_triangles));
        let side = |shape, points: &[f64], indices: &[u32]| SideInput {
            shape,
            points: triples(points, |v| v),
            triangles: triples(indices, |v| v),
        };
        let sides = [
            side(shape(&s.numbers[7..15]), points.0, triangles.0),
            side(shape(&s.numbers[15..23]), points.1, triangles.1),
        ];
        put(&mut s.solvers, Solver::new(sides, &params(&s.numbers)))
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn tissue_free(id: usize) {
    with(|s| s.solvers[id] = None);
}
/// Takes the 7 settings from `numbers`.
#[unsafe(no_mangle)]
pub extern "C" fn tissue_params(id: usize) {
    with(|s| {
        if let Some(solver) = &mut s.solvers[id] {
            solver.set_params(&params(&s.numbers));
        }
    });
}
#[unsafe(no_mangle)]
pub extern "C" fn tissue_reset(id: usize) {
    with(|s| {
        if let Some(solver) = &mut s.solvers[id] {
            solver.reset();
        }
    });
}
/// Takes a pose (7) and the seconds from `numbers`, and puts the result back at their start.
#[unsafe(no_mangle)]
pub extern "C" fn tissue_advance(id: usize) -> u32 {
    with(|s| {
        let State { solvers, numbers, .. } = s;
        let Some(solver) = &mut solvers[id] else { return 0 };
        let mut pose = [0.0; 7];
        pose.copy_from_slice(&numbers[..7]);
        let steps = solver.advance(pose, numbers[7]);
        numbers[..OUTPUT_VALUES].copy_from_slice(solver.output());
        steps
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn outline_new(size: usize) -> usize {
    with(|s| put(&mut s.canvases, Canvas::new(size)))
}
#[unsafe(no_mangle)]
pub extern "C" fn outline_free(id: usize) {
    with(|s| s.canvases[id] = None);
}
#[unsafe(no_mangle)]
pub extern "C" fn outline_clear(id: usize, all: bool) {
    with(|s| {
        if let Some(canvas) = &mut s.canvases[id] {
            if all { canvas.clear() } else { canvas.clear_front() }
        }
    });
}
/// Takes positions from `floats`, triangles from `indices` and the camera (10) from `numbers`.
#[unsafe(no_mangle)]
pub extern "C" fn outline_draw(id: usize, front: bool) {
    with(|s| {
        let State { canvases, numbers: n, floats, indices, .. } = s;
        let Some(canvas) = &mut canvases[id] else { return };
        let camera = Camera {
            at: [n[0], n[1], n[2]],
            half: n[3],
            distance: n[4],
            yaw: [n[5], n[6]],
            pitch: [n[7], n[8]],
            snap: n[9],
        };
        if front { canvas.draw_front(floats, indices, &camera) } else { canvas.draw_solid(floats, indices, &camera) }
    });
}
/// Where the pixels are. Valid until the next call for this canvas, or until memory grows.
#[unsafe(no_mangle)]
pub extern "C" fn outline_read(id: usize, front: bool, mirror: bool) -> *const u8 {
    with(|s| match &mut s.canvases[id] {
        Some(canvas) => canvas.read(if front { Part::Front } else { Part::All }, mirror).as_ptr(),
        None => std::ptr::null(),
    })
}
