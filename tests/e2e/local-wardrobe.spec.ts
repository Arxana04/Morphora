import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const wardrobe = {
  male: {
    hair: ['alex_eclipse_hair','alex_eclipse_hair_v2','hair_gaara_v1'],
    upperClothing: ['alex_shinobi_top_v1','spiral_jacket','ridgeline_hoodie'],
    lowerClothing: ['alex_shinobi_pants_v1','ridgeline_track_pants'],
  },
  female: {
    hair: ['hair_iris_v1'],
    upperClothing: ['spiral_jacket_anya','ridgeline_hoodie_anya'],
    lowerClothing: ['ridgeline_track_pants_anya'],
  },
};

for (const gender of ['male', 'female'] as const) {
  test('local wardrobe and thumbnails on ' + gender, async ({ page }) => {
    test.setTimeout(180000);
    await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
    await page.goto((process.env.STUDIO_URL ?? 'http://localhost:4173') + '/#/studio');
    const id = (key: string) => page.getByTestId(key);
    await id('home-create-character').click();
    await id('choose-archetype-' + gender).click();
    await expect(id('render-stats-bar')).toContainText('Bones 62', {timeout: 35000});
    for (const [category, items] of Object.entries(wardrobe[gender])) {
      await id('category-' + category).click();
      for (const key of items) {
        const button = id(key);
        await expect(button).toBeVisible();
        await expect.poll(() => button.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
        await button.click();
        await expect(button).toHaveAttribute('aria-pressed','true');
        await expect(id('bottom-export-glb-btn')).toBeEnabled({timeout: 20000});
      }
    }
    const download = page.waitForEvent('download');
    await id('bottom-export-glb-btn').click();
    const data = await readFile(await (await download).path());
    const gltf = data.toString('utf8',20,20 + data.readUInt32LE(12));
    for (const name of ['RidgelineFleece','RidgelineTrack',gender === 'male' ? 'GaaraHair' : 'Iris'])
      expect(gltf.includes(name),name).toBe(true);
  });
}
