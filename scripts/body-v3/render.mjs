#!/usr/bin/env node
// Pictures of a built V3 body for review: node scripts/body-v3/render.mjs <female|male> <out.png> [body|face|shapes|expressions]
import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const three = join(dirname(createRequire(import.meta.url).resolve('three')), '..');
const [sex, out, view = 'body'] = process.argv.slice(2);
const model = new URL(`../../assets/bodies/${sex}/${sex}_adult_v3.glb`, import.meta.url);
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  page.on('console', (m) => console.log(m.text().slice(0, 200)));
  page.on('pageerror', (e) => console.log(String(e)));
  await page.route('http://studio.local/**', async (route) => {
    const at = new URL(route.request().url()).pathname;
    if (at === '/') return route.fulfill({ contentType: 'text/html', body: '<script type="importmap">{"imports":{"three":"/build/three.module.js"}}</script>' });
    if (at === '/model.glb') return route.fulfill({ body: await readFile(model) });
    return route.fulfill({ contentType: 'text/javascript', body: await readFile(join(three, at)) });
  });
  await page.goto('http://studio.local/');
  const url = await page.evaluate(async (view) => {
    const T = await import('three');
    const { GLTFLoader } = await import('/examples/jsm/loaders/GLTFLoader.js');
    const body = (await new GLTFLoader().loadAsync('/model.glb')).scene, scene = new T.Scene();
    scene.background = new T.Color(0xe6ebf1);
    scene.add(body, new T.HemisphereLight(0xfffaff, 0xd9d0e0, 1.7));
    for (const [x, y, z, i] of [[-2, 4, 4, 1.9], [3, 2, -3, 1.2]]) { const l = new T.DirectionalLight(0xffffff, i); l.position.set(x, y, z); scene.add(l); }
    const box = new T.Box3().setFromObject(body), tall = box.max.y, eye = body.getObjectByName('LeftEye').getWorldPosition(new T.Vector3());
    const set = (values) => body.traverse((o) => { if (o.morphTargetDictionary) for (const [k, i] of Object.entries(o.morphTargetDictionary)) o.morphTargetInfluences[i] = values[k] ?? 0; });
    const around = [0, 45, 90, 180, 270, 315].map((a) => ({ a }));
    const shapes = ['bodyMass', 'muscularity', 'shoulderWidth', 'chestWidth', 'waistWidth', 'hipWidth', 'neckThickness', 'waistDefinition', 'shoulderSlope', 'torsoDepth', 'chestContour'];
    const moods = [{}, { blinkLeft: 1, blinkRight: 1 }, { smile: 1 }, { frown: 1 }, { jawOpen: 0.6, jaw: 0.3 }, { visemeO: 1 }, { browUp: 1 }, { browDown: 1, noseSneer: 1 }];
    const frames = { body: around, face: [0, 45, 90, 180].map((a) => ({ a, close: true })), shapes: [{ a: 20 }, ...shapes.map((s) => ({ a: 20, set: { [s]: 1 } }))], expressions: moods.map((m) => ({ a: 15, close: true, set: m })) }[view];
    const w = view === 'body' || view === 'shapes' ? 360 : 460, h = view === 'body' || view === 'shapes' ? 860 : 560, columns = Math.min(frames.length, 6), rows = Math.ceil(frames.length / columns);
    const sheet = document.createElement('canvas'), g = sheet.getContext('2d');
    sheet.width = w * columns; sheet.height = h * rows;
    const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(w, h);
    frames.forEach((f, i) => {
      set(f.set ?? {});
      const jaw = body.getObjectByName('Jaw');
      jaw.rotation.x = f.set?.jaw ?? 0;
      const high = f.close ? 0.33 : tall * 1.06, mid = f.close ? eye.y - 0.02 : tall / 2, r = T.MathUtils.degToRad(f.a);
      const camera = new T.OrthographicCamera(-high * w / h / 2, high * w / h / 2, high / 2, -high / 2, 0.1, 10);
      camera.position.set(Math.sin(r) * 3, mid, Math.cos(r) * 3);
      camera.lookAt(0, mid, 0);
      renderer.render(scene, camera);
      g.drawImage(renderer.domElement, (i % columns) * w, Math.floor(i / columns) * h);
    });
    return sheet.toDataURL('image/png');
  }, view);
  await writeFile(out, Buffer.from(url.split(',')[1], 'base64'));
} finally { await browser.close(); }
