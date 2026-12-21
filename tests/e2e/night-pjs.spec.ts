import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

for (const gender of ['male','female']) {
  test('Night PJs on ' + gender, async ({page}) => {
    await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen','1'));
    await page.goto((process.env.STUDIO_URL ?? 'http://localhost:4173') + '/#/studio');
    const id = (key: string) => page.getByTestId(key);
    await id('home-create-character').click();
    await id('choose-archetype-' + gender).click();
    await expect(id('render-stats-bar')).toContainText('Bones 62',{timeout:35000});
    await id('category-outfits').click();
    const pjs = id('outfit-night-pjs');
    await expect(pjs.locator('img')).toHaveJSProperty('naturalWidth',480);
    const shinobi = id('outfit-shinobi');
    if (gender === 'male') {
      const a = (await shinobi.boundingBox())!, b = (await pjs.boundingBox())!;
      expect(a.y).toBe(b.y);
      expect(a.x + a.width).toBeLessThan(b.x);
      await shinobi.click();
      await expect(shinobi).toHaveAttribute('aria-pressed','true');
    } else await expect(shinobi).toHaveCount(0);
    await pjs.click();
    await expect(pjs).toHaveAttribute('aria-pressed','true');
    await expect(id('bottom-export-glb-btn')).toBeEnabled({timeout:25000});
    const download = page.waitForEvent('download');
    await id('bottom-export-glb-btn').click();
    const glb = await readFile(await (await download).path());
    const json = glb.toString('utf8',20,20+glb.readUInt32LE(12));
    for (const name of ['RidgelineFleece','RidgelineTrack','ModernHomeSlippers']) {
      expect(json.includes(name), name).toBe(true);
    }
    for (const name of ['ANBUJacket','ShinobiGloves','NinjaSandals']) {
      expect(json.includes(name), name).toBe(false);
    }
  });
}
