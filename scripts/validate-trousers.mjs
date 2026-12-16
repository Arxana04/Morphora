// Run after building workspace packages. Mesh-only validation needs no WebGL context.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AnimationMixer, BufferGeometry, Matrix4, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH } from 'three-mesh-bvh';
import { AssetRegistry } from '../packages/asset-registry/dist/index.js';
import { AssetLoader } from '../packages/asset-loader/dist/index.js';
import { spawnCharacter } from '../packages/character-runtime/dist/index.js';
import {
  BODY_MORPH_DEFINITIONS,
  BODY_PROPORTION_DEFINITIONS,
  createDefaultCharacterConfig,
  getPresetsForGender,
} from '../packages/shared-types/dist/index.js';

// Skip portrait bitmap decoding in Node. Every mesh, index, morph and joint comes from the GLBs.
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
const candidate = JSON.parse(fs.readFileSync('review/trousers/candidate.json'));
const raw = JSON.parse(fs.readFileSync('assets/registry.json'));
raw.assets = raw.assets.filter((a) => a.id !== candidate.id);
raw.assets.push(candidate);
const loader = new AssetLoader({
  fetchImpl: async (url) =>
    new Response(
      fs.readFileSync(url.endsWith('/trousers.glb') ? 'review/trousers/trousers.glb' : url.slice(1)),
    ),
});
const animationPath =
  process.argv.slice(2).find((arg) => !arg.startsWith('--')) ??
  path.join(process.env.CHARACTER_LIBRARY_DIR ?? '', 'Alex/exports/InPlace.glb');
const source = await new GLTFLoader().parseAsync(
  Uint8Array.from(fs.readFileSync(animationPath)).buffer,
  '',
);
const clips = ['Idle', 'Walk_Forward', 'Run_Forward', 'Sprint_Forward', 'Jump'].map((name) => {
  const clip = source.animations.find((a) => a.name === name);
  assert(clip, 'Missing source clip ' + name);
  for (const track of clip.tracks) {
    track.name = track.name.replace(
      /^([LR])(UpperArm|LowerArm|Shoulder|Hand|UpperLeg|LowerLeg|Foot|Toes)\./,
      (_, side, bone) => (side === 'L' ? 'Left' : 'Right') + bone + '.',
    );
  }
  return clip;
});

// Include all available skin below the head, including feet.
function collisionSurface(mesh, skin) {
  const g = new BufferGeometry();
  const pos = mesh.geometry.attributes.position;
  const index = mesh.geometry.index.array;
  const ids = [];
  for (let i = 0; i < index.length; i += 3) {
    const tri = index.subarray(i, i + 3);
    if (!skin || tri.some((id) => pos.getY(id) < 1.47)) ids.push(...tri);
  }
  assert(ids.length > 0, 'Missing collision geometry');
  g.setIndex(ids);
  g.setAttribute('position', pos.clone());
  const bvh = new MeshBVH(g, { indirect: true });
  const vertices = new Set(ids);
  const p = new Vector3();
  return () => {
    for (const id of vertices) {
      mesh.getVertexPosition(id, p).applyMatrix4(mesh.matrixWorld);
      assert(Number.isFinite(p.lengthSq()));
      g.attributes.position.setXYZ(id, p.x, p.y, p.z);
    }
    bvh.refit();
    return bvh;
  };
}

