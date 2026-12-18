import { upperFitDrivers } from '../../apps/creator/src/runtime/upperFit.ts';
import {
  applySkeletalProportions,
  captureRestBoneTransforms,
} from '../../packages/rigging/dist/index.js';
import fs from 'node:fs';
import { validateBytes } from '../../styleguard/node_modules/gltf-validator/module.mjs';
import { getPresetsForGender } from '../../packages/shared-types/dist/index.js';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH } from 'three-mesh-bvh';
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
const base = 'review/alex-v2/creator-dev/',
  out = 'review/alex-v2/upper-r1/',
  before = process.argv.includes('--before'),
  quick = process.argv.includes('--quick');
const names = ['crew_tee', 'charcoal', 'gakuran', 'hoodie'];
const read = async (name, folder = base) =>
  new GLTFLoader().parseAsync(Uint8Array.from(fs.readFileSync(folder + name + '.glb')).buffer, '');
const { scene } = await read('male_base_v2'),
  { animations } = await read('Alex-motion'),
  bones = {},
  identity = new T.Matrix4();
scene.traverse((o) => {
  if (o.isBone) bones[o.name] = o;
});
function surface(mesh) {
  const g = mesh.geometry.clone(),
    p = g.attributes.position,
    bvh = new MeshBVH(g, { indirect: true }),
    v = new T.Vector3();
  return {
    mesh,
    bvh,
    update() {
      for (let i = 0; i < p.count; i++) {
        mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
        p.setXYZ(i, v.x, v.y, v.z);
      }
      bvh.refit();
    },
  };
}
const body = surface(scene.getObjectByName('AlexBody'));
async function attach(name, folder) {
  const root = (await read(name, folder)).scene;
  let mesh;
  root.traverse((o) => {
    if (o.isSkinnedMesh) mesh = o;
  });
  mesh.bind(
    new T.Skeleton(
      mesh.skeleton.bones.map((b) => bones[b.name]),
      mesh.skeleton.boneInverses,
    ),
    mesh.bindMatrix,
  );
  scene.add(mesh);
  return surface(mesh);
}
const lower = [body, await attach('shorts'), await attach('trousers', before ? base : out + 'models/')];
const result = {},
  tops = {};
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
if (only && !names.includes(only)) throw Error('Unknown garment');
for (const name of names) {
  if (only && only !== name) continue;
  const folder = before ? base : out + 'models/';
  const { issues } = await validateBytes(fs.readFileSync(folder + name + '.glb'));
  const top = (tops[name] = await attach(name, folder));
  const g = top.mesh.geometry;
  const hem = [];
  for (let i = 0; i < g.attributes.position.count; i++)
    if (
      g.attributes.position.getY(i) < 1 &&
      g.attributes.skinIndex.getX(i) !== 18 &&
      g.attributes.skinIndex.getX(i) !== 41 &&
      Math.abs(g.attributes.position.getX(i)) < 0.133
    )
      hem.push(i);
  top.hem = hem
    .sort((a, b) => g.attributes.position.getY(a) - g.attributes.position.getY(b))
    .slice(0, 18);
  result[name] = {
    hash: (await import('node:crypto'))
      .createHash('sha256')
      .update(fs.readFileSync(folder + name + '.glb'))
      .digest('hex'),
    errors: issues.numErrors,
    warnings: issues.numWarnings,
    diagnostics: issues.messages.slice(0, 3),
    frames: [],
  };
}
const drivers = upperFitDrivers(scene),
  restMap = captureRestBoneTransforms(bones);
