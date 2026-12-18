import { chromium } from '@playwright/test';
import { build } from '../../styleguard/node_modules/esbuild/lib/main.js';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const dir = new URL('../../review/alex-v2/creator-dev/', import.meta.url);
const still = process.argv.includes('--still');
const output = new URL(
  still ? 'face-review/preview/' : 'face-review/pending/',
  dir,
);
await mkdir(output, { recursive: true });
const hash = async (path) =>
  createHash('sha256')
    .update(await readFile(path))
    .digest('hex');
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
 import * as T from 'three'
 
 import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
 import {illustrate as prior} from './review/alex-v2/creator-dev/face-review/before/anime'
 import {illustrate,inspectionModes} from './apps/creator/src/runtime/anime'
 Object.assign(window,{T,GLTFLoader,prior,illustrate,inspectionModes})`,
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
let encoder;
try {
  const page = await browser.newPage(),
    errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 500));
  });
  await page.route('http://alex.local/**', async (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    if (!name)
      return route.fulfill({ contentType: 'text/html', body: '<html></html>' });
    return route.fulfill({ body: await readFile(new URL(name, dir)) });
  });
  await page.goto('http://alex.local/');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.exposeFunction('save', async (name, data) =>
    writeFile(new URL(name, output), Buffer.from(data.split(',')[1], 'base64')),
  );
  await page.exposeFunction('video', async (data) => {
    if (!encoder) {
      const bin =
        process.env.FFMPEG ||
        execFileSync(
          'python3',
          [
            '-c',
            'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())',
          ],
          { encoding: 'utf8' },
        ).trim();
      encoder = spawn(
        bin,
        [
          '-v',
          'error',
          '-y',
          '-f',
          'image2pipe',
          '-framerate',
          '30',
          '-i',
          'pipe:0',
          '-c:v',
          'libx264',
          '-threads',
          '3',
          '-preset',
          'fast',
          '-crf',
          '16',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          fileURLToPath(new URL('turntable.mp4', output)),
        ],
        { stdio: ['pipe', 'ignore', 'inherit'] },
      );
    }
    if (!encoder.stdin.write(Buffer.from(data.split(',')[1], 'base64')))
      await once(encoder.stdin, 'drain');
  });
  const result = await page.evaluate(async (movie) => {
    const angles = [
      0, 30, 45, 60, 90, 120, 150, 180, 210, 240, 270, 300, 315, 330,
    ];
    const lights = {
      front: [0, 0, 4],
      left: [-4, 0, 0],
      right: [4, 0, 0],
      back: [0, 0, -4],
      overhead: [0, 4, 0],
      studio: [2.6, 4.2, 3.2, 0xfff9f2, 1.65],
      day: [3.8, 5.5, 2.8, 0xfff6e0, 2.8],
      warm: [2, 3.3, 2.5, 0xffc88a, 2],
      night: [-2.2, 3.8, 2.6, 0x9ab7ff, 1.45],
    };
    const r = new T.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
    });
    let W = 400;
    r.setSize(W, W);
    r.toneMapping = T.ACESFilmicToneMapping;
    const cam = new T.PerspectiveCamera(38, 1, 0.05, 100);
    function sheet(cols, rows, w = W, h = w) {
      const c = document.createElement('canvas');
      c.width = cols * w;
      c.height = rows * h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      return {
        c,
        ctx,
        put(i, label) {
          const x = (i % cols) * w,
            y = Math.floor(i / cols) * h;
          ctx.drawImage(r.domElement, x, y, w, h);
          if (label) {
            ctx.fillStyle = '#1b1a30';
            ctx.fillRect(x, y + h - 24, w, 24);
            ctx.fillStyle = 'white';
            ctx.font = '13px sans-serif';
            ctx.fillText(label, x + 8, y + h - 7);
          }
        },
        save: (name) => save(name + '.png', c.toDataURL()),
      };
    }
    const load = async (prev) => {
      const { scene: model, animations } = await new GLTFLoader().loadAsync(
        (prev ? 'face-review/before/' : '') + 'Alex-motion.glb',
      );
      const scene = new T.Scene(),
        light = new T.DirectionalLight();
      scene.background = new T.Color(0xe5e7ef);
      scene.add(light, model);
      const ink = (prev ? prior : illustrate)(model, scene);
      let skin,
        hair,
        bytes = 0;
      const arrays = new Set(),
        mats = new Set(),
        maps = new Set();
      model.traverse((m) => {
        if (!m.isMesh) return;
        if (m.material.name === 'mat_body_skin') skin = m;
        if (m.material.name === 'mat_hair_alex') hair = m;
        const g = m.geometry;
        for (const a of [
          g.index,
          ...Object.values(g.attributes),
          ...Object.values(g.morphAttributes).flat(),
        ])
          if (a) arrays.add(a.array);
        mats.add(m.material);
        if (m.material.map) maps.add(m.material.map);
      });
      for (const a of arrays) bytes += a.byteLength;
      for (const t of maps)
        bytes += (t.image.width * t.image.height * 4 * 4) / 3;
      const head = model.getObjectByName('Head');
      function draw(
        angle = 0,
        rotate = false,
        mode = 'Composite',
        lighting = 'studio',
        dist = 0.61,
        height = 1.49,
      ) {
        const a = (angle * Math.PI) / 180;
        const [x, y, z, c = 0xffffff, intensity = 1.65] = lights[lighting];
        light.position.set(x, y, z);
        light.color.setHex(c);
        light.intensity = intensity;
        model.rotation.y = rotate ? -a : 0;
        cam.position.set(
          rotate ? 0 : dist * Math.sin(a),
          height,
          rotate ? dist : dist * Math.cos(a),
        );
        cam.lookAt(0, height, 0);
        ink.inspect?.(mode);
        ink.update(W, W, 1 / 60);
        r.render(scene, cam);
      }
      const startPrograms = r.info.programs.length;
      const t0 = performance.now();
      await r.compileAsync(scene, cam);
      const compileMs = performance.now() - t0;
      draw();
      const perf = {
        compileMs,
        materials: mats.size,
        hullMaterials: ink ? scene.children.at(-1).children.length : 0,
        bufferTextureBytes: Math.round(bytes),
        draws: r.info.render.calls,
        triangles: r.info.render.triangles,
        programs: r.info.programs.length - startPrograms,
      };
      return { model, scene, draw, perf, skin, hair, head, animations };
    };
    const models = [await load(true), await load(false)],
      now = models[1];
    const sample = sheet(1, 1);
    function pixels() {
      sample.put(0);
      return sample.ctx.getImageData(0, 0, W, W).data;
    }
    const label = (i) => (i ? 'After' : 'Before');
    const quant = (l, t) =>
      l.slice().sort((a, b) => a - b)[Math.floor(l.length * t)];
    for (const m of models) {
      const frames = [],
        times = [];
      let prev = await new Promise(requestAnimationFrame);
      for (let i = 0; i < 72; i++) {
        const dt = await new Promise(requestAnimationFrame);
        const t = performance.now();
        m.draw(i * 5);
        if (i >= 12) {
          frames.push(dt - prev);
          times.push(performance.now() - t);
        }
        prev = dt;
      }
      Object.assign(m.perf, {
        frameMedian: quant(frames, 0.5),
        frameP95: quant(frames, 0.95),
        submissionMean: times.reduce((x, y) => x + y) / times.length,
        submissionP95: quant(times, 0.95),
      });
    }
    const compare = sheet(3, 2);
    for (const [k, m] of models.entries())
      for (const [j, a] of [0, 45, 90].entries()) {
        m.draw(a);
        compare.put(k * 3 + j, label(k) + '  ' + a + '°');
      }
    await compare.save('comparison');
    const anchorDelta = [],
      worldDelta = [],
      orbitFrames = [],
      worldFrames = [];
    // Sample the same visible patch on the cheek at each camera azimuth.
    for (const [k, m] of models.entries()) {
      const pos = m.skin.geometry.attributes.position;
      let best = Infinity,
        index = 0;
      for (let i = 0; i < pos.count; i++) {
        const d = new T.Vector3()
          .fromBufferAttribute(pos, i)
          .distanceTo(new T.Vector3(0.034, 1.394, 0.085));
        if (d < best) {
          index = i;
          best = d;
        }
      }
      for (const rotate of [false, true]) {
        const values = [];
        for (let a = -30; a <= 54; a += 3) {
          m.draw(a, rotate);
          const v = m.skin
            .getVertexPosition(index, new T.Vector3())
            .applyMatrix4(m.skin.matrixWorld)
            .project(cam);
          const x = Math.floor(((v.x + 1) * W) / 2),
            y = Math.floor(((1 - v.y) * W) / 2);
          const px = pixels();
          let sum = 0;
          for (let u = -1; u <= 1; u++)
            for (let j = -1; j <= 1; j++)
              sum += px[((y + j) * W + x + u) * 4 + 1];
          values.push(sum / 9);
        }
        const entry = {
          index,
          range: Math.max(...values) - Math.min(...values),
          values,
        };
        (rotate ? worldDelta : anchorDelta).push(entry);
      }
    }
    for (const rotate of [false, true]) {
      const s = sheet(7, 4, 280);
      for (const [j, a] of angles.entries())
        for (const [k, m] of models.entries()) {
          m.draw(a, rotate);
          s.put(
            Math.floor(j / 7) * 14 + k * 7 + (j % 7),
            label(k) + '  ' + a + '°',
          );
          if (k === 1) (rotate ? worldFrames : orbitFrames).push(a);
        }
      await s.save(rotate ? 'model' : 'orbit');
    }
    const tests = sheet(4, 3, 330);
    for (const [j, mode] of inspectionModes.entries()) {
      now.draw(0, false, mode);
      tests.put(j, mode);
    }
    await tests.save('diagnostics');
    const lightSheet = sheet(3, 3, 330),
      brightness = {};
    for (const [i, l] of Object.keys(lights).entries()) {
      now.draw(0, false, 'Composite', l);
      lightSheet.put(i, l);
      const data = pixels(),
        samples = [];
      for (let y = 221; y < 277; y++)
        for (let x = 169; x < 231; x++) samples.push(data[(y * W + x) * 4 + 1]);
      brightness[l] = [
        quant(samples, 0.05),
        quant(samples, 0.5),
        quant(samples, 0.95),
      ];
    }
    await lightSheet.save('lights');
    const combined = sheet(3, 2, 320);
    for (const [k, m] of models.entries())
      for (const [i, a] of [0, 45, 90].entries()) {
        m.draw(a, false, 'Composite', 'left');
        combined.put(3 * k + i, label(k) + '  left light ' + a + '°');
      }
    await combined.save('shader');
    const motion = sheet(4, 2, 320),
      mixer = new T.AnimationMixer(now.model);
    for (const [i, clip] of now.animations.entries()) {
      const action = mixer.clipAction(clip).play();
      for (let j = 0; j < 12; j++) {
        mixer.setTime((clip.duration * j) / 12);
        now.draw(20);
        if (j === 4) motion.put(i, clip.name);
      }
      action.stop();
    }
    const rest = now.head.quaternion.clone();
    for (const [i, [yaw, tilt]] of [
      [0.6, 0],
      [-0.6, 0],
      [0, 0.34],
    ].entries()) {
      now.head.quaternion.copy(rest);
      now.head.rotateY(yaw);
      now.head.rotateZ(tilt);
      now.draw();
      motion.put(5 + i, i === 2 ? 'Tilt' : 'Turn');
    }
    now.head.quaternion.copy(rest);
    await motion.save('poses');
    // Measure ink intrusion over the front lower face, excluding the fringe.
    const intrusion = [];
    for (const m of models) {
      m.draw();
      const top = pixels();
      const lines = m.scene.children.at(-1);
      lines.visible = false;
      r.render(m.scene, cam);
      const flat = pixels();
      let dark = 0;
      for (let y = 222; y < 275; y++)
        for (let x = 171; x < 229; x++) {
          const start = (y * W + x) * 4;
          if (flat[start] - top[start] > 32) dark++;
        }
      intrusion.push(dark);
    }
    const isolate = sheet(3, 2, 330);
    for (const [j, m] of models.entries()) {
      m.draw();
      isolate.put(j * 3, label(j) + '  composite');
      m.scene.children.at(-1).visible = false;
      r.render(m.scene, cam);
      isolate.put(j * 3 + 1, label(j) + '  no hull');
      m.draw(45, false, 'Composite', 'right');
      isolate.put(j * 3 + 2, label(j) + '  right key');
    }
    await isolate.save('isolation');
    const hull = [],
      zoom = sheet(3, 2, 300);
    for (const [k, dpr] of [1, 2].entries()) {
      r.setPixelRatio(dpr);
      for (const [j, d] of [0.47, 0.72, 1.45].entries()) {
        now.draw(0, false, 'Composite', 'studio', d);
        zoom.put(k * 3 + j, d + ' m   DPR ' + dpr);
        const marked = pixels();
        now.draw(0, false, 'Composite without ink', 'studio', d);
        const bare = pixels();
        let changed = 0,
          central = 0;
        for (let i = 0; i < bare.length; i += 4)
          if (bare[i] - marked[i] > 32) {
            changed++;
            const x = (i / 4) % W,
              y = Math.floor(i / 4 / W);
            if (
              Math.abs(x - 200) < (0.028 * W) / (0.688 * d) &&
              y > 200 + (0.025 * W) / (0.688 * d) &&
              y < 200 + (0.057 * W) / (0.688 * d)
            )
              central++;
          }
        hull.push({ dpr, d, changed, central });
      }
    }
    r.setPixelRatio(1);
    await zoom.save('zoom');
    const body = sheet(3, 2);
    for (const [i, a] of [0, -45, -90, 180, 90, 45].entries()) {
      now.draw(a, false, 'Composite', 'studio', 3.15, 0.78);
      body.put(i, String(a));
    }
    await body.save('body');
    if (movie) {
      const film = sheet(2, 2, 352);
      for (let i = 0; i < 180; i++) {
        for (const [k, m] of models.entries())
          for (const rotate of [false, true]) {
            m.draw(i * 2, rotate);
            film.put(
              k + 2 * Number(rotate),
              label(k) + (rotate ? '   Model turn' : '   Camera orbit'),
            );
          }
        await video(film.c.toDataURL('image/jpeg', 0.965));
      }
    }
    return {
      intrusion,
      angles,
      orbitFrames,
      worldFrames,
      anchorDelta,
      worldDelta,
      brightness,
      hull,
      performance: models.map((m) => m.perf),
      clips: now.animations.map((c) => c.name),
      modes: inspectionModes,
    };
  }, !process.argv.includes('--still'));
  if (encoder) {
    const done = once(encoder, 'exit');
    encoder.stdin.end();
    assert.equal((await done)[0], 0);
  }
  assert.deepEqual(errors, []);
  if (!still) {
    const hashes = {};
    for (const name of [
      'comparison.png',
      'orbit.png',
      'model.png',
      'diagnostics.png',
      'lights.png',
      'shader.png',
      'poses.png',
      'isolation.png',
      'zoom.png',
      'body.png',
      'turntable.mp4',
    ]) {
      hashes['review/alex-v2/creator-dev/face-review/pending/' + name] =
        await hash(new URL(name, output));
    }
    for (const name of [
      'apps/creator/src/runtime/anime.ts',
      'scripts/alex/face-check.mjs',
      'packages/character-assembler/src/hair.ts',
      'scripts/alex/portrait.py',
      'scripts/alex/illustrate.py',
      'review/alex-v2/creator-dev/face-review/before/anime.ts',
      'review/alex-v2/creator-dev/face-review/before/male_base_v2.glb',
      'review/alex-v2/creator-dev/face-review/before/Alex-motion.glb',
      'review/alex-v2/creator-dev/male_base_v2.glb',
      'review/alex-v2/creator-dev/Alex-motion.glb',
    ])
      hashes[name] = await hash(name);
    await writeFile(
      new URL('face-review/checks.json', dir),
      JSON.stringify(
        { ...result, outcome: 'review_required', hashes },
        null,
        2,
      ),
    );
  }
  console.log(result.intrusion);
  console.log(
    result.anchorDelta.map((x) => x.range),
    result.worldDelta.map((x) => x.range),
    result.hull,
    result.performance,
  );
} finally {
  await browser.close();
}
