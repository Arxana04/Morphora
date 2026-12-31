import { expect, test, type Page } from '@playwright/test';

const CREATOR_URL = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

async function openStudio(page: Page) {
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();
  const name = page.getByTestId('character-name-input');
  await expect(name).toBeVisible({ timeout: 30_000 });
  return name;
}

// Types into the box one key at a time, the way a person does. `fill()` sets the
// whole value at once and hides problems with saving on every key.
async function retype(page: Page, text: string) {
  await page.getByTestId('character-name-input').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type(text);
}

test.describe('Top bar name box', () => {
  test('keeps spaces, can be cleared, and restores the name when left empty', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    const name = await openStudio(page);

    await retype(page, 'Maren Voss');
    await expect(name).toHaveValue('Maren Voss');
    await page.keyboard.press('Enter');
    await expect(name).toHaveValue('Maren Voss');

    // Clearing the box leaves it empty while typing.
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.press('Backspace');
    await expect(name).toHaveValue('');
    await page.keyboard.type('Ada Lune');
    await expect(name).toHaveValue('Ada Lune');
    await page.keyboard.press('Enter');

    // Leaving the box empty brings back the last name.
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.press('Backspace');
    await page.getByTestId('render-stats-bar').click();
    await expect(name).toHaveValue('Ada Lune');

    // Escape puts the previous name back.
    await retype(page, 'Not this one');
    await page.keyboard.press('Escape');
    await expect(name).toHaveValue('Ada Lune');

    // Outer spaces are trimmed when the name is kept.
    await retype(page, '  Maren Voss  ');
    await page.getByTestId('render-stats-bar').click();
    await expect(name).toHaveValue('Maren Voss');
    expect(errors).toEqual([]);
  });

  test('the save shortcut saves what is in the box while typing', async ({ page }) => {
    const name = await openStudio(page);
    await retype(page, 'Maren Voss');
    await page.keyboard.press('ControlOrMeta+S');
    await expect(page.getByTestId('unsaved-indicator')).toHaveCount(0);
    await expect(name).toHaveValue('Maren Voss');

    await page.getByTestId('btn-open-character').click();
    await expect(page.getByTestId('saved-library-modal')).toContainText('Maren Voss');
  });
});
