import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('Alex can wear, export and remove ninja sandals', async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen','1'));
  await page.goto((process.env.STUDIO_URL ?? 'http://localhost:4173') + '/#/studio');
  const id = (key: string) => page.getByTestId(key);
  await id('home-create-character').click();
  await id('choose-archetype-male').click();
  await expect(id('render-stats-bar')).toContainText('Bones 62',{timeout:35000});
  await id('category-footwear').click();
  const shoes = id('alex_ninja_sandals_v2');
  for (const selected of [true,false]) {
    await shoes.click();
    await expect(shoes).toHaveAttribute('aria-pressed',String(selected));
    await expect(id('bottom-export-glb-btn')).toBeEnabled({timeout:20000});
    const download = page.waitForEvent('download');
    await id('bottom-export-glb-btn').click();
    const glb = await readFile(await (await download).path());
    const json = glb.toString('utf8',20,20+glb.readUInt32LE(12));
    expect(json.includes('NinjaSandals')).toBe(selected);
    expect(json.includes('AlexShorts')).toBe(true);
  }
});
