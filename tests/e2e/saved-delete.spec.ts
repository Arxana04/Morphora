import { expect, test } from '@playwright/test';

const CREATOR_URL = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

test('deleting a saved character asks first', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${CREATOR_URL}/#/studio`);
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();
  await page.getByTestId('character-name-input').fill('Mira');
  await page.getByTestId('btn-save-character').click();
  await expect(page.getByTestId('unsaved-indicator')).toHaveCount(0);

  await page.reload();
  await page.getByTestId('home-saved-projects').click();
  const library = page.getByTestId('saved-library-modal');
  const bin = library.getByRole('button', { name: 'Delete Mira' });
  const cancel = library.getByRole('button', { name: 'Cancel' });

  // Cancel keeps the character and returns focus to the bin.
  await bin.press('Enter');
  await expect(cancel).toBeFocused();
  await cancel.press('Enter');
  await expect(bin).toBeFocused();

  // Escape closes only the question, not the dialog.
  await bin.press('Enter');
  await page.keyboard.press('Escape');
  await expect(library).toBeVisible();
  await expect(bin).toBeFocused();

  // Escape still cancels after focus has left the question.
  await bin.press('Enter');
  await library.getByRole('button', { name: 'Close' }).focus();
  await page.keyboard.press('Escape');
  await expect(library).toBeVisible();
  await expect(bin).toBeFocused();

  // Delete removes it.
  await bin.press('Enter');
  await library.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(library).toContainText('No saved characters yet');

  await page.keyboard.press('Escape');
  await expect(library).toBeHidden();
});