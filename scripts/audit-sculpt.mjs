globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
import { readFileSync, writeFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Vector3 } from 'three';
const catalog = {};
for (const name of ['alex', 'anya']) {
  const path = 'review/' + name + '-v2/',
    src = readFileSync(path + 'cage.obj', 'utf8').split('\n');
  const quads = src.filter((l) => l.startsWith('f ')).map((l) => l.slice(2).split(' ').map(Number));
  const v = src.filter((l) => l.startsWith('v ')).length;
  const reg = JSON.parse(readFileSync(path + 'regions.json'));
  const bytes = readFileSync(
    name === 'alex' ? path + 'creator-dev/male_base_v2.glb' : 'assets/bodies/female/female_base_v2.glb',
  );
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '');
  let mesh;
  scene.traverse((n) => {
    if (n.material?.name === 'mat_body_skin') mesh = n;
  });
  const g = mesh.geometry,
    a = g.attributes,
    p = Array.from({ length: a.position.count }, (_, i) => new Vector3().fromBufferAttribute(a.position, i));
  const links = p.map(() => new Set()),
    tri = new Set(),
    key = (t) => t.sort((a, b) => a - b).join('/');
  for (let i = 0; i < g.index.count; i += 3) {
    const t = [0, 1, 2].map((k) => g.index.getX(i + k));
    tri.add(key(t));
    for (const j of t) for (const k of t) if (j !== k) links[j].add(k);
  }
  const offset = mesh.userData.cageOffset ?? p.length - v;
  const match = quads.filter((q) => {
    const [a, b, c, d] = q.map((i) => i + offset - 1);
    return (
      (tri.has(key([a, b, c])) && tri.has(key([a, c, d]))) ||
      (tri.has(key([a, b, d])) && tri.has(key([b, c, d])))
    );
  });
  const distribution = (values) => values.reduce((r, x) => ((r[x] = (r[x] ?? 0) + 1), r), {});
  const stats = (values) => [
    Math.min(...values),
    values.reduce((a, b) => a + b, 0) / values.length,
    Math.max(...values),
  ];
  console.log(
    name,
    p.length,
    v,
    offset,
    match.length,
    Math.min(...Object.values(reg).flat()),
    Math.max(...Object.values(reg).flat()),
    mesh.name,
  );
  const base = Math.min(...Object.values(reg).flat());
  const regions = {},
    dots = [];
  for (const [name, ids] of Object.entries(reg)) {
    const lengths = [];
    for (const raw of ids) {
      const i = raw + offset - base;
      if (!links[i]) throw Error('Unknown region');
      const l = [...links[i]].map((j) => 1000 * p[i].distanceTo(p[j]));
      if (!l.length) continue;
      lengths.push(...l);
      dots.push(
        '<circle cx="' +
          (400 + p[i].x * 420) +
          '" cy="' +
          (780 - p[i].y * 420) +
          '" r="1.6" fill="hsl(' +
          Math.max(0, 220 - stats(l)[1] * 6) +
          ' 85% 60%)"/>',
      );
    }
    regions[name] = { vertices: ids.length, edgeMm: stats(lengths) };
  }
  const welded = new Set(
    p.map((v) =>
      v
        .toArray()
        .map((x) => x.toFixed(6))
        .join(),
    ),
  ).size;
  const labels = new Map();
  for (const [label, ids] of Object.entries(reg)) for (const i of ids) labels.set(i + offset - base, label);
  const faces = {};
  for (const face of match) {
    const q = face.map((i) => i + offset - 1);
    const label = labels.get(q[0]);
    if (!['arm', 'leg', 'shoulder', 'neck', 'torso'].includes(label)) continue;
    const center = q.reduce((v, i) => v.add(p[i]), new Vector3()).divideScalar(4);
    const region =
      label === 'torso' ? (center.z < 0 ? 'back' : center.y > 1.08 ? 'chest' : 'abdomen') : label;
    (faces[region] ??= []).push(...q);
  }
  catalog[name] = { vertices: p.length, faces };
  const aspects = match.map((face) => {
    const q = face.map((i) => p[i + offset - 1]);
    const lengths = q.map((a, i) => a.distanceTo(q[(i + 1) % 4]));
    return Math.max(...lengths) / Math.min(...lengths);
  });
  const audit = {
    quadAspect: stats(aspects),
    v,
    quads: quads.length,
    nonQuad: quads.filter((q) => q.length !== 4).length,
    offset,
    matched: match.length,
    vertices: p.length,
    triangles: g.index.count / 3,
    welded,
    coincident: p.length - welded,
    morphs: g.morphAttributes.position.length,
    valence: distribution(links.map((l) => l.size)),
    influences: distribution(
      p.map((_, i) => [0, 1, 2, 3].filter((k) => a.skinWeight.getComponent(i, k) > 0).length),
    ),
    regions,
  };
  console.log(name, JSON.stringify(audit).slice(0, 198));
  const out = 'review/anatomical-mesh-v2/' + name;
  writeFileSync(out + '.json', JSON.stringify(audit, null, 2));
  writeFileSync(
    out + '.svg',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 820"><rect width="800" height="820" fill="#171825"/>' +
      dots.join('') +
      '<text x="20" y="805" fill="white">Mean incident edge length · blue 0 mm → red 37 mm+</text></svg>',
  );
}

writeFileSync('apps/creator/src/mesh-sculpt/cages.json', JSON.stringify(catalog) + '\n');
