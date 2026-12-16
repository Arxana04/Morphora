import { retargetAlexClip } from './retarget.mjs';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH } from 'three-mesh-bvh';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
const dir = new URL('../../review/alex-v2/', import.meta.url);
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
const load = async (path) =>
  new GLTFLoader().parseAsync(
    Uint8Array.from(fs.readFileSync(path)).buffer,
    '',
  );
const report = {
  reference: 'male_base_v2',
  status: 'review',
  files: {},
  tests: [],
};
const meshes = {};
const group = new T.Group();
for (const name of [
  'male_base_v2',
  'crew_tee',
  'shorts',
  'academy_shirt',
  'charcoal',
  'trousers',
]) {
  const path = new URL(name + '.glb', dir);
  const { scene } = await load(path);
  scene.updateMatrixWorld(true);
  let mesh,
    triangles = 0,
    vertices = 0,
    morphBytes = 0;
  scene.traverse((m) => {
    if (!m.isMesh) return;
    const g = m.geometry;
    triangles += g.index.count / 3;
    vertices += g.attributes.position.count;
    if (!m.isSkinnedMesh) return;
    mesh = m;
    const { skinIndex: j, skinWeight: w } = g.attributes;
    for (let i = 0; i < j.count; i++) {
      const weights = Array.from(w.array.subarray(4 * i, 4 * i + 4));
      assert(
        weights.every((x) => x >= 0 && x <= 1) &&
          Math.abs(weights.reduce((a, b) => a + b) - 1) < 1e-5,
      );
      assert(
        j.array
          .subarray(i * 4, i * 4 + 4)
          .every((x) => x < m.skeleton.bones.length),
      );
    }
    morphBytes = g.morphAttributes.position.reduce(
      (a, b) => a + b.array.byteLength,
      0,
    );
  });
  report.files[name] = {
    triangles,
    vertices,
    morphBytes,
    bones: mesh.skeleton.bones.length,
    sha256: createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
  };
  if (name === 'male_base_v2') {
    group.add(scene);
    assert(triangles <= 20000);
  } else {
    mesh.bind(meshes.male_base_v2.mesh.skeleton, new T.Matrix4());
    group.add(mesh);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', mesh.geometry.attributes.position.clone());
  let idx = mesh.geometry.index.array;
  if (name === 'male_base_v2') {
    const offset = mesh.userData.cageOffset;
    assert(offset > 0);
    idx = idx.filter((i) => i >= offset);
  }
  geometry.setIndex(new T.BufferAttribute(idx, 1));
  const bvh = new MeshBVH(geometry, { indirect: true });
  meshes[name] = { mesh, geometry, bvh, ids: new Set(idx) };
}
const I = new T.Matrix4(),
  v = new T.Vector3();
function intersections(A, B) {
  let hits = 0,
    points = [];
  A.bvh.bvhcast(B.bvh, I, {
    intersectsTriangles(a, b, i, j) {
      if (
        A === B &&
        (i >= j || a.points.some((p) => b.points.some((q) => p.equals(q))))
      )
        return false;
      if (a.intersectsTriangle(b)) {
        hits++;
        if (process.argv.includes('--debug') && points.length < 150)
          points.push(a.a.toArray().map((x) => Math.round(x * 1000)));
      }
      return false;
    },
  });
  if (hits && process.argv.includes('--debug'))
    console.log(
      hits,
      Array.from(new Set(points.map((x) => x.join(',')))).join(' '),
    );
  return hits;
}
const { male_base_v2: body, crew_tee: tee, shorts } = meshes;
function check(name, rest = false) {
  group.updateMatrixWorld(true);
  for (const obj of rest ? Object.values(meshes) : [body, tee, shorts]) {
    const { mesh, geometry, bvh, ids } = obj;
    for (const i of ids) {
      mesh.getVertexPosition(i, v);
      assert(Number.isFinite(v.x + v.y + v.z));
      geometry.attributes.position.setXYZ(i, v.x, v.y, v.z);
    }
    bvh.refit();
  }
  const test = {
    name,
    bodySelf: intersections(body, body),
    shirt: intersections(body, tee),
    shorts: intersections(body, shorts),
    layers: intersections(tee, shorts),
  };
  if (rest) {
    for (const [key, x] of Object.entries(meshes))
      test[key + 'Self'] = intersections(x, x);
    for (const key of ['academy_shirt', 'charcoal', 'trousers'])
      test[key] = intersections(body, meshes[key]);
  }
  if (process.argv.includes('--fast')) console.log(test);
  report.tests.push(test);
  if (report.tests.length % 12 === 0)
    console.log('Processed', report.tests.length, name);
}
check('rest', true);
for (const key of [
  'bodySelf',
  'shirt',
  'shorts',
  'layers',
  'crew_teeSelf',
  'shortsSelf',
])
  assert.equal(report.tests[0][key], 0, key);
console.log(report.tests[0]);
if (process.argv.includes('--rest')) process.exit();
const bones = Object.fromEntries(
  body.mesh.skeleton.bones.map((b) => [b.name, b]),
);
for (const [key, rotations] of Object.entries({
  raise: { LeftUpperArm: [0, 0, 2.25], RightUpperArm: [0, 0, -2.25] },
  bend: { LeftLowerArm: [-1.7, 0, 0], RightLowerLeg: [1.7, 0, 0] },
  turn: { Head: [0, 0.7, 0], Neck: [0.12, 0.25, 0], Spine: [0, 0.45, 0] },
  crouch: {
    LeftUpperLeg: [-1.1, 0, 0],
    RightUpperLeg: [-1.1, 0, 0],
    LeftLowerLeg: [1.5, 0, 0],
    RightLowerLeg: [1.5, 0, 0],
    Spine: [0.35, 0, 0],
  },
  sit: {
    LeftUpperLeg: [-1.55, 0, 0],
    RightUpperLeg: [-1.55, 0, 0],
    LeftLowerLeg: [1.55, 0, 0],
    RightLowerLeg: [1.55, 0, 0],
  },
  wrist: { LeftHand: [0.5, 0.4, 0.2], LeftToes: [-0.4, 0, 0] },
  ...Object.fromEntries(
    ['point', 'grip', 'fist'].map((label, i) => [
      label,
      Object.fromEntries(
        Object.keys(bones)
          .filter(
            (k) =>
              /^L(Middle|Little|Ring|Index|Thumb)/.test(k) &&
              !(i === 0 && k.startsWith('LIndex')),
          )
          .map((k) => [
            k,
            [0, 0, -(k.includes('Thumb') ? 0.35 : i === 1 ? 0.65 : 1.05)],
          ]),
      ),
    ]),
  ),
})) {
  for (const [k, r] of Object.entries(rotations)) bones[k].rotation.set(...r);
  check(key);
  for (const k of Object.keys(rotations)) bones[k].rotation.set(0, 0, 0);
}
const presets = JSON.parse(
  fs.readFileSync(
    new URL(
      '../../styleguard/reference-assets/base-bodies/catalog.json',
      import.meta.url,
    ),
  ),
).male.presets;
for (const preset of presets) {
  for (const { mesh } of [body, tee, shorts]) {
    for (const [k, x] of Object.entries(preset.morphs)) {
      const i = mesh.morphTargetDictionary[k];
      if (i !== undefined) mesh.morphTargetInfluences[i] = x;
    }
  }
  check('morphs/' + preset.id);
}
for (const { mesh } of [body, tee, shorts]) mesh.morphTargetInfluences.fill(0);
const loco = JSON.parse(
  fs.readFileSync(
    new URL(
      '../../styleguard/reference-assets/animations/locomotion.json',
      import.meta.url,
    ),
  ),
);
for (const { name, frames, fps, hips, rotations } of loco.male.clips) {
  const times = Array.from({ length: frames }, (_, i) => i / fps),
    rest = bones.Hips.position.toArray();
  const tracks = [
    new T.VectorKeyframeTrack(
      'Hips.position',
      times,
      hips.map((x, i) => x + rest[i % 3]),
    ),
  ];
  for (const [k, q] of Object.entries(rotations))
    tracks.push(new T.QuaternionKeyframeTrack(k + '.quaternion', times, q));
  const clip = new T.AnimationClip(name, (frames - 1) / fps, tracks);
  const mixer = new T.AnimationMixer(group),
    action = mixer.clipAction(clip).play();
  for (let i = 0; i < 12; i += process.argv.includes('--fast') ? 6 : 1) {
    mixer.setTime((clip.duration * i) / 12);
    check('runtime/' + name + '/' + i);
  }
  action.stop();
}
if (process.argv[2]?.endsWith('.glb')) {
  report.sourceClipLibrarySha256 = createHash('sha256')
    .update(fs.readFileSync(process.argv[2]))
    .digest('hex');
  const { animations } = await load(process.argv[2]);
  const mixer = new T.AnimationMixer(group);
  for (const clip of animations) {
    retargetAlexClip(clip, bones.Hips.position.y);
    const action = mixer.clipAction(clip).play();
    for (let i = 0; i < 12; i++) {
      mixer.setTime((clip.duration * i) / 12);
      check(clip.name + '/' + i);
    }
    action.stop();
  }
}
console.table(report.tests.slice(1, 10));
for (const k of ['bodySelf', 'shirt', 'shorts', 'layers'])
  console.log(
    k,
    report.tests.filter((t) => t[k]).length,
    '/',
    report.tests.length,
  );
fs.writeFileSync(
  new URL(
    process.argv.includes('--fast') ? 'sample.json' : 'validation.json',
    dir,
  ),
  JSON.stringify(report, null, 2),
);
