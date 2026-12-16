import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const three = dirname(createRequire(import.meta.url).resolve('three'));
const dir = new URL('../../review/anya-hoodie/', import.meta.url);
const browser = await chromium.launch({
  args: ['--enable-unsafe-swiftshader'],
});

try {
  const page = await browser.newPage();
  page.on('console', (m) => console.log(m.text().slice(0, 180)));
  await page.route('http://studio.local/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/') {
      return route.fulfill({
        contentType: 'text/html',
        body: '<script type="importmap">{"imports":{"three":"/build/three.module.js"}}</script>',
      });
    }
    if (pathname.endsWith('.glb')) {
      return route.fulfill({
        body: await readFile(
          new URL(
            '../../assets/' +
              (pathname.includes('base') ? 'bodies' : 'clothing') +
              '/female' +
              pathname,
            dir,
          ),
        ),
      });
    }
    return route.fulfill({
      contentType: 'text/javascript',
      body: await readFile(join(three, '..', pathname)),
    });
  });
  await page.goto('http://studio.local/');
  await page.exposeFunction('save', async (name, url) =>
    writeFile(
      new URL(name + '.png', dir),
      Buffer.from(url.split(',')[1], 'base64'),
    ),
  );

  await page.evaluate(
    async (presets) => {
      const T = await import('three');
      const { GLTFLoader } =
        await import('/examples/jsm/loaders/GLTFLoader.js');
      const load = async (name) =>
        (await new GLTFLoader().loadAsync('/' + name + '.glb')).scene;

      const [body, hoodie, shorts] = await Promise.all(
        ['female_base_v2', 'hoodie', 'shorts'].map(load),
      );
      const scene = new T.Scene();
      const renderer = new T.WebGLRenderer({ antialias: true });
      scene.background = new T.Color(0xf6efeb);
      scene.add(new T.HemisphereLight(0xfffaff, 0xede4f4, 1.65));
      for (const [x, y, z, i] of [
        [-3, 5, 4, 2.1],
        [2, 1, -3, 1.4],
      ]) {
        const l = new T.DirectionalLight(0xffffff, i);
        l.position.set(x, y, z);
        scene.add(l);
      }

      const group = new T.Group();
      scene.add(group);
      let bodyMesh;
      body.traverse((m) => {
        if (m.isSkinnedMesh && !bodyMesh) bodyMesh = m;
      });
      const boneByName = new Map(
        bodyMesh.skeleton.bones.map((b) => [b.name, b]),
      );
      const restQuats = new Map(
        bodyMesh.skeleton.bones.map((b) => [b.name, b.quaternion.clone()]),
      );
      for (const garment of [hoodie, shorts]) {
        garment.traverse((m) => {
          if (m.isSkinnedMesh) {
            m.bind(bodyMesh.skeleton, new T.Matrix4());
          }
        });
      }

      group.add(body, hoodie, shorts);
      const cam = new T.OrthographicCamera(-0.57, 0.57, 0.57, -0.57, 0.01, 10);
      const c = document.createElement('canvas');
      const ctx = c.getContext('2d');
      for (const mode of ['standalone', 'worn', 'motion', 'presets']) {
        const worn = mode !== 'standalone';
        body.visible = shorts.visible = worn;
        cam.position.set(0, worn ? 1.09 : 1.055, 3);
        c.width = 2160;
        c.height = 1440;
        renderer.setSize(720, 720);
        for (const [i, angle] of [
          0,
          -0.67,
          -Math.PI / 2,
          Math.PI,
          2.44,
          Math.PI / 2,
        ].entries()) {
          group.rotation.y = angle;
          for (const [name, b] of boneByName)
            b.quaternion.copy(restQuats.get(name));
          const motion = mode === 'motion';
          const preset = mode === 'presets' ? presets[i] : null;
          group.traverse((m) => {
            if (m.morphTargetDictionary)
              for (const [name, j] of Object.entries(m.morphTargetDictionary))
                m.morphTargetInfluences[j] = preset?.morphs[name] ?? 0;
          });
          cam.zoom = motion ? 0.89 : worn ? 1.14 : 1.73;
          cam.updateProjectionMatrix();
          {
            group.rotation.y = 0;
            for (const [side, sign] of [
              ['Left', 1],
              ['Right', -1],
            ]) {
              function rotate(part, axis, angle) {
                const b = boneByName.get(side + part);
                const q = b.parent.getWorldQuaternion(new T.Quaternion());
                b.quaternion.premultiply(
                  new T.Quaternion().setFromAxisAngle(
                    axis.applyQuaternion(q.invert()),
                    angle,
                  ),
                );
              }
              rotate(
                'UpperArm',
                new T.Vector3(0, 0, 1),
                sign *
                  (motion ? [-0.69, 0.58, 1.34, -0.4, -0.5, -0.65][i] : -0.74),
              );
              rotate(
                'LowerArm',
                new T.Vector3(0, 1, 0),
                -sign * (motion ? [0, 0, 0.2, 1.2, 0.4, 0.05][i] : 0.11),
              );
            }
            if (motion && i === 4) boneByName.get('Chest').rotateY(0.47);
            if (motion && i === 5) boneByName.get('Head').rotateY(-0.6);
          }
          group.rotation.y = motion
            ? 0
            : mode === 'presets'
              ? i === 5
                ? Math.PI
                : 0
              : angle;
          renderer.render(scene, cam);
          if (!worn && i === 0)
            await window.save(
              '../../assets/clothing/female/hoodie',
              renderer.domElement.toDataURL(),
            );
          if (mode === 'worn' && i === 1)
            await window.save('preview', renderer.domElement.toDataURL());
          ctx.drawImage(
            renderer.domElement,
            (i % 3) * 720,
            Math.floor(i / 3) * 720,
          );
        }
        await window.save(mode, c.toDataURL());
      }
    },
    JSON.parse(
      await readFile(
        new URL(
          '../../styleguard/reference-assets/base-bodies/catalog.json',
          dir,
        ),
        'utf8',
      ),
    ).female.presets,
  );
} finally {
  await browser.close();
}
