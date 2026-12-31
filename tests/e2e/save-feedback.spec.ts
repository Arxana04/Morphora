import { expect, test } from '@playwright/test';

const CREATOR_URL = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

test('failed save from studio search shows viewport error alert and never shows Saved', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('home-create-character').click();
  await expect(page.getByTestId('start-screen')).toBeVisible();
  await page.getByTestId('choose-archetype-male').click();
  await expect(page.getByTestId('render-stats-bar')).toBeVisible({ timeout: 30_000 });

  // Wait for initial mount writes to settle, then make IndexedDB saves fail.
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = function () {
      throw new DOMException('Simulated quota exceeded', 'QuotaExceededError');
    };
  });

  const status = page.getByTestId('save-feedback');
  await expect(status).toHaveAttribute('role', 'status');
  await expect(status).toHaveText('');

  await page.keyboard.press('Control+k');
  const input = page.getByTestId('studio-search-input');
  await expect(input).toBeVisible();
  await input.fill('Save');
  await page.locator('#studio-search-list [role="option"]', { hasText: /Character\s*Save(?![a-z])/ }).first().click();

  const alert = page.getByTestId('viewport-error');
  await expect(alert).toBeVisible();
  await expect(alert).toHaveAttribute('role', 'alert');
  await expect(alert).toContainText('Simulated quota exceeded');
  await expect(status).toHaveText('');
});
