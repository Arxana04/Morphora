import { expect, test } from '@playwright/test';

test('opens each experimental character from the existing gallery', async ({ page }, info) => {
  test.setTimeout(210_000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
  page.on('requestfailed', r => { if (r.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(r.url()); });
  await page.goto(process.env.CI ? 'http://localhost:4175' : 'http://localhost:5173');
  await page.getByTestId('home-anime-models').click();
  await expect(page.locator('[data-testid^="cast-"]')).toHaveCount(8);
  for (const name of ['Naruto','Sasuke','Kakashi','Sakura','Itachi','Hinata','Tsunade','Annie']) {
    const card = page.getByTestId('cast-' + name);
    await card.scrollIntoViewIfNeeded();
    await card.locator('img').evaluate((img: HTMLImageElement) => img.decode());
    await card.click();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    const canvas = page.locator('canvas');
    await expect.poll(() => canvas.evaluate((c: HTMLCanvasElement) => {
      const sample = document.createElement('canvas').getContext('2d')!;
      sample.drawImage(c, 0, 0, 100, 100);
      return sample.getImageData(50, 50, 1, 1).data[3];
    }), { timeout: 15000 }).toBe(255);
    await page.screenshot({ path: info.outputPath(name + '.png') });
    await page.getByRole('button', { name: 'Anime models' }).click();
  }
  expect(errors).toEqual([]);
});
