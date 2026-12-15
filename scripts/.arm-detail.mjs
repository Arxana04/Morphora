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
const animationPath = process.argv[2] ?? path.join(process.env.CHARACTER_LIBRARY_DIR ?? '', 'Alex/exports/InPlace.glb');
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
    if (!skin || tri.some(id => pos.getY(id) < 1.47 && pos.getY(id) > .65)) ids.push(...tri);
  }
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
  const instance = await spawnCharacter({ config: createDefaultCharacterConfig('male', preset.id), registry, loader });
  await instance.assembler.setAsset("upperClothing","alex_academy_shirt");
  const { object3D: scene, boneMap: bones } = instance;
  const surfaces = {};
  scene.traverse(obj => {
    if (obj.isSkinnedMesh) surfaces[obj.material.name] = collisionSurface(obj, obj.material.name === 'mat_body_skin');
  });
  const hits=new Set();
  const mesh=scene.getObjectByName('AcademyShirt');
  let samples = 0;
  function check(label) {
    samples++;
    scene.updateMatrixWorld(true);
    const shirt = surfaces.mat_outfit_tshirt();
    for (const [name, other] of [['skin', surfaces.mat_body_skin()], ['shorts', surfaces.mat_outfit_shorts()]]) {
      const hit = shirt.bvhcast(other, identity, {
        intersectsTriangles(a, b, i, j) {
          if (other === shirt && (i >= j || a.points.some(p => b.points.some(q => p.equals(q))))) return false;
          if(!a.intersectsTriangle(b))return false;
          if (Math.abs(a.a.x)<.117 || a.a.y<1.13) return false;
          const pos=mesh.geometry.attributes.position;
          const k=mesh.geometry.index.getX(shirt.resolveTriangleIndex(i)*3);
          if(pos.getX(k)>0)hits.add([pos.getX(k),pos.getY(k),pos.getZ(k)].map(v=>Math.round(v*1000)).join(','));
          return false;
        },
      });
      if (hit) failures.push([preset.id, label, name]);
    }
  }
  check('rest');
  console.log(preset.id,hits.size,[...hits].slice(0,25));instance.dispose();
}
