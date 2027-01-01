import { expect, test, type Locator, type Page } from '@playwright/test';

const CREATOR_URL = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

async function openStudio(page: Page) {
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();
  const height = page.getByTestId('height-number');
  await expect(height).toBeVisible({ timeout: 30_000 });
  return height;
}

async function retype(height: Locator, text: string) {
  await height.click();
  await height.press('ControlOrMeta+A');
  await height.press('Backspace');
  await expect(height).toHaveValue('');
  await height.pressSequentially(text);
}

test('height number accepts decimals, replacement text, and commits once', async ({ page }) => {
  const height = await openStudio(page);
  const undo = page.getByTestId('btn-undo');
  const original = await height.inputValue();

  // Type one key at a time: fill() would hide the controlled-input bug.
  await retype(height, '1.75');
  await expect(height).toHaveValue('1.75');
  await expect(page.getByTestId('height-slider')).toHaveValue(original);
  await expect(undo).toBeDisabled();
  await height.press('Enter');
  await expect(height).toHaveValue('1.75');
  await expect(undo).toBeEnabled();

  await undo.click();
  await expect(height).toHaveValue(original);
  await expect(undo).toBeDisabled();

  await retype(height, '1.82');
  await expect(height).toHaveValue('1.82');
  await height.press('Escape');
  await expect(height).toHaveValue(original);

  await retype(height, '9');
  await expect(height).toHaveValue('9');
  await height.press('Tab');
  await expect(height).toHaveValue('2.2');

  await retype(height, '1');
  await height.press('Tab');
  await expect(height).toHaveValue('1.3');

  await height.press('ArrowUp');
  await expect(height).toHaveValue('1.31');
  await expect(page.getByTestId('height-slider')).toHaveValue('1.31');
  await height.press('Enter');
  await expect(height).toHaveValue('1.31');
});
