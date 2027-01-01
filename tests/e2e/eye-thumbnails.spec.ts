import { expect, test } from '@playwright/test';

for (const [gender, first, second] of [
  ['male', 'male_ash_half_lidded_v1', 'male_ocean_blue_half_lidded_v1'],
  ['female', 'ruby-doll', 'pink-doll'],
] as const) {
  test(gender + ' eye cards show both eyes and switch styles independently', async ({ page }, info) => {
    // The male run also walks through the face poses, which took a slow CI machine just over the usual 90 seconds.
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (/Shader Error|VALIDATE_STATUS false/.test(msg.text())) errors.push(msg.text()); });
    await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
    await page.goto(`http://localhost:${process.env.CREATOR_TEST_PORT ?? 4173}/#/studio`);
    const id = (name: string) => page.getByTestId(name);
    await id('home-create-character').click();
    await id('choose-archetype-' + gender).click();
    await id('category-eyes').click();
    await expect(id('export-glb-btn')).toBeEnabled({ timeout: 30000 });
    await page.getByRole('button', { name: 'Focus face', exact: true }).click();
    const thumbnails = new Set<string>();
    for (const name of [first, second]) {
      const card = id(name);
      const { ink, image } = await card.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
        const ctx = canvas.getContext('2d')!;
        const half = canvas.width / 2;
        return {
          ink: [0, half].map(x => ctx.getImageData(x, 0, half, canvas.height).data.filter((v, i) => i % 4 === 0 && v < 100).length),
          image: canvas.toDataURL(),
        };
      });
      expect(Math.min(...ink)).toBeGreaterThan(300);
      thumbnails.add(image);
      await card.click();
      await expect(card).toHaveAttribute('aria-pressed', 'true');
      await expect(id(name === first ? second : first)).toHaveAttribute('aria-pressed', 'false');
      await page.screenshot({ path: info.outputPath(name + '.png') });
      if (gender === 'male') {
        await id('category-pose').click();
        await id('pose-tab-face').click();
        await id('auto-blink').uncheck();
        await id('expression-relaxed').click();
        await expect(id('face-pose-eyeRelax')).toHaveValue('1');
        await id('expression-neutral').click();
        await id('face-pose-eyeWideRight').fill('1');
        await expect(id('face-pose-eyeWideLeft')).toHaveValue('0');
        await expect(id('face-pose-eyeWideRight')).toHaveValue('1');
        await page.screenshot({ path: info.outputPath(name + '-right-wide.png') });
        await id('expression-neutral').click();
        await id('category-eyes').click();
        await expect(card).toHaveAttribute('aria-pressed', 'true');
      }
    }
    expect(thumbnails.size).toBe(2);
    if (gender === 'male') await id('eyes-original').click();
    else await page.getByRole('button', { name: 'Restore original eyes' }).click();
    await expect(id(second)).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
  });
}
