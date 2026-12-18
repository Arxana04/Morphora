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
  await expect(page.locator('[data-testid^="cast-"]')).toHaveCount(9);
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
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    if (process.env.CAST_VIEWS) {
      for (const view of ['Front ¾','Left','Right','Rear ¾','Back']) {
        await button(view).click();
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await canvas.screenshot({ path: info.outputPath(name + '-' + view + '.png') });
      }
    }
    await button('Reconstructed body · Clay').click();
    await expect(button('hair')).toHaveAttribute('aria-pressed','false');
    await button('Wire').click();
    await button('Restore outfit').click();
    await expect(button('upper')).toHaveAttribute('aria-pressed','true');
    await button('hair').click();
    await button('Undo').click();
    await expect(button('hair')).toHaveAttribute('aria-pressed','true');
    await button('Redo').click();
    await page.getByLabel('Project').fill(name + ' test');
    await button('Save a copy').click();
    await expect(page.getByRole('status')).toHaveText('Copy saved to Saved projects');
    await button('Reset').click();
    await button('← Anime models').click();
  }
  await page.reload();
  await page.getByTestId('home-saved-projects').click();
  await page.getByRole('button',{ name: /Annie test/ }).click();
  await expect(page.getByRole('button',{ name:'hair',exact:true })).toHaveAttribute('aria-pressed','false');
  expect(errors).toEqual([]);
});

test('Shikamaru opens the editable Alex rig and restores the vest',async ({page})=>{
  await page.goto(process.env.CI ? 'http://localhost:4175' : 'http://localhost:5173');
  await page.getByTestId('home-anime-models').click();
  await page.getByTestId('cast-Shikamaru').click();
  await expect(page.getByTestId('render-stats-bar')).toContainText('Bones 62',{timeout:60000});
  const button=(name:string)=>page.getByRole('button',{name,exact:true}).last();
  await button('Shared library').click();
  await button('Accessories').click();
  await page.getByLabel('Source character').selectOption('Shikamaru');
  await button('Shikamaru Olive field vest Remove').click();
  await expect(button('Shikamaru Olive field vest Equip')).toBeVisible();
  await page.getByTestId('btn-undo').click();
  await expect(button('Shikamaru Olive field vest Remove')).toBeVisible();
});
