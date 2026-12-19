import { test, expect } from '@playwright/test';
test('Alex can compare coordinated arm motion and return to the pinned legacy rig', async ({ page }) => {
  test.setTimeout(150000);
  const id = (name: string) => page.getByTestId(name);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(process.env.CI ? 'http://localhost:4175' : 'http://localhost:5173');
  await id('home-anime-models').click();
  await id('anime-body_male_alex_v2').click();
  await expect(id('render-stats-bar')).toContainText('Bones 62', { timeout: 45000 });
  const loaded = ['male_base_v2', 'crew_tee'].map((n) =>
    page.waitForResponse((r) => r.url().endsWith('articulation-r1/' + n + '.glb') && r.ok()),
  );
  await id('articulation-preview').click();
  await Promise.all(loaded);
  await expect(id('articulation-preview')).toHaveAttribute('aria-pressed', 'true');
  const motion = page.waitForResponse((r) => r.url().endsWith('articulation-r1/Alex-motion.glb') && r.ok());
  await button('Arm Raise').click();
  await motion;
  const scrub = page.getByRole('slider', { name: 'Animation timeline' });
  await expect.poll(async () => Number(await scrub.inputValue()), { timeout: 30000 }).toBeGreaterThan(0);
  await scrub.fill('.375');
  await expect(button('Play')).toBeVisible();
  await button('Pullover').click();
  await expect(button('Pause')).toBeVisible();
  await button('Rest').click();
  await id('articulation-preview').click();
  await expect(id('articulation-preview')).toHaveAttribute('aria-pressed', 'false');
  await expect(id('render-stats-bar')).toContainText('Bones 62', { timeout: 30000 });
  expect(errors).toEqual([]);
});
