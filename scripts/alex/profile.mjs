import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const three = dirname(createRequire(import.meta.url).resolve('three'));
const dir = new URL('../../review/alex-v2/', import.meta.url);
const browser = await chromium.launch({
  args:
    process.platform === 'darwin'
      ? ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist']
      : ['--enable-unsafe-swiftshader'],
});

try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  await page.route('http://studio.local/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/') {
      return route.fulfill({
        contentType: 'text/html',
        body: '<body style="margin:0"><canvas id="c"></canvas><script type="importmap">{"imports":{"three":"/build/three.module.js"}}</script></body>',
      });
    }
    if (pathname === '/oldtee.glb')
      return route.fulfill({
        body: await readFile('assets/clothing/male/crew_tee.glb'),
      });
    if (pathname === '/motion.json')
      return route.fulfill({
        contentType: 'application/json',
        body: await readFile(
          'styleguard/reference-assets/animations/locomotion.json',
        ),
      });
    if (pathname.endsWith('.glb')) {
      return route.fulfill({
        body: await readFile(new URL(pathname.slice(1), dir)),
      });
    }
    return route.fulfill({
      contentType: 'text/javascript',
      body: await readFile(join(three, '..', pathname)),
    });
  });
  await page.goto('http://studio.local/');

  const metrics = await page.evaluate(async () => {
    const T = await import('three');
    const { GLTFLoader } = await import('/examples/jsm/loaders/GLTFLoader.js');
    const loader = new GLTFLoader();

    async function profileAsset(files) {
      const t0 = performance.now();
      const loaded = await Promise.all(
        files.map((f) => loader.loadAsync('/' + f)),
      );
      const loadMs = performance.now() - t0;

      const scene = new T.Scene();
      const renderer = new T.WebGLRenderer({
        canvas: document.getElementById('c'),
        antialias: true,
      });
      renderer.setSize(716, 633);
      scene.add(new T.HemisphereLight(0xfffaff, 0xede4f4, 1.65));
      const dl = new T.DirectionalLight(0xffffff, 2.0);
      dl.position.set(-2, 4, 3);
      scene.add(dl);

      const cam = new T.PerspectiveCamera(35, 716 / 633, 0.05, 50);
      cam.position.set(0, 0.9, 2.6);
      cam.lookAt(0, 0.8, 0);

      const group = new T.Group();
      scene.add(group);
      let masterSkeleton = null;
      let bones = 0;
      loaded.forEach((gltf, idx) => {
        if (idx === 0) {
          group.add(gltf.scene);
          gltf.scene.traverse((o) => {
            if (o.isSkinnedMesh && !masterSkeleton) {
              masterSkeleton = o.skeleton;
              bones = o.skeleton.bones.length;
            }
          });
        } else {
          gltf.scene.traverse((o) => {
            if (o.isSkinnedMesh) {
              o.bind(masterSkeleton, new T.Matrix4());
              group.add(o);
            }
          });
        }
      });

      const mats = new Set();
      const texs = new Set();
      let meshes = 0;
      let tris = 0;
      let verts = 0;
      group.traverse((o) => {
        if (o.isMesh) {
          meshes++;
          verts += o.geometry.attributes.position.count;
          tris +=
            (o.geometry.index?.count ?? o.geometry.attributes.position.count) /
            3;
          const mList = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mList) {
            mats.add(m);
            for (const v of Object.values(m)) {
              if (v && v.isTexture) texs.add(v);
            }
          }
        }
      });
      let texBytes = 0;
      for (const t of texs) {
        const img = t.image;
        if (img?.width && img?.height)
          texBytes += Math.round(img.width * img.height * 4 * 1.33);
      }

      // Measure 60 rAF intervals after 12 warmup frames (matching STYLEGUARD_AUDIT.md protocol)
      const { frames, fps, rotations, hips } = (
        await (await fetch('/motion.json')).json()
      ).male.clips.find((c) => c.name === 'Walk_Forward');
      const times = Array.from({ length: frames }, (_, i) => i / fps),
        rest = group.getObjectByName('Hips').position.toArray();
      const tracks = Object.entries(rotations).map(
        ([name, q]) =>
          new T.QuaternionKeyframeTrack(name + '.quaternion', times, q),
      );
      tracks.push(
        new T.VectorKeyframeTrack(
          'Hips.position',
          times,
          hips.map((x, i) => x + rest[i % 3]),
        ),
      );
      const mixer = new T.AnimationMixer(group);
      mixer.clipAction(new T.AnimationClip('walk', -1, tracks)).play();
      const stamps = [];
      let update = 0,
        submit = 0;
      const gl = renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const device = ext
        ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
        : gl.getParameter(gl.RENDERER);

      await new Promise((resolve) => {
        let count = 0;
        function step(now) {
          const start = performance.now();
          mixer.update(1 / 60);
          group.updateMatrixWorld(true);
          masterSkeleton.update();
          const after = performance.now();
          renderer.render(scene, cam);
          if (count >= 13) {
            update += after - start;
            submit += performance.now() - after;
          }
          count++;
          if (count > 12) stamps.push(now);
          if (stamps.length === 61) return resolve();
          requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
      });
      const intervals = [];
      for (let i = 1; i < stamps.length; i++)
        intervals.push(stamps[i] - stamps[i - 1]);
      intervals.sort((a, b) => a - b);
      const medianMs = (intervals[29] + intervals[30]) / 2;
      const p95Ms = intervals[56];
      const drawCalls = renderer.info.render.calls;
      renderer.dispose();

      return {
        loadMs: Math.round(loadMs * 10) / 10,
        medianFrameMs: Math.round(medianMs * 100) / 100,
        p95FrameMs: Math.round(p95Ms * 100) / 100,
        device,
        meanAnimationMs: update / 60,
        meanRenderSubmissionMs: submit / 60,
        vertices: verts,
        triangles: tris,
        meshes,
        materials: mats.size,
        drawCalls,
        bones,
        textureMB: Math.round((texBytes / (1024 * 1024)) * 100) / 100,
      };
    }

    const v1 = await profileAsset(['alex-v1.glb', 'oldtee.glb']);
    const v2 = await profileAsset([
      'male_base_v2.glb',
      'crew_tee.glb',
      'shorts.glb',
    ]);
    return { v1, v2 };
  });

  await writeFile(
    new URL('profile.json', dir),
    JSON.stringify(metrics, null, 2),
  );
} finally {
  await browser.close();
}
