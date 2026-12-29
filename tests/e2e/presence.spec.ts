import { test, expect } from '@playwright/test';

for (const gender of ['female','male'] as const)
test(gender + ' card keeps its canvas through greeting and naming', async ({ page }, info) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 960, height: 600 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  const oldPortrait: string[] = [];
  page.on('request', request => {
    if (/\/site\/studio\/(fe)?male\.webp$/.test(request.url())) oldPortrait.push(request.url());
  });
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/' + gender + '_base_v2.glb', async route => {
    await hold;
    await route.continue();
  });
  await page.goto('http://localhost:4173/#/studio');
  await page.getByTestId('home-create-character').click();
  const card = page.getByTestId('choose-archetype-' + gender);
  const canvas = card.locator('canvas');
  await expect(canvas).toBeVisible({ timeout: 30000 });
  try {
    await expect(card.locator('[data-assembled]')).toHaveAttribute('data-assembled', 'false');
    await expect(card.locator('.character-card')).toHaveCSS('background-image', 'none');
    await expect(card.locator('img')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(card.locator('[data-assembled]')).toHaveAttribute('data-assembled', 'true', { timeout: 30000 });
  expect(await canvas.evaluate((node: HTMLCanvasElement) => node.width / node.clientWidth)).toBeGreaterThanOrEqual(2.9);
  const before = await canvas.elementHandle();
  const still = await canvas.screenshot({ path: info.outputPath('thumbnail.png') });
  // Cover a full automatic blink interval and several breathing cycles.
  await page.waitForTimeout(6500);
  expect((await canvas.screenshot()).equals(still)).toBe(true);
  await page.screenshot({ path: info.outputPath('selection.png') });
  expect(oldPortrait).toEqual([]);
  await card.click();
  await expect(page.getByTestId('category-face')).toBeVisible({ timeout: 15000 });
  const panel = page.getByLabel('Character dialogue');
  await expect(panel.getByText('Your Character')).toBeVisible({ timeout: 60000 });
  await expect(page.getByTestId('character-name-input')).toBeVisible();
  await expect(page.getByTestId('category-face')).toBeEnabled();
  await expect(page.getByTestId('technical-asset-info')).toContainText(gender === 'female' ? 'body_female_anya_v2' : 'body_male_alex_v2');
  const studioCanvas = page.getByTestId('viewport-container').locator('canvas');
  expect(await studioCanvas.evaluate((node, original) => node === original, before)).toBe(true);
  await expect(studioCanvas).toHaveCount(1);
  await expect
    .poll(() =>
      studioCanvas.evaluate((node) => {
        const box = node.closest('.live-viewport')!;
        return Math.abs(node.clientWidth - box.clientWidth);
      }),
    )
    .toBeLessThan(5);
  await expect(panel.getByRole('button', { name: /skip/i })).toHaveCount(0);
  await expect(panel.locator('.words')).toHaveText('Hey there!');
  await page.screenshot({ path: info.outputPath('wave.png') });
  await expect(page.getByPlaceholder('Character name')).toBeVisible({ timeout: 85000 });
  await expect(panel.getByRole('button', { name: 'Skip for now' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('waiting.png'), animations: 'disabled' });
  await page.getByPlaceholder('Character name').fill('Rowan');
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(panel.getByText('Rowan', { exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: /Ohhh, Rowan/ })).toBeVisible();
  await expect(panel.getByRole('button', { name: /skip/i })).toHaveCount(0);
  await expect(panel).toBeHidden({ timeout: 60000 });
  await expect(page.getByTestId('character-name-input')).toHaveValue('Rowan');
  expect(errors).toEqual([]);
});
