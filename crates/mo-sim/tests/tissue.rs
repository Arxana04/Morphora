//! The physics tests are in `tests/unit/tissue-physics.test.ts`, and run on this code too. These cover native use.
use mo_sim::tissue::{Params, SIDE_VALUES, Shape, SideInput, Solver, field_at};

/// A dome on a flat patch, seen from the front.
fn side(sign: f64) -> SideInput {
    let (radius, depth, rings, around) = (0.06f64, 0.055, 14u32, 28u32);
    let (outer, centre) = (radius * 1.75, [sign * 0.085, 0.0, 0.09]);
    let mut points = vec![[centre[0], centre[1], centre[2] + depth]];
    for r in 1..=rings {
        for a in 0..around {
            let d = outer * f64::from(r) / f64::from(rings);
            let angle = 2.0 * std::f64::consts::PI * f64::from(a) / f64::from(around);
            let height = if d < radius { depth * (1.0 - (d / radius).powi(2)).sqrt() } else { 0.0 };
            points.push([centre[0] + d * angle.cos(), centre[1] + d * angle.sin(), centre[2] + height]);
        }
    }
    let mut triangles: Vec<[u32; 3]> = (0..around).map(|a| [0, 1 + a, 1 + (a + 1) % around]).collect();
    for r in 0..rings - 1 {
        for a in 0..around {
            let (i, j) = (1 + r * around + a, 1 + r * around + (a + 1) % around);
            triangles.extend([[i, i + around, j], [j, i + around, j + around]]);
        }
    }
    let volume = 2.0 / 3.0 * std::f64::consts::PI * radius * radius * depth;
    SideInput { shape: Shape { centre, radius: [outer; 3], depth, volume }, points, triangles }
}

fn volume(points: &[[f64; 3]], triangles: &[[u32; 3]]) -> f64 {
    let six: f64 = triangles
        .iter()
        .map(|t| {
            let [a, b, c] = t.map(|i| points[i as usize]);
            a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])
        })
        .sum();
    six / 6.0
}

#[test]
fn walks_with_its_volume_and_comes_to_rest() {
    let mut solver = Solver::new([side(-1.0), side(1.0)], &Params::default());
    let input = side(1.0);
    let before = volume(&input.points, &input.triangles);
    let mut peak = 0.0f64;
    for i in 0..600 {
        let t = (f64::from(i) / 60.0).min(4.0);
        let pose = [0.0, 1.25 + 0.018 * (std::f64::consts::TAU * 1.75 * t).cos(), 0.0, 0.0, 0.0, 0.0, 1.0];
        solver.advance(pose, 1.0 / 60.0);
        let out: &[f64; SIDE_VALUES] = solver.output()[SIDE_VALUES..].try_into().unwrap();
        peak = peak.max(out[7].abs());
        let moved: Vec<_> = input
            .points
            .iter()
            .map(|&p| {
                let (d, turned) = field_at(&input.shape, out, p);
                [0, 1, 2].map(|a| p[a] + d[a] + out[12] * turned[a])
            })
            .collect();
        assert!((volume(&moved, &input.triangles) - before).abs() < 0.01 * input.shape.volume, "frame {i}");
    }
    assert!(peak > 0.002, "moved only {peak} m");
    assert!(solver.output()[SIDE_VALUES + 7].abs() < 0.0005);
}

#[test]
fn starts_again_after_a_bad_pose_and_ignores_bad_triangles() {
    let mut broken = side(1.0);
    broken.triangles.push([0, 1, 9999]);
    let mut solver = Solver::new([side(-1.0), broken], &Params::default());
    for i in 0..30 {
        solver.advance([0.0, 1.0, 0.01 * f64::from(i * i % 7), 0.0, 0.0, 0.0, 1.0], 1.0 / 60.0);
    }
    assert!(solver.output()[8] != 0.0);
    assert_eq!(solver.advance([f64::NAN, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0], 1.0 / 60.0), 0);
    assert_eq!(solver.output()[..9], [0.0; 9]);
}
