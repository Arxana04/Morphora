import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('Alex can switch eye portraits and export either look', async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen','1'));
  await page.goto((process.env.STUDIO_URL ?? 'http://localhost:4173') + '/#/studio');
  const id = (key: string) => page.getByTestId(key);
  await id('home-create-character').click();
  await id('choose-archetype-male').click();
  await expect(id('render-stats-bar')).toContainText('Bones 62',{timeout:35000});
  await id('category-eyes').click();
  await expect(id('eyes-composed')).toHaveAttribute('aria-pressed','true');
  for (const style of ['composed','original','composed']) {
    if (await id('eyes-' + style).getAttribute('aria-pressed') !== 'true') {
      await id('eyes-' + style).click();
    }
    await expect(id('eyes-' + style)).toHaveAttribute('aria-pressed','true');
    await expect(id('bottom-export-glb-btn')).toBeEnabled({timeout:25000});
    const download = page.waitForEvent('download');
    await id('bottom-export-glb-btn').click();
    const glb = await readFile(await (await download).path());
    const json = glb.toString('utf8',20,20+glb.readUInt32LE(12));
    expect(json.includes('AlexComposedEyes')).toBe(style === 'composed');
  }
});
