import { test, expect } from '@playwright/test';
test('developer analysis uses the same rest skin across display modes and disposes on exit', async ({
  page,
}) => {
  test.setTimeout(150000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(process.env.CI ? "http://localhost:4175" : "http://localhost:5173");
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-female').click();
  await expect(page.getByTestId('render-stats-bar')).toContainText('Bones 62', { timeout: 35000 });
  await page.keyboard.press('Shift+a');
  await page.getByTestId('anatomy-tab-cloth').click({ timeout: 20000 });
  const summary = page.getByTestId('cloth-summary');
  await expect(summary).toContainText('Unsigned', { timeout: 30000 });
  const value = page.getByTestId('cloth-value');
  await expect(value).toContainText('estimated');
  const original = await value.innerText();
  await page.getByText('Surface overlays', { exact: true }).click();
  await page.getByLabel('Contours', { exact: true }).check();
  await page.getByRole('button', { name: 'clay', exact: true }).click();
  await page.getByRole('button', { name: 'Full audit' }).click();
  await expect(summary).not.toContainText('Unscanned');
  await expect(value).toHaveText(original, { useInnerText: true });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export profile' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('body-profile.json');
  await page.keyboard.press('Shift+a');
  await expect(summary).toHaveCount(0);
  await expect(page.getByTestId('render-stats-bar')).toContainText('Bones 62');
  expect(errors).toEqual([]);
});
