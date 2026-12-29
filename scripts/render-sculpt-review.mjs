// MESH_REVIEW=/tmp pnpm exec vitest run tests/unit/mesh-sculpt.test.ts -t 'Quad authoring'
// node scripts/render-sculpt-review.mjs /tmp
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
const dir = process.argv[2],
  out = 'review/anatomical-mesh-v2';
const data = Object.fromEntries(
  ['original', 'refined', 'beforeRaise', 'raised'].map((id) => [
    id,
    JSON.parse(readFileSync(resolve(dir, id + '.json'))),
  ]),
);
for (const name of ['Alex', 'Anya'])
  copyFileSync(resolve(dir, name + '-metrics.json'), out + '/' + name + '-metrics.json');
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.route('http://mesh.local/**', (r) => {
    const file = new URL(r.request().url()).pathname.slice(1);
    return r.fulfill(
      file
        ? { path: resolve('node_modules/three/build', file) }
        : { body: '<html></html>', contentType: 'text/html' },
    );
  });
  await page.goto('http://mesh.local/');
  const bytes = await page.evaluate(async (data) => {
    const T = await import('/three.module.js');
    const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    const w = 340,
      h = 350;
    renderer.setSize(w, h);
    renderer.setClearColor(0x141522);
    const cv = document.createElement('canvas');
    cv.width = w * 4;
    cv.height = (h + 36) * 4;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#202136';
    ctx.fillRect(0, 0, cv.width, cv.height);
    for (const [k, label] of [
      'Runtime wire',
      'Neutral clay',
      'Profile',
      'Displacement',
      'Raking light',
      'Arms raised',
      'Wardrobe',
      'Wardrobe side',
    ].entries()) {
      for (let b = 0; b < 2; b++) {
        const frames = k === 5 ? [data.beforeRaise, data.raised] : [data.original, data.refined];
        const scene = new T.Scene(),
          cam = new T.OrthographicCamera(-0.36, 0.36, 0.375, -0.375, 0.01, 5);
        cam.position.set(k === 2 || k === 7 ? 2 : 0, 1.105, k === 2 || k === 7 ? 0 : 2);
        cam.lookAt(0, 1.105, 0);
        const lamp = new T.DirectionalLight(0xfff6ec, k === 4 ? 3.4 : 2.3);
        lamp.position.set(k === 4 ? -1 : 0.48, 0.68, k === 4 ? 0.18 : 0.77);
        scene.add(lamp, new T.HemisphereLight(0xeceeff, 0x77749b, k === 4 ? 0.35 : 1.3));
        for (const { p, i, delta, body } of frames[b]) {
          if (!body && k < 6) continue;
          const g = new T.BufferGeometry();
          g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
          g.setIndex(i);
          g.computeVertexNormals();
          if (k === 3) {
            const colors = [];
            for (let j = 0; j < p.length; j += 3) {
              const mag = Math.min(1, Math.hypot(...delta.slice(j, j + 3)) / 0.012);
              colors.push(
                ...new T.Color('#32364f')
                  .lerp(new T.Color(delta[j + 2] < 0 ? '#28bdf5' : '#ff8042'), mag)
                  .toArray(),
              );
            }
            g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
          }
          const mat =
            k === 3
              ? new T.MeshBasicMaterial({ vertexColors: true })
              : new T.MeshStandardMaterial({
                  color: body ? 0xc7bfbc : 0x6268aa,
                  roughness: 0.9,
                  polygonOffset: k === 0,
                  polygonOffsetFactor: 1,
                  polygonOffsetUnits: 1,
                });
          scene.add(new T.Mesh(g, mat));
          if (k === 0)
            scene.add(new T.Mesh(g, new T.MeshBasicMaterial({ wireframe: true, color: 0x26233d })));
        }
        renderer.render(scene, cam);
        const x = ((k % 2) * 2 + b) * w,
          y = Math.floor(k / 2) * (h + 36);
        ctx.drawImage(renderer.domElement, x, y);
        ctx.font = '16px sans-serif';
        ctx.fillStyle = '#edeaff';
        ctx.fillText((b ? 'Refined' : 'Base') + '   /   ' + label, x + 14, y + h + 23);
      }
    }
    return cv.toDataURL().split(',')[1];
  }, data);
  writeFileSync(out + '/alex.png', Buffer.from(bytes, 'base64'));
} finally {
  await browser.close();
}
