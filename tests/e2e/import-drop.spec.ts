import { expect, test, type Locator } from '@playwright/test';

const CREATOR_URL = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

interface DroppedFile {
  name: string;
  mimeType: string;
  content: string;
}

async function sendDrag(
  target: Locator,
  type: 'dragenter' | 'dragover' | 'dragleave' | 'drop',
  files: DroppedFile[],
  position: 'inside' | 'outside' = 'inside',
): Promise<boolean> {
  return target.evaluate(
    (el, { type, files, position }) => {
      const dataTransfer = new DataTransfer();
      for (const file of files) {
        dataTransfer.items.add(new File([file.content], file.name, { type: file.mimeType }));
      }
      const rect = document.querySelector<HTMLElement>('[data-testid="import-modal"]')!.getBoundingClientRect();
      const point =
        position === 'inside'
          ? { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }
          : { clientX: 1, clientY: 1 };
      const event = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer, ...point });
      el.dispatchEvent(event);
      return event.defaultPrevented;
    },
    { type, files, position },
  );
}

test('Import Character JSON takes a dropped .json file and keeps page drops from opening in the browser', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });

  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();
  await expect(page.getByTestId('render-stats-bar')).toContainText('Bones 62', { timeout: 90_000 });

  await page.getByTestId('btn-import').click();
  const dialog = page.getByTestId('import-modal');
  await expect(dialog).toBeVisible();
  const textarea = dialog.getByTestId('import-json-textarea');
  const jsonFile: DroppedFile[] = [{ name: 'character.json', mimeType: 'application/json', content: '{"version":1}' }];

  // Holding a file over the dialog highlights its border; leaving clears it.
  await sendDrag(textarea, 'dragenter', jsonFile);
  await expect(dialog).toHaveAttribute('data-drag-over', 'true');
  await expect(dialog).toHaveClass(/border-\[#7C5CFF\]/);
  await sendDrag(dialog, 'dragleave', jsonFile);
  await expect(dialog).not.toHaveAttribute('data-drag-over', 'true');

  // Dropping a .json file fills the textarea like Choose File.
  await sendDrag(dialog, 'dragover', jsonFile);
  await expect(dialog).toHaveAttribute('data-drag-over', 'true');
  expect(await sendDrag(dialog, 'drop', jsonFile)).toBe(true);
  await expect(textarea).toHaveValue('{"version":1}');
  await expect(dialog).not.toHaveAttribute('data-drag-over', 'true');

  // Another kind of file shows the existing error and changes nothing else.
  expect(await sendDrag(textarea, 'drop', [{ name: 'notes.txt', mimeType: 'text/plain', content: 'not json' }])).toBe(true);
  await expect(dialog.getByRole('alert')).toContainText('Only .json character configuration files are supported for import.');
  await expect(textarea).toHaveValue('{"version":1}');

  // Drops beside the dialog do nothing, but the browser never opens the file.
  expect(await sendDrag(page.locator('body'), 'dragover', jsonFile, 'outside')).toBe(true);
  expect(await sendDrag(page.locator('body'), 'drop', jsonFile, 'outside')).toBe(true);
  expect(await sendDrag(dialog, 'drop', jsonFile, 'outside')).toBe(true);
  await expect(textarea).toHaveValue('{"version":1}');
  await expect(dialog.getByRole('alert')).toContainText('Only .json');
  await expect(dialog).not.toHaveAttribute('data-drag-over', 'true');

  // Pasting and Choose File still work as before.
  await textarea.fill('{"pasted":true}');
  await expect(textarea).toHaveValue('{"pasted":true}');
  const chooser = page.waitForEvent('filechooser');
  await dialog.getByTestId('import-choose-file').click();
  await (await chooser).setFiles({
    name: 'picked.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"picked":true}'),
  });
  await expect(textarea).toHaveValue('{"picked":true}');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
});
