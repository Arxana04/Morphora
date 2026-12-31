// P1.2: the studio works when the Rust module is blocked, and never fetches it before something needs it.
import { expect, test, type Page } from '@playwright/test';

const url = process.env.CI ? 'http://localhost:4175' : 'http://localhost:5173';

async function openStudio(page: Page) {
  const fetched: string[] = [], errors: string[] = [];
  page.on('request', (r) => { if (r.url().includes('mo-engine.wasm') && r.resourceType() === 'fetch') fetched.push(r.url()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${url}/#/studio`);
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();
  await expect(page.getByTestId('render-stats-bar')).toContainText('Bones 62', { timeout: 90_000 });
  return { fetched, errors };
}

/** Asks for the engine twice, then uses both halves of it on the open character. */
const use = (page: Page) => page.evaluate(async () => {
  const load = (file: string) => import(/* @vite-ignore */ file);
  const [{ getEngine }, { SoftwareStage }, { getActiveCharacterInstance }, { sampleSide, moves }] = await Promise.all(['/src/engine/index.ts', '/src/outline/softwareStage.ts', '/src/runtime/runtimeBridge.ts', '/@id/@character-studio/mo-engine'].map(load));
  const [engine, again] = await Promise.all([getEngine(), getEngine()]), stage = new SoftwareStage(getActiveCharacterInstance(), 0, engine);
  const figure = stage.mask({ x: 0, y: 0.9, z: 0, half: 1.1 }, 'figure', { size: 256 }) as Uint8Array, tissue = engine.createTissueSolver([sampleSide(-1), sampleSide(1)]);
  // Compare both engines on the very same animated pose. Independent tabs
  // reach the greeting at different times, even for the same character.
  const referenceStage = new SoftwareStage(getActiveCharacterInstance(), 0);
  const reference = referenceStage.mask({ x: 0, y: 0.9, z: 0, half: 1.1 }, 'figure', { size: 256 }) as Uint8Array;
  const identical = figure.length === reference.length && figure.every((v, i) => v === reference[i]);
  const pixels = figure.reduce((s, v) => s + v, 0);
  stage.dispose();
  referenceStage.dispose();
  for (let i = 0; i < 60; i++) { const { position, rotation } = moves.walk(i / 60); tissue.advance(position, rotation, i ? 1 / 60 : 0); }
  return { kind: engine.kind as string, once: engine === again, pixels, identical, front: Array.from(tissue.output.slice(6, 9) as Float64Array) };
});

test('the studio works the same with the Rust module and without it', async ({ page, context }) => {
  test.setTimeout(240_000);
  const { fetched, errors } = await openStudio(page);
  expect(fetched).toEqual([]);
  const rust = await use(page);
  expect(rust.kind).toBe('wasm'); expect(rust.once).toBe(true); expect(fetched).toHaveLength(1);
  expect(rust.pixels).toBeGreaterThan(3000);

  const blocked = await context.newPage();
  await blocked.route((u) => u.pathname.endsWith('mo-engine.wasm'), (route) => (route.request().resourceType() === 'fetch' ? route.abort() : route.continue()));
  const without = await openStudio(blocked), script = await use(blocked);
  expect(without.fetched).toHaveLength(1);
  expect(script.kind).toBe('script');
  expect(script.pixels).toBeGreaterThan(3000);
  expect(rust.identical).toBe(true);
  expect(script.identical).toBe(true);
  script.front.forEach((v, i) => expect(v).toBeCloseTo(rust.front[i]!, 9));
  expect([...errors, ...without.errors]).toEqual([]);
});
