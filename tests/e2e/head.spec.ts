import { test, expect } from '@playwright/test';
test('head library, sculpt, transfer, history, reload and export', async ({ page }, info) => {
  test.setTimeout(420000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const id = (k: string) => page.getByTestId(k);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const slider = async (name: string, value: string) => {
    const input = page.getByRole('slider', { name, exact: true });
    await input.fill(value);
    await expect(input).toHaveValue(value);
  };
  const url = process.env.CI ? 'http://localhost:4175' : 'http://localhost:5173';
  for (const name of [
    'Naruto',
    'Anya',
    'Alex',
    'Sasuke',
    'Kakashi',
    'Sakura',
    'Itachi',
    'Hinata',
    'Tsunade',
    'Annie',
  ]) {
    await page.goto(url);
    await id('home-anime-models').click();
    await id(
      name === 'Alex'
        ? 'anime-body_male_alex_v2'
        : name === 'Anya'
          ? 'anime-body_female_anya_v2'
          : 'native-' + name,
    ).click();
    await expect(id('render-stats-bar')).toContainText('Bones 62', { timeout: 30000 });
    await id('category-face').click();
    await expect(page.getByText(/Face Cut Library/)).toBeVisible();
    if (name === 'Naruto') {
      await button('Alex').click();
      await slider('Face cut strength', '0.75');
      await page.getByText('Jaw and Chin', { exact: true }).click();
      await slider('Jaw width', '0.3');
      await slider('Chin length', '0.25');
      await button('Hide hair').click();
      await button('Clay').click();
      await page.getByText('Head sculpt', { exact: true }).click();
      await button('Grab').click();
      await page.screenshot({ path: info.outputPath('clay.png') });
      const box = (await page.locator('canvas').first().boundingBox())!;
      const x = box.x + box.width * 0.6,
        y = box.y + box.height * 0.56;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 25, y + 7);
      await page.mouse.up();
      await expect(page.getByText(/1\/64 strokes/)).toBeVisible({ timeout: 5000 });
      await button('Grab').click();
      await button('Restore hair').click();
      await button('Clay').click();
      await page.getByPlaceholder('Face cut name').fill('Jaw study');
      await button('Save Face Cut').click();
      await expect(page.getByText('Saved Jaw study')).toBeVisible();
    } else {
      await button('Jaw study').click();
      await expect(page.getByRole('slider', { name: 'Face cut strength' })).toHaveValue('0.75');
    }
    await page.screenshot({ path: info.outputPath(name + '.png') });
    if (name === 'Alex') {
      await id('btn-settings').click();
      await button('Batch Head Editor').click();
      await page.getByRole('checkbox', { name: 'Include Sasuke' }).check();
      await page.getByRole('checkbox', { name: 'Include Sakura' }).check();
      await button('Save selected copies').click();
      await expect(page.getByText('Saved 2 new projects.')).toBeVisible();
      await button('Remove batch copies').click();
      await expect(page.getByText('Removed batch copies.')).toBeVisible();
    }
    if (name === 'Anya' || name === 'Naruto') {
      await button('Reset face').click();
      await expect(page.getByText('Face Cut Library · Original')).toBeVisible();
      await button('Undo').last().click();
      await expect(page.getByText('Face Cut Library · Alex')).toBeVisible();
      await button('Redo').last().click();
      await button('Undo').last().click();
      await id('btn-save-character').click();
      await expect(id('unsaved-indicator')).toHaveCount(0);
      await page.reload();
      await id('home-saved-projects').click();
      await page.locator('[data-testid^="load-saved-"]').first().click();
      await expect(id('render-stats-bar')).toContainText('Bones 62', { timeout: 30000 });
      await id('category-face').click();
      await expect(page.getByText('Face Cut Library · Alex')).toBeVisible();
      await id('btn-export').click();
      const download = page.waitForEvent('download');
      await id('download-glb-btn').click();
      await (await download).saveAs(info.outputPath(name + '.glb'));
    }
  }
  expect(errors).toEqual([]);
});
