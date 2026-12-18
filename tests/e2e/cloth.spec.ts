import { test, expect } from '@playwright/test';
test('developer analysis uses the same rest skin across display modes and disposes on exit', async ({
  page,
}) => {
  test.setTimeout(150000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Skip the once-per-session brand intro, then leave the studio home menu.
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${process.env.CI ? 'http://localhost:4175' : 'http://localhost:5173'}/#/studio`);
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

test('Mesh Sculpt changes reach the cloth profile, undo, reset and applied preview', async ({
  page,
}) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  const ui = (id: string) => page.getByTestId(id);
  // Skip the once-per-session brand intro, then leave the studio home menu.
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${process.env.CI ? 'http://localhost:4175' : 'http://localhost:5173'}/#/studio`);
  await page.getByTestId('home-create-character').click();
  await ui('choose-archetype-female').click();
  await expect(ui('render-stats-bar')).toContainText('Bones 62', { timeout: 35000 });
  await page.keyboard.press('Shift+s');
  const profile = ui('sculpt-profile');
  await expect(ui('sculpt-analysis')).toContainText('0 active edits', { timeout: 35000 });
  const base = await profile.getAttribute('data-shape');
  await ui('sculpt-tab-anatomy').click();
  const slider = ui('sculpt-param-shoulderWidth');
  await slider.fill('10');
  await slider.blur();
  await expect(ui('sculpt-analysis')).toContainText('1 active edits', { timeout: 20000 });
  const edited = await profile.getAttribute('data-shape');
  expect(edited).not.toBe(base);
  await ui('sculpt-undo-btn').click();
  await expect(slider).toHaveValue('0');
  await expect(profile).toHaveAttribute('data-shape', base!, { timeout: 20000 });
  await ui('sculpt-redo-btn').click();
  await expect(slider).toHaveValue('10');
  await expect(profile).toHaveAttribute('data-shape', edited!, { timeout: 20000 });
  await ui('sculpt-reset-btn').click();
  await ui('sculpt-reset-original').click();
  await ui('sculpt-confirm-reset-btn').click();
  await expect(profile).toHaveAttribute('data-shape', base!, { timeout: 20000 });
  await ui('sculpt-undo-btn').click();
  await expect(profile).toHaveAttribute('data-shape', edited!, { timeout: 20000 });
  await ui('sculpt-apply-btn').click();
  await expect(page.getByText('Validated sculpt applied to active character instance.')).toBeVisible({
    timeout: 20000,
  });
  await ui('sculpt-exit-btn').click();
  await expect(profile).toHaveCount(0);
  await page.keyboard.press('Shift+a');
  await ui('anatomy-tab-cloth').click();
  await expect(ui('cloth-summary')).toHaveAttribute('data-shape', edited!, { timeout: 30000 });
  await page.keyboard.press('Shift+a');
  expect(errors).toEqual([]);
});
