import { expect, test } from '@playwright/test';

const URL = (process.env.STUDIO_URL ?? 'http://localhost:4173') + '/#/studio';

test('custom models animate in the library and open as editable copies', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(URL);
  await page.getByTestId('home-anime-models').click();
  await page.getByLabel('Collection').selectOption('custom');
  for (const name of ['Tessa Quill · Antigravity', 'Maren Voss', 'Tessa Quill']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByTestId('custom-model')).toHaveAttribute('data-ready', 'true', { timeout: 40_000 });
  }
  await page.getByRole('button', { name: 'Walk', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Walk', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('custom-open').click();
  await expect(page.getByTestId('export-glb-btn')).toBeEnabled({ timeout: 40_000 });
  await expect(page.locator('#char-name-input')).toHaveValue('Tessa Quill');
  expect(errors).toEqual([]);
});
