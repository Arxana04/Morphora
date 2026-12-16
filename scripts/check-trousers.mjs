import { chromium } from '@playwright/test';
import fs from 'node:fs';
const dir = 'review/trousers/';
const catalog = JSON.parse(fs.readFileSync('assets/registry.json'));
const meta = JSON.parse(fs.readFileSync(dir + 'trousers.json'));
const entry = {
  id: meta.id,
  name: meta.name,
  version: meta.version,
  gender: ['male'],
  category: 'lowerClothing',
  modelUrl: '/assets/clothing/male/trousers.glb',
  thumbnailUrl: '/assets/clothing/male/trousers.png',
  attachmentType: 'skinned',
  rigVersion: meta.skeleton,
  compatibleBodyPresets: meta.bodyTypes,
  supportedMorphs: meta.requiredMorphs,
  defaultMorphs: {},
  assetQuality: 'temporary_dev',
  limitations: [
    'Alex preview. Pelvis and upper thigh skin unavailable. Bare feet only. Possible clipping in motion and at slider extremes.',
  ],
  license: { type: 'MIT', source: 'https://github.com/Arxana04/character-library (Alex rig)' },
  status: 'available',
};
fs.writeFileSync(dir + 'candidate.json', JSON.stringify(entry, null, 2));
if (!catalog.assets.some((i) => i.id === entry.id)) catalog.assets.push(entry);
const browser = await chromium.launch({
  args: ['--enable-unsafe-swiftshader', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', console.error);
  await page.route('**/assets/registry.json', (route) => route.fulfill({ json: catalog }));
  await page.route('**/assets/clothing/male/trousers.glb', (route) =>
    route.fulfill({ path: dir + 'trousers.glb' }),
  );
  await page.route('**/motion.glb', (route) =>
    route.fulfill({ path: process.env.CHARACTER_LIBRARY_DIR + '/Alex/exports/InPlace.glb' }),
  );
  await page.goto(
    new URL('/assets/registry.json', process.env.CREATOR_URL ?? 'http://localhost:5173').href,
  );
  const data = await page.evaluate(async () => {
    const viewport = await (await fetch('/src/components/Viewport3D.tsx')).text();
    const T = await import(viewport.match(/import \* as THREE from "([^"]+)"/)[1]);
    const { getCreatorAssembler, exportCurrentCharacterGlb } =
      await import('/src/runtime/runtimeBridge.ts');
    const { useCreatorStore } = await import('/src/store/useCreatorStore.ts');
    const config = useCreatorStore.getState().config;
    config.slots.lowerClothing = { assetId: 'alex_trousers', assetVersion: '1.0.0' };
    const a = await getCreatorAssembler();
    const inst = await a.loadCharacter(config);
    const scene = new T.Scene(),
      cam = new T.OrthographicCamera(-0.52, 0.52, 0.52, -0.52, 0.01, 10),
      r = new T.WebGLRenderer({ antialias: true, alpha: true });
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
    function view(i, v, y = 0.85, z = 0.56, x = 0) {
      cam.position.set(x, y, 3);
      cam.zoom = z;
      cam.updateProjectionMatrix();
      inst.object3D.rotation.y = v;
      r.render(scene, cam);
      c.getContext('2d').drawImage(r.domElement, (i % 3) * 512, Math.floor(i / 3) * 512);
    }
    [-0.65, 0, 0.65, -Math.PI / 2, Math.PI, Math.PI / 2].forEach((v, i) => view(i, v));
    result.worn = c.toDataURL();
    [-0.65, 0, 0.65, -Math.PI / 2, Math.PI, Math.PI / 2].forEach((v, i) => view(i, v, 0.485, 0.99));
    result.fitViews = c.toDataURL();
    view(0, 0, 0.845, 2.5);
    view(1, 0.45, 0.71, 2.4, 0.08);
    view(2, 0, 0.48, 2.4, 0.08);
    view(3, 0.3, 0.15, 2.8, 0.06);
    view(4, 0, 0.16, 2.6);
    view(5, Math.PI, 0.8, 2.5);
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
    const g = imported.scene.getObjectByName('Trousers');
    const original = inst.object3D.getObjectByName('Trousers');
    if (
      !g?.isSkinnedMesh ||
      g.geometry.index.count !== original.geometry.index.count ||
      !g.geometry.attributes.color ||
      g.skeleton.bones.length !== 62 ||
      g.morphTargetInfluences.length !== original.morphTargetInfluences.length
    )
      throw Error('Export mismatch');
    imported.scene.traverse((o) => {
      if (o.material?.name === 'mat_outfit_shorts') throw Error('Shorts leaked into export');
    });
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
      view(i, i === 5 ? 1.57 : 0.4, 0.68, 0.68);
      action.stop();
    }
    result.motion = c.toDataURL();
    result.export.correctives = original.morphTargetInfluences.slice(-2);
    if (!result.export.correctives.some((v) => v > 0)) throw Error('Bend drivers inactive');
    for (const [i, shirt] of ['alex_crew_tee', 'alex_academy_shirt', 'alex_charcoal'].entries()) {
      await a.setAsset('upperClothing', shirt);
      view(i, 0, 0.855, 1.65);
      view(i + 3, Math.PI, 0.855, 1.65);
    }
    result.layers = c.toDataURL();
    await a.setAsset('upperClothing', 'alex_crew_tee');
    const poses = [
      [1.55, 1.55],
      [1.1, 1.5],
      [1.2, 1.6],
    ];
    for (const [i, [hip, knee]] of poses.entries()) {
      for (const side of ['Left', 'Right']) {
        const rear = i === 2 && side === 'Right';
        inst.boneMap[side + 'UpperLeg'].rotation.x = rear ? 0.6 : -hip;
        inst.boneMap[side + 'LowerLeg'].rotation.x = rear ? 0 : knee;
      }
      view(i, 0.45, 0.65, 0.72);
      view(i + 3, Math.PI / 2, 0.65, 0.72);
    }
    result.flexion = c.toDataURL();
    for (const [i, preset] of [
      'male_slim',
      'male_lean',
      'male_athletic',
      'male_muscular',
      'male_heavy',
      'male_lean',
    ].entries()) {
      await a.setBody(preset);
      view(i, i === 5 ? Math.PI : 0, 0.485, 0.94);
    }
    result.presets = c.toDataURL();
    a.removeAsset('lowerClothing');
    let restored = false;
    inst.object3D.traverse((o) => {
      if (o.material?.name === 'mat_outfit_shorts') restored = o.visible;
    });
    if (!restored) throw Error('Missing shorts after removal');
    inst.object3D.traverse((o) => {
      if (o.isMesh && o.material?.name !== 'mat_outfit_shorts') o.visible = false;
    });
    r.setClearColor(0, 0);
    r.setSize(384, 384);
    view(0, 0, 0.77, 2.45);
    result.baseShorts = r.domElement.toDataURL();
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
