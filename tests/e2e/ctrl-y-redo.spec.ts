import { expect, test } from '@playwright/test';

const CREATOR_URL = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

test('Ctrl+Y redoes in Studio after undo, and is ignored while editing the name input', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });

  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();

  const nameInput = page.getByTestId('character-name-input');
  const undoBtn = page.getByTestId('btn-undo');
  const redoBtn = page.getByTestId('btn-redo');
  await expect(nameInput).toBeVisible({ timeout: 15_000 });

  const originalName = await nameInput.inputValue();
  await nameInput.fill('Redo Check');
  await nameInput.press('Enter');
  await expect(undoBtn).toBeEnabled();
  await expect(redoBtn).toBeDisabled();

  // Move focus outside the text input, undo with Ctrl+Z, then redo with Ctrl+Y.
  await undoBtn.focus();
  await page.keyboard.press('Control+z');
  await expect(nameInput).toHaveValue(originalName);
  await expect(redoBtn).toBeEnabled();

  await page.keyboard.press('Control+y');
  await expect(nameInput).toHaveValue('Redo Check');
  await expect(redoBtn).toBeDisabled();

  // Undo again, focus the name input, and verify Ctrl+Y does NOT redo the character.
  await undoBtn.focus();
  await page.keyboard.press('Control+z');
  await expect(nameInput).toHaveValue(originalName);
  await expect(redoBtn).toBeEnabled();

  await nameInput.focus();
  await page.keyboard.press('Control+y');
  await expect(nameInput).toHaveValue(originalName);
  await expect(redoBtn).toBeEnabled();
});
