import fs from 'node:fs';
import { chromium } from '@playwright/test';
import { build } from '../../styleguard/node_modules/esbuild/lib/main.js';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';

const folder = 'review/alex-v2/articulation-r1/';
const assets = {
  motion: folder + 'Alex-motion.glb',
  shorts: 'review/alex-v2/creator-dev/shorts.glb',
};
for (const key of ['male_base_v2', 'crew_tee', 'hoodie', 'gakuran']) {
  assets['new' + key] = folder + key + '.glb';
  assets['old' + key] =
    'review/alex-v2/' + (key === 'male_base_v2' ? 'creator-dev/' : 'upper-r1/models/') + key + '.glb';
}
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {illustrate} from './apps/creator/src/runtime/anime';
import {bindPoseCorrectives} from './packages/rigging/src/poseCorrectives';
import {bindDynamicGarments} from './packages/cloth-engine/src/dynamic';
Object.assign(window,{T,GLTFLoader,illustrate,bindPoseCorrectives,bindDynamicGarments});
`,
  },
  bundle: true,
  write: false,
});
const browser = await chromium.launch({ args: ['--enable-gpu', '--use-angle=metal'] });
let video;
try {
  const page = await browser.newPage();
  await page.route('http://review.local/**', (r) => {
    const key = new URL(r.request().url()).pathname.slice(1);
    return r.fulfill(
      key ? { body: fs.readFileSync(assets[key]) } : { contentType: 'text/html', body: '<body></body>' },
    );
  });
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 240));
  });
  await page.goto('http://review.local/');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.exposeFunction('save', async (key, url) => {
    const data = Buffer.from(url.split(',')[1], 'base64');
    if (key !== 'motion') return fs.writeFileSync(folder + key + '.png', data);
    if (!video) {
      const ffmpeg =
        process.env.FFMPEG ||
        execFileSync('python3', ['-c', 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'])
          .toString()
          .trim();
      video = spawn(
        ffmpeg,
        [
          '-loglevel',
          'error',
          '-y',
          '-f',
          'image2pipe',
          '-framerate',
          '15',
          '-i',
          '-',
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          folder + 'motion.mp4',
        ],
        { stdio: ['pipe', 'inherit', 'inherit'] },
      );
    }
    if (!video.stdin.write(data)) await once(video.stdin, 'drain');
  });
  await page.evaluate(async () => {
    const { T, GLTFLoader, illustrate, bindPoseCorrectives, bindDynamicGarments, save } = window;
    const load = (k) => new GLTFLoader().loadAsync('/' + k);
    const clips = (await load('motion')).animations;
    const size = 480,
      renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(size, size);
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 12);
    const sheet = document.createElement('canvas'),
      ctx = sheet.getContext('2d');
    function start(cols, rows) {
      sheet.width = size * cols;
      sheet.height = size * rows;
    }
    async function make(rev, outfit) {
      const world = new T.Scene(),
        group = new T.Group(),
        root = (await load(rev + 'male_base_v2')).scene;
      world.background = new T.Color(0x272839);
      world.add(group, new T.HemisphereLight(0xfffaff, 0xa8addb, 1.65));
      const light = new T.DirectionalLight(0xfff6ee, 2.1);
      light.position.set(3, 5, 4);
      world.add(light);
      group.add(root);
      let skin;
      root.traverse((o) => {
        if (o.isSkinnedMesh) skin = o;
      });
      for (const key of ['shorts', ...(outfit ? [rev + outfit] : [])]) {
        const top = (await load(key)).scene;
        const pieces = [];
        top.traverse((o) => {
          if (o.isSkinnedMesh) pieces.push(o);
        });
        for (const mesh of pieces) {
          mesh.bind(
            new T.Skeleton(
              mesh.skeleton.bones.map((b) => root.getObjectByName(b.name)),
              mesh.skeleton.boneInverses,
            ),
            mesh.bindMatrix,
          );
          root.add(mesh);
        }
      }
      const fit = bindPoseCorrectives(root),
        cloth = bindDynamicGarments(root),
        ink = illustrate(root, group);
      const mixer = new T.AnimationMixer(root);
      function pose(name, t) {
        mixer.stopAllAction();
        if (name) {
          const clip = clips.find((c) => c.name === name);
          mixer.clipAction(clip).play();
          mixer.setTime(Math.min(0.99999, t) * clip.duration);
        }
        fit();
        cloth?.update();
        ink.update(size, size, 0);
      }
      function draw(col, row, label, azimuth = 0, span = 1.98, target = new T.Vector3(0, 0.92, 0)) {
        camera.zoom = 2 / span;
        camera.updateProjectionMatrix();
        camera.position.copy(target).add(new T.Vector3(4 * Math.sin(azimuth), 0.1, 4 * Math.cos(azimuth)));
        camera.lookAt(target);
        renderer.render(world, camera);
        ctx.drawImage(renderer.domElement, col * size, row * size);
        ctx.fillStyle = '#e6e6f5';
        ctx.font = 'bold 15px sans-serif';
        ctx.fillText(label, col * size + 13, row * size + 23);
      }
      return {
        pose,
        draw,
        skin,
        root,
        world,
        dispose() {
          ink.dispose();
          cloth?.dispose();
          root.traverse((o) => {
            if (o.isMesh) {
              o.geometry.dispose();
              o.material.dispose();
            }
          });
        },
      };
    }
    for (const outfit of ['', 'crew_tee', 'hoodie', 'gakuran']) {
      const models = await Promise.all(['old', 'new'].map((r) => make(r, outfit)));
      start(3, 4);
      models.forEach((m, k) => {
        m.pose('Arm_Raise', 0.375);
        [0, 45, 90, 180, -90, -45].forEach((deg, i) =>
          m.draw(
            i % 3,
            k * 2 + Math.floor(i / 3),
            (k ? '2.1' : '2.0') + '  /  ' + deg + '°',
            (deg * Math.PI) / 180,
          ),
        );
      });
      await save(outfit || 'skin', sheet.toDataURL());
      start(4, 2);
      models.forEach((m, k) => {
        m.pose('Pullover', 0.4);
        ['UpperArm', 'LowerArm', 'Hand', 'LIndex1'].forEach((joint, i) => {
          const target = m.root
            .getObjectByName(i === 3 ? joint : 'Left' + joint)
            .getWorldPosition(new T.Vector3());
          m.draw(i, k, (k ? '2.1' : '2.0') + '  /  ' + joint, 0.53, [0.46, 0.36, 0.31, 0.22][i], target);
        });
      });
      await save((outfit || 'skin') + '-detail', sheet.toDataURL());
      if (!outfit) {
        start(4, 2);
        models.forEach((m, k) => {
          const mesh = m.skin,
            g = mesh.geometry,
            mat = mesh.material;
          m.pose('Arm_Raise', 0.375);
          const target = new T.Vector3(0.17, 1.25, 0);
          mesh.material = new T.MeshBasicMaterial({ wireframe: true, color: 0x94acf3 });
          m.draw(0, k, 'Wireframe', 0.32, 0.52, target);
          const attrs = g.attributes,
            colors = new Float32Array(attrs.position.count * 3);
          const live = [],
            rest = [],
            ratios = new Float32Array(attrs.position.count).fill(1);
          for (let i = 0; i < attrs.position.count; i++) {
            live.push(mesh.getVertexPosition(i, new T.Vector3()));
            rest.push(new T.Vector3().fromBufferAttribute(attrs.position, i));
            let w = 0;
            for (let j = 0; j < 4; j++)
              if (mesh.skeleton.bones[attrs.skinIndex.getComponent(i, j)].name === 'LeftUpperArm')
                w += attrs.skinWeight.getComponent(i, j);
            new T.Color().setHSL((1 - w) * 0.65, 0.87, 0.56).toArray(colors, i * 3);
          }
          const prior = attrs.color;
          g.setAttribute('color', new T.BufferAttribute(colors, 3));
          mesh.material = new T.MeshBasicMaterial({ vertexColors: true });
          m.draw(1, k, 'Upper arm weight', 0.32, 0.52, target);
          for (let i = 0; i < g.index.count; i++) {
            const a = g.index.getX(i),
              b = g.index.getX(i % 3 === 2 ? i - 2 : i + 1),
              len = rest[a].distanceTo(rest[b]);
            if (len < 0.001) continue;
            const r = live[a].distanceTo(live[b]) / len;
            for (const j of [a, b]) if (Math.abs(Math.log(r)) > Math.abs(Math.log(ratios[j]))) ratios[j] = r;
          }
          ratios.forEach((r, i) =>
            new T.Color(0xeeeeee)
              .lerp(new T.Color(r > 1 ? 0xed3434 : 0x2048fd), Math.min(1, Math.abs(Math.log(r)) * 2))
              .toArray(colors, i * 3),
          );
          g.attributes.color.needsUpdate = true;
          m.draw(2, k, 'Compression / stretch', 0.32, 0.52, target);
          g.setAttribute('color', prior);
          mesh.material = mat;
          const helper = new T.SkeletonHelper(m.root);
          helper.material.depthTest = false;
          helper.renderOrder = 12;
          m.world.add(helper);
          m.draw(3, k, 'Pivots', 0.32, 0.9, target);
        });
        await save('diagnostics', sheet.toDataURL());
      }
      if (outfit === 'hoodie') {
        start(2, 1);
        for (const clip of ['Arm_Raise', 'Pullover']) {
          for (let i = 0; i < 75; i++) {
            models.forEach((m, k) => {
              m.pose(clip, i / 75);
              m.draw(k, 0, (k ? '2.1' : '2.0') + '  /  ' + clip, 0, 1.48, new T.Vector3(0, 1.22, 0));
            });
            await save('motion', sheet.toDataURL());
          }
        }
      }
      models.forEach((m) => m.dispose());
    }
  });
} finally {
  if (video) {
    const done = once(video, 'exit');
    video.stdin.end();
    if ((await done)[0]) process.exitCode = 1;
  }
  await browser.close();
}