const identity = new Matrix4();
const reports = [];
for (const preset of getPresetsForGender('male')) {
  const config = createDefaultCharacterConfig('male', preset.id);
  if (!candidate.compatibleBodyPresets.includes(preset.id) && !process.argv.includes('--explore'))
    continue;
  config.slots.lowerClothing = { assetId: candidate.id, assetVersion: candidate.version };
  const instance = await spawnCharacter({ config, registry: new AssetRegistry(raw), loader });
  const { object3D: scene, boneMap: bones } = instance;
  const surfaces = {},
    meshes = {};
  scene.traverse((obj) => {
    if (obj.isSkinnedMesh) meshes[obj.material.name] = obj;
    if (obj.isSkinnedMesh)
      surfaces[obj.material.name] = collisionSurface(obj, obj.material.name === 'mat_body_skin');
  });
  const samples = [],
    contacts = [];
  function check(label) {
    samples.push(label);
    scene.updateMatrixWorld(true);
    meshes.CharcoalTwill.onBeforeRender();
    const trousers = surfaces.CharcoalTwill();
    const checks = [
      ['skin', surfaces.mat_body_skin()],
      ['tee', surfaces.mat_outfit_tshirt()],
    ];

    for (const [name, other] of checks) {
      const touched = new Set();
      trousers.bvhcast(other, identity, {
        intersectsTriangles(a, b, i, j) {
          if (!a.intersectsTriangle(b)) return false;
          touched.add(trousers.resolveTriangleIndex(i));
          return false;
        },
      });
      if (touched.size)
        contacts.push({
          label,
          name,
          triangles: touched.size,
          first: Math.min(...touched),
          last: Math.max(...touched),
        });
    }
  }
  check('rest');
  const construction = JSON.parse(fs.readFileSync('review/trousers/construction.json'));
  const mesh = meshes.CharcoalTwill;
  const size = (ids) => {
    const points = ids.map((id) => mesh.getVertexPosition(id, new Vector3()));
    return Math.round(
      points.reduce((sum, p, i) => sum + p.distanceTo(points[(i + 1) % points.length]), 0) * 1000,
    );
  };
  const dimensions = {
    waistMm: size(construction.waist),
    hipMm: size(construction.hip[3]),
    hemsMm: construction.hems.map(size),
  };
  dimensions.jointsMm = Object.fromEntries(
    [
      'Hips',
      'LeftUpperLeg',
      'LeftLowerLeg',
      'LeftFoot',
      'RightUpperLeg',
      'RightLowerLeg',
      'RightFoot',
    ].map((key) => [
      key,
      bones[key]
        .getWorldPosition(new Vector3())
        .toArray()
        .map((v) => Math.round(v * 1000)),
    ]),
  );
  assert(!meshes.mat_outfit_shorts.visible);
  const assembler = instance.assembler;
  const defaults = structuredClone(config.body);
  const morphs = BODY_MORPH_DEFINITIONS.filter((d) => candidate.supportedMorphs.includes(d.key));
  assert.equal(morphs.length, 6);
  for (const bound of ['min', 'max']) {
    for (const d of morphs) {
      assembler.setMorph(d.key, d[bound]);
      check(d.key + '/' + bound);
      assembler.setMorph(d.key, defaults.morphs[d.key] ?? 0);
    }
    for (const d of BODY_PROPORTION_DEFINITIONS) {
      assembler.setProportions({ ...defaults.proportions, [d.key]: d[bound] });
      check(d.key + '/' + bound);
      assembler.setProportions(defaults.proportions);
    }
    for (const d of morphs) assembler.setMorph(d.key, d[bound]);
    check('combined/' + bound);
    for (const d of morphs) assembler.setMorph(d.key, defaults.morphs[d.key] ?? 0);
  }
  const mixer = new AnimationMixer(scene);
  for (const clip of clips) {
    const action = mixer.clipAction(clip).play();
    for (let f = 0; f < 12; f++) {
      mixer.setTime((clip.duration * f) / 12);
      check(clip.name + '/' + f);
    }
    action.stop();
  }
  // Interpolate additional joint rotations in radians, restoring the pose between tests.
  function pose(name, rotations) {
    const rest = Object.keys(rotations).map((key) => [bones[key], bones[key].quaternion.clone()]);
    for (let f = 1; f <= 8; f++) {
      for (const [key, angles] of Object.entries(rotations)) {
        bones[key].rotation.set(...angles.map((v) => (v * f) / 8));
      }
      check(name + '/' + f);
    }
    for (const [bone, q] of rest) bone.quaternion.copy(q);
  }
  pose('sit', {
    LeftUpperLeg: [-1.55, 0, 0],
    RightUpperLeg: [-1.55, 0, 0],
    LeftLowerLeg: [1.55, 0, 0],
    RightLowerLeg: [1.55, 0, 0],
  });
  pose('stride', {
    LeftUpperLeg: [-1.2, 0.2, 0.36],
    RightUpperLeg: [0.6, 0, -0.3],
    LeftLowerLeg: [1.6, 0, 0],
  });
  pose('raise', { LeftUpperArm: [0, 0, 2.25], RightUpperArm: [0, 0, -2.25] });
  pose('crouch', {
    Spine: [0.35, 0, 0],
    Chest: [0.22, 0, 0],
    LeftUpperLeg: [-1.1, 0, 0],
    RightUpperLeg: [-1.1, 0, 0],
    LeftLowerLeg: [1.5, 0, 0],
    RightLowerLeg: [1.5, 0, 0],
  });
  for (const sign of [-1, 1]) {
    pose('twist' + sign, { Spine: [0, 0.4 * sign, 0], Chest: [0, 0.4 * sign, 0] });
    const lead = sign === 1 ? 'Left' : 'Right';
    const other = sign === 1 ? 'Right' : 'Left';
    pose('reach' + lead, {
      [lead + 'UpperArm']: [-1.45, 0.3 * sign, 0.2 * sign],
      [other + 'UpperArm']: [-0.6, -0.6 * sign, -0.45 * sign],
      [other + 'LowerArm']: [-1.2, 0, 0],
    });
  }
  const skin = meshes.mat_body_skin;
  assembler.removeAsset('lowerClothing');
  assert(!scene.getObjectByName('Trousers'));
  assert(meshes.mat_outfit_shorts.visible);
  await assembler.setAsset('lowerClothing', candidate.id);
  assert(scene.getObjectByName('Trousers')?.isSkinnedMesh);
  assert(scene.getObjectById(skin.id));
  reports.push({ preset: preset.id, samples, contacts, dimensions, reequipped: true });
  console.log(
    preset.id,
    samples.length,
    'samples',
    new Set(contacts.map((c) => c.label)).size,
    'with contacts',
  );
  instance.dispose();
}
loader.disposeAll();
fs.writeFileSync(
  'review/trousers/' + (process.argv.includes('--explore') ? 'explore' : 'fit') + '.json',
  JSON.stringify(reports, null, 2),
);
if (!process.argv.includes('--explore')) {
  assert.equal(reports.length, candidate.compatibleBodyPresets.length);
  assert(!reports.some((r) => r.contacts.some((c) => c.label === 'rest')), 'Rest pose intersection');
}
