import { chromium } from '@playwright/test';
import { build } from '../../styleguard/node_modules/esbuild/lib/main.js';
import { validateBytes } from '../../styleguard/node_modules/gltf-validator/module.mjs';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const dir = new URL('../../review/alex-v2/creator-dev/', import.meta.url);
const hash = (b) => createHash('sha256').update(b).digest('hex');
const manifest = {};
for (const name of [
  'male_base_v2',
  'crew_tee',
  'shorts',
  'Alex-motion',
  'soft/Alex-motion',
]) {
  const data = await readFile(new URL(name + '.glb', dir)),
    { issues } = await validateBytes(data);
  manifest[name] = {
    sha256: hash(data),
    errors: issues.numErrors,
    warnings: issues.numWarnings,
  };
  assert.equal(
    issues.numErrors + issues.numWarnings,
    0,
    JSON.stringify(issues.messages.slice(0, 3)),
  );
}
const source = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
 import * as T from 'three'
 import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
 import { illustrate } from './apps/creator/src/runtime/anime'
 import { reviewAnimeV2 } from './styleguard/packages/visual-style-validator/anime-v2'
 import profile from './styleguard/standards/anime-v2.standard.json'
 Object.assign(window,{T,GLTFLoader,illustrate,reviewAnimeV2,profile})`,
  },
  bundle: true,
  write: false,
});
const browser = await chromium.launch({
  args:
    process.platform === 'darwin'
      ? ['--enable-gpu', '--use-angle=metal']
      : ['--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage(),
    errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 450));
  });
  await page.route('http://alex.local/**', async (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    if (!name)
      return route.fulfill({ contentType: 'text/html', body: '<html></html>' });
    return route.fulfill({ body: await readFile(new URL(name, dir)) });
  });
  await page.goto('http://alex.local/');
  await page.addScriptTag({ content: source.outputFiles[0].text });
  await page.exposeFunction('save', async (name, data) =>
    writeFile(new URL(name, dir), Buffer.from(data.split(',')[1], 'base64')),
  );
  const info = await page.evaluate(async () => {
    const r = new T.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
    });
    const scene = new T.Scene(),
      cam = new T.OrthographicCamera(-0.52, 0.52, 0.98, -0.98, 0.01, 15);
    const key = new T.DirectionalLight(0xfff9f2, 1.65),
      fill = new T.DirectionalLight(0xd0dcff, 0.92);
    key.position.set(2.6, 4.2, 3.2);
    fill.position.set(-3, 1.8, 2.2);
    scene.add(key, fill, new T.AmbientLight(0xe8eaf4, 0.52));
    scene.background = new T.Color(0xe4e7ef);
    const load = (n) => new GLTFLoader().loadAsync(n + 'Alex-motion.glb');
    const [old, now] = await Promise.all([load('soft/'), load('')]);
    const sheet = document.createElement('canvas'),
      ctx = sheet.getContext('2d');
    const W = 340,
      H = 640;
    sheet.width = W * 6;
    sheet.height = H * 2;
    r.setSize(W, H);
    let ink;
    const render = (angle = 0, y = 0.85, dt = 1 / 60) => {
      const a = (angle * Math.PI) / 180;
      cam.position.set(4 * Math.sin(a), y, 4 * Math.cos(a));
      cam.lookAt(0, y, 0);
      ink?.update(r.domElement.width, r.domElement.height, dt);
      r.render(scene, cam);
    };
    for (const [i, model] of [old.scene, now.scene].entries()) {
      scene.add(model);
      if (i) ink = illustrate(model, scene);
      profile.views.forEach((v, k) => {
        render(v);
        ctx.drawImage(r.domElement, k * W, i * H);
      });
      if (!i) scene.remove(model);
    }
    await save('angles.png', sheet.toDataURL());
    sheet.width = 1440;
    sheet.height = 480;
    r.setSize(480, 480);
    cam.left = cam.bottom = -0.203;
    cam.top = cam.right = 0.203;
    cam.updateProjectionMatrix();
    for (const [i, x] of [2.6, -4, 1].entries()) {
      key.position.set(x, i === 2 ? 1 : 4, 3.2);
      render([0, 36, 82][i], 1.49);
      ctx.drawImage(r.domElement, i * 480, 0);
    }
    await save('lighting.png', sheet.toDataURL());
    key.position.set(2.6, 4.2, 3.2);
    cam.left = -0.72;
    cam.right = 0.72;
    cam.top = 1.13;
    cam.bottom = -1.13;
    cam.updateProjectionMatrix();
    r.setSize(432, 678);
    const mixer = new T.AnimationMixer(now.scene),
      clips = now.animations;
    sheet.width = 432 * clips.length;
    sheet.height = 678;
    const samples = [];
    for (const [k, c] of clips.entries()) {
      const action = mixer.clipAction(c).play();
      let last = 0;
      for (let i = 0; i < 14; i++) {
        const t = await new Promise(requestAnimationFrame);
        mixer.update(c.duration / 14);
        render(26);
        if (i === 4) ctx.drawImage(r.domElement, k * 432, 0);
        if (i > 1) samples.push(t - last);
        last = t;
      }
      action.stop();
    }
    await save('motion.png', sheet.toDataURL());
    return {
      ...reviewAnimeV2(
        profile.views,
        clips.map((c) => c.name),
        samples,
      ),
      calls: r.info.render.calls,
      triangles: r.info.render.triangles,
      renderer: r.getContext().getParameter(r.getContext().RENDERER),
    };
  });
  assert.deepEqual(errors, []);
  console.log(info.frameMs, info.clips, info.calls);
  await writeFile(
    new URL('art-check.json', dir),
    JSON.stringify(
      { ...info, manifest, shader: hash(source.outputFiles[0].contents) },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
