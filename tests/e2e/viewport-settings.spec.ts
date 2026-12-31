import { expect, test } from '@playwright/test';

const CREATOR_URL = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

test('Viewport settings closes on Escape and outside click, restores focus, and labels controls', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });

  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();

  const gearBtn = page.getByTestId('btn-settings');
  await expect(gearBtn).toBeVisible({ timeout: 15_000 });
  await expect(gearBtn).toHaveAttribute('aria-expanded', 'false');

  await gearBtn.focus();
  await gearBtn.click();
  await expect(gearBtn).toHaveAttribute('aria-expanded', 'true');

  const menu = page.getByTestId('settings-popover');
  await expect(menu).toBeVisible();
  await expect(menu.getByLabel('Device Pixel Ratio')).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Background color: Dark obsidian' })).toHaveAttribute('aria-pressed', 'true');
  await expect(menu.getByRole('button', { name: 'Grid color: Default' })).toHaveAttribute('aria-pressed', 'true');

  // Escape closes the menu and restores focus to the gear button.
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(gearBtn).toHaveAttribute('aria-expanded', 'false');
  await expect(gearBtn).toBeFocused();

  // Clicking empty space outside the menu closes it and restores focus to the gear button.
  await gearBtn.click();
  await expect(menu).toBeVisible();
  const headerBox = await page.locator('header.editor-bar').boundingBox();
  expect(headerBox).not.toBeNull();
  // The header's left padding: further in, buttons fill the bar at this width and would take the focus themselves.
  await page.mouse.click(headerBox!.x + 6, headerBox!.y + headerBox!.height / 2);
  await expect(menu).toHaveCount(0);
  await expect(gearBtn).toHaveAttribute('aria-expanded', 'false');
  await expect(gearBtn).toBeFocused();
});

test('panel widths and viewport settings persist after reload and Reset restores defaults', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });

  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();

  const leftHandle = page.getByRole('separator', { name: 'Resize left panel' });
  const rightHandle = page.getByRole('separator', { name: 'Resize right panel' });
  await expect(leftHandle).toBeVisible({ timeout: 15_000 });

  // Resize left (210 -> 240) and right (320 -> 350) panels with the keyboard.
  await leftHandle.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(leftHandle).toHaveAttribute('aria-valuenow', '240');

  await rightHandle.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(rightHandle).toHaveAttribute('aria-valuenow', '350');

  // Change lighting preset and viewport settings.
  await page.getByTestId('lighting-preset-select').selectOption('warmIndoor');
  await page.getByTestId('btn-settings').click();
  const menu = page.getByTestId('settings-popover');
  await menu.getByRole('button', { name: 'Background color: Dark slate' }).click();
  await menu.getByRole('button', { name: 'Grid color: White' }).click();
  await menu.getByLabel('Show Render Statistics').uncheck();

  // Reload and re-enter the studio.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();

  await expect(leftHandle).toBeVisible({ timeout: 15_000 });
  await expect(leftHandle).toHaveAttribute('aria-valuenow', '240');
  await expect(rightHandle).toHaveAttribute('aria-valuenow', '350');
  await expect(page.getByTestId('lighting-preset-select')).toHaveValue('warmIndoor');

  await page.getByTestId('btn-settings').click();
  await expect(menu.getByRole('button', { name: 'Background color: Dark slate' })).toHaveAttribute('aria-pressed', 'true');
  await expect(menu.getByRole('button', { name: 'Grid color: White' })).toHaveAttribute('aria-pressed', 'true');
  await expect(menu.getByLabel('Show Render Statistics')).not.toBeChecked();

  // Reset restores defaults and persists across another reload.
  await menu.getByTestId('settings-reset').click();
  await expect(leftHandle).toHaveAttribute('aria-valuenow', '210');
  await expect(rightHandle).toHaveAttribute('aria-valuenow', '320');
  await expect(page.getByTestId('lighting-preset-select')).toHaveValue('neutralStudio');
  await expect(menu.getByRole('button', { name: 'Background color: Dark obsidian' })).toHaveAttribute('aria-pressed', 'true');
  await expect(menu.getByRole('button', { name: 'Grid color: Default' })).toHaveAttribute('aria-pressed', 'true');
  await expect(menu.getByLabel('Show Render Statistics')).toBeChecked();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();
  await expect(leftHandle).toBeVisible({ timeout: 15_000 });
  await expect(leftHandle).toHaveAttribute('aria-valuenow', '210');
  await expect(rightHandle).toHaveAttribute('aria-valuenow', '320');
  await expect(page.getByTestId('lighting-preset-select')).toHaveValue('neutralStudio');
});
