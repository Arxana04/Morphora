import { expect, test } from '@playwright/test';
test('shared picker edits only the chosen component and survives a saved project', async ({ page }) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('dialog', async (d) => { errors.push(d.message()); await d.dismiss(); });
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
  await page.getByRole('banner').getByRole('button', {name:'Back', exact:true}).click();
  await button('Keep editing').click();
  await expect(button('Sasuke Hair Remove')).toBeVisible();
  await expect(id('viewport-error')).toHaveCount(0);
  expect(errors).toEqual([]);
});