const mixer = new T.AnimationMixer(scene);
const presets = getPresetsForGender('male').sort(
  (a, b) => Number(b.id === 'male_lean') - Number(a.id === 'male_lean'),
);
let preset;
function test(label, time = 0) {
  if (
    process.argv.includes('--focus') &&
    label !== 'rest' &&
    !(label === 'Jump' && (time === 0.5 || time === 0.625)) &&
    label !== 'raise'
  )
    return;
  drivers();
  scene.updateMatrixWorld(true);
  for (const m of lower) m.update();
  for (const [name, top] of Object.entries(tops)) {
    if (preset !== 'male_lean' && name !== 'crew_tee') continue;
    top.update();
    const row = {
      preset,
      label,
      time: +time.toFixed(4),
      hem: Math.round(
        Math.min(...top.hem.map((k) => top.bvh.geometry.attributes.position.getY(k))) * 1000,
      ),
    };
    const pos = top.mesh.geometry.attributes.position;
    for (const [idx, s] of lower.entries()) {
      const ids = new Set(),
        against = new Set();
      top.bvh.bvhcast(s.bvh, identity, {
        intersectsTriangles(a, b, i, j) {
          if (a.intersectsTriangle(b)) {
            ids.add(top.bvh.resolveTriangleIndex(i));
            against.add(s.bvh.resolveTriangleIndex(j));
          }
          return false;
        },
      });
      if (ids.size) {
        const region = {};
        for (const k of ids) {
          const v = top.mesh.geometry.index.getX(k * 3),
            x = Math.abs(pos.getX(v)),
            y = pos.getY(v);
          const key =
            y > 1.31 && x < 0.14
              ? 'neck'
              : y > 1.14
                ? 'shoulder'
                : x > 0.15 && y > 0.92
                  ? 'elbow'
                  : x > 0.18
                    ? 'wrist'
                    : y > 0.97
                      ? 'torso'
                      : 'hem';
          region[key] = (region[key] || 0) + 1;
        }
        row[['skin', 'shorts', 'trousers'][idx]] = {
          count: ids.size,
          against: [...against].slice(0, 12),
          region,
          first: [...ids].slice(0, label === 'rest' || label === 'twist' ? 300 : 4),
        };
      }
    }
    result[name].frames.push(row);
  }
}
function morph(values) {
  for (const { mesh } of [...lower, ...Object.values(tops)])
    for (const [k, value] of Object.entries(values)) {
      const i = mesh.morphTargetDictionary[k];
      if (i !== undefined) mesh.morphTargetInfluences[i] = value;
    }
}
for (const item of presets) {
  preset = item.id;
  applySkeletalProportions(bones, restMap, item.proportions);
  morph(item.morphs);
  test('rest');
  if (quick && preset !== 'male_lean') continue;
  if (preset === 'male_lean')
    for (const key of Object.keys(item.morphs)) {
      for (const f of [0.5, 1]) {
        morph({ [key]: f });
        test(key, f);
      }
      morph(item.morphs);
    }
  for (const clip of animations) {
    const action = mixer.clipAction(clip).play();
    const n = quick ? 5 : 16;
    for (let i = 0; i < n; i++) {
      const t = (clip.duration * i) / n;
      mixer.setTime(t);
      test(clip.name, t);
    }
    action.stop();
  }
  for (const [name, pose] of Object.entries({
    raise: { LeftUpperArm: [0, 0, 2.25], RightUpperArm: [0, 0, -2.25] },
    bend: { LeftLowerArm: [-1.85, 0, 0], RightLowerArm: [-1.85, 0, 0] },
    crouch: {
      Spine: [0.35, 0, 0],
      Chest: [0.22, 0, 0],
      LeftUpperLeg: [-1.1, 0, 0],
      RightUpperLeg: [-1.1, 0, 0],
      LeftLowerLeg: [1.5, 0, 0],
      RightLowerLeg: [1.5, 0, 0],
    },
    twist: { Spine: [0, 0.4, 0], Chest: [0, 0.4, 0], Head: [0.1, 0.95, 0], Neck: [0, 0.25, 0] },
    combat: {
      LeftUpperArm: [-1.45, 0.3, 0.2],
      RightUpperArm: [-0.6, -0.6, -0.45],
      RightLowerArm: [-1.2, 0, 0],
    },
  })) {
    const saved = Object.keys(pose).map((k) => [bones[k], bones[k].quaternion.clone()]);
    for (const f of quick ? [1] : [0.25, 0.5, 0.75, 1]) {
      for (const [k, r] of Object.entries(pose)) bones[k].rotation.set(...r.map((x) => x * f));
      test(name, f);
    }
    for (const [b, q] of saved) b.quaternion.copy(q);
  }
  console.log(
    preset,
    Object.values(result).map(
      (r) => r.frames.filter((f) => f.preset === preset && (f.skin || f.trousers || f.shorts)).length,
    ),
  );
}
fs.writeFileSync(
  out +
    (only ? only + '-' : '') +
    (process.argv.includes('--focus') ? 'focus-' : '') +
    (quick ? 'quick-' : '') +
    (before ? 'before' : 'after') +
    '.json',
  JSON.stringify(result),
);
for (const [name, r] of Object.entries(result))
  console.log(
    name,
    r.errors,
    r.warnings,
    JSON.stringify(r.frames[0]),
    r.frames.filter((f) => f.skin || f.shorts || f.trousers).length,
  );
