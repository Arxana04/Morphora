import { expect, test } from '@playwright/test';

test('Alex V2 equips the seven wardrobe previews and restores his original hair', async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto('http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173) + '/#/studio');
  const id = (name: string) => page.getByTestId(name);
  await id('home-create-character').click();
  await id('choose-archetype-male').click();
  const stats = id('render-stats-bar');
  await expect(stats).toContainText('Tris 22,769', { timeout: 30_000 });
  for (const [category, items] of Object.entries({
    upperClothing: ['ridgeline_hoodie', 'spiral_jacket', 'alex_shinobi_top_v1'],
    lowerClothing: ['alex_shinobi_pants_v1'],
    hair: ['alex_eclipse_hair', 'alex_eclipse_hair_v2', 'hair_gaara_v1', 'alex_layered'],
  })) {
    await id('category-' + category).click();
    for (const item of items) {
      const button = id(item);
      await expect.poll(() => button.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
      const triangles = (await stats.innerText()).match(/Tris [\d,]+/)![0];
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expect(stats).not.toContainText(triangles, { timeout: 20_000 });
      await expect(id('bottom-export-glb-btn')).toBeEnabled({ timeout: 20_000 });
    }
  }
});
