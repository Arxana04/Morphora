import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH } from 'three-mesh-bvh';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const dir = new URL('../../review/anya-v2/', import.meta.url);
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
const load = async (path) =>
  new GLTFLoader().parseAsync(Uint8Array.from(fs.readFileSync(path)).buffer, '');

const report = { reference: 'female_base_v2', status: 'review', files: {}, tests: [], presetTests: [] };
const meshes = {};
const group = new T.Group();

for (const name of ['female_base_v2', 'crew_tee', 'shorts']) {
  const path = new URL(name + '.glb', dir);
  const { scene } = await load(path);
  scene.updateMatrixWorld(true);
  let mesh;
  let triangles = 0;
  let vertices = 0;
  let morphBytes = 0;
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
      assert(weights.every((x) => x >= 0 && x <= 1) && Math.abs(weights.reduce((a, b) => a + b) - 1) < 1e-5);
      assert(j.array.subarray(i * 4, i * 4 + 4).every((x) => x < m.skeleton.bones.length));
    }
    morphBytes = g.morphAttributes.position.reduce((a, b) => a + b.array.byteLength, 0);
  });
  report.files[name] = {
    triangles,
    vertices,
    morphBytes,
    bones: mesh.skeleton.bones.length,
    morphTargets: Object.keys(mesh.morphTargetDictionary ?? {}),
    sha256: createHash('sha256').update(fs.readFileSync(path)).digest('hex'),
  };
  if (name === 'female_base_v2') {
    group.add(scene);
    assert(triangles <= 20000);
  } else {
    mesh.bind(meshes.female_base_v2.mesh.skeleton, new T.Matrix4());
    group.add(mesh);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', mesh.geometry.attributes.position.clone());
  let idx = mesh.geometry.index.array;
  if (name === 'female_base_v2') {
    const offset = mesh.userData.cageOffset;
    assert(offset > 0);
    idx = idx.filter((i) => i >= offset);
  }
  geometry.setIndex(new T.BufferAttribute(idx, 1));
  const bvh = new MeshBVH(geometry, { indirect: true });
  meshes[name] = { mesh, geometry, bvh, ids: new Set(idx) };
}

const I = new T.Matrix4();
const v = new T.Vector3();

function intersections(A, B) {
  let hits = 0;
  const points = [];
  A.bvh.bvhcast(B.bvh, I, {
    intersectsTriangles(a, b, i, j) {
      if (A === B && (i >= j || a.points.some((p) => b.points.some((q) => p.equals(q))))) return false;
      if (a.intersectsTriangle(b)) {
        hits++;
        if (points.length < 150) points.push(a.a.toArray().map((x) => Math.round(x * 1000)));
      }
      return false;
    },
  });
  if (hits && process.argv.includes('--debug')) {
    console.log('DEBUG hits:', hits, Array.from(new Set(points.map((x) => x.join(',')))).slice(0, 12).join(' '));
  }
  return hits;
}

const { female_base_v2: body, crew_tee: tee, shorts } = meshes;

function check(name, rest = false, bucket = report.tests) {
  group.updateMatrixWorld(true);
  for (const obj of [body, tee, shorts]) {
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
    for (const [key, x] of Object.entries(meshes)) test[key + 'Self'] = intersections(x, x);
  }
  bucket.push(test);
}

check('rest', true);
console.log('REST:', report.tests[0]);

const bones = Object.fromEntries(body.mesh.skeleton.bones.map((b) => [b.name, b]));
const restQuats = Object.fromEntries(body.mesh.skeleton.bones.map((b) => [b.name, b.quaternion.clone()]));
const poseSpecs = {
  raise: { LeftUpperArm: [0, 0, 1.4], RightUpperArm: [0, 0, -1.4] },
  bend: { LeftLowerArm: [-1.7, 0, 0], RightLowerLeg: [1.7, 0, 0] },
  turn: { Head: [0, 0.7, 0], Neck: [0.12, 0.25, 0], Spine: [0, 0.45, 0] },
  crouch: { LeftUpperLeg: [-1.1, 0, 0], RightUpperLeg: [-1.1, 0, 0], LeftLowerLeg: [1.5, 0, 0], RightLowerLeg: [1.5, 0, 0], Spine: [0.35, 0, 0] },
  sit: { LeftUpperLeg: [-1.55, 0, 0], RightUpperLeg: [-1.55, 0, 0], LeftLowerLeg: [1.55, 0, 0], RightLowerLeg: [1.55, 0, 0] },
  wrist: { LeftHand: [0.5, 0.4, 0.2], LeftToes: [-0.4, 0, 0] },
  ...Object.fromEntries(
    ['point', 'grip', 'fist'].map((label, i) => [
      label,
      Object.fromEntries(
        Object.keys(bones)
          .filter((k) => /^L(Middle|Little|Ring|Index|Thumb)/.test(k) && !(i === 0 && k.startsWith('LIndex')))
          .map((k) => [k, [0, 0, -(k.includes('Thumb') ? 0.35 : i === 1 ? 0.65 : 1.05)]]),
      ),
    ]),
  ),
};

