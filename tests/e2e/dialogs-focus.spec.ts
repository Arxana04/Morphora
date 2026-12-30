import { expect, test, type Locator, type Page } from '@playwright/test';

const CREATOR_URL = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

async function expectFocusTrapped(page: Page, dialog: Locator, steps: number) {
  const inside = async () =>
    dialog.evaluate((el) => el.contains(document.activeElement) && document.activeElement !== document.body);
  expect(await inside()).toBe(true);
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press('Tab');
    expect(await inside()).toBe(true);
  }
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await inside()).toBe(true);
  }
}

test('Library, Import, and Export dialogs trap focus, restore focus, and cancel rename on Escape', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });

  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();

  const openBtn = page.getByTestId('btn-open-character');
  const saveBtn = page.getByTestId('btn-save-character');
  const importBtn = page.getByTestId('btn-import');
  const exportBtn = page.getByTestId('btn-export');
  const nameInput = page.getByTestId('character-name-input');

  await expect(openBtn).toBeVisible({ timeout: 15_000 });

  // Name and save one character using the keyboard so Library has a row to rename.
  await nameInput.focus();
  await nameInput.fill('Aria Focus');
  await nameInput.press('Enter');
  await saveBtn.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  // 1. Library dialog: focus starts inside, stays inside, Escape cancels rename only, second Escape restores opener.
  await openBtn.focus();
  await page.keyboard.press('Enter');
  const libraryDialog = page.getByTestId('saved-library-modal');
  await expect(libraryDialog).toBeVisible();
  await expect(libraryDialog).toHaveJSProperty('tagName', 'DIALOG');
  await expectFocusTrapped(page, libraryDialog, 8);

  const renameBtn = libraryDialog.getByRole('button', { name: 'Rename' }).first();
  await renameBtn.focus();
  await page.keyboard.press('Enter');

  const renameInput = libraryDialog.getByRole('textbox', { name: 'New name for Aria Focus' });
  await expect(renameInput).toBeFocused();
  await renameInput.fill('Should Not Save');
  await page.keyboard.press('Escape');

  await expect(renameInput).toHaveCount(0);
  await expect(libraryDialog).toBeVisible();
  await expect(libraryDialog).toContainText('Aria Focus');
  await expect(libraryDialog).not.toContainText('Should Not Save');
  await expect(renameBtn).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(libraryDialog).toHaveCount(0);
  await expect(openBtn).toBeFocused();

  // 2. Import dialog: focus starts inside, stays inside, Escape restores opener.
  await importBtn.focus();
  await page.keyboard.press('Enter');
  const importDialog = page.getByTestId('import-modal');
  await expect(importDialog).toBeVisible();
  await expect(importDialog).toHaveJSProperty('tagName', 'DIALOG');
  await expectFocusTrapped(page, importDialog, 6);

  await page.keyboard.press('Escape');
  await expect(importDialog).toHaveCount(0);
  await expect(importBtn).toBeFocused();

  // 3. Export dialog: focus starts inside, stays inside, Escape restores opener.
  await exportBtn.focus();
  await page.keyboard.press('Enter');
  const exportDialog = page.getByTestId('export-modal');
  await expect(exportDialog).toBeVisible();
  await expect(exportDialog).toHaveJSProperty('tagName', 'DIALOG');
  await expectFocusTrapped(page, exportDialog, 10);

  await page.keyboard.press('Escape');
  await expect(exportDialog).toHaveCount(0);
  await expect(exportBtn).toBeFocused();
});
