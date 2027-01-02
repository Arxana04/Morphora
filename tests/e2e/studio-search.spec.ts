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

test('a turntable started from search shows in the bar and cannot be started twice', async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => {
    sessionStorage.setItem('morphora.intro.seen', '1');
    // Slow machines can film the whole turn before the second start, so the film ends when the test says so.
    const stop = MediaRecorder.prototype.stop;
    MediaRecorder.prototype.stop = function () { Object.assign(window, { endFilm: () => stop.call(this) }); };
  });
  await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();
  await expect(page.getByTestId('render-stats-bar')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('toggle-grid')).toHaveAttribute('aria-pressed', 'true');

  const filmFromSearch = async () => {
    await page.keyboard.press('Control+k');
    await page.getByTestId('studio-search-input').fill('turntable');
    await expect(page.locator('#studio-search-list [aria-selected="true"]')).toContainText('Save turntable video');
    await page.keyboard.press('Enter');
  };
  const videos: string[] = [];
  page.on('download', (file) => videos.push(file.suggestedFilename()));

  await filmFromSearch();
  const stopBtn = page.getByTestId('stop-turntable');
  await expect(stopBtn).toContainText('Stop');
  await expect(stopBtn).toBeEnabled();
  const menu = page.getByTestId('picture-menu');
  await expect(menu).toHaveCount(0);

  await filmFromSearch();
  await expect(page.getByTestId('viewport-error')).toContainText('Wait until the current picture or video is done.');

  await expect(stopBtn).toContainText('Stop');
  await page.waitForFunction(() => 'endFilm' in window, undefined, { timeout: 60_000 });
  await page.evaluate(() => (window as unknown as { endFilm: () => void }).endFilm());
  await expect(menu).toBeEnabled();
  await expect(menu).toHaveText('');
  await expect(page.getByTestId('toggle-grid')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => videos.length).toBe(1);
});
