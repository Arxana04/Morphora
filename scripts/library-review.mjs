import { chromium } from '@playwright/test';
import fs from 'node:fs';
const dir = process.argv[2];
if (!dir) throw Error('Specify an output directory');
fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:5173/');
  await page.evaluate(async (root) => {
    const T = await import('/node_modules/.vite/deps/three.js').catch(() => null);
    const { getCreatorAssembler, getCreatorRuntime } = await import('/src/runtime/runtimeBridge.ts');
    const { studioProject } = await import('/src/store/useCreatorStore.ts');
    const { nativeId, version, profiles } = await import('/src/animeModels/nativeProfiles.ts');
    const runtime = await getCreatorRuntime(),
      assembler = await getCreatorAssembler();
    const renderer = new T.WebGLRenderer({ antialias: true });
    renderer.setSize(400, 600);
    window.draw = async (name, mixed) => {
      const gender = profiles[name]?.gender ?? (name === 'Alex' ? 'male' : 'female');
      const config = studioProject(
        gender,
        profiles[name] ? nativeId(name) : 'body_' + gender + '_' + name.toLowerCase() + '_v2',
        profiles[name] ? version : '2.0.0',
      );
      if (mixed) {
        const { equipShared } = await import('/src/animeModels/shared.ts');
        for (const [who, part] of [
          ['Naruto', 'upperClothing'],
          [name === 'Alex' ? 'Sasuke' : 'Naruto', 'hair'],
          ['Sakura', 'eyes'],
          ['Hinata', 'face'],
          ['Naruto', 'protector'],
        ]) {
          const item = runtime.registry
            .getAllAssets()
            .find((x) => x.shared?.donor === who && x.shared.part === part);
          Object.assign(config, equipShared(config, item));
        }
      }
      const start = performance.now(),
        inst = await assembler.loadCharacter(config),
        ms = performance.now() - start;
      const scene = new T.Scene(),
        light = new T.DirectionalLight(0xffffff, 1.9);
      light.position.set(2, 4, 3);
      scene.add(inst.object3D, new T.HemisphereLight(0xffffff, 0xfff0f0, 1.8), light);
      scene.background = new T.Color(0xf2f1f5);
      const c = new T.OrthographicCamera(-0.7, 0.7, 1.05, -1.05, 0.01, 20);
      const sheet = document.createElement('canvas');
      sheet.width = 2400;
      sheet.height = 600;
      const meshes = [];
      inst.object3D.traverse((o) => {
        if (o.isMesh)
          meshes.push([o.name, o.parent.name, o.material.name, o.geometry.attributes.position.count, o.visible]);
      });
      for (const [i, a] of [0, 45, 90, 180, -90, -45].entries()) {
        c.position.set(4 * Math.sin((a * Math.PI) / 180), 0.94, 4 * Math.cos((a * Math.PI) / 180));
        c.lookAt(0, 0.94, 0);
        renderer.render(scene, c);
        sheet.getContext('2d').drawImage(renderer.domElement, i * 400, 0);
      }
      const result = {
        config,
        ms,
        meshes,
        calls: renderer.info.render.calls,
        memory: { ...renderer.info.memory },
        image: sheet.toDataURL(),
      };
      if (mixed) {
        const { exportCurrentCharacterGlb } = await import('/src/runtime/runtimeBridge.ts');
        const { validateExportedGlb } = await import(
          '/@fs/' + root + '/packages/character-exporter/dist/index.js'
        );
        const { buffer } = await exportCurrentCharacterGlb();
        result.validation = await validateExportedGlb(buffer);
        result.glb = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.readAsDataURL(new Blob([buffer]));
        });
        function frame(i, a, y) {
          c.position.set(4 * Math.sin(a), y, 4 * Math.cos(a));
          c.lookAt(0, y, 0);
          renderer.render(scene, c);
          sheet.getContext('2d').drawImage(renderer.domElement, (i % 6) * 400, Math.floor(i / 6) * 600);
        }
        scene.overrideMaterial = new T.MeshStandardMaterial({ color: 0xd6c9c4 });
        frame(0, 0, 0.94);
        scene.overrideMaterial.dispose();
        scene.overrideMaterial = null;
        inst.setWireframe(true);
        frame(1, 0, 0.94);
        inst.setWireframe(false);
        c.zoom = 4;
        c.updateProjectionMatrix();
        for (let i = 0; i < 4; i++) {
          inst.face.manual.left = inst.face.manual.right = i === 3 ? 0 : i / 2;
          inst.face.update(0.016);
          frame(2 + i, i === 3 ? Math.PI / 2 : 0, name === 'Alex' ? 1.55 : 1.46);
        }
        result.detail = sheet.toDataURL();
        c.zoom = 1;
        c.updateProjectionMatrix();
        sheet.height = 2400;
        for (let i = 0; i < 24; i++) {
          if (i === 12) light.position.set(-3, 1, -1);
          frame(i, (i * Math.PI) / 6, 0.94);
        }
        result.turn = sheet.toDataURL();
        const repeat = performance.now();
        await assembler.loadCharacter(config);
        result.reloadMs = performance.now() - repeat;
      }
      return result;
    };
  }, process.cwd());
  for (const name of process.argv[3]
    ? ['Alex', 'Anya']
    : ['Alex', 'Anya', 'Naruto', 'Sasuke', 'Kakashi', 'Sakura', 'Itachi', 'Hinata', 'Tsunade', 'Annie']) {
    const { image, glb, detail, turn, ...data } = await page.evaluate(
      ([n, m]) => window.draw(n, m),
      [name, !!process.argv[3]],
    );
    for (const [suffix, v] of Object.entries({ '.glb': glb, '-detail.png': detail, '-turn.png': turn }))
      if (v) fs.writeFileSync(dir + '/' + name + suffix, Buffer.from(v.split(',')[1], 'base64'));
    fs.writeFileSync(dir + '/' + name + '.png', Buffer.from(image.split(',')[1], 'base64'));
    fs.writeFileSync(dir + '/' + name + '.json', JSON.stringify(data, null, 2));
    console.log(name);
  }
} finally {
  await browser.close();
}
