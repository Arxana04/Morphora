use std::time::Instant;
fn main() {
    let mut p = s5::Player::new(); for _ in 0..200 { p.step(); } let mut sum = 0.0;
    let mut t: Vec<f64> = (0..3000).map(|_| { let s = Instant::now(); sum += p.step(); s.elapsed().as_secs_f64() * 1e3 }).collect(); t.sort_by(f64::total_cmp);
    println!("{{\"meshes\":120,\"vertices\":{},\"median\":{:.4},\"p99\":{:.4},\"sum\":{sum}}}", 120 * 15 * 15, t[1500], t[2970]);
}
