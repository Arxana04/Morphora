import * as THREE from 'three'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'; import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { illustrate } from '../../../packages/material-system/src/anime'; import { realize } from '../../../apps/creator/src/runtime/realistic'; import { lattice, sample, soften, type Lattice } from './soft';
const W = 700, H = 700, gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); gl.setSize(W, H); gl.shadowMap.enabled = true; gl.toneMapping = THREE.ACESFilmicToneMapping; document.body.append(gl.domElement);
const load = async () => (await new GLTFLoader().loadAsync('/body.glb')).scene;
function fill(soft: Lattice) {
  const [nx, ny, nz] = soft.size;
  const fade = (t: number) => { const s = Math.min(1, Math.max(0, t)); return s * s * (3 - 2 * s); };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const e = (a: number, n: number) => fade(Math.min(a, n - 1 - a) / 3.5), w = e(i, nx) * e(j, ny) * fade(k / 2.5), o = 4 * (i + nx * (j + ny * k)); soft.data[o + 1] = -0.02 * w; soft.data[o + 2] = 0.03 * w; }
}
async function test(look: 'anime' | 'realistic', pose: boolean, depth: 'patched' | 'unpatched' | 'default' = 'patched') {
  const bones: string[] = [], tag = (depth === 'patched' ? '' : depth + '-') + look + (pose ? '-pose' : '');
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#8b939b'); if (look === 'realistic') scene.environment = new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment()).texture;
  const real = look === 'realistic', sun = new THREE.DirectionalLight('#fff', real ? 1.1 : 2.2); sun.position.set(2.5, 2.2, 1.2); scene.environmentIntensity = 0.25; scene.add(sun, new THREE.AmbientLight('#fff', real ? 0.03 : 0.5));
  if (real) { sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, near: 0.5, far: 6 }); sun.target.position.set(0, 1, 0); scene.add(sun.target); }
  const root = await load(), extra = new THREE.Group(); scene.add(root, extra);
  // Bend the back and turn, so the test also covers skinning.
  if (pose) root.traverse((o) => { if ((o as THREE.Bone).isBone && /spine|chest/i.test(o.name)) { o.rotation.x += 0.1; o.rotation.y += 0.12; bones.push(o.name); } }); root.updateMatrixWorld(true);
  if (real) root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = o.receiveShadow = true; } });
  const names: string[] = []; root.traverse((o) => { if ((o as THREE.Mesh).isMesh) names.push(o.name); });
  const view = look === 'anime' ? illustrate(root, extra) : realize(root); const v = view as unknown as Record<string, (...a: unknown[]) => void>; 
  const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 20), look3 = new THREE.Vector3(0, 1.08, 0); const shot = (yaw: number) => { camera.position.set(Math.sin(yaw) * 2, 1.12, Math.cos(yaw) * 2); camera.lookAt(look3); camera.updateMatrixWorld(); v.resize?.(W, H); v.update?.(gl, camera); gl.render(scene, camera); const p = new Uint8Array(W * H * 4); gl.getContext().readPixels(0, 0, W, H, 6408, 5121, p); return p; };
  const views = [0, 0.7, 1.45]; views.forEach(shot); await gl.compileAsync(scene, camera); const plain = views.map((y) => shot(y)), url = () => gl.domElement.toDataURL('image/png'); const images: Record<string, string> = {};
  const compare = (a: Uint8Array, b: Uint8Array) => { let changed = 0, worst = 0, x0 = W, x1 = 0, y0 = H, y1 = 0; for (let i = 0; i < W * H; i++) { const d = Math.max(Math.abs(a[4 * i]! - b[4 * i]!), Math.abs(a[4 * i + 1]! - b[4 * i + 1]!), Math.abs(a[4 * i + 2]! - b[4 * i + 2]!)); if (d) { changed++; worst = Math.max(worst, d); const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } } return { changed, worst, box: [x0, x1, y0, y1] }; };
  // The same scene drawn again, before anything is patched, shows the renderer's own noise.
  const again = [0, 1, 2].map(() => views.map((y, i) => { const r = compare(plain[i]!, shot(y)); return [r.changed, r.worst]; }));
  // Abdomen: 11 x 11 x 6 nodes. The box reaches past the skin in front, the outer layers stay at zero.
  const box = new THREE.Box3(new THREE.Vector3(-0.17, 0.92, -0.02), new THREE.Vector3(0.17, 1.26, 0.2)), soft = lattice([11, 11, 6], box);
  fill(soft);
  soft.texture.needsUpdate = true; const done = new Set<THREE.Material>(); let vertices = 0;
  scene.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; vertices += m.geometry.getAttribute('position').count; for (const x of [m.material].flat()) if (!done.has(x)) { done.add(x); soften(x, soft); } if (real && depth !== 'default') { m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); if (depth === 'patched') soften(m.customDepthMaterial, soft); } });
  views.forEach(shot); const off = views.map((y, i) => compare(plain[i]!, shot(y))); views.forEach((y, i) => { shot(y); images[`${tag}-off-${i}`] = url(); });
  soft.amount.value = 1; const on = views.map((y, i) => { const r = compare(plain[i]!, shot(y)); images[`${tag}-on-${i}`] = url(); return r; });
  // Pixels a triangle with a moved corner can touch, to prove that nothing else changed (shadows excepted).
  const moved: THREE.Vector3[][] = [], v3 = () => new THREE.Vector3(); let most = 0;
  root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (!m.isMesh || !m.geometry.index) return; const ps = m.geometry.getAttribute('position'), ix = m.geometry.index, hit = new Uint8Array(ps.count); for (let i = 0; i < ps.count; i++) { const l = sample(soft, v3().fromBufferAttribute(ps, i)).move.length(); most = Math.max(most, l); if (l > 0) hit[i] = 1; }
    for (let f = 0; f < ix.count; f += 3) { const c = [0, 1, 2].map((k) => ix.getX(f + k)); if (c.some((i) => hit[i])) for (const bend of [0, 1]) moved.push(c.map((i) => { const p = v3().fromBufferAttribute(ps, i); if (bend) p.add(sample(soft, p).move); if (m.isSkinnedMesh) m.applyBoneTransform(i, p); return p.applyMatrix4(m.matrixWorld); })); } });
  const inside = views.map((yaw) => { camera.position.set(Math.sin(yaw) * 2, 1.12, Math.cos(yaw) * 2); camera.lookAt(look3); camera.updateMatrixWorld(); const b = new THREE.Box2(); for (const t of moved) for (const p of t) { const q = p.clone().project(camera); b.expandByPoint(new THREE.Vector2(((q.x + 1) * W) / 2, ((q.y + 1) * H) / 2)); } return [b.min.x, b.max.x, b.min.y, b.max.y].map(Math.round); });
  const cost = (a: number) => { soft.amount.value = a; const t: number[] = []; for (let r = 0; r < 7; r++) { const s = performance.now(); for (let i = 0; i < 30; i++) { soft.texture.needsUpdate = a > 0; gl.render(scene, camera); } const p = new Uint8Array(4); gl.getContext().readPixels(0, 0, 1, 1, 6408, 5121, p); t.push((performance.now() - s) / 30); } return t.sort((x, y) => x - y)[3]!; };
  shot(0.7); const ms = { off: cost(0), on: cost(1) };
  return { look, pose, depth, again, bones, most, names, vertices, materials: done.size, off, on, inside, ms, errors: gl.info.programs?.filter((p) => (p as unknown as { diagnostics?: unknown }).diagnostics).length ?? 0, api: Object.keys(view), images };
}
/** Compares the turned normals with normals measured from the bent surface itself, on a fine patch and on the body. */
async function normals() {
  const box = new THREE.Box3(new THREE.Vector3(-0.17, 0.92, -0.02), new THREE.Vector3(0.17, 1.26, 0.2)), soft = lattice([11, 11, 6], box); fill(soft);
  let worst = 0, sum = 0, n = 0, jump = 0; const h = 1e-5;
  for (let i = 0; i < 4000; i++) {
    const r = (k: number) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); }, p = new THREE.Vector3(-0.2 + 0.4 * r(1), 0.88 + 0.42 * r(2), -0.05 + 0.28 * r(3)), normal = new THREE.Vector3(r(4) - 0.5, r(5) - 0.5, r(6) - 0.5).normalize();
    const a = new THREE.Vector3(1, 0, 0).cross(normal).normalize(), b = normal.clone().cross(a), at = (q: THREE.Vector3) => q.clone().add(sample(soft, q).move), diff = (t: THREE.Vector3) => at(p.clone().addScaledVector(t, h)).sub(at(p.clone().addScaledVector(t, -h)));
    const truth = diff(a).cross(diff(b)).normalize(), m = new THREE.Matrix3().identity(), s = sample(soft, p).slope; m.elements.forEach((_, k) => (m.elements[k] += s.elements[k]!)); const turned = normal.clone().applyMatrix3(m.clone().invert().transpose()).normalize(), angle = (turned.angleTo(truth) * 180) / Math.PI; worst = Math.max(worst, angle); sum += angle; n++;
    // A border would show as a sudden change of slope over a hair's width.
    const q = sample(soft, p.clone().addScaledVector(a, 1e-4)).slope; jump = Math.max(jump, ...q.elements.map((e, k) => Math.abs(e - s.elements[k]!)));
  }
  return { worstDegrees: worst, meanDegrees: sum / n, largestSlopeChangeOver100Microns: jump };
}
(window as unknown as { run: unknown }).run = async () => [await test('anime', false), await test('realistic', false), await test('anime', true), await test('realistic', true), await test('realistic', false, 'unpatched'), await test('realistic', false, 'default'), { look: 'normals', images: {}, ...(await normals()) }];
