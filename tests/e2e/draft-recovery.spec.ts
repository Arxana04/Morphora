import { expect, test, type Page } from '@playwright/test';

const CREATOR_URL = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

async function storedNames(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('character_studio_db');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      return await new Promise<string[]>((resolve, reject) => {
        const rows = db.transaction('drafts').objectStore('drafts').getAll();
        rows.onsuccess = () => resolve(rows.result.map(row => row.config.name).sort());
        rows.onerror = () => reject(rows.error);
      });
    } finally { db.close(); }
  });
}

test.describe('Studio browser draft recovery & unsaved changes', () => {
  test('does not store or prompt when clean; restores, cancels, saves, and discards unsaved work', async ({ page }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
    await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });

    const persist = async () => {
      await page.getByTestId('character-name-input').press('Enter');
      await expect(page.getByTestId('unsaved-indicator')).toBeVisible();
      await expect.poll(() => page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const open = indexedDB.open('character_studio_db');
          open.onsuccess = () => resolve(open.result);
          open.onerror = () => reject(open.error);
        });
        try {
          return await new Promise<string | undefined>((resolve, reject) => {
            const get = db.transaction('drafts').objectStore('drafts').get(sessionStorage.getItem('morphora.draft.tabId')!);
            get.onsuccess = () => resolve(get.result?.config?.name);
            get.onerror = () => reject(get.error);
          });
        } finally { db.close(); }
      })).toBe(await page.getByTestId('character-name-input').inputValue());
    };

    // Enter studio without making any edits -> New does not prompt, reload has no restore card.
    await page.getByTestId('home-create-character').click();
    await page.getByTestId('choose-archetype-male').click();
    await expect(page.getByTestId('character-name-input')).toBeVisible({ timeout: 20_000 });

    await page.getByTestId('btn-new-character').click();
    await expect(page.getByTestId('unsaved-changes-dialog')).toHaveCount(0);
    await expect(page.getByTestId('start-screen')).toBeVisible();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByTestId('restore-draft-card')).toHaveCount(0);

    // Enter studio, make an edit, wait for debounced draft save, then reload.
    await page.getByTestId('home-create-character').click();
    await page.getByTestId('choose-archetype-female').click();
    const nameInput = page.getByTestId('character-name-input');
    await expect(nameInput).toBeVisible({ timeout: 20_000 });
    await nameInput.fill('Nova Draft');
    await persist();

    // Reload: home screen offers "Restore unsaved work" with name & time, keyboard-accessible.
    await page.reload({ waitUntil: 'domcontentloaded' });
    const card = page.getByTestId('restore-draft-card');
    await expect(card).toBeVisible();
    await expect(card).toContainText('Restore unsaved work');
    await expect(card).toContainText('Nova Draft');

    const restoreBtn = page.getByTestId('btn-restore-draft');
    await restoreBtn.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('character-name-input')).toHaveValue('Nova Draft', { timeout: 20_000 });

    await expect(page.getByTestId('render-stats-bar')).toContainText('Bones 62', {timeout: 90_000});
    // Clicking New with unsaved work opens Save / Don't save / Cancel; Escape cancels and keeps character.
    await page.getByRole('button',{ name:'Start a new character', exact:true }).click();
    const dialog = page.getByTestId('unsaved-changes-dialog');
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('character-name-input')).toHaveValue('Nova Draft');

    // Saving via the prompt saves the character, clears the draft, and proceeds to StartScreen.
    await page.getByTestId('btn-new-character').click();
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('btn-unsaved-save').click();
    await expect.poll(() => storedNames(page)).toEqual([]);
    await expect(page.getByTestId('start-screen')).toBeVisible();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('restore-draft-card')).toHaveCount(0);

    // Create another unsaved draft, reload, and Discard via keyboard.
    await page.getByTestId('home-create-character').click();
    await page.getByTestId('choose-archetype-male').click();
    await expect(page.getByTestId('character-name-input')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('character-name-input').fill('Discard Me');
    await persist();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('restore-draft-card')).toContainText('Discard Me');
    await page.getByTestId('btn-discard-draft').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('restore-draft-card')).toHaveCount(0);
    await expect.poll(() => storedNames(page)).toEqual([]);
  });

  test('duplicated pages isolate live drafts and skipping recovery keeps the original', async ({page,context}) => {
    test.setTimeout(300_000);
    // Two tabs load a character at once here, and software rendering can keep the second one busy for over 10 s.
    const slow = { timeout: 45_000 }, patient = expect.configure(slow);
    await context.addInitScript(() => sessionStorage.setItem('morphora.intro.seen','1'));
    const open = async (tab: Page, name: string) => {
      await tab.getByTestId('home-create-character').click();
      await tab.getByTestId('choose-archetype-male').click();
      const input = tab.getByTestId('character-name-input');
      await input.fill(name);
      await input.press('Enter');
      await expect.poll(() => storedNames(tab), slow).toContain(name);
    };
    await page.goto(CREATOR_URL + '/#/studio');
    await open(page, 'Original');
    const id = () => sessionStorage.getItem('morphora.draft.tabId');
    const original = await page.evaluate(id);
    const duplicate = await context.newPage();
    await duplicate.addInitScript(key => sessionStorage.setItem('morphora.draft.tabId', key!), original);
    await duplicate.goto(CREATOR_URL + '/#/studio');
    // The second tab can still be loading Studio while the first renders the character.
    const home = duplicate.getByTestId('home-screen');
    await home.waitFor({ state: 'visible', timeout: 45_000 });
    await patient(home).toHaveAttribute('aria-busy','false');
    await expect.poll(() => duplicate.evaluate(id), slow).not.toBe(original);
    await patient(duplicate.getByTestId('restore-draft-card')).toHaveCount(0);
    await open(duplicate, 'Second');
    await expect.poll(() => storedNames(page), slow).toEqual(['Original','Second']);
    await duplicate.reload();
    await patient(duplicate.getByTestId('restore-draft-card')).toContainText('Second');
    await open(duplicate, 'Third');
    await expect.poll(() => storedNames(page), slow).toEqual(['Original','Second','Third']);
    await page.close();
    await duplicate.reload();
    for (const name of ['Third','Second','Original']) {
      await patient(duplicate.getByTestId('restore-draft-card')).toContainText(name);
      await duplicate.getByTestId('btn-discard-draft').click();
      await patient(duplicate.getByTestId(name === 'Original' ? 'home-create-character' : 'btn-restore-draft')).toBeFocused();
    }
    await expect.poll(() => storedNames(duplicate), slow).toEqual([]);
  });
});
