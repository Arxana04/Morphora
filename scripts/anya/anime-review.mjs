import { chromium } from '@playwright/test';
import { build } from '../../styleguard/node_modules/esbuild/lib/main.js';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const dir = new URL('../../review/anya-anime-v2/', import.meta.url);
await mkdir(dir, { recursive: true });
const files = {
  body: 'bodies/female/female_base_v2',
  hair: 'hair/anya_low_twins',
  tee: 'clothing/female/crew_tee',
  shorts: 'clothing/female/shorts',
  hoodie: 'clothing/female/hoodie',
};
const assets = {},
  hashes = {};
const digest = (b) => createHash('sha256').update(b).digest('hex');
for (const [id, path] of Object.entries(files)) {
  const file = 'assets/' + path + '.glb';
  assets[id] = await readFile(file);
  hashes[file] = digest(assets[id]);
}
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {illustrate,ramps} from './apps/creator/src/runtime/anime'
import {twinTailMotion} from './apps/creator/src/runtime/twinTailMotion'
import {animator,suite,duration} from './styleguard/packages/physics-validator/clips'
import {reviewAnimeV2} from './styleguard/packages/visual-style-validator/anime-v2'
import profile from './styleguard/standards/anime-v2.standard.json'
Object.assign(window,{T,GLTFLoader,illustrate,ramps,twinTailMotion,animator,suite,duration,reviewAnimeV2,profile})
`,
  },
  bundle: true,
  write: false,
});
const browser = await chromium.launch({
  args: ['--enable-unsafe-swiftshader'],
});
const quick = process.argv.includes('--still');
let video;
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text());
      console.error(m.text().slice(0, 900));
    }
  });
  await page.route('http://anya.local/**', (route) => {
    const id = new URL(route.request().url()).pathname.slice(1);
    return id
      ? route.fulfill({ body: assets[id] })
      : route.fulfill({ contentType: 'text/html', body: '<html></html>' });
  });
  await page.goto('http://anya.local/');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.exposeFunction('save', async (name, url) => {
    const data = Buffer.from(url.split(',')[1], 'base64');
    if (name !== 'video') return writeFile(new URL(name + '.png', dir), data);
    if (!video) {
      const ffmpeg =
        process.env.FFMPEG ||
        execFileSync(
          'python3',
          [
            '-c',
            'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())',
          ],
          { encoding: 'utf8' },
        ).trim();
      video = spawn(ffmpeg, [
        '-v',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        '24',
        '-i',
        'pipe:0',
        '-c:v',
        'libx264',
        '-threads',
        '3',
        '-crf',
        '17',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        fileURLToPath(new URL('motion.mp4', dir)),
      ]);
    }
    if (!video.stdin.write(data)) await once(video.stdin, 'drain');
  });
  const result = await page.evaluate(async (quick) => {
    const r = new T.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
    });
    const scene = new T.Scene(),
      root = new T.Group(),
      cam = new T.OrthographicCamera(-0.5, 0.5, 0.88, -0.88, 0.01, 12);
    const key = new T.DirectionalLight(0xfff9f2, 1.65),
      fill = new T.DirectionalLight(0xd0dcff, 0.92);
    fill.position.set(-3, 1.8, 2.2);
    key.position.set(2.6, 4.2, 3.2);
    scene.add(key, fill, new T.AmbientLight(0xe8eaf4, 0.52), root);
    scene.background = new T.Color(0xe4e7ef);
    const [body, hair, tee, shorts, hoodie] = await Promise.all(
      ['body', 'hair', 'tee', 'shorts', 'hoodie'].map(
        async (n) => (await new GLTFLoader().loadAsync('/' + n)).scene,
      ),
    );
    const bob = body.getObjectByName('AnyaBody_Hair');
    const twins = hair.getObjectByName('AnyaLowTwins');
    const skeleton = body.getObjectByName('AnyaBody').skeleton;
    root.add(body);
    for (const asset of [hair, tee, shorts, hoodie]) {
      const mesh = asset.children.find((o) => o.isSkinnedMesh);
      mesh.bind(skeleton, new T.Matrix4());
      root.add(mesh);
    }
    const shirt = root.getObjectByName('AnyaCrewTee'),
      hood = root.getObjectByName('AnyaBasicHoodie');
    bob.visible = hood.visible = false;
    const move = twinTailMotion(root),
      pose = animator(root),
      clips = suite('female_slim')
        .slice(0, 5)
        .map((s) => s.clip);
    const sheet = document.createElement('canvas'),
      ctx = sheet.getContext('2d');
    let ink, w, h;
    function setup(width, height, span, n, rows) {
      w = width;
      h = height;
      r.setSize(w, h);
      sheet.width = w * n;
      sheet.height = h * rows;
      cam.top = span / 2;
      cam.bottom = -cam.top;
      cam.right = (cam.top * w) / h;
      cam.left = -cam.right;
      cam.updateProjectionMatrix();
    }
    function draw(deg, y, col, row, dt = 1 / 60) {
      const a = (deg * Math.PI) / 180;
      cam.position.set(4 * Math.sin(a), y, 4 * Math.cos(a));
      cam.lookAt(0, y, 0);
      move(dt);
      ink?.update(w, h, dt);
      r.render(scene, cam);
      if (col !== null) ctx.drawImage(r.domElement, col * w, row * h);
    }
    const saveSheet = (name) => window.save(name, sheet.toDataURL());
    pose(clips[0], 0);
    setup(330, 590, 1.72, 6, 2);
    for (let row = 0; row < 2; row++) {
      if (row) ink = illustrate(root, scene);
      profile.views.forEach((angle, i) => draw(angle, 0.797, i, row));
    }
    await saveSheet('comparison');
    setup(500, 640, 0.65, 3, 1);
    for (const [i, a] of [0, 35, 90].entries()) draw(a, 1.28, i, 0);
    await saveSheet('portrait');
    setup(396, 396, 0.362, 4, 2);
    for (const [i, position] of [
      [0, 2, 4],
      [-4, 2, 1],
      [4, 2, 1],
      [0, 2, -4],
    ].entries()) {
      key.position.set(...position);
      draw(0, 1.398, i, 0);
      draw(42, 1.398, i, 1);
    }
    await saveSheet('lighting');
    key.position.set(2.6, 4.2, 3.2);
    setup(430, 540, 0.84, 3, 2);
    hood.visible = true;
    shirt.visible = false;
    twins.morphTargetInfluences[2] = 1;
    for (let j = 0; j < 2; j++) {
      bob.visible = Boolean(j);
      twins.visible = !bob.visible;
      for (const [i, a] of [0, 45, 180].entries()) draw(a, 1.185, i, j);
    }
    await saveSheet('wardrobe');
    bob.visible = hood.visible = false;
    twins.visible = shirt.visible = true;
    twins.morphTargetInfluences[2] = 0;
    if (quick) return;
    setup(480, 768, 1.91, 5, 1);
    const intervals = [];
    for (const [i, clip] of clips.entries()) {
      const count = Math.round(duration(clip) * 24);
      let prior;
      for (let j = 0; j < count; j++) {
        pose(clip, j / 24);
        const t = await new Promise(requestAnimationFrame);
        draw(24, 0.8, j === Math.floor(count * 0.35) ? i : null, 0, 1 / 24);
        if (j > 1) intervals.push(t - prior);
        prior = t;
        await window.save('video', r.domElement.toDataURL());
      }
    }
    await saveSheet('motion');
    const samples = [];
    for (let i = 0; i < 35; i++) {
      pose(clips[1], i / 48);
      const t = await new Promise(requestAnimationFrame);
      draw(25, 0.8, null, 0, 1 / 48);
      if (i > 3) samples.push(t - last);
      var last = t;
    }
    const stats = {
      calls: r.info.render.calls,
      triangles: r.info.render.triangles,
      renderer: r.getContext().getParameter(r.getContext().RENDERER),
    };
    ink.dispose();
    return {
      ...reviewAnimeV2(
        profile.views,
        clips.map((c) => c.name),
        samples,
      ),
      ...stats,
      materials: Object.keys(ramps),
      lighting: profile.lighting,
      distances: profile.distances,
      subject: 'Anya v2',
      frames: intervals.length + 2 * clips.length,
    };
  }, quick);
  if (video) {
    const done = once(video, 'exit');
    video.stdin.end();
    assert.equal((await done)[0], 0);
  }
  assert.deepEqual(errors, []);
  if (result) {
    for (const file of [
      'apps/creator/src/runtime/anime.ts',
      'apps/creator/src/runtime/twinTailMotion.ts',
      'styleguard/standards/anime-v2.standard.json',
      'styleguard/reference-assets/animations/locomotion.json',
    ])
      hashes[file] = digest(await readFile(file));
    for (const file of [
      'comparison.png',
      'portrait.png',
      'lighting.png',
      'wardrobe.png',
      'motion.png',
      'motion.mp4',
    ])
      hashes['review/anya-anime-v2/' + file] = digest(
        await readFile(new URL(file, dir)),
      );
    await writeFile(
      new URL('review.json', dir),
      JSON.stringify({ ...result, hashes }, null, 2),
    );
    console.log(result.frameMs, result.calls, result.frames);
  }
} finally {
  await browser.close();
}
