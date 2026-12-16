import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { validateBytes } from '../../styleguard/node_modules/gltf-validator/module.mjs';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH } from 'three-mesh-bvh';
import assert from 'node:assert/strict';
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
const dir = new URL('../../review/alex-v2/', import.meta.url);
const read = (name) => fs.readFileSync(new URL(name + '.glb', dir));
const result = { bodyVersion: 'male_base_v2', files: {}, legacy: {} };
for (const name of [
  'male_base_v2',
  'crew_tee',
  'shorts',
  'Alex',
  'Alex-motion',
  'academy_shirt_fit',
  'charcoal_fit',
  'trousers_fit',
]) {
  const buf = read(name);
  const { issues } = await validateBytes(buf, { maxIssues: 0 });
  result.files[name] = {
    sha256: createHash('sha256').update(buf).digest('hex'),
    errors: issues.numErrors,
    warnings: issues.numWarnings,
    diagnostics: [
      ...new Set(
        issues.messages.filter((m) => m.severity < 2).map((m) => m.code),
      ),
    ],
  };
  console.log(name, issues.numErrors, issues.numWarnings);
  assert.equal(issues.numErrors + issues.numWarnings, 0);
}
const load = async (name) =>
  new GLTFLoader().parseAsync(Uint8Array.from(read(name)).buffer, '');
const { scene, animations } = await load('Alex-motion');
assert.equal(animations.length, 5);
scene.updateMatrixWorld(true);
const meshes = [];
scene.traverse((m) => {
  if (m.isSkinnedMesh) meshes.push(m);
});
assert.equal(meshes.length, 3);
assert.equal(new Set(meshes.map((m) => m.skeleton.bones[0])).size, 1);
const bounds = new T.Box3().setFromObject(scene, true);
result.height = bounds.max.y - bounds.min.y;
assert(Math.abs(result.height - 1.7) < 0.001);
const mixer = new T.AnimationMixer(scene);
result.animations = {};
for (const clip of animations) {
  const action = mixer.clipAction(clip).play();
  const samples = [];
  for (let k = 0; k < 12; k++) {
    mixer.setTime((clip.duration * k) / 12);
    scene.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(scene, true);
    assert(Number.isFinite(box.min.y + box.max.y));
    samples.push(box.min.y);
  }
  result.animations[clip.name] = {
    duration: clip.duration,
    minY: Math.min(...samples),
    peakY: Math.max(...samples),
  };
  action.stop();
}
function surface(m, offset = 0) {
  const g = new T.BufferGeometry();
  const pos = m.geometry.attributes.position.clone(),
    v = new T.Vector3();
  for (let i = offset; i < pos.count; i++) {
    m.getVertexPosition(i, v);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.setAttribute('position', pos);
  g.setIndex(
    new T.BufferAttribute(
      m.geometry.index.array.filter((i) => i >= offset),
      1,
    ),
  );
  return new MeshBVH(g, { indirect: true });
}
const { scene: base } = await load('male_base_v2');
base.updateMatrixWorld(true);
const skin = base.getObjectByProperty('isSkinnedMesh', true);
const body = surface(skin, skin.userData.cageOffset);
for (const key of ['academy_shirt', 'charcoal', 'trousers']) {
  for (const suffix of ['', '_fit']) {
    const name = key + suffix;
    const { scene: model } = await load(name);
    model.updateMatrixWorld(true);
    const m = model.getObjectByProperty('isSkinnedMesh', true);
    m.bind(
      new T.Skeleton(skin.skeleton.bones, m.skeleton.boneInverses),
      new T.Matrix4(),
    );
    if (key === 'academy_shirt')
      m.morphTargetInfluences[m.morphTargetDictionary.armFit] = 1;
    const cloth = surface(m);
    let contacts = 0,
      self = 0;
    body.bvhcast(cloth, new T.Matrix4(), {
      intersectsTriangles(a, b) {
        if (a.intersectsTriangle(b)) contacts++;
        return false;
      },
    });
    cloth.bvhcast(cloth, new T.Matrix4(), {
      intersectsTriangles(a, b, i, j) {
        if (
          i < j &&
          !a.points.some((p) => b.points.some((q) => p.equals(q))) &&
          a.intersectsTriangle(b)
        )
          self++;
        return false;
      },
    });
    result.legacy[name] = { contacts, self };
    console.log(name, contacts, self);
  }
}
fs.writeFileSync(
  new URL('export-checks.json', dir),
  JSON.stringify(result, null, 2),
);