const qTmp = new T.Quaternion();
const eTmp = new T.Euler();
for (const [key, rotations] of Object.entries(poseSpecs)) {
  for (const [k, r] of Object.entries(rotations)) {
    const bone = bones[k];
    if (bone) bone.quaternion.copy(restQuats[k]).multiply(qTmp.setFromEuler(eTmp.set(...r)));
  }
  check(key);
  for (const k of Object.keys(rotations)) bones[k]?.quaternion.copy(restQuats[k]);
}

// Test all 5 female presets in rest pose
const femalePresets = {
  female_petite: { bodyMass: 0.14, muscularity: 0.15, shoulderWidth: 0.24, chestWidth: 0.26, waistWidth: 0.2, hipWidth: 0.28 },
  female_slim: { bodyMass: 0.24, muscularity: 0.26, shoulderWidth: 0.36, chestWidth: 0.38, waistWidth: 0.28, hipWidth: 0.42 },
  female_athletic: { bodyMass: 0.38, muscularity: 0.62, shoulderWidth: 0.56, chestWidth: 0.54, waistWidth: 0.38, hipWidth: 0.52 },
  female_strong: { bodyMass: 0.55, muscularity: 0.88, shoulderWidth: 0.74, chestWidth: 0.68, waistWidth: 0.48, hipWidth: 0.62 },
  female_full_bodied: { bodyMass: 0.86, muscularity: 0.3, shoulderWidth: 0.64, chestWidth: 0.78, waistWidth: 0.72, hipWidth: 0.9 },
};
for (const [pName, morphs] of Object.entries(femalePresets)) {
  for (const obj of [body, tee, shorts]) {
    obj.mesh.morphTargetInfluences.fill(0);
    for (const [k, val] of Object.entries(morphs)) {
      const idx = obj.mesh.morphTargetDictionary?.[k];
      if (typeof idx === 'number') obj.mesh.morphTargetInfluences[idx] = val;
    }
  }
  check(pName, false, report.presetTests);
}
for (const obj of [body, tee, shorts]) obj.mesh.morphTargetInfluences.fill(0);

// Test locomotion.json female animation clips
const loco = JSON.parse(fs.readFileSync(new URL('../../styleguard/reference-assets/animations/locomotion.json', import.meta.url), 'utf8'));
for (const clipData of loco.female.clips) {
  const { name, frames, fps, hips, rotations } = clipData;
  const tracks = [];
  const times = Array.from({ length: frames }, (_, i) => i / fps);
  const hipsRest = bones.Hips.position.toArray();
  tracks.push(new T.VectorKeyframeTrack('Hips.position', times, hips.map((x, i) => x + hipsRest[i % 3])));
  for (const [bName, quats] of Object.entries(rotations)) {
    tracks.push(new T.QuaternionKeyframeTrack(bName + '.quaternion', times, quats));
  }
  const clip = new T.AnimationClip(name, (frames - 1) / fps, tracks);
  const mixer = new T.AnimationMixer(group);
  const action = mixer.clipAction(clip).play();
  for (let i = 0; i < 12; i++) {
    mixer.setTime((clip.duration * i) / 12);
    check(`${name}/${i}`);
  }
  action.stop();
  // Reset bones
  bones.Hips.position.set(...hipsRest);
  for (const b of body.mesh.skeleton.bones) b.quaternion.copy(restQuats[b.name]);
}

console.table(report.tests.slice(0, 10));
console.table(report.presetTests);
for (const k of ['bodySelf', 'shirt', 'shorts', 'layers']) {
  console.log(k, report.tests.filter((t) => t[k]).length, '/', report.tests.length);
}
fs.writeFileSync(new URL('validation.json', dir), JSON.stringify(report, null, 2));
