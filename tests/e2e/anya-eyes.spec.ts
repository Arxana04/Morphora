import { expect, test } from '@playwright/test';

test('Anya can switch between wardrobe eye cards and restore her original eyes', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`http://localhost:${process.env.CREATOR_TEST_PORT ?? 4173}/#/studio`);
  const id = (name: string) => page.getByTestId(name);
  await id('home-create-character').click();
  await id('choose-archetype-female').click();
  await id('category-eyes').click();
  await expect(id('export-glb-btn')).toBeEnabled({ timeout: 30000 });
  await page.getByRole('button', { name: 'Focus face', exact: true }).click();
  const ruby = id('ruby-doll');
  const pink = id('pink-doll');
  await expect(ruby).toBeVisible();
  expect((await ruby.boundingBox())!.y).toBe((await pink.boundingBox())!.y);
  for (const card of [ruby, pink]) {
    await card.click();
    await expect(card).toHaveAttribute('aria-pressed', 'true');
    await expect(card === ruby ? pink : ruby).toHaveAttribute('aria-pressed', 'false');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: info.outputPath((await card.innerText()) + '.png') });
  }
  await page.getByRole('button', { name: 'Restore original eyes' }).click();
  await expect(pink).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
  await id('category-pose').click();
  await id('pose-tab-face').click();
  await id('auto-blink').uncheck();
  await id('expression-relaxed').click();
  await expect(id('face-pose-eyeRelax')).toHaveValue('1');
  for (const weight of ['0.5', '1', '0']) {
    await id('face-pose-eyeCloseLeft').fill(weight);
    await expect(id('face-pose-eyeCloseLeft')).toHaveValue(weight);
    await expect(id('face-pose-eyeCloseRight')).toHaveValue('0');
    await expect(id('face-pose-eyeRelax')).toHaveValue('1');
  }
});
