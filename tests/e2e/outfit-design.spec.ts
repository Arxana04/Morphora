import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const URL = (process.env.STUDIO_URL ?? 'http://localhost:4173') + '/#/studio';
async function exportGlb(page: Page) {
  const button = page.getByTestId('bottom-export-glb-btn');
  await expect(button).toBeEnabled({ timeout: 25_000 });
  const download = page.waitForEvent('download', { timeout: 45_000 });
  await button.click();
  const glb = await readFile(await (await download).path());
  return JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
}

test('designs clothing piece by piece, undoes single edits, saves, reloads and exports it', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(URL);
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-female').click();
  await expect(page.getByTestId('render-stats-bar')).toContainText('Bones 62', { timeout: 35_000 });
  const id = (key: string) => page.getByTestId(key), pressed = (key: string) => expect(id(key)).toHaveAttribute('aria-pressed', 'true');
  await id('category-outfits').click();
  await pressed('outfit-top-wardrobe');
  await id('outfit-top-jacket').click();
  await pressed('outfit-top-jacket');
  await id('outfit-top-collar-cowl').click();
  await id('outfit-top-closure-side').click();
  await id('outfit-top-collarColor-on').check();
  await id('outfit-top-collarColor').fill('#c91f2b');
  await id('outfit-bottom-trousers').click();
  await id('outfit-bottom-length').fill('0.4');
  await id('outfit-shoes-boots').click();
  await pressed('outfit-shoes-boots');

  // One edit, one undo step.
  await page.keyboard.press('ControlOrMeta+z');
  await pressed('outfit-shoes-wardrobe');
  await expect(id('outfit-bottom-length')).toHaveValue('0.4');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(id('outfit-bottom-length')).toHaveValue('1');
  await pressed('outfit-bottom-trousers');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(id('outfit-bottom-length')).toHaveValue('0.4');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await pressed('outfit-shoes-boots');

  const gltf = await exportGlb(page);
  const names = (gltf.nodes as { name?: string }[]).map((n) => n.name);
  expect(names).toEqual(expect.arrayContaining(['DesignedTop', 'DesignedTopHardware', 'DesignedBottom', 'DesignedShoes']));
  expect(names.filter((n) => /shorts|shirt|trouser/i.test(n ?? ''))).toEqual([]);

  await id('btn-save-character').click();
  await expect(id('unsaved-indicator')).toHaveCount(0);
  await page.goto(URL);
  await page.reload();
  await id('home-saved-projects').click();
  await page.locator('[data-testid^="load-saved-"]').first().click();
  await expect(id('render-stats-bar')).toContainText('Bones 62', { timeout: 35_000 });
  await id('category-outfits').click();
  await pressed('outfit-shoes-boots');
  await expect(id('outfit-bottom-length')).toHaveValue('0.4');

  // A wardrobe piece takes the slot back.
  await id('outfit-shoes-wardrobe').click();
  await expect(id('outfit-shoes-soleColor')).toHaveCount(0);
  await pressed('outfit-top-jacket');
  await expect(id('outfit-top-collarColor')).toHaveValue('#c91f2b');
  expect(errors).toEqual([]);
});
