import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('Shinobi equips and undoes five pieces together', async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen','1'));
  await page.goto((process.env.STUDIO_URL ?? 'http://localhost:4173') + '/#/studio');
  const id = (key: string) => page.getByTestId(key);
  await id('home-create-character').click();
  await id('choose-archetype-male').click();
  await expect(id('render-stats-bar')).toContainText('Bones 62',{timeout:35000});
  await id('category-outfits').click();
  const card = id('outfit-shinobi');
  await expect(card.locator('img')).toHaveJSProperty('naturalWidth',480);
  for (const active of [true,false]) {
    await (active ? card : id('btn-undo')).click();
    await expect(card).toHaveAttribute('aria-pressed',String(active));
    await expect(id('bottom-export-glb-btn')).toBeEnabled({timeout:25000});
    const download = page.waitForEvent('download');
    await id('bottom-export-glb-btn').click();
    const glb = await readFile(await (await download).path());
    const json = glb.toString('utf8',20,20+glb.readUInt32LE(12));
    for (const name of ['BasicShinobiShirt','ANBUJacket','AlexShinobiPants','ShinobiGloves','NinjaSandals']) {
      expect(json.includes(name),name).toBe(active);
    }
    expect(json.includes('AlexShorts')).toBe(!active);
  }
});
