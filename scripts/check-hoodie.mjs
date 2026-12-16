import { chromium } from '@playwright/test';
import fs from 'node:fs';
const modern = process.argv.includes('--v2');
const dir = 'review/hoodie/';
const catalog = JSON.parse(fs.readFileSync('assets/registry.json'));
const meta = JSON.parse(fs.readFileSync(dir + 'hoodie.json'));
const entry = {
  id: meta.id,
  name: meta.name,
  version: meta.version,
  gender: ['male'],
  category: 'upperClothing',
  modelUrl: '/assets/clothing/male/hoodie.glb',
  thumbnailUrl: '/assets/clothing/male/hoodie.png',
  attachmentType: 'skinned',
  rigVersion: meta.skeleton,
  compatibleBodyPresets: meta.bodyTypes,
  supportedMorphs: meta.requiredMorphs,
  defaultMorphs: {},
  assetQuality: 'temporary_dev',
  limitations: [
    'Lean Alex. Extreme body sliders can clip. Skinned folds may pinch at the armpits. Hidden torso clearance unverified.',
  ],
  license: { type: 'MIT', source: 'https://github.com/Arxana04/character-library (Alex rig)' },
  status: 'available',
};
fs.writeFileSync(dir + 'candidate.json', JSON.stringify(entry, null, 2));
catalog.assets = catalog.assets.filter((i) => i.id !== entry.id && i.id !== 'alex_hoodie_v2');
catalog.assets.push(entry);
if (
  modern &&
  !fs.readFileSync('apps/creator/src/runtime/runtimeBridge.ts', 'utf8').includes('alex_hoodie_v2')
)
  catalog.assets.push({ ...entry, id: 'alex_hoodie_v2', version: '2.0.0' });
const browser = await chromium.launch({
  args: ['--enable-unsafe-swiftshader', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', console.error);
  await page.route('**/assets/registry.json', (route) => route.fulfill({ json: catalog }));
  await page.route('**/assets/clothing/male/hoodie.glb', (route) =>
    route.fulfill({ path: dir + (modern ? 'hoodie_v2.glb' : 'hoodie.glb') }),
  );
  await page.route('**/assets/alex-preview/hoodie.glb', (route) =>
    route.fulfill({ path: dir + 'hoodie_v2.glb' }),
  );
  await page.route('**/motion.glb', (route) =>
    route.fulfill({ path: process.env.CHARACTER_LIBRARY_DIR + '/Alex/exports/InPlace.glb' }),
  );
  await page.goto((process.env.CREATOR_URL ?? 'http://localhost:5173') + '/assets/registry.json');
  const data = await page.evaluate(async (modern) => {
    const viewport = await (await fetch('/src/components/Viewport3D.tsx')).text();
    const T = await import(viewport.match(/import \* as THREE from "([^"]+)"/)[1]);
    const { getCreatorAssembler, exportCurrentCharacterGlb } =
      await import('/src/runtime/runtimeBridge.ts');
    const { useCreatorStore } = await import('/src/store/useCreatorStore.ts');
    const config = useCreatorStore.getState().config;
    const suffix = modern ? '_v2' : '',
      assetVersion = modern ? '2.0.0' : '1.0.0';
    config.body.assetId = 'body_male_alex' + suffix;
    config.body.assetVersion = assetVersion;
    if (modern) config.slots.lowerClothing = { assetId: 'alex_shorts_v2', assetVersion };
    config.slots.upperClothing = { assetId: 'alex_hoodie' + suffix, assetVersion };
    const a = await getCreatorAssembler();
    const inst = await a.loadCharacter(config);
    const scene = new T.Scene(),
      cam = new T.OrthographicCamera(-0.52, 0.52, 0.52, -0.52, 0.01, 10),
      r = new T.WebGLRenderer({ antialias: true });
    r.setSize(512, 512);
    r.setClearColor(0x30313a);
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
    function view(i, v, y = 1.15, z = 0.82, x = 0) {
      cam.position.set(x, y, 3);
      cam.zoom = z;
      cam.updateProjectionMatrix();
      inst.object3D.rotation.y = v;
      r.render(scene, cam);
      c.getContext('2d').drawImage(r.domElement, (i % 3) * 512, Math.floor(i / 3) * 512);
    }
    [-0.65, 0, 0.65, -Math.PI / 2, Math.PI, Math.PI / 2].forEach((v, i) => view(i, v));
    result.worn = c.toDataURL();
    [0, -0.68, -Math.PI / 2, Math.PI, Math.PI - 0.68, Math.PI / 2].forEach((v, i) =>
      view(i, v, 0.86, 0.56),
    );
    result.uniform = c.toDataURL();
    const cloth = inst.object3D.getObjectByName('Hoodie');
    const orig = cloth.material;
    cloth.material = new T.MeshStandardMaterial({ color: 0xaaaaaa, side: T.FrontSide });
    [-0.65, 0, 0.65, -Math.PI / 2, Math.PI, Math.PI / 2].forEach((v, i) => view(i, v));
    result.culling = c.toDataURL();
    cloth.material.dispose();
    cloth.material = orig;
    view(0, 0, 1.42, 3.5);
    view(1, 0.45, 1.29, 3, 0.16);
    view(2, 0, 1.02, 3, 0.12);
    view(3, 0.3, 0.86, 3.5, 0.22);
    view(4, 0, 0.85, 2.8);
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
    const g = imported.scene.getObjectByName('Hoodie');
    const original = inst.object3D.getObjectByName('Hoodie');
    if (
      !g?.isSkinnedMesh ||
      g.geometry.index.count !== original.geometry.index.count ||
      !g.geometry.attributes.color ||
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
    const bones = inst.boneMap;
    const rest = new Map(Object.values(bones).map((b) => [b, b.quaternion.clone()]));
    const reset = () => rest.forEach((q, b) => b.quaternion.copy(q));
    for (const [i, angle] of [0, 1.12, 2.25, 0].entries()) {
      bones.LeftUpperArm.rotation.z = angle;
      bones.RightUpperArm.rotation.z = -angle;
      view(i, 0.3, 1.15, 0.63);
    }
    reset();
    bones.Spine.rotation.y = 0.45;
    bones.Chest.rotation.y = 0.38;
    bones.Head.rotation.y = -0.62;
    view(4, 0.5, 1.12, 0.85);
    reset();
    bones.LeftUpperArm.rotation.x = -1.44;
    bones.RightUpperArm.rotation.x = -1.25;
    bones.RightLowerArm.rotation.x = -1;
    view(5, -0.64, 1.12, 0.85);
    reset();
    result.poses = c.toDataURL();
    for (const [i, name] of Object.keys(original.morphTargetDictionary).slice(0, 6).entries()) {
      a.setMorph(name, 0.5);
      view(i, 0.35, 1.1, 1);
      a.setMorph(name, 0);
    }
    result.mids = c.toDataURL();
    return result;
  }, modern);
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string')
      fs.writeFileSync(
        dir + (modern ? 'v2-' : '') + key + '.png',
        Buffer.from(value.split(',')[1], 'base64'),
      );
    else fs.writeFileSync(dir + (modern ? 'v2-' : '') + key + '.json', JSON.stringify(value, null, 2));
  }
} finally {
  await browser.close();
}
