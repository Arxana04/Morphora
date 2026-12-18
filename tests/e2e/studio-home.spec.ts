import { expect, test } from '@playwright/test';

const CREATOR_URL = 'http://localhost:4173';

test.describe('Studio home menu', () => {
  test('the intro plays once per session, can be skipped, and reveals the menu', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });

    const splash = page.getByTestId('morphora-intro-splash');
    await expect(splash).toBeVisible();
    await page.keyboard.press('Escape');
    // Slow CI machines can take a while to load the studio chunk and run the timers.
    await expect(splash).toBeHidden({ timeout: 15_000 });

    const menu = page.getByRole('navigation', { name: 'Studio menu' });
    await expect(menu.getByRole('button')).toHaveText([
      /Create new character/i,
      /Anime models/i,
      /Saved projects/i,
      /Animations/i,
    ]);
    // The terrain is live WebGL, not a video.
    await expect(page.getByTestId('home-terrain').locator('canvas')).toHaveCount(1);
    await expect(page.locator('video')).toHaveCount(0);

    // Same session: a reload goes straight to the menu.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(splash).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('menu paths lead into the studio and back', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
    await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });

    await page.getByTestId('home-create-character').click();
    await expect(page.getByTestId('start-screen')).toBeVisible();
    await page.getByTestId('start-back-home-btn').click();
    await expect(page.getByTestId('home-screen')).toBeVisible();

    await page.getByTestId('home-saved-projects').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByTestId('home-back-to-site').click();
    await expect(page.getByTestId('landing-page')).toBeVisible();
  });
});
