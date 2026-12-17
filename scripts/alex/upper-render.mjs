import { chromium } from '@playwright/test';
import { build } from '../../styleguard/node_modules/esbuild/lib/main.js';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
const root = 'review/alex-v2/',
  folder = root + 'upper-r1/views/';
fs.mkdirSync(folder, { recursive: true });
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {illustrate} from './apps/creator/src/runtime/anime'
import {upperFitDrivers} from './apps/creator/src/runtime/upperFit'
Object.assign(window,{T,GLTFLoader,illustrate,upperFitDrivers})`,
  },
  bundle: true,
  write: false,
});
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=metal'] });
try {
  const p = await browser.newPage();
  p.on('pageerror', console.error);
  p.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'log') console.log(m.text().slice(0, 400));
  });
  await p.route('http://fit.local/**', (route) => {
    const path = new URL(route.request().url()).pathname.slice(1);
    return route.fulfill(
      path
        ? { body: fs.readFileSync(root + path) }
        : { contentType: 'text/html', body: '<html></html>' },
    );
  });
  await p.goto('http://fit.local/');
  await p.addScriptTag({ content: bundle.outputFiles[0].text });
  await p.exposeFunction('save', (n, s) =>
    fs.writeFileSync(folder + n + '.png', Buffer.from(s.split(',')[1], 'base64')),
  );
  let proc;
  await p.exposeFunction('record', async (n, s) => {
    if (!proc) {
      const exe = execFileSync('python3', [
        '-c',
        'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())',
      ])
        .toString()
        .trim();
      proc = spawn(
        exe,
        [
          '-loglevel',
          'error',
          '-y',
          '-framerate',
          '24',
          '-f',
          'image2pipe',
          '-vcodec',
          'mjpeg',
          '-i',
          '-',
          '-c:v',
          'libx264',
          '-crf',
          '18',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          folder + n + '.mp4',
        ],
        { stdio: ['pipe', 'ignore', 'inherit'] },
      );
    }
    if (s) {
      if (!proc.stdin.write(Buffer.from(s.split(',')[1], 'base64'))) await once(proc.stdin, 'drain');
    } else {
      proc.stdin.end();
      const [code] = await once(proc, 'close');
      if (code) throw Error('video encoding');
      proc = null;
    }
  });
  const perf = await p.evaluate(
    async ({ quick, video }) => {
      const load = (n) => new GLTFLoader().loadAsync(n + '.glb');
      const r = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }),
        scene = new T.Scene(),
        cam = new T.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.01, 10);
      const key = new T.DirectionalLight(0xfff9f2, 1.65),
        fill = new T.DirectionalLight(0xd0dcff, 0.92);
      key.position.set(2.6, 4.2, 3.2);
      fill.position.set(-3, 1.8, 2.2);
      scene.add(key, fill, new T.AmbientLight(0xe8eaf4, 0.52));
      scene.background = new T.Color(0xe4e7ef);
      const { scene: root } = await load('creator-dev/male_base_v2'),
        { animations } = await load('creator-dev/Alex-motion');
      scene.add(root);
      const bones = {},
        base = [];
      root.traverse((o) => {
        if (o.isBone) bones[o.name] = o;
        if (o.isMesh) base.push(o);
      });
      async function attach(path) {
        const data = await load(path);
        let mesh;
        data.scene.traverse((o) => {
          if (o.isSkinnedMesh) mesh = o;
        });
        mesh.bind(
          new T.Skeleton(
            mesh.skeleton.bones.map((b) => bones[b.name]),
            mesh.skeleton.boneInverses,
          ),
          mesh.bindMatrix,
        );
        root.add(mesh);
        return mesh;
      }
      base.push(await attach('upper-r1/models/trousers'));
      const mix = new T.AnimationMixer(root),
        perf = {};
      let ink, top, drivers;
      const W = 480;
      r.setSize(W, W);
      function draw(a = 0, y = 1.126, h = 1.04, x = 0, mode = 'Composite') {
        cam.position.set(x + 4 * Math.sin(a), y, 4 * Math.cos(a));
        cam.lookAt(x, y, 0);
        cam.zoom = 1 / h;
        cam.updateProjectionMatrix();
        drivers();
        ink.inspect(mode === 'wire' || mode === 'weights' ? 'Neutral' : mode);
        ink.update(W, W, 1 / 24, mode === 'wire' || mode === 'weights');
        r.render(scene, cam);
        return r.domElement;
      }
      const sheet = (cols, rows) => {
        const c = document.createElement('canvas');
        c.width = cols * W;
        c.height = rows * W;
        const ctx = c.getContext('2d');
        return {
          add(i, canvas) {
            ctx.drawImage(canvas, (i % cols) * W, Math.floor(i / cols) * W);
          },
          save: (n) => save(n, c.toDataURL()),
        };
      };
      const names = ['crew_tee', 'charcoal', 'gakuran', 'hoodie'],
        compare = sheet(4, 2);
      async function dress(path, old = false) {
        ink?.dispose();
        if (top) root.remove(top);
        top = await attach(path);
        if (old && top.morphTargetDictionary.armFit !== undefined)
          top.morphTargetInfluences[top.morphTargetDictionary.armFit] = 1;
        drivers = upperFitDrivers(root);
        ink = illustrate(root, scene);
      }
      const show = (on) => base.forEach((m) => (m.visible = on));
      for (const [i, n] of names.entries()) {
        await dress('creator-dev/' + n, true);
        compare.add(i, draw(0, 1.087, 0.83));
        await dress('upper-r1/models/' + n);
        compare.add(i + 4, draw(0, 1.087, 0.83));
        if (quick) continue;
        console.log(n);
        for (const worn of [true, false]) {
          show(worn);
          const s = sheet(3, 2);
          for (const [j, a] of [0, -0.68, 0.68, -Math.PI / 2, Math.PI, Math.PI / 2].entries())
            s.add(j, draw(a, worn ? 1.134 : 1.071, worn ? 1.22 : 0.823));
          await s.save(n + (worn ? '-worn' : '-standalone'));
          if (!worn) {
            const bg = scene.background;
            scene.background = null;
            await save(n + '-icon', draw(0, 1.071, 0.8).toDataURL());
            scene.background = bg;
          }
        }
        const modes = sheet(4, 2);
        for (const [j, m] of [
          'Unlit',
          'Neutral',
          'Normals',
          'Cel only',
          'Outline only',
          'Composite',
        ].entries())
          modes.add(j, draw(0.38, 1.08, 0.85, 0, m));
        const old = top.material,
          oldColor = top.geometry.attributes.color;
        top.material = new T.MeshBasicMaterial({ color: 0x222643, wireframe: true });
        modes.add(6, draw(0.38, 1.08, 0.85, 0, 'wire'));
        top.material.dispose();
        const g = top.geometry,
          a = g.attributes,
          colors = [];
        for (let j = 0; j < a.position.count; j++) {
          let arm = 0,
            leg = 0;
          for (let k = 0; k < 4; k++) {
            const id = a.skinIndex.getComponent(j, k),
              w = a.skinWeight.getComponent(j, k);
            if ([17, 18, 40, 41].includes(id)) arm += w;
            if ([12, 35].includes(id)) leg += w;
          }
          colors.push(arm + 0.02, leg + 0.025, Math.max(0, 1 - arm - leg));
        }
        g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
        top.material = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
        modes.add(7, draw(0.38, 1.08, 0.85, 0, 'weights'));
        top.material.dispose();
        g.setAttribute('color', oldColor);
        top.material = old;
        await modes.save(n + '-inspection');
        show(true);
        const close = sheet(2, 2);
        close.add(0, draw(0.3, 1.24, 0.31, 0.16));
        close.add(2, draw(0.57, 1.07, 0.45, 0.19));
        close.add(3, draw(0.23, 0.893, 0.48));
        bones.LeftUpperArm.rotation.z = 1.27;
        close.add(1, draw(0.32, 1.19, 0.44, 0.18));
        bones.LeftUpperArm.rotation.z = 0;
        await close.save(n + '-details');
        if (video) {
          const timing = [];
          const frame = async (a, y, h) => {
            const t = performance.now();
            draw(a, y, h);
            const data = r.domElement.toDataURL('image/jpeg', 0.95);
            timing.push(performance.now() - t);
            await record(n, data);
          };
          for (let k = 0; k < 120; k++) await frame((k * Math.PI) / 60, 1.14, 1.24);
          for (const clip of animations) {
            const act = mix.clipAction(clip).play();
            for (let k = 0; k < Math.ceil(clip.duration * 24); k++) {
              mix.setTime(k / 24);
              await frame(0.52, 0.86, 1.93);
            }
            act.stop();
          }
          for (const [a, joints] of [
            [
              0.45,
              {
                Spine: [0.35, 0, 0],
                Chest: [0.22, 0, 0],
                LeftUpperLeg: [-1.1, 0, 0],
                RightUpperLeg: [-1.1, 0, 0],
                LeftLowerLeg: [1.5, 0, 0],
                RightLowerLeg: [1.5, 0, 0],
              },
            ],
            [0, { LeftUpperArm: [0, 0, 2.25], RightUpperArm: [0, 0, -2.25] }],
            [0.86, { LeftLowerArm: [-1.85, 0, 0], RightLowerArm: [-1.85, 0, 0] }],
            [
              -0.35,
              { Spine: [0, 0.4, 0], Chest: [0, 0.4, 0], Head: [0.1, 0.95, 0], Neck: [0, 0.25, 0] },
            ],
            [
              -0.55,
              {
                LeftUpperArm: [-1.45, 0.3, 0.2],
                RightUpperArm: [-0.6, -0.6, -0.45],
                RightLowerArm: [-1.2, 0, 0],
              },
            ],
          ]) {
            for (let i = 0; i <= 24; i++) {
              const t = (1 - Math.cos((i * Math.PI) / 12)) / 2;
              for (const [k, rot] of Object.entries(joints))
                bones[k].rotation.set(...rot.map((v) => v * t));
              await frame(a, 1.07, 1.76);
            }
          }
          await record(n, null);
          timing.sort((a, b) => a - b);
          perf[n] = {
            frames: timing.length,
            medianRenderReadbackMs: timing[Math.floor(timing.length / 2)],
            p95RenderReadbackMs: timing[Math.floor(timing.length * 0.95)],
            calls: r.info.render.calls,
            triangles: r.info.render.triangles,
          };
        }
      }
      await compare.save('comparison');
      if (!quick) {
        const s = sheet(3, 2);
        for (const [j, path] of [
          'source',
          'alignment',
          'expansion',
          'collision',
          'ease',
          'final',
        ].entries()) {
          await dress(j === 5 ? 'upper-r1/models/hoodie' : 'upper-r1/stages/' + path);
          show(j === 5);
          s.add(j, draw(0.23, 1.12, 0.96));
        }
        await s.save('hoodie-stages');
      }
      return perf;
    },
    { quick: process.argv.includes('--quick'), video: process.argv.includes('--video') },
  );
  if (Object.keys(perf).length)
    fs.writeFileSync(folder + 'performance.json', JSON.stringify(perf, null, 2));
} finally {
  await browser.close();
}
