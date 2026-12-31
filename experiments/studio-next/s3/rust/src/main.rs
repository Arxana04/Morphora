//! Reads the sample written by run.mjs and prints the same measurements as JSON.
use s3::*; use std::{fs, hint::black_box, time::Instant};
fn f32s(p: &str) -> Vec<f32> { fs::read(p).unwrap().chunks_exact(4).map(|b| f32::from_le_bytes(b.try_into().unwrap())).collect() }
fn u32s(p: &str) -> Vec<u32> { fs::read(p).unwrap().chunks_exact(4).map(|b| u32::from_le_bytes(b.try_into().unwrap())).collect() }
fn time<T>(n: usize, mut f: impl FnMut() -> T) -> f64 {
    for _ in 0..n / 5 + 1 { black_box(f()); }
    let mut t: Vec<f64> = (0..n).map(|_| { let s = Instant::now(); black_box(f()); s.elapsed().as_secs_f64() * 1e3 }).collect();
    t.sort_by(f64::total_cmp); t[n / 2]
}
fn main() {
    let d = std::env::args().nth(1).unwrap(); let p = |n: &str| format!("{d}/{n}");
    let meta = f32s(&p("meta.f32")); let (w, h) = (meta[0] as usize, meta[1] as usize);
    let map: Vec<f64> = fs::read(p("map.f64")).unwrap().chunks_exact(8).map(|b| f64::from_le_bytes(b.try_into().unwrap())).collect();
    let m = [map[0], map[1], map[2], map[3]]; let chin = map[4];
    let load = |s: &str| (f32s(&p(&format!("{s}.lab"))), fs::read(p(&format!("{s}.mask"))).unwrap(), fs::read(p(&format!("{s}.labels"))).unwrap());
    let (a, b) = (load("goal"), load("got")); let c = f32s(&p("colors.f32")); let colors: [[f32; 3]; 7] = std::array::from_fn(|i| [c[3 * i], c[3 * i + 1], c[3 * i + 2]]);
    let mk = |s: &(Vec<f32>, Vec<u8>, Vec<u8>)| board(w, h, &s.0, &s.1, &s.2, m);
    let (goal, got) = (mk(&a), mk(&b)); let cells = part_cells(&goal, &colors, chin); let o = overlap(&goal.mask, &got.mask);
    let mesh = Mesh::new(&f32s(&p("base.f32")), &f32s(&p("targets.f32")), u32s(&p("index.u32")));
    let n = mesh.targets.len() / mesh.base.len(); let win = Window { x: meta[2], y: meta[3], z: meta[4], half: meta[5] }; let size = meta[6] as usize;
    let target = fs::read(p("target.mask")).unwrap(); let truth = f32s(&p("truth.f32"));
    let (mut pos, mut mask) = (vec![], vec![]);
    let step = time(300, || fit_error(&mesh, &truth, win, size, &target, &mut pos, &mut mask));
    let mut fit = (vec![], 0.0, 0);
    let whole = time(5, || fit = descend(&vec![0.0; n], 0.25, 0.03125, |v| { let v: Vec<f32> = v.iter().map(|&x| x as f32).collect(); fit_error(&mesh, &v, win, size, &target, &mut pos, &mut mask) }));
    let eight = time(100, || std::thread::scope(|s| { let hs: Vec<_> = (0..8).map(|_| s.spawn(|| { let (mut p, mut m) = (vec![], vec![]); let mut e = 0.0; for _ in 0..8 { e = fit_error(&mesh, &truth, win, size, &target, &mut p, &mut m); } e })).collect(); hs.into_iter().map(|h| h.join().unwrap()).sum::<f64>() })) / 64.0;
    println!("{{\"board\":{},\"overlap\":{},\"cells\":{},\"colors\":{},\"fitStep\":{},\"fitStep8Threads\":{},\"fitWhole\":{},\"results\":{{\"overlap\":{},\"counts\":{:?},\"colors\":{:?},\"fit\":{:?},\"fitError\":{},\"tries\":{}}}}}",
        time(200, || mk(&b)), time(2000, || overlap(black_box(&goal.mask), black_box(&got.mask))), time(200, || part_cells(&goal, &colors, chin)), time(200, || color_scores(&goal, &got, &cells)),
        step, eight, whole, o.0 as f64 / o.1 as f64, cells.iter().map(|v| v.len()).collect::<Vec<_>>(), color_scores(&goal, &got, &cells), fit.0, fit.1, fit.2);
}
