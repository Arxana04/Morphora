// node run.mjs <work folder> <cargo target folder>. Builds one sample and times JavaScript, WebAssembly and native code on it.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath, pathToFileURL } from 'node:url'; import { createRequire } from 'node:module';
import { outline, overlap } from './outline.mjs'; import { load, descend, time } from './wasm.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../../..'), [work, cargo] = process.argv.slice(2); fs.mkdirSync(work, { recursive: true });
const rolldown = createRequire(createRequire(path.join(root, 'apps/creator/package.json')).resolve('vite'))('rolldown');
const bundle = await rolldown.rolldown({ input: path.join(root, 'apps/creator/src/photo/score.ts'), platform: 'browser', external: [] }); await bundle.write({ file: path.join(work, 'score.mjs'), format: 'esm' });
const score = await import(pathToFileURL(path.join(work, 'score.mjs')).href + '?' + Date.now());

const b = fs.readFileSync(path.join(root, 'assets/bodies/female/female_base_v2.glb')), len = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + len)), bin = 28 + len;
const acc = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], n = a.count * { SCALAR: 1, VEC3: 3 }[a.type], T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType], o = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0); if (a.sparse || v.byteStride > 12) throw Error('layout'); return new T(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + n * T.BYTES_PER_ELEMENT)); };
const prim = j.meshes[0].primitives[0], names = j.meshes[0].extras.targetNames, keep = names.slice(0, 11), base = acc(prim.attributes.POSITION), targets = new Float32Array(base.length * keep.length);
keep.forEach((_, i) => targets.set(acc(prim.targets[i].POSITION), i * base.length));
const mesh = { base, targets, index: Uint32Array.from(acc(prim.indices)) }, win = { x: 0, y: 0.75, z: 0, half: 0.82 }, SIZE = 384;
const truth = Float32Array.from([0.35, 0, 0.5, 0.4, 0, 0.6, 0, 0.3, 0, 0, 0]);
const pos = new Float32Array(base.length), target = outline(mesh, truth, win, SIZE, pos, new Uint8Array(SIZE * SIZE)).slice();

// Two pictures of 1024 by 1024 with flat clothing colors and repeatable noise.
const W = 1024, eye = 1.4, k = W / 2 / win.half, map = [eye * k, W / 2, -eye * k, W / 2 + win.y * k], chin = 0.93;
const colors = Float32Array.from([75, 15, 20, 30, 10, 15, 50, 2, 5, 40, -10, -30, 90, 0, 3, 25, 0, -8, 20, 12, 10]); let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32 - 0.5) * 6;
const picture = (w) => { const mask = outline(mesh, w, win, W, pos, new Uint8Array(W * W)).slice(), lab = new Float32Array(W * W * 3), labels = new Uint8Array(W * W);
  for (let i = 0; i < W * W; i++) { if (!mask[i]) { lab[3 * i] = 100; continue; } const y = (((i / W) | 0) - map[3]) / map[2], x = ((i % W) - map[1]) / map[0]; const p = y > 1.02 ? 1 : y > chin ? 0 : y > chin - 0.05 && Math.abs(x) < 0.15 ? 4 : y > 0.55 ? 3 : y > 0.1 ? 5 : 6; if (p === 1) labels[i] = 1; for (let c = 0; c < 3; c++) lab[3 * i + c] = colors[3 * p + c] + rnd(); }
  return { width: W, height: W, lab, mask, labels }; };
const goal = picture(truth), got = picture(new Float32Array(11));
const save = (n, a) => fs.writeFileSync(path.join(work, n), Buffer.from(a.buffer, a.byteOffset, a.byteLength));
for (const [n, s] of [['goal', goal], ['got', got]]) for (const f of ['lab', 'mask', 'labels']) save(`${n}.${f}`, s[f]);
save('meta.f32', Float32Array.from([W, W, win.x, win.y, win.z, win.half, SIZE])); save('map.f64', Float64Array.from([...map, chin])); save('colors.f32', colors); save('base.f32', mesh.base); save('targets.f32', mesh.targets); save('index.u32', mesh.index); save('target.mask', target); save('truth.f32', truth);
fs.writeFileSync(path.join(work, 'info.json'), JSON.stringify({ win, SIZE, keep, triangles: mesh.index.length / 3, vertices: base.length / 3 }));

const at = (x, y) => [map[0] * x + map[1], map[2] * y + map[3]], parts = score.scoreParts, named = Object.fromEntries(parts.map((p, i) => [p, [...colors.slice(3 * i, 3 * i + 3)]]));
const G = score.board('body', goal, at), B = score.board('body', got, at), cells = score.partCells(G, named, chin), cs = score.colorScores(G, B, cells), m384 = new Uint8Array(SIZE * SIZE);
const err = (w) => 1 - overlap(target, outline(mesh, w, win, SIZE, pos, m384)), jsFit = await descend(11, 0.25, 0.03125, err);
const js = { board: time(100, () => score.board('body', got, at)), overlap: time(1000, () => score.boardOverlap(G, B)), cells: time(100, () => score.partCells(G, named, chin)), colors: time(60, () => score.colorScores(G, B, cells)), fitStep: time(200, () => err(truth)) };
{ const s = performance.now(); await descend(11, 0.25, 0.03125, err); js.fitWhole = performance.now() - s; }
js.results = { overlap: score.boardOverlap(G, B), counts: parts.map((p) => cells[p]?.length ?? 0), colors: parts.map((p) => cs[p]?.difference ?? -1), fit: jsFit.values, fitError: jsFit.error, tries: jsFit.tries };

const M = await load(fs.readFileSync(path.join(cargo, 'wasm32-unknown-unknown/release/s3.wasm'))), x = M.x, ptr = (s) => [M.put(s.lab), M.put(s.mask), M.put(s.labels)], gp = ptr(goal), bp = ptr(got), cp = M.put(colors), tp = M.put(truth);
const wb = (i, p) => x.w_board(i, W, W, ...p, ...map); wb(0, gp); wb(1, bp); x.w_cells(cp, chin, M.out); const counts = M.u32(7); x.w_colors(M.out); const wc = M.f64(7); M.mesh(mesh); M.target(target);
const f = M.fit(11, win, SIZE), wasm = { board: time(200, () => wb(1, bp)), overlap: time(2000, () => x.w_overlap()), cells: time(200, () => x.w_cells(cp, chin, M.out)), colors: time(200, () => x.w_colors(M.out)), fitStep: time(300, () => x.w_step(tp, 11, win.x, win.y, win.z, win.half, SIZE)), fitWhole: time(5, () => M.fit(11, win, SIZE)), results: { overlap: x.w_overlap(), counts, colors: wc, fit: f.values, fitError: f.error, tries: f.tries } };
const native = JSON.parse(execFileSync(path.join(cargo, 'release/native'), [work], { encoding: 'utf8' }));
const out = { node: process.version, js, wasm, native }; fs.writeFileSync(path.join(work, 'node.json'), JSON.stringify(out, null, 1));
console.table(Object.fromEntries(['board', 'overlap', 'cells', 'colors', 'fitStep', 'fitWhole'].map((n) => [n, { js: +js[n].toFixed(4), wasm: +wasm[n].toFixed(4), native: +native[n].toFixed(4), 'js/wasm': +(js[n] / wasm[n]).toFixed(1), 'js/native': +(js[n] / native[n]).toFixed(1) }])));
console.log('8 threads, per step', native.fitStep8Threads); for (const [n, r] of Object.entries({ js, wasm, native })) console.log(n, JSON.stringify(r.results)); console.log('truth', [...truth].map((v) => +v.toFixed(2)).join());
