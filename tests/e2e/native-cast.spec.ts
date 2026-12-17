import { test, expect } from '@playwright/test';
import { accessories, castNames, nativeId } from '../../apps/creator/src/animeModels/nativeProfiles';

test('native cast loads weighted bodies, retains identity and exports', async ({ page }, info) => {
  test.setTimeout(480000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const id = (name: string) => page.getByTestId(name);
  for (const name of castNames) {
    await page.goto(process.env.CI ? 'http://localhost:4175' : 'http://localhost:5173');
    await id('home-anime-models').click();
    await id('native-' + name).click();
    await expect(id('technical-asset-info')).toContainText(nativeId(name), { timeout: 25000 });
    const stats = id('render-stats-bar');
    await expect(stats).toContainText('Bones 62');
    await expect(stats).toContainText('Meshes ' + (6 + accessories(name).length));
    await id('morph-muscularity-number').fill('0.41');
    await id('category-hair').click();
    await page.screenshot({ path: info.outputPath(name + '.png') });
    await page.getByText('Body only', { exact: true }).click();
    await expect(stats).toContainText('Meshes 2', { timeout: 12000 });
    await page.screenshot({ path: info.outputPath(name + '-body.png') });
    await page.getByText('Restore outfit', { exact: true }).click();
    await expect(stats).toContainText('Meshes ' + (6 + accessories(name).length), { timeout: 12000 });
    const neutral = page.waitForEvent('download', { timeout: 45000 });
    await page.getByRole('button', { name: 'Export StyleGuard reference GLB' }).click();
    await (await neutral).saveAs(info.outputPath(name + '-reference.glb'));
    await expect(page.getByText('Exported in v1 bind pose')).toBeVisible();
    await id('btn-save-character').click();
    await expect(id('unsaved-indicator')).toHaveCount(0);
    await page.reload();
    await id('home-saved-projects').click();
    await page
      .locator('[data-testid^="saved-item-"]')
      .filter({ hasText: name })
      .locator('[data-testid^="load-saved-"]')
      .click();
    await expect(stats).toContainText('Bones 62', { timeout: 25000 });
    await id('category-body').click();
    await expect(id('technical-asset-info')).toContainText(nativeId(name));
    await expect(id('morph-muscularity-number')).toHaveValue('0.41');
    await id('btn-export').click();
    const download = page.waitForEvent('download', { timeout: 20000 });
    await id('download-glb-btn').click();
    await (await download).saveAs(info.outputPath(name + '.glb'));
    await id('export-modal').getByRole('button', { name: 'Close', exact: true }).click();
    await page.keyboard.press('Shift+s');
    await id('sculpt-mode-clay').click({ timeout: 18000 });
    await id('sculpt-tool-grab').click();
    await id('sculpt-mode-wireframe').click();
    await id('sculpt-exit-btn').click();
    await expect(id('mesh-sculpt-workspace')).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});
