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
import { createDefaultCharacterConfig, getPresetsForGender } from '../packages/shared-types/dist/index.js';

// Skip portrait bitmap decoding in Node. Every mesh, index, morph and joint comes from the GLBs.
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
const registry = new AssetRegistry(JSON.parse(fs.readFileSync('assets/registry.json', 'utf8')));
const loader = new AssetLoader({ fetchImpl: async url => new Response(fs.readFileSync(url.slice(1))) });
const academy = process.argv.includes('--academy-sleeves');
const animationPath = process.argv.slice(2).find(arg => !arg.startsWith('--')) ?? path.join(process.env.CHARACTER_LIBRARY_DIR ?? '', 'Alex/exports/InPlace.glb');
const source = await new GLTFLoader().parseAsync(Uint8Array.from(fs.readFileSync(animationPath)).buffer, '');
const clips = ['Idle', 'Walk_Forward', 'Run_Forward'].map(name => {
  const clip = source.animations.find(a => a.name === name);
  assert(clip, 'Missing source clip ' + name);
  for (const track of clip.tracks) {
    track.name = track.name.replace(/^([LR])(UpperArm|LowerArm|Shoulder|Hand|UpperLeg|LowerLeg|Foot|Toes)\./,
      (_, side, bone) => (side === 'L' ? 'Left' : 'Right') + bone + '.');
  }
  return clip;
});

// Only the exposed neck, arms, hands and upper legs can contact the garment.
function collisionSurface(mesh, skin) {
  const g = new BufferGeometry();
  const pos = mesh.geometry.attributes.position;
  const index = mesh.geometry.index.array;
  const ids = [];
  for (let i = 0; i < index.length; i += 3) {
    const tri = index.subarray(i, i + 3);
    if (skin && academy) {
      // Select arms in bind space so raised and crossed arms are tested too.
      if (tri.some(id => Math.abs(pos.getX(id)) > .15 && pos.getY(id) >= .83 && pos.getY(id) < 1.30))
        ids.push(...tri);
      continue;
    }
    if (!skin || tri.some(id => pos.getY(id) < 1.47 && pos.getY(id) > .65)) ids.push(...tri);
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
const failures = [];
for (const preset of getPresetsForGender('male')) {
  const config = createDefaultCharacterConfig('male', preset.id);
  if (academy) config.slots.upperClothing = { assetId: 'alex_academy_shirt', assetVersion: '1.0.0' };
  const instance = await spawnCharacter({ config, registry, loader });
  const { object3D: scene, boneMap: bones } = instance;
  const surfaces = {};
  scene.traverse(obj => {
    if (obj.isSkinnedMesh) surfaces[obj.material.name] = collisionSurface(obj, obj.material.name === 'mat_body_skin');
  });
  let samples = 0;
  function check(label) {
    samples++;
    scene.updateMatrixWorld(true);
    const shirt = surfaces.mat_outfit_tshirt();
    const checks = academy ? [['arms', surfaces.mat_body_skin()]] :
      [['self', shirt], ['skin', surfaces.mat_body_skin()], ['shorts', surfaces.mat_outfit_shorts()]];
    for (const [name, other] of checks) {
      const hit = shirt.bvhcast(other, identity, {
        intersectsTriangles(a, b, i, j) {
          if (other === shirt && (i >= j || a.points.some(p => b.points.some(q => p.equals(q))))) return false;
          return a.intersectsTriangle(b);
        },
      });
      if (hit) failures.push([preset.id, label, name]);
    }
  }
  check('rest');
  const mixer = new AnimationMixer(scene);
  for (const clip of clips) {
    const action = mixer.clipAction(clip).play();
    for (let f = 0; f < 12; f++) {
      mixer.setTime(clip.duration * f / 12);
      check(clip.name + '/' + f);
    }
    action.stop();
  }
  // Interpolate additional joint rotations in radians, restoring the pose between tests.
  function pose(name, rotations) {
    const rest = Object.keys(rotations).map(key => [bones[key], bones[key].quaternion.clone()]);
    for (let f = 1; f <= 8; f++) {
      for (const [key, angles] of Object.entries(rotations)) {
        bones[key].rotation.set(...angles.map(v => v * f / 8));
      }
      check(name + '/' + f);
    }
    for (const [bone, q] of rest) bone.quaternion.copy(q);
  }
  pose('raise', { LeftUpperArm: [0,0,2.25], RightUpperArm: [0,0,-2.25] });
  pose('crouch', {
    Spine: [.35,0,0], Chest: [.22,0,0], LeftUpperLeg: [-1.1,0,0], RightUpperLeg: [-1.1,0,0],
    LeftLowerLeg: [1.5,0,0], RightLowerLeg: [1.5,0,0],
  });
  for (const sign of [-1, 1]) {
    pose('twist' + sign, { Spine: [0,.4 * sign,0], Chest: [0,.4 * sign,0] });
    const lead = sign === 1 ? 'Left' : 'Right';
    const other = sign === 1 ? 'Right' : 'Left';
    pose('reach' + lead, {
      [lead + 'UpperArm']: [-1.45,.3 * sign,.2 * sign],
      [other + 'UpperArm']: [-.6,-.6 * sign,-.45 * sign],
      [other + 'LowerArm']: [-1.2,0,0],
    });
  }
  console.log(preset.id, samples, 'samples');
  instance.dispose();
}
loader.disposeAll();
if (failures.length) {
  console.error(failures);
  process.exitCode = 1;
}
