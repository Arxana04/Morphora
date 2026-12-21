import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

for (const [gender, vest] of [
  ['male', 'alex_anbu_vest'],
  ['female', 'anya_anbu_vest'],
] as const) {
  test('fingerless gloves on ' + gender, async ({page}) => {
    test.setTimeout(150000);
    await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen','1'));
    await page.goto((process.env.STUDIO_URL ?? 'http://localhost:4173') + '/#/studio');
    const id = (key: string) => page.getByTestId(key);
    await id('home-create-character').click();
    await id('choose-archetype-' + gender).click();
    await expect(id('render-stats-bar')).toContainText('Bones 62',{timeout:35000});
    await id('category-upperClothing').click();
    await id('tops-layer-2').click();
    const ready = async () => expect(id('bottom-export-glb-btn')).toBeEnabled({timeout:25000});
    await id(vest).click();
    await ready();
    await id('category-accessories').click();
    for (const group of ['Hands','Neck','Face','Belt','Head','Wrists','Back']) {
      await expect(id('accessory-' + group)).toBeVisible();
    }
    await id('accessory-Hands').click();
    const gloves = id(gender === 'male' ? 'alex_gloves' : 'anya_gloves');
    await gloves.click();
    await expect(gloves).toHaveAttribute('aria-pressed','true');
    await ready();
    const exportScene = async () => {
      const download = page.waitForEvent('download');
      await id('bottom-export-glb-btn').click();
      const glb = await readFile(await (await download).path());
      return glb.toString('utf8',20,20+glb.readUInt32LE(12));
    };
    const layered = await exportScene();
    expect(layered.includes('ANBUJacket')).toBe(true);
    expect(layered).toContain('ShinobiGloves');
    await gloves.click();
    await ready();
    const base = await exportScene();
    expect(base).not.toContain('ShinobiGloves');
    expect(base).toContain('ANBUJacket');
  });
}
