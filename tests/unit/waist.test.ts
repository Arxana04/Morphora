import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { AnimationMixer, SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { blendWaist } from '../../packages/character-assembler/src/waist';
import { parseMotionClips, anyaPreviewClips } from '../../apps/creator/src/runtime/alexMotion';
import { bakeCloth } from '../../apps/creator/src/aniguard/cloth';
import { ninjaSprint, ninjaJump } from '../../apps/creator/src/aniguard/ninja';

const bytes = (path: string) => Uint8Array.from(readFileSync(path)).buffer;
const clips = await parseMotionClips(bytes('review/alex-v2/creator-dev/Alex-motion.glb'));

it.each([
  'review/alex-v2/upper-r1/models/crew_tee.glb',
  'review/alex-v2/upper-r1/models/hoodie.glb',
  'assets/clothing/female/crew_tee.glb',
  'assets/clothing/female/hoodie.glb',
  'review/alex-v2/upper-r1/models/gakuran.glb',
  'review/alex-v2/upper-r1/models/charcoal.glb',
])('keeps front waist rows ordered through motion on %s', async path => {
  const loader = new GLTFLoader();
  loader.register(parser => ({
    name: 'GeometryOnly',
    beforeRoot() {
      parser.json.materials = parser.json.materials.map(() => ({}));
      return null;
    },
  }));
  const { scene } = await loader.parseAsync(bytes(path), '');
  const mesh = scene.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh;
  scene.userData.morphoraSlot = 'upperClothing';
  const source = mesh.geometry;
  const weights = source.attributes.skinWeight!.array.slice();
  mesh.geometry = blendWaist(mesh)!;
  expect(source.attributes.skinWeight!.array).toEqual(weights);
  const p = mesh.geometry.attributes.position!;
  const hips = scene.getObjectByName('Hips')!;
  const waist = scene.getObjectByName('Spine')!.getWorldPosition(new Vector3()).y;
  const edges: [number, number][] = [];
  const index = mesh.geometry.index!;
  for (let i = 0; i < index.count; i++) {
    let a = index.getX(i), b = index.getX(i % 3 === 2 ? i - 2 : i + 1);
    if (p.getY(a) > p.getY(b)) [a,b] = [b,a];
    if (Math.abs(p.getX(a)) < 0.05 && p.getZ(a) > 0 && p.getY(a) > waist - 0.065 &&
        p.getY(b) < waist + 0.09 && p.getY(b) - p.getY(a) > 0.02) edges.push([a,b]);
  }
  expect(edges.length).toBeGreaterThan(0);
  const mixer = new AnimationMixer(scene);
  const library = path.includes('female') ? anyaPreviewClips(clips) : clips;
  for (const clip of [...library, ninjaSprint(clips, scene), ninjaJump(clips, scene)]) {
    const release = clip.name.startsWith('Ninja_') ? bakeCloth(scene, clip) : undefined;
    mixer.clipAction(clip).play();
    let gap = Infinity;
    for (let i = 0; i < 24; i++) {
      mixer.setTime(clip.duration * i / 24);
      scene.updateMatrixWorld(true);
      const y = (j: number) => hips.worldToLocal(mesh.localToWorld(mesh.getVertexPosition(j, new Vector3()))).y;
      for (const [a,b] of edges) gap = Math.min(gap, y(b) - y(a));
    }
    expect(gap, clip.name).toBeGreaterThan(0);
    mixer.stopAllAction();
    mixer.uncacheClip(clip);
    release?.();
  }
});
