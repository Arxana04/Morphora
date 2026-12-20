import { expect, test } from '@playwright/test';

const creator = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);
for (const [gender, name] of [['male', 'alex'], ['female', 'anya']] as const) {
  test(`${name} V2 renders skin with facial animation enabled`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => {
      if (msg.type() === 'error' && /shader|WebGLProgram/i.test(msg.text())) errors.push(msg.text());
    });
    await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
    await page.goto(creator + '/#/studio');
    await page.getByTestId('home-create-character').click();
    await page.getByTestId('choose-archetype-' + gender).click();
    await expect(page.getByTestId('technical-asset-info')).toContainText(
      `body_${gender}_${name}_v2`, { timeout: 30_000 },
    );
    await expect(page.getByTestId('render-stats-bar')).toContainText(/Draws [1-9]/, { timeout: 30_000 });
    expect(errors).toEqual([]);
  });
}
