import { expect, test } from '@playwright/test';
import { drawFace, encodePng } from '../fixtures/drawn-face';

const CREATOR_URL = `http://localhost:${process.env.CREATOR_TEST_PORT ?? 4173}`;

test('a picture becomes an editable character in one undo step, on this device only', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [], uploads: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  // Offline: the face models cannot load, so this also covers the pixel fallback.
  await page.route('https://storage.googleapis.com/**', (route) => route.abort());
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'networkidle' });
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();
  await expect(page.getByTestId('render-stats-bar')).toContainText('Bones 62', { timeout: 60_000 });
  page.on('request', (request) => { if (request.method() !== 'GET') uploads.push(request.url()); });

  await page.getByTestId('category-imageTo3d').click();
  await expect(page.getByTestId('photo-character-read')).toBeDisabled();
  const choose = (...files: [name: string, buffer: Buffer][]) =>
    page.getByTestId('reference-dropzone').locator('input[type=file]').setInputFiles(files.map(([name, buffer]) => ({ name, mimeType: 'image/png', buffer })));

  // A damaged file is explained, not swallowed.
  const picture = encodePng(drawFace({ background: 'clear', fullBody: true, size: 640, cut: 'spiky', hair: '#3A62B8', skin: '#C08A62', top: '#15131A', bottom: '#15131A' }));
  const damaged = Buffer.concat([picture.subarray(0, 60), Buffer.alloc(200)]);
  await choose(['damaged.png', damaged]);
  await page.getByTestId('photo-character-read').click();
  await expect(page.getByTestId('photo-character-error')).toContainText(/damaged/);
  await page.getByTestId('image-to-3d-panel').getByRole('button', { name: 'Remove damaged.png' }).click();
  await expect(page.getByTestId('reference-picture')).toHaveCount(0);

  // Any number at once, in any order. More can follow, and one bad file does not stop the rest.
  const close = encodePng(drawFace({ background: 'clear', size: 512, cut: 'spiky', hair: '#3A62B8', skin: '#C08A62', top: '#15131A' }));
  await choose(['damaged.png', damaged], ['close.png', close], ['close-2.png', close], ['close-3.png', close], ['unrelated.png', close]);
  await choose(['hero.png', picture]);
  await expect(page.getByTestId('reference-picture')).toHaveCount(6);
  await page.getByLabel('What unrelated.png shows').selectOption('skip');
  await expect(page.getByTestId('photo-character-error')).toHaveCount(0);
  await page.getByTestId('photo-character-read').click();
  await expect(page.getByTestId('photo-character-review')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('photo-character-notes')).toContainText(/pixels alone/);
  await expect(page.getByTestId('photo-character-notes')).toContainText('damaged.png was not used');
  await expect(page.getByLabel('What hero.png shows').locator('option').first()).toHaveText('Found: Whole figure');
  await expect(page.getByLabel('What close.png shows').locator('option').first()).toHaveText('Found: Face');
  await expect(page.getByTestId('photo-hair-style')).toHaveValue('tousled');
  await page.getByTestId('photo-skin').fill('#b07850');
  await page.getByTestId('photo-character-apply').click();
  await expect(page.getByTestId('photo-character-done')).toContainText('Hair', { timeout: 60_000 });

  // The haircut and the corrected skin reached the character; one undo removes both.
  await page.getByTestId('category-hair').click();
  await expect(page.getByTestId('hair-style-tousled')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('btn-undo').click();
  await page.getByTestId('category-hair').click();
  await expect(page.getByTestId('hair-style-tousled')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('btn-undo')).toBeDisabled();

  expect(uploads).toEqual([]);
  expect(errors).toEqual([]);
});
