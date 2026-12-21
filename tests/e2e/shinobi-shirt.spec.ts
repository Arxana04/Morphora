import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

for (const gender of ['male','female']) {
  test('Basic Shinobi Shirt wardrobe on ' + gender, async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
    await page.goto((process.env.STUDIO_URL ?? 'http://localhost:4173') + '/#/studio');
    const id = (key: string) => page.getByTestId(key);
    await id('home-create-character').click();
    await id('choose-archetype-' + gender).click();
    await expect(id('render-stats-bar')).toContainText('Bones 62', {timeout: 35000});
    await id('category-upperClothing').click();
    const shirt = id('alex_basic_shinobi_shirt_v2');
    if (gender === 'female') {
      await expect(id('anya_hoodie_v2')).toBeVisible();
      await expect(shirt).toHaveCount(0);
      return;
    }
    await shirt.click();
    await expect(id('bottom-export-glb-btn')).toBeEnabled({timeout: 20000});
    const download = page.waitForEvent('download');
    await id('bottom-export-glb-btn').click();
    const glb = await readFile(await (await download).path());
    expect(glb.toString('utf8',20,20+glb.readUInt32LE(12))).toContain('BasicShinobiShirt');
  });
}
