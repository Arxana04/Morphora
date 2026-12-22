import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { makeAnimatedFlagGlb } from '../unit/glb-fixture';

const URL = (process.env.STUDIO_URL ?? 'http://localhost:4173') + '/#/studio';
async function enter(page: Page, gender: 'male' | 'female') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(URL);
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-' + gender).click();
  await expect(page.getByTestId('render-stats-bar')).toContainText('Bones 62', { timeout: 35_000 });
  return errors;
}
async function exportGlb(page: Page) {
  const button = page.getByTestId('export-glb-btn');
  await expect(button).toBeEnabled({ timeout: 25_000 });
  const download = page.waitForEvent('download', { timeout: 45_000 });
  await button.click();
  const glb = await readFile(await (await download).path());
  return JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
}
const names = (list: { name?: string }[] = []) => list.map((n) => n.name);

for (const gender of ['male', 'female'] as const) {
  test('designs, edits, undoes and exports hair on ' + gender, async ({ page }) => {
    const errors = await enter(page, gender);
    const id = (key: string) => page.getByTestId(key);
    await id('category-hair').click();
    await id('hair-style-twinTails').click();
    await expect(id('hair-style-twinTails')).toHaveAttribute('aria-pressed', 'true');
    await expect(id('hair-slider-tieHeight')).toBeVisible();
    await id('hair-slider-backLength').fill('70');
    await id('hair-baseColor').fill('#c04060');
    await id('hair-fringe-blunt').click();
    await expect(id('hair-fringe-blunt')).toHaveAttribute('aria-pressed', 'true');
    const gltf = await exportGlb(page);
    expect(names(gltf.nodes)).toContain('DesignedHair');
    expect(names(gltf.nodes)).not.toContain(gender === 'male' ? 'AlexBody_Hair' : 'AnyaBody_Hair');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(id('hair-fringe-spikes')).toHaveAttribute('aria-pressed', 'true');
    await id('hair-design-remove').click();
    await expect(id('hair-slider-backLength')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('generates motion through the local runner, plays it and exports it', async ({ page }) => {
  const motion = await readFile('tests/fixtures/kimodo-wave.npz');
  let polls = 0, asked: unknown;
  const job = (state: string, progress = 0) => ({ id: '00000000-0000-4000-8000-000000000000', engine: 'motion', state, progress, message: state });
  await page.route('**/__morphora/generate/**', async (route) => {
    const { pathname } = new globalThis.URL(route.request().url()), method = route.request().method();
    if (pathname.endsWith('/status')) return route.fulfill({ json: { motion: { ready: true, missing: [] }, video4d: { ready: false, missing: ['x'] } } });
    if (pathname.endsWith('/start')) { asked = route.request().postDataJSON(); return route.fulfill({ json: job('running') }); }
    if (pathname.endsWith('/result')) return route.fulfill({ body: motion, contentType: 'application/octet-stream' });
    if (method === 'GET') return route.fulfill({ json: ++polls > 2 ? job('done', 1) : job('running', 0.5) });
    return route.fulfill({ status: 201, json: job('waiting') });
  });
  const errors = await enter(page, 'female');
  await page.getByTestId('category-animations').click();
  await page.getByTestId('motion-prompt').fill('A person waves hello.');
  await page.getByTestId('motion-generate').click();
  await expect(page.getByTestId('motion-replay')).toHaveText('A person waves hello.', { timeout: 20_000 });
  expect(asked).toEqual({ prompt: 'A person waves hello.', seconds: 5, seed: 42 });
  await page.getByTestId('motion-loop').check();
  await page.waitForTimeout(1500);
  const gltf = await exportGlb(page);
  const clip = gltf.animations.find((a: { name: string }) => a.name === 'Generated_Motion');
  const moved = clip.channels.map((c: { target: { node: number } }) => gltf.nodes[c.target.node].name);
  expect(moved).toEqual(expect.arrayContaining(['Hips', 'RightUpperArm', 'RightLowerArm', 'LeftFoot']));
  expect(errors).toEqual([]);
});

test('opens a motion clip and rejects a wrong file without a generator installed', async ({ page }) => {
  await page.route('**/__morphora/generate/**', (route) => route.fulfill({ status: 404, body: '' }));
  const errors = await enter(page, 'male');
  await page.getByTestId('category-animations').click();
  await expect(page.getByTestId('motion-prompt')).toHaveCount(0);
  const input = page.getByTestId('motion-file');
  await input.setInputFiles({ name: 'bad.npz', mimeType: 'application/octet-stream', buffer: Buffer.from('not a motion file at all') });
  await expect(page.getByText('This is not a .npz motion file.')).toBeVisible();
  await input.setInputFiles('tests/fixtures/kimodo-wave.npz');
  await expect(page.getByTestId('motion-replay')).toHaveText('kimodo-wave');
  expect(errors).toEqual([]);
});

test('plays an imported animated model', async ({ page }) => {
  const errors = await enter(page, 'male');
  await page.getByTestId('category-imageTo3d').click();
  await page.getByTestId('create-step-3').click();
  await page.getByTestId('glb-dropzone').locator('input[type=file]').setInputFiles({
    name: 'animated-flag.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from(makeAnimatedFlagGlb()),
  });
  await page.getByRole('button', { name: 'Pause animated-flag' }).click();
  await expect(page.getByRole('button', { name: 'Play animated-flag' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('outfits explain when a body preset cannot wear them', async ({ page }) => {
  await enter(page, 'male');
  await page.getByTestId('category-outfits').click();
  await expect(page.getByTestId('outfit-shinobi')).toBeEnabled();
  await page.getByTestId('category-body').click();
  await page.getByTestId('preset-male_athletic').click();
  await page.getByTestId('category-outfits').click();
  await expect(page.getByTestId('outfit-shinobi')).toBeDisabled();
  await expect(page.getByTestId('outfit-shinobi')).toContainText('Lean preset only');
});
