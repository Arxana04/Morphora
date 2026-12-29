import { expect, test } from '@playwright/test';

const STUDIO = process.env.STUDIO_URL ?? 'http://localhost:4173';

test('search tells screen readers which result is selected (#109)', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(STUDIO + '/#/studio');
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-female').click();
  await expect(page.getByTestId('export-glb-btn')).toBeEnabled({ timeout: 30_000 });

  await page.keyboard.press('ControlOrMeta+k');
  const input = page.getByTestId('studio-search-input');
  await expect(input).toBeFocused();

  // The highlighted option is the combobox's active descendant, after each arrow key.
  for (const key of ['ArrowDown', 'ArrowDown', 'ArrowUp']) {
    await page.keyboard.press(key);
    const selected = page.locator('[role="option"][aria-selected="true"]');
    await expect(selected).toHaveCount(1);
    await expect(input).toHaveAttribute('aria-activedescendant', (await selected.getAttribute('id'))!);
  }
  await expect(page.getByRole('status')).toHaveText(/\d+ results available/);

  // No results: no active descendant, and the empty message is announced.
  await input.fill('zzzz-no-such-tool');
  await expect(page.locator('[role="option"]')).toHaveCount(0);
  await expect(input).not.toHaveAttribute('aria-activedescendant', /.+/);
  await expect(page.getByRole('status')).toHaveText('Nothing matches “zzzz-no-such-tool”.');
});
