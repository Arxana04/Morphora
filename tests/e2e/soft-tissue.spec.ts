import { expect, test } from '@playwright/test';
import { hasAdultBodies } from '../fixtures/adult-bodies';

const creator = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

for (const gender of ['female', 'male'] as const) test(`soft-tissue motion on ${gender} V3 waits for a confirmed adult and stops when it is withdrawn`, async ({ page }) => {
  test.skip(!hasAdultBodies, 'The adult V3 bodies are not released yet.');
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(creator + '/?physics=1#/studio');
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-' + gender).click();
  await expect(page.getByTestId('render-stats-bar')).toContainText(/Draws [1-9]/, { timeout: 30_000 });
  // Alex and Anya have no recorded adult age, so nothing can be switched on.
  await expect(page.getByTestId('tissue-on')).toHaveCount(0);
  await page.getByTestId(`body-body_${gender}_adult_v3`).click();
  await expect(page.getByTestId('technical-asset-info')).toContainText(`body_${gender}_adult_v3`, { timeout: 30_000 });
  await expect(page.getByTestId('tissue-reason')).toBeVisible();
  await expect(page.getByTestId('tissue-on')).toHaveCount(0);
  await page.getByTestId('tissue-age').selectOption('minor');
  await expect(page.getByTestId('tissue-confirm')).toHaveCount(0);
  await page.getByTestId('tissue-age').selectOption('adult');
  await expect(page.getByTestId('tissue-confirm')).toBeDisabled();
  await page.getByTestId('tissue-source').fill('My own test character, 30 years old');
  await expect(page.getByTestId('tissue-confirm')).toBeDisabled();
  await page.getByTestId('tissue-original').check();
  await page.getByTestId('tissue-confirm').click();
  await page.getByTestId('tissue-on').click();
  await page.getByTestId('tissue-move-Run_Forward').click();
  await expect(page.getByTestId('tissue-panel').getByText(/(?:[1-9]\d*\.\d|0\.[1-9]) mm/).first()).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('tissue-withdraw').click();
  await expect(page.getByTestId('tissue-on')).toHaveCount(0);
  await expect(page.getByTestId('tissue-reason')).toBeVisible();
  expect(errors).toEqual([]);
});
