import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { drawFace, encodePng } from '../fixtures/drawn-face';

const creator = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);
const figure = () => encodePng(drawFace({ size: 800, fullBody: true, cut: 'long', skirt: { color: '#8A2A40', tights: '#25242C' }, background: '#FFFFFF' }));
const glbJson = (b: Buffer) => JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as { animations: { name: string; channels: { target: { node: number } }[] }[]; nodes: { name?: string }[] };

async function openWith(page: Page, picture: Buffer) {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(creator + '/#/studio');
  await page.getByTestId('home-create-character').click(); await page.getByTestId('choose-archetype-female').click();
  await expect(page.getByTestId('render-stats-bar')).toContainText(/Draws [1-9]/, { timeout: 30_000 });
  await page.getByTestId('category-imageTo3d').click();
  await expect(page.getByTestId('picture-model-make')).toBeDisabled();
  await page.getByTestId('reference-dropzone').locator('input[type=file]').setInputFiles([{ name: 'figure.png', mimeType: 'image/png', buffer: picture }]);
  await expect(page.getByTestId('reference-picture')).toHaveCount(1);
  return errors;
}
const shot = async (page: Page) => (await page.getByTestId('picture-model-stage').screenshot()).toString('base64');

test('makes a 3D model from a drawing, moves it, saves it and keeps it', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = await openWith(page, figure());
  await page.getByTestId('picture-model-make').click();
  await expect(page.getByTestId('picture-model-stage')).toBeVisible({ timeout: 150_000 });
  await expect(page.getByTestId('picture-model-notes')).toContainText('no picture from the side');

  for (const pace of ['Stroll', 'Walk', 'Trot', 'Jog', 'Run', 'Sprint']) await expect(page.getByTestId(`picture-model-motion-${pace}`)).toBeVisible();
  const still = await shot(page);
  await page.getByTestId('picture-model-motion-Run').click(); await expect(page.getByTestId('picture-model-motion-Run')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => shot(page), { timeout: 20_000 }).not.toBe(still);
  await page.getByTestId('picture-model-motion-pose').click(); await page.getByTestId('picture-model-side-front').click();
  await page.getByTestId('picture-model-face-mouthSmile').fill('1');

  // The file has the paces in it, with the swing of hair and skirt.
  const saved = page.waitForEvent('download'); await page.getByTestId('picture-model-save').click();
  const file = glbJson(await readFile((await (await saved).path())!)), run = file.animations.find((a) => a.name === 'Run')!, moved = run.channels.map((c) => file.nodes[c.target.node]!.name ?? '');
  expect(moved.some((n) => n.startsWith('Hair_'))).toBe(true); expect(moved.some((n) => n.startsWith('Skirt_'))).toBe(true);

  await page.reload();
  await page.getByTestId('home-create-character').click(); await page.getByTestId('choose-archetype-female').click();
  await page.getByTestId('category-imageTo3d').click(); await page.getByTestId('picture-model-show').click();
  await expect(page.getByTestId('picture-model-stage')).toBeVisible({ timeout: 30_000 });
  expect(errors).toEqual([]);
});

test('makes a 2D puppet from a drawing', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = await openWith(page, figure());
  await page.getByTestId('category-puppet').click(); await page.getByTestId('puppet-from-picture').click();
  await expect(page.getByTestId('puppet-canvas')).toBeVisible({ timeout: 150_000 });
  await expect(page.getByTestId('puppet-error')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('exports modeled spread and pointing gloves from an original drawing', async ({ page }, info) => {
  test.setTimeout(240_000);
  const input = encodePng(drawFace({ size: 800, fullBody: true, background: '#FFFFFF', hands: { left: 'spread', right: 'pointing', glove: '#263449' } }));
  await info.attach('original-drawing', { body: input, contentType: 'image/png' });
  const errors = await openWith(page, input);
  await page.getByTestId('picture-model-make').click();
  const stage = page.getByTestId('picture-model-stage');
  await expect(stage).toBeVisible({ timeout: 150_000 });
  for (const side of ['front', 'left', 'back', 'right']) {
    await page.getByTestId(`picture-model-side-${side}`).click();
    await info.attach(`gloves-${side}`, { body: await stage.screenshot(), contentType: 'image/png' });
  }
  const saved = page.waitForEvent('download');
  await page.getByTestId('picture-model-save').click();
  const json = glbJson(await readFile((await (await saved).path())!));
  const names = json.nodes.map((node) => node.name ?? '');
  expect(names).toContain('Left_hand');
  expect(names).toContain('Right_hand');
  expect(names).not.toContain('Left_nails');
  expect(names).not.toContain('Right_nails');
  expect(errors).toEqual([]);
});
