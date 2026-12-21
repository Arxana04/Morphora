import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

for (const [avatar, gender] of [['alex','male'], ['anya','female']] as const)
test(avatar + ' can wear, export and remove home slippers', async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen','1'));
  await page.goto((process.env.STUDIO_URL ?? 'http://localhost:4173') + '/#/studio');
  const id = (key: string) => page.getByTestId(key);
  await id('home-create-character').click();
  await id('choose-archetype-' + gender).click();
  await expect(id('render-stats-bar')).toContainText('Bones 62',{timeout:35000});
  await id('category-footwear').click();
  const shoes = id(avatar + '_home_slippers_v2');
  for (const selected of [true,false]) {
    await shoes.click();
    await expect(shoes).toHaveAttribute('aria-pressed',String(selected));
    await expect(id('bottom-export-glb-btn')).toBeEnabled({timeout:20000});
    const download = page.waitForEvent('download');
    await id('bottom-export-glb-btn').click();
    const glb = await readFile(await (await download).path());
    const json = glb.toString('utf8',20,20+glb.readUInt32LE(12));
    expect(json.includes('ModernHomeSlippers')).toBe(selected);
    expect(json).not.toContain('ShinobiGloves');
  }
});
