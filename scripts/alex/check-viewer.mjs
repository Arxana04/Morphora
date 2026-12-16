import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
const browser = await chromium.launch({
  args:
    process.platform === 'darwin'
      ? ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist']
      : ['--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1100, height: 820 },
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(
    new URL('../../review/alex-v2/Alex.html', import.meta.url).href,
  );
  await page.waitForSelector('canvas', { timeout: 60000 });
  assert.equal(await page.locator('option').count(), 6);
  for (const label of [
    'Idle',
    'Walk_Forward',
    'Run_Forward',
    'Sprint_Forward',
    'Jump',
  ]) {
    await page.selectOption('select', label);
    await page.click('#play');
    assert.equal(await page.textContent('#play'), 'Play');
  }
  for (const id of ['shirt', 'wire', 'rig']) {
    await page.click('#' + id);
    await page.click('#' + id);
  }
  await page.selectOption('select', '');
  await page.click('#reset');
  await page.screenshot({ path: 'review/alex-v2/viewer.png' });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
