import { chromium } from '@playwright/test';
import { createServer } from '../../apps/creator/node_modules/vite/dist/node/index.js';
const server = await createServer({
  root: 'apps/creator',
  server: { port: 5192, strictPort: true, hmr: false, watch: null },
});
await server.listen();
const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=metal'] });
try {
  const p = await b.newPage({ viewport: { width: 1300, height: 800 } });
  p.setDefaultTimeout(30000);
  p.on('pageerror', console.error);
  await p.goto('http://localhost:5192');
  const click = async (id) => p.getByTestId(id).evaluate((e) => e.click());
  await click('choose-archetype-male');
  await click('category-upperClothing');
  console.log(
    await p.locator('button[data-testid*=alex]').evaluateAll((es) => es.map((e) => e.dataset.testid)),
  );
  const names = {
    crew_tee: 'CrewTee',
    academy_shirt: 'AcademyShirt',
    charcoal: 'Charcoal',
    gakuran: 'Gakuran',
    hoodie: 'Hoodie',
  };
  const fs = await import('node:fs');
  for (const n of [...Object.keys(names), 'trousers']) {
    const original = n === 'academy_shirt';
    const folder = original ? 'creator-dev/' : 'upper-r1/models/';
    const expected = fs.readFileSync('review/alex-v2/' + folder + n + '.glb');
    const response = await p.request.get(
      'http://localhost:5192/assets/alex-preview/' + (original ? '' : 'upper-r1/') + n + '.glb',
    );
    if (!expected.equals(await response.body())) throw Error(n + ' hash mismatch');
  }
  for (const name of [...Object.keys(names), 'crew_tee']) {
    await click('alex_' + name + '_v2');
    await p.waitForFunction(
      async ({ name, names }) => {
        const root = (await import('/src/runtime/runtimeBridge.ts')).getActiveCharacterInstance()
          ?.object3D;
        const targets = root?.getObjectByName(names[name])?.morphTargetDictionary;
        return (
          targets &&
          (name === 'academy_shirt'
            ? targets.armFit !== undefined && targets.armholeLeft === undefined
            : targets.armholeLeft !== undefined) &&
          Object.values(names).filter((n) => root.getObjectByName(n)).length === 1
        );
      },
      { name, names },
      { timeout: 65000 },
    );
    console.log('PASS', name);
  }
} finally {
  await b.close();
  await server.close();
}
