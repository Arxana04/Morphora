// Render the catalog icon directly from the shipped garment, without an avatar or dev server.
import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
const three = dirname(createRequire(import.meta.url).resolve('three'));
const directory = new URL('../review/gakuran/', import.meta.url);
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=metal'] });
try {
  const page = await browser.newPage();
  await page.route('http://studio.local/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<script type="importmap">{"imports":{"three":"/build/three.module.js"}}</script>',
      });
    if (path === '/shirt.glb')
      return route.fulfill({ body: await readFile(new URL('gakuran.glb', directory)) });
    return route.fulfill({
      contentType: 'text/javascript',
      body: await readFile(join(three, '..', path)),
    });
  });
  await page.goto('http://studio.local/');
  const images = await page.evaluate(async (sheet) => {
    const T = await import('three');
    const { GLTFLoader } = await import('/examples/jsm/loaders/GLTFLoader.js');
    const { scene: model } = await new GLTFLoader().loadAsync('/shirt.glb');
    const scene = new T.Scene(),
      renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
    // Open up the sleeves for the product shot without changing the saved bind pose.
    for (const [side, sign] of [
      ['Left', 1],
      ['Right', -1],
    ]) {
      model.getObjectByName(side + 'UpperArm').rotation.z += sign * 0.135;
      model.getObjectByName(side + 'LowerArm').rotation.x -= 0.27;
    }
    model.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(model, true);
    const center = box.getCenter(new T.Vector3()),
      scale = box.getSize(new T.Vector3()).y / 0.68;
    scene.add(model, new T.AmbientLight(0xf3f2ff, 1.19));
    for (const [x, y, z, intensity, color] of [
      [-3, 5, 4, 2.04, 0xfffaf6],
      [4, 2, 2, 0.8, 0xebeaff],
      [1, 3, -3, 1.9, 0xffffff],
    ]) {
      const light = new T.DirectionalLight(color, intensity);
      light.position.set(x, y, z);
      scene.add(light);
    }
    const images = [];
    function draw(angle, size, h) {
      const cam = new T.OrthographicCamera(-h, h, h, -h, 0.01, 10);
      cam.position.set(0, center.y - (size === 512 ? 0.018 * scale : 0), 3);
      cam.zoom = 1 / scale;
      cam.updateProjectionMatrix();
      model.rotation.y = angle;
      renderer.setSize(size, size);
      renderer.render(scene, cam);
      return renderer.domElement;
    }
    images.push(draw(0, 384, 0.402).toDataURL());
    if (sheet) {
      const c = document.createElement('canvas');
      c.width = 1536;
      c.height = 1024;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#171e2e';
      ctx.fillRect(0, 0, c.width, c.height);
      [-0.55, 0, 0.55, -Math.PI / 2, Math.PI, Math.PI / 2].forEach((v, i) => {
        ctx.drawImage(draw(v, 512, 0.409), (i % 3) * 512, Math.floor(i / 3) * 512);
      });
      images.push(c.toDataURL());
    }
    return images;
  }, Boolean(process.argv[2]));
  for (const [i, image] of images.entries())
    await writeFile(
      i ? process.argv[2] : new URL('gakuran.png', directory),
      Buffer.from(image.split(',')[1], 'base64'),
    );
} finally {
  await browser.close();
}
