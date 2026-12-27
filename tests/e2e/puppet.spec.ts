import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { readPuppet } from '../../packages/puppet/dist/index.js';
import { hasAdultBodies } from '../fixtures/adult-bodies';

const creator = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

async function openV3(page: Page, gender: 'male' | 'female') {
  test.skip(!hasAdultBodies, 'The adult V3 bodies are not released yet.');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && /shader|WebGL|THREE/i.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(creator + '/#/studio');
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-' + gender).click();
  await expect(page.getByTestId('render-stats-bar')).toContainText(/Draws [1-9]/, { timeout: 30_000 });
  await page.getByTestId('category-puppet').click();
  await expect(page.getByTestId('puppet-needs-v3')).toBeVisible();
  await expect(page.getByTestId('puppet-make')).toBeDisabled();
  await page.getByTestId('category-body').click();
  await page.getByTestId(`body-body_${gender}_adult_v3`).click();
  await expect(page.getByTestId('technical-asset-info')).toContainText(`body_${gender}_adult_v3`, { timeout: 30_000 });
  await expect(page.getByTestId('render-stats-bar')).toContainText(/Draws [1-9]/, { timeout: 30_000 });
  return errors;
}
/** The middle of the puppet stage, where the face is. */
const look = (page: Page) => page.getByTestId('puppet-canvas').evaluate((c: HTMLCanvasElement) => {
  const copy = Object.assign(document.createElement('canvas'), { width: 200, height: 200 }), g = copy.getContext('2d')!, side = 0.6 * Math.min(c.width, c.height);
  g.drawImage(c, (c.width - side) / 2, (c.height - side) / 2, side, side, 0, 0, 200, 200); return [...g.getImageData(0, 0, 200, 200).data];
});
const differ = (a: number[], b: number[]) => a.reduce((n, v, i) => n + Number(Math.abs(v - b[i]!) > 24), 0) / a.length;

test('makes a 2D puppet, moves it and saves every kind of file', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = await openV3(page, 'female');
  await page.getByTestId('category-puppet').click();
  await page.getByTestId('puppet-make').click();
  await expect(page.getByTestId('puppet-canvas')).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId('puppet-passed')).toBeVisible();
  await page.getByTestId('puppet-drive-sliders').click(); await page.getByTestId('puppet-frame-face').click();
  await page.waitForTimeout(1500);
  const rest = await look(page);
  expect(rest.filter((v, i) => i % 4 === 3 && v > 0).length).toBeGreaterThan(3000);

  await page.getByTestId('puppet-head.yaw').fill('30'); await page.waitForTimeout(1500);
  expect(differ(await look(page), rest)).toBeGreaterThan(0.05);
  await page.getByTestId('puppet-reset').click(); await page.waitForTimeout(2500);
  const noise = differ(await look(page), rest);
  expect(noise).toBeLessThan(0.002);
  await page.getByTestId('puppet-expression-laugh').click(); await page.waitForTimeout(1000);
  expect(differ(await look(page), rest)).toBeGreaterThan(0.005);
  await page.getByTestId('puppet-expression-neutral').click();

  const save = async (id: string) => { const file = page.waitForEvent('download', { timeout: 120_000 }); await page.getByTestId('puppet-save-' + id).click(); const got = await file; await expect(page.getByTestId('puppet-save-' + id)).toBeEnabled({ timeout: 30_000 }); return { name: got.suggestedFilename(), path: await got.path(), data: await readFile(await got.path()) }; };
  const file = await save('file'), puppet = readPuppet(new Uint8Array(file.data));
  expect(file.name).toMatch(/\.mopuppet$/); expect(puppet.layers.map((l) => l.part.role)).toEqual(expect.arrayContaining(['face', 'eyes', 'lashes', 'mouth', 'hair', 'body', 'clothing']));
  expect((await save('png')).data.subarray(1, 4).toString()).toBe('PNG');
  expect((await save('psd')).data.subarray(0, 4).toString()).toBe('8BPS');
  await page.getByTestId('puppet-frame-body').click();
  expect((await save('sprites')).data.readUInt32LE(0)).toBe(0x04034b50);

  // A layer can be hidden, the choice is saved, and the file opens again.
  await page.getByTestId('puppet-layer-5').click();
  const changed = await save('file');
  expect(readPuppet(new Uint8Array(changed.data)).layers[5]!.part.visible).toBe(false);
  await page.getByTestId('puppet-close').click();
  await expect(page.getByTestId('puppet-canvas')).toHaveCount(0);
  await page.getByTestId('puppet-open').setInputFiles({ name: 'broken.mopuppet', mimeType: 'application/octet-stream', buffer: Buffer.from('not a puppet at all, sorry') });
  await expect(page.getByTestId('puppet-error')).toContainText('not a Morphora puppet');
  await page.getByTestId('puppet-open').setInputFiles({ name: 'saved.mopuppet', mimeType: 'application/octet-stream', buffer: changed.data });
  await expect(page.getByTestId('puppet-canvas')).toBeVisible();
  await expect(page.getByTestId('puppet-layer-5')).toHaveAttribute('aria-pressed', 'false');

  // Changing the character says so, and leaving the tool shows the 3D view again.
  await page.getByTestId('category-body').click();
  await expect(page.getByTestId('puppet-canvas')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('without a body for it, points to pictures instead of a 3D puppet', async ({ page }) => {
  test.skip(hasAdultBodies, 'The adult V3 bodies are here.');
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(creator + '/#/studio');
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-female').click();
  await expect(page.getByTestId('render-stats-bar')).toContainText(/Draws [1-9]/, { timeout: 30_000 });
  await expect(page.locator('[data-testid^="body-body_"][data-testid*="adult"]')).toHaveCount(0);
  await page.getByTestId('category-puppet').click();
  await expect(page.getByTestId('puppet-needs-v3')).toContainText('Use a picture instead');
  await expect(page.getByTestId('puppet-make')).toBeDisabled();
  await expect(page.getByTestId('puppet-from-picture')).toBeEnabled();
});
