import { chromium } from '@playwright/test';
import { build } from '../styleguard/node_modules/esbuild/lib/main.js';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
await mkdir('review/blink', { recursive: true });
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {animator,suite} from './styleguard/packages/physics-validator/clips'
import {illustrate} from './apps/creator/src/runtime/anime'
import {FacialAnimation} from './packages/character-assembler/src/blink'
import {exportCharacterGlb} from './packages/character-exporter/src/index'
Object.assign(window,{animator,suite,T,GLTFLoader,illustrate,FacialAnimation,exportCharacterGlb})`,
  },
  bundle: true,
  write: false,
});
const models = {
  body_male_alex_v2: ['review/alex-v2/creator-dev/male_base_v2.glb', 1.443],
  body_female_anya_v2: ['assets/bodies/female/female_base_v2.glb', 1.369],
  body_male_alex: ['assets/bodies/male/alex_body.glb', 1.554],
  body_female_anya: ['assets/bodies/female/anya_body.glb', 1.552],
};
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text());
      console.error(m.text().slice(0, 900));
    }
  });
  await page.route('http://blink.local/**', async (route) => {
    const id = new URL(route.request().url()).pathname.slice(1);
    return id
      ? route.fulfill({ body: await readFile(models[id][0]) })
      : route.fulfill({ contentType: 'text/html', body: '<html></html>' });
  });
  await page.goto('http://blink.local');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(async () => {
    const root = new T.Group(),
      geo = new T.BoxGeometry();
    geo.morphTargetsRelative = true;
    geo.morphAttributes.position = ['blinkLeft', 'blinkRight', 'smile'].map((name, i) => {
      const attr = new T.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3);
      attr.setY(i, 0.01);
      attr.name = name;
      return attr;
    });
    const mesh = new T.Mesh(geo, new T.MeshStandardMaterial());
    mesh.name = 'Face';
    root.add(mesh);
    mesh.morphTargetInfluences.splice(0, 3, 0.6, 0.2, 0.35);
    const { buffer } = await exportCharacterGlb({
      object3D: root,
      config: { name: 'test' },
      animations: [],
    });
    const copy = await new GLTFLoader().parseAsync(buffer, '');
    const face = copy.scene.getObjectByName('Face');
    if (face.morphTargetInfluences[0] !== 0 || mesh.morphTargetInfluences[0] !== 0.6)
      throw Error('Rest pose');
    const mixer = new T.AnimationMixer(copy.scene);
    mixer.clipAction(copy.animations.find((a) => a.name === 'Blink')).play();
    mixer.update(0.09);
    const [l, r, smile] = face.morphTargetInfluences;
    if (l !== 1 || r !== 1 || Math.abs(smile - 0.35) > 0.001)
      throw Error('Invalid exported Blink weights');
  });
  for (const [id, [, y]] of Object.entries(models)) {
    const url = await page.evaluate(
      async ({ id, y }) => {
        const loader = new GLTFLoader(),
          body = (await loader.loadAsync('/' + id)).scene;
        const scene = new T.Scene(),
          camera = new T.OrthographicCamera(-0.105, 0.105, 0.06, -0.06, 0.01, 10);
        const renderer = new T.WebGLRenderer({ antialias: true });
        renderer.setSize(350, 200);
        const light = new T.DirectionalLight(0xffffff, 2);
        scene.add(body, light, new T.AmbientLight(0xffffff, 1));
        scene.background = new T.Color(0xdddddd);
        const face = new FacialAnimation(body, id);
        face.automatic = false;
        const ink = id.endsWith('v2') ? illustrate(body, scene) : null;
        if (ink) face.attachMaterials();
        const sheet = document.createElement('canvas'),
          ctx = sheet.getContext('2d');
        sheet.width = 1050;
        sheet.height = 1000;
        body.updateMatrixWorld(true);
        body.traverse((m) => {
          if (!m.isMesh || m.material.name !== 'mat_body_skin') return;
          const uv = m.geometry.attributes.uv;
          let best = 1;
          for (let i = 0; i < uv.count; i++) {
            const d = Math.hypot(uv.getX(i) - 0.31, uv.getY(i) - 360 / m.material.map.image.height);
            if (d < best) {
              best = d;
              y = m.getVertexPosition(i, new T.Vector3()).applyMatrix4(m.matrixWorld).y;
            }
          }
        });
        for (const [row, a] of [0, -0.78, 0.78, -1.56, 1.56].entries()) {
          const scale = row === 2 ? 1.4 : 1;
          camera.zoom = 1 / scale;
          camera.updateProjectionMatrix();
          camera.position.set(Math.sin(a), y, Math.cos(a) + 0.04);
          camera.lookAt(0, y, 0.04);
          light.position.set(row % 2 ? -3 : 3, 2, 3);
          for (const [col, w] of [0, 0.5, 1].entries()) {
            face.manual.left = face.manual.right = w;
            face.update(1 / 60);
            ink?.update(350, 200, 1 / 60);
            renderer.render(scene, camera);
            ctx.drawImage(renderer.domElement, col * 350, row * 200);
          }
        }
        const { buffer } = await exportCharacterGlb({
          object3D: body,
          config: { name: id },
          animations: [],
        });
        const copy = (await loader.parseAsync(buffer, '')).scene;
        const restored = new FacialAnimation(copy, '');
        const independent = new T.Scene();
        independent.add(copy, new T.AmbientLight(0xffffff, 2));
        camera.position.set(0, y, 1);
        camera.lookAt(0, y, 0);
        renderer.render(independent, camera);
        const open = renderer.domElement.toDataURL();
        restored.manual.left = restored.manual.right = 1;
        restored.update(0);
        renderer.render(independent, camera);
        if (open === renderer.domElement.toDataURL()) throw Error('No blink after reload');
        const pose = animator(body);
        for (const { clip } of suite(id.includes('_male_') ? 'male_slim' : 'female_slim').slice(
          0,
          6,
        )) {
          for (const fps of [30, 60, 120]) {
            face.reset();
            face.blink();
            for (let i = 0; i < fps / 5; i++) {
              pose(clip, 0.2 + i / fps);
              const head = body.getObjectByName('Head');
              const before = head?.quaternion.clone();
              face.update(1 / fps);
              if (head && !before.equals(head.quaternion)) throw Error('Skeletal interference');
              if (i === Math.floor(fps * 0.08) && fps === 60) {
                ink?.update(350, 200, 1 / fps);
                renderer.render(scene, camera);
              }
            }
            if (face.state !== 'waiting') throw Error('Timing drift');
          }
        }
        restored.dispose();
        face.dispose();
        ink?.dispose();
        renderer.dispose();
        return sheet.toDataURL();
      },
      { id, y },
    );
    await writeFile('review/blink/' + id + '.png', Buffer.from(url.split(',')[1], 'base64'));
    console.log(id);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
