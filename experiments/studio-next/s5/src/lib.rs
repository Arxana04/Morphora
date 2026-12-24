//! A made-up character about the size of a detailed VTuber rig, timed frame by frame.
use p2l_runtime::{physics::Physics, rig::*, Evaluator, Rig};
const MESHES: usize = 120; const SIDE: usize = 15; const GROUPS: usize = 24;
fn parameter(id: String) -> Parameter { Parameter { name: id.clone(), id, min: -30.0, max: 30.0, default: 0.0, blend: false, repeat: false } }
fn deformer(id: String, parent: Option<usize>, kind: DeformerKind) -> Deformer { Deformer { id, parent, part: None, visible: true, enabled: true, opacity: 1.0, multiply: [1.0; 3], screen: [0.0; 3], channels: vec![], kind } }
/// Nine forms over two parameters, each a different bend of the same points.
fn nine(x: usize, y: usize, base: &[f32], size: f32) -> Grid<Vec<f32>> {
    let keys = vec![-30.0, 0.0, 30.0]; let axes = vec![Axis { parameter: x, keys: keys.clone() }, Axis { parameter: y, keys }];
    let cells = (0..9).map(|c| { let (a, b) = ((c % 3) as f32 - 1.0, (c / 3) as f32 - 1.0); (vec![(c % 3) as u16, (c / 3) as u16], base.iter().enumerate().map(|(i, _)| size * if i % 2 == 0 { a * (1.0 + (i as f32 * 0.7).sin()) } else { b * (1.0 + (i as f32 * 0.4).cos()) }).collect()) }).collect();
    Grid::new(axes, cells).unwrap()
}
fn points(n: usize, m: usize) -> Vec<f32> { (0..m).flat_map(|j| (0..n).flat_map(move |i| [i as f32 / (n - 1) as f32, j as f32 / (m - 1) as f32])).collect() }
pub fn character() -> Rig {
    let mut parameters: Vec<_> = (0..12).map(|i| parameter(format!("P{i}"))).collect(); let mut deformers = vec![]; let mut meshes = vec![]; let mut physics = vec![];
    let lattice = |x, y, base: Vec<f32>, size| { let g = nine(x, y, &base, size); Grid::new(g.axes.clone(), g.cells.iter().map(|(k, o)| (k.clone(), o.iter().zip(&base).map(|(a, b)| a + b).collect())).collect()).unwrap() };
    let warp = |l| DeformerKind::Warp { columns: 5, rows: 5, bilinear: false, lattice: Some(l), shapes: vec![] };
    deformers.push(deformer("body".into(), None, warp(lattice(0, 1, points(6, 6).iter().map(|v| v * 2000.0).collect(), 60.0))));
    deformers.push(deformer("head".into(), Some(0), warp(lattice(2, 3, points(6, 6), 0.03))));
    for g in 0..GROUPS {
        let swing = parameters.len(); parameters.push(parameter(format!("Swing{g}")));
        physics.push(PhysicsGroup { id: format!("g{g}"), name: String::new(), inputs: vec![PhysicsInput { parameter: g % 4, weight: 100.0, source: PhysicsSource::X, reflect: false }], outputs: vec![PhysicsOutput { parameter: swing, vertex: 2, scale: 10.0, weight: 100.0, source: PhysicsSource::Angle, reflect: false }], segments: (0..3).map(|_| PhysicsSegment { length: 10.0, mobility: 0.9, delay: 0.9, acceleration: 1.0 }).collect(), normalization: Normalization { position_min: -10.0, position_default: 0.0, position_max: 10.0, angle_min: -10.0, angle_default: 0.0, angle_max: 10.0 } });
        deformers.push(deformer(format!("w{g}"), Some(1), warp(lattice(swing, 4 + g % 8, points(6, 6), 0.05))));
    }
    for m in 0..MESHES {
        let positions = points(SIDE, SIDE); let indices = (0..(SIDE - 1) * (SIDE - 1)).flat_map(|q| { let a = q / (SIDE - 1) * SIDE + q % (SIDE - 1); [a, a + 1, a + SIDE, a + 1, a + SIDE + 1, a + SIDE] }).map(|i| i as _).collect();
        let offsets = nine(4 + m % 8, 2 + m % 2, &positions, 0.01);
        meshes.push(Mesh { id: format!("m{m}"), name: String::new(), parent: Some(2 + m % GROUPS), blend: 0, alpha_blend: 0, masked_by: vec![], invert_mask: false, culling: false, visible: true, page: -1, geometry: Some(Geometry { uvs: positions.clone(), indices, positions }), offsets: Some(offsets), channels: vec![], draw_order: 500.0, opacity: 1.0, multiply: [1.0; 3], screen: [0.0; 3], shapes: vec![] });
    }
    Rig { canvas: Canvas { width: 2000.0, height: 2000.0, origin_x: 0.0, origin_y: 0.0, pixels_per_unit: None }, parameters, deformers, parts: vec![], meshes, glues: vec![], render: RenderGroup { part: None, draw_order: 500, channels: vec![], composite: None, children: (0..MESHES).map(RenderNode::Mesh).collect() }, textures: vec![], physics_fps: 60.0, physics, clips: vec![], roles: vec![], gui: None, meta: vec![], extensions: Extensions::default(), expressions: vec![], hit_areas: vec![], user_data: vec![], poses: vec![], pose_fade_in: 0.0 }
}
pub struct Player { rig: Rig, eval: Evaluator, physics: Physics, values: Vec<f32>, frame: usize }
impl Player {
    pub fn new() -> Self { let rig = character(); Player { physics: Physics::new(&rig), eval: Evaluator::new(), values: vec![0.0; rig.parameters.len()], frame: 0, rig } }
    /// One frame: move every input, swing the physics, place every vertex. Returns a sum so nothing is skipped.
    pub fn step(&mut self) -> f32 { self.frame += 1; let t = self.frame as f32 / 60.0; for i in 0..12 { self.values[i] = 25.0 * (t * (1.0 + i as f32 * 0.13)).sin(); } self.physics.step(&self.rig, 1.0 / 60.0, &mut self.values); let p = self.eval.evaluate(&self.rig, &self.values); p.vertices.iter().map(|v| v[7]).sum() }
}
#[no_mangle] pub extern "C" fn player() -> *mut Player { Box::into_raw(Box::new(Player::new())) }
#[no_mangle] pub unsafe extern "C" fn frames(p: *mut Player, n: u32) -> f32 { (0..n).map(|_| (*p).step()).sum() }
