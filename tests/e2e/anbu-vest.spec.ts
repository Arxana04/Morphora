import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

for (const [gender, vest, shirt, name] of [
  ['male', 'alex_anbu_vest', 'alex_basic_shinobi_shirt_v2', 'BasicShinobiShirt'],
  ['female', 'anya_anbu_vest', 'anya_hoodie_v2', 'Hoodie'],
] as const) {
  test('independent outerwear on ' + gender, async ({page}) => {
    test.setTimeout(150000);
    await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen','1'));
    await page.goto((process.env.STUDIO_URL ?? 'http://localhost:4173') + '/#/studio');
    const id = (key: string) => page.getByTestId(key);
    await id('home-create-character').click();
    await id('choose-archetype-' + gender).click();
    await expect(id('render-stats-bar')).toContainText('Bones 62',{timeout:35000});
    const layer = async (number: number) => {
      await id('category-upperClothing').click();
      const panel = page.getByRole('group', {name:'Tops layers'});
      await expect(panel).toBeVisible();
      const sidebar = await page.getByLabel('Studio sections').boundingBox();
      expect((await panel.boundingBox())!.x).toBeGreaterThanOrEqual(sidebar!.x + sidebar!.width);
      await id('tops-layer-' + number).click();
      await expect(panel).toBeHidden();
    };
    await layer(3);
    await expect(page.getByText('Layer 3 · Extra')).toBeVisible();
    await layer(2);
    const ready = async () => expect(id('bottom-export-glb-btn')).toBeEnabled({timeout:25000});
    await id(vest).click();
    await ready();
    await layer(1);
    await id(shirt).click();
    await ready();
    await layer(2);
    await expect(id(vest)).toHaveAttribute('aria-pressed','true');
    const exportScene = async () => {
      const download = page.waitForEvent('download');
      await id('bottom-export-glb-btn').click();
      const glb = await readFile(await (await download).path());
      return glb.toString('utf8',20,20+glb.readUInt32LE(12));
    };
    const layered = await exportScene();
    expect(layered.includes('ANBUJacket')).toBe(true);
    expect(layered.includes(name)).toBe(true);
    await id(vest).click();
    await ready();
    await layer(1);
    await expect(id(shirt)).toHaveAttribute('aria-pressed','true');
    const base = await exportScene();
    expect(base.includes('ANBUJacket')).toBe(false);
    expect(base.includes(name)).toBe(true);
  });
}
