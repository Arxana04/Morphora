import { chromium } from '@playwright/test';
import fs from 'node:fs';
const dir = 'review/charcoal/';
const catalog = JSON.parse(fs.readFileSync('assets/registry.json'));
const meta = JSON.parse(fs.readFileSync(dir + 'charcoal.json'));
const entry = {
  id: meta.id,
  name: meta.name,
  version: meta.version,
  gender: ['male'],
  category: 'upperClothing',
  modelUrl: '/assets/clothing/male/charcoal.glb',
  thumbnailUrl: '/assets/clothing/male/charcoal.png',
  attachmentType: 'skinned',
  rigVersion: meta.skeleton,
  compatibleBodyPresets: meta.bodyTypes,
  supportedMorphs: meta.requiredMorphs,
  defaultMorphs: {},
  assetQuality: 'temporary_dev',
  limitations: [
    'Alex lean preview. Skinned folds. Possible clipping in sprints, jumps and extreme poses. Hidden torso clearance unverified.',
  ],
  license: { type: 'MIT', source: 'https://github.com/Arxana04/character-library (Alex rig)' },
  status: 'available',
};
fs.writeFileSync(dir + 'candidate.json', JSON.stringify(entry, null, 2));
if (!catalog.assets.some((i) => i.id === entry.id)) catalog.assets.push(entry);
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', console.error);
  await page.route('**/assets/registry.json', (route) => route.fulfill({ json: catalog }));
  await page.route('**/assets/clothing/male/charcoal.glb', (route) =>
    route.fulfill({ path: dir + 'charcoal.glb' }),
  );
  await page.route('**/motion.glb', (route) =>
    route.fulfill({ path: process.env.CHARACTER_LIBRARY_DIR + '/Alex/exports/InPlace.glb' }),
  );
  await page.goto('http://localhost:5173/assets/registry.json');
  const data = await page.evaluate(async () => {
    const viewport = await (await fetch('/src/components/Viewport3D.tsx')).text();
    const T = await import(viewport.match(/import \* as THREE from "([^"]+)"/)[1]);
    const { getCreatorAssembler, exportCurrentCharacterGlb } =
      await import('/src/runtime/runtimeBridge.ts');
    const { useCreatorStore } = await import('/src/store/useCreatorStore.ts');
    const config = useCreatorStore.getState().config;
    config.slots.upperClothing = { assetId: 'alex_charcoal', assetVersion: '1.0.0' };
    const a = await getCreatorAssembler();
    const inst = await a.loadCharacter(config);
    const scene = new T.Scene(),
      cam = new T.OrthographicCamera(-0.52, 0.52, 0.52, -0.52, 0.01, 10),
      r = new T.WebGLRenderer({ antialias: true });
    r.setSize(512, 512);
    r.setClearColor(0x191e2e);
    scene.add(inst.object3D, new T.AmbientLight(0xf3f2ff, 1.28));
    const l = new T.DirectionalLight(0xfffafa, 2.1);
    l.position.set(-2, 4, 3);
    scene.add(l);
    const fill = new T.DirectionalLight(0xddeaff, 0.81);
    fill.position.set(3, 1, 1);
    scene.add(fill);
    const rim = new T.DirectionalLight(0xffffff, 2);
    rim.position.set(2, 4, -3);
    scene.add(rim);
    const c = document.createElement('canvas');
    c.width = 1536;
    c.height = 1024;
    const result = {};
    function view(i, v, y = 1.15, z = 1, x = 0) {
      cam.position.set(x, y, 3);
      cam.zoom = z;
      cam.updateProjectionMatrix();
      inst.object3D.rotation.y = v;
      r.render(scene, cam);
      c.getContext('2d').drawImage(r.domElement, (i % 3) * 512, Math.floor(i / 3) * 512);
    }
    [-0.65, 0, 0.65, -Math.PI / 2, Math.PI, Math.PI / 2].forEach((v, i) => view(i, v));
    result.worn = c.toDataURL();
    view(0, 0, 1.42, 3.5);
    view(1, 0.45, 1.29, 3, 0.16);
    view(2, 0, 1.11, 3, 0.2);
    view(3, 0.3, 0.86, 3.5, 0.22);
    view(4, 0, 0.96, 2.8);
    view(5, Math.PI, 1.31, 2.75);
    result.details = c.toDataURL();
    inst.object3D.rotation.y = 0;
    const { buffer } = await exportCurrentCharacterGlb();
    const { GLTFLoader } = await import(
      '/@fs/' +
        (await (await fetch('/src/runtime/runtimeBridge.ts')).text()).match(
          /from "\/@fs\/(.*?)\/packages\/asset-loader/,
        )[1] +
        '/node_modules/three/examples/jsm/loaders/GLTFLoader.js'
    );
    const loader = new GLTFLoader();
    const imported = await loader.parseAsync(buffer, '');
    const g = imported.scene.getObjectByName('Charcoal');
    const original = inst.object3D.getObjectByName('Charcoal');
    if (
      !g?.isSkinnedMesh ||
      g.geometry.index.count !== original.geometry.index.count ||
      !g.material.map ||
      g.skeleton.bones.length !== 62 ||
      g.morphTargetInfluences.length !== original.morphTargetInfluences.length
    )
      throw Error('Export mismatch');
    result.export = {
      bytes: buffer.byteLength,
      triangles: g.geometry.index.count / 3,
      bones: g.skeleton.bones.length,
      morphs: g.morphTargetDictionary,
    };
    scene.remove(inst.object3D);
    scene.add(imported.scene);
    view(0, 0);
    result.roundtrip = r.domElement.toDataURL();
    scene.remove(imported.scene);
    scene.add(inst.object3D);
    const clips = (await loader.loadAsync('/motion.glb')).animations;
    const mixer = new T.AnimationMixer(inst.object3D);
    for (const [i, name] of [
      'Idle',
      'Walk_Forward',
      'Run_Forward',
      'Sprint_Forward',
      'Jump',
      'Run_Forward',
    ].entries()) {
      const clip = clips.find((q) => q.name === name);
      if (!clip) throw Error(name);
      for (const track of clip.tracks)
        track.name = track.name.replace(
          /^([LR])(UpperArm|LowerArm|Shoulder|Hand|UpperLeg|LowerLeg|Foot|Toes)\./,
          (_, side, bone) => (side === 'L' ? 'Left' : 'Right') + bone + '.',
        );
      const action = mixer.clipAction(clip).play();
      mixer.setTime(clip.duration * (i === 5 ? 0.82 : 0.32));
      view(i, i === 5 ? 1.57 : 0.4, 1.02, 0.7);
      action.stop();
    }
    result.motion = c.toDataURL();
    return result;
  });
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string')
      fs.writeFileSync(dir + key + '.png', Buffer.from(value.split(',')[1], 'base64'));
    else fs.writeFileSync(dir + key + '.json', JSON.stringify(value, null, 2));
  }
} finally {
  await browser.close();
}
