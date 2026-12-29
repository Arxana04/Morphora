import { expect, test } from '@playwright/test';

const CREATOR_URL = 'http://localhost:4173';

test('studio search tells screen readers which result is highlighted', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('home-create-character').click();
  // The archetype page comes first; search only exists inside the editor.
  await expect(page.getByTestId('start-screen')).toBeVisible();
  await page.getByTestId('choose-archetype-male').click();
  await expect(page.getByTestId('render-stats-bar')).toBeVisible({ timeout: 30_000 });

  await page.keyboard.press('Control+k');
  const input = page.getByTestId('studio-search-input');
  await expect(input).toBeVisible();
  await expect(input).toBeFocused();

  // The highlighted option is the one aria-activedescendant names, and the
  // result count is announced in the polite status line.
  const selected = page.locator('#studio-search-list [aria-selected="true"]');
  await expect(selected).toHaveCount(1);
  await expect(input).toHaveAttribute('aria-activedescendant', await selected.getAttribute('id') ?? '');
  await expect(page.getByTestId('studio-search-status')).toHaveText(/^\d+ results?$/);

  const firstId = await selected.getAttribute('id');
  await page.keyboard.press('ArrowDown');
  await expect(selected).toHaveCount(1);
  await expect(selected).not.toHaveAttribute('id', firstId ?? '');
  await expect(input).toHaveAttribute('aria-activedescendant', await selected.getAttribute('id') ?? '');

  await page.keyboard.press('ArrowUp');
  await expect(input).toHaveAttribute('aria-activedescendant', firstId ?? '');

  // No results: the attribute is gone and "Nothing matches" is announced.
  await input.fill('zzzz-no-such-tool');
  await expect(page.locator('#studio-search-list [role="option"]')).toHaveCount(0);
  await expect(input).not.toHaveAttribute('aria-activedescendant', /.+/);
  await expect(page.getByTestId('studio-search-status')).toHaveText('Nothing matches “zzzz-no-such-tool”.');
});
