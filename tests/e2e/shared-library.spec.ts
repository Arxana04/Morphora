import { expect, test } from '@playwright/test';
test('shared picker edits only the chosen component and survives a saved project', async ({ page }) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('dialog', async (d) => {
    errors.push(d.message());
    await d.dismiss();
  });
  const id = (s: string) => page.getByTestId(s);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto(process.env.CI ? 'http://localhost:4175' : 'http://localhost:5173');
  await id('home-anime-models').click();
  await id('anime-body_male_alex_v2').click();
  await expect(id('render-stats-bar')).toContainText('Bones 62', { timeout: 30000 });
  await id('category-upperClothing').click();
  await button('Naruto Orange jacket Equip').click();
  await expect(button('Naruto Orange jacket Remove')).toBeVisible();
  await id('category-accessories').click();
  await expect(button('Naruto Headband Equip')).toBeVisible();
  for (const [category, donor, label] of [
    ['Eyes', 'Sakura', 'Eyes'],
    ['Hair', 'Sasuke', 'Hair'],
    ['Accessories', 'Naruto', 'Headband'],
  ]) {
    await id('category-' + category!.toLowerCase()).click();
    await page.getByLabel('Source character').selectOption(donor!);
    await button([donor, label, 'Equip'].join(' ')).click();
    await expect(button([donor, label, 'Remove'].join(' '))).toBeVisible();
  }
  await expect(id('render-stats-bar')).toContainText('Bones 62');
  await id('btn-save-character').click();
  await expect(id('unsaved-indicator')).toHaveCount(0);
  await page.reload();
  await id('home-saved-projects').click();
  await page.locator('[data-testid^="load-saved-"]').first().click();
  await button('Shared library').click();
  await expect(button('Sasuke Hair Remove')).toBeVisible();
  await button('Accessories').last().click();
  await id('btn-undo').click();
  await expect(button('Naruto Headband Equip')).toBeVisible();
  await id('btn-redo').click();
  await button('Naruto Headband Remove').click();
  await button('Hair').last().click();
  await expect(button('Sasuke Hair Remove')).toBeVisible();
  await page.getByRole('banner').getByRole('button', { name: 'Back', exact: true }).click();
  await button('Keep editing').click();
  await expect(button('Sasuke Hair Remove')).toBeVisible();
  await expect(id('viewport-error')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('wardrobe renders standalone garments in two columns and toggles the selected pants', async ({
  page,
}) => {
  test.setTimeout(150000);
  const id = (name: string) => page.getByTestId(name);
  await page.goto(process.env.CI ? 'http://localhost:4175' : 'http://localhost:5173');
  await id('home-anime-models').click();
  await id('native-Sakura').click();
  await expect(id('render-stats-bar')).toContainText('Bones 62', { timeout: 30000 });
  await id('category-lowerClothing').click();
  const grid = id('wardrobe-items');
  const pants = grid.locator('[data-item="cast_male_naruto_lowerClothing"]');
  const button = pants.getByRole('button', { name: 'Naruto Orange pants Equip' });
  await button.scrollIntoViewIfNeeded();
  await expect(grid.locator('img')).toHaveCount(0);
  await expect(grid.locator('canvas').first()).toHaveAttribute('data-preview', 'ready', { timeout: 30000 });
  await expect(pants.locator('canvas')).toHaveAttribute('data-preview', 'ready', { timeout: 30000 });
  expect(await grid.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(2);
  const pixels = await pants.locator('canvas').evaluate((el: HTMLCanvasElement) => {
    const data = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data;
    let visible = 0,
      orange = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]! < 200) continue;
      visible++;
      if (data[i]! > data[i + 1]! * 1.25 && data[i + 1]! > data[i + 2]! * 1.25) orange++;
    }
    return { visible, orange };
  });
  expect(pixels.visible).toBeGreaterThan(5000);
  expect(pixels.orange / pixels.visible).toBeGreaterThan(0.7);
  await button.click();
  await expect(pants.getByRole('button', { name: 'Naruto Orange pants Remove' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(grid.getByRole('button', { pressed: true })).toHaveCount(1);
  await page.getByLabel('Search library').fill('pants');
  await expect(pants).toBeVisible();
  await pants.getByRole('button', { name: 'Naruto Orange pants Remove' }).click();
  await expect(button).toBeVisible();
  await expect(id('viewport-error')).toHaveCount(0);
});
