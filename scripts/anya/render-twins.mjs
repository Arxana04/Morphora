import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const three = dirname(createRequire(import.meta.url).resolve('three'));
const dir = new URL('../../review/anya-twins/', import.meta.url);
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
    if (pathname === '/anya_low_twins.glb')
      return route.fulfill({
        body: await readFile(
          new URL('../../assets/hair/anya_low_twins.glb', dir),
        ),
      });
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

  await page.evaluate(async () => {
    const T = await import('three');
    const { GLTFLoader } = await import('/examples/jsm/loaders/GLTFLoader.js');
    const load = async (name) =>
      (await new GLTFLoader().loadAsync('/' + name + '.glb')).scene;

    const [body, tee, shorts, hair, hoodie] = await Promise.all(
      ['female_base_v2', 'crew_tee', 'shorts', 'anya_low_twins', 'hoodie'].map(
        load,
      ),
    );
    const scene = new T.Scene();
    const renderer = new T.WebGLRenderer({ antialias: true });
    scene.background = new T.Color(0x111217);
    scene.add(new T.HemisphereLight(0xfffaff, 0xede4f4, 2.15));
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
    const boneByName = new Map(bodyMesh.skeleton.bones.map((b) => [b.name, b]));

    for (const garment of [tee, shorts, hair, hoodie]) {
      garment.traverse((m) => {
        if (m.isSkinnedMesh) {
          m.bind(bodyMesh.skeleton, new T.Matrix4());
        }
      });
    }

    group.add(body, tee, shorts, hair, hoodie);

    body.getObjectByName('AnyaBody_Hair').visible = false;
    const mesh = hair.getObjectByName('AnyaLowTwins');
    for (const [side, sign] of [
      ['Left', 1],
      ['Right', -1],
    ]) {
      const b = boneByName.get(side + 'UpperArm');
      const q = b.parent.getWorldQuaternion(new T.Quaternion());
      b.quaternion.premultiply(
        new T.Quaternion().setFromAxisAngle(
          new T.Vector3(0, 0, 1).applyQuaternion(q.invert()),
          sign * -0.78,
        ),
      );
    }
    const cam = new T.OrthographicCamera(-0.201, 0.201, 0.34, -0.34, 0.01, 10);
    cam.position.set(0, 1.29, 3);
    renderer.setSize(544, 920);
    const c = document.createElement('canvas');
    c.width = 544 * 6;
    c.height = 920;
    const ctx = c.getContext('2d');
    for (const mode of ['worn', 'standalone', 'hoodie', 'turns']) {
      body.visible = shorts.visible = mode !== 'standalone';
      tee.visible = mode === 'worn' || mode === 'turns';
      hoodie.visible = mode === 'hoodie';
      mesh.morphTargetInfluences[2] = Number(hoodie.visible);
      for (const [i, a] of [
        0,
        -0.74,
        -Math.PI / 2,
        Math.PI,
        2.4,
        Math.PI / 2,
      ].entries()) {
        group.rotation.y = mode === 'turns' ? 0 : a;
        const head = boneByName.get('Head');
        if (mode === 'turns')
          head.rotation.y = [-0.8, -0.45, -0.2, 0.2, 0.45, 0.8][i];
        mesh.morphTargetInfluences[5] = Math.max(0, -head.rotation.y / 1.14);
        mesh.morphTargetInfluences[6] = Math.max(0, head.rotation.y / 1.14);
        renderer.render(scene, cam);
        ctx.drawImage(renderer.domElement, i * 544, 0);
        if (i === 0 && mode === 'worn')
          await window.save('front', renderer.domElement.toDataURL());
      }
      await window.save(mode, c.toDataURL());
    }
    boneByName.get('Head').rotation.y = 0;
    mesh.morphTargetInfluences[5] = mesh.morphTargetInfluences[6] = 0;
    const full = new T.OrthographicCamera(-0.264, 0.264, 0.65, -0.65, 0.01, 10);
    full.position.set(0, 1, 3);
    renderer.setSize(432, 1064);
    c.width = 432 * 6;
    c.height = 1064;
    for (const [i, a] of [
      0,
      -0.74,
      -Math.PI / 2,
      Math.PI,
      2.4,
      Math.PI / 2,
    ].entries()) {
      group.rotation.y = a;
      renderer.render(scene, full);
      ctx.drawImage(renderer.domElement, i * 432, 0);
    }
    await window.save('outfit', c.toDataURL());
  });
} finally {
  await browser.close();
}
