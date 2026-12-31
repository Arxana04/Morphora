import { expect, test, type FileChooser } from '@playwright/test';

const CREATOR_URL = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

test('Import Choose File is keyboard reachable and the same file can be picked twice', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });

  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();
  // Browsers only open a file picker shortly after a key press. Building the character on a software
  // renderer can hold the page longer than that, so let it finish first.
  await expect(page.getByTestId('render-stats-bar')).toContainText('Bones 62', { timeout: 90_000 });

  const importBtn = page.getByTestId('btn-import');
  await expect(importBtn).toBeVisible({ timeout: 15_000 });
  await importBtn.focus();
  await page.keyboard.press('Enter');

  const dialog = page.getByTestId('import-modal');
  await expect(dialog).toBeVisible();

  const chooseFile = dialog.getByRole('button', { name: 'Choose File' });
  const fileInput = dialog.getByTestId('import-file-input');
  const textarea = dialog.getByTestId('import-json-textarea');

  // Tab order reaches the real button, and Enter opens the picker.
  await dialog.getByTestId('import-workshop').focus();
  await page.keyboard.press('Tab');
  await expect(chooseFile).toBeFocused();

  // A slow machine can hold the page past the moment in which a browser lets a key press open the picker.
  // Then nothing opens and a person presses again, so do the same.
  const openPicker = async () => {
    let chooser: FileChooser | undefined;
    await expect(async () => {
      await expect(chooseFile).toBeFocused();
      const opened = page.waitForEvent('filechooser', { timeout: 15_000 });
      await page.keyboard.press('Enter');
      chooser = await opened;
    }).toPass({ timeout: 90_000 });
    return chooser!;
  };

  await (await openPicker()).setFiles({
    name: 'character.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"version":1}'),
  });
  await expect(textarea).toHaveValue('{"version":1}');
  // The input is cleared, so the same file can be picked again.
  await expect(fileInput).toHaveValue('');

  await chooseFile.focus();
  await (await openPicker()).setFiles({
    name: 'character.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"version":2}'),
  });
  await expect(textarea).toHaveValue('{"version":2}');

  // A wrong file type is announced to screen readers.
  await chooseFile.focus();
  await (await openPicker()).setFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('not json'),
  });
  await expect(dialog.getByRole('alert')).toContainText('Only .json');
});
