import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

test('local Anime Models opens the Naruto V2 candidate with its own morph defaults', async ({ page }) => {
  const manifest = JSON.parse(readFileSync('review/anime/naruto/v2/Naruto.manifest.json', 'utf8'));
  const response = page.waitForResponse((r) => r.url().endsWith('/assets/anime/naruto/v2/Naruto.glb'));
  await page.goto('http://localhost:5173/?model=naruto-v2#/studio');
  const collection = page.getByLabel('Collection', { exact: true });
  await expect(collection).toHaveValue('naruto/v2', { timeout: 20000 });
  expect(
    createHash('sha256')
      .update(await (await page.request.get((await response).url())).body())
      .digest('hex'),
  ).toBe(manifest.files['character.glb']);
  await expect(page.locator('.cast-preview h2')).toHaveText('Naruto V2');
  await expect(page.getByRole('slider', { name: /body mass/i })).toHaveValue('0.08');
  const playback = page.locator('.cast-playback');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const name of [
    'Idle',
    'Walk',
    'Run',
    'Sprint',
    'Jump',
    'Ninja_Sprint',
    'Ninja_Jump_Landing',
    'Shinobi_Idle_Relaxed',
    'Shinobi_Idle_Alert',
    'Shinobi_Idle_Combat',
    'Shinobi_Idle_Casual',
    'Rest',
  ]) {
    const button = playback.getByRole('button', { name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))),
    );
  }
  expect(errors).toEqual([]);
  await collection.selectOption('naruto/v1');
  await expect(page.getByText('Body only · Clay')).toBeVisible();
  await collection.selectOption('naruto/v2');
  await expect(page.locator('.cast-preview h2')).toHaveText('Naruto V2');
});
