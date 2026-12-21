import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const creator = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

test('Ninja Sprint opens on Alex, scrubs, exports and returns to rest', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(creator + '/?motion=ninja-sprint#/studio');
  await expect(page.getByTestId('anim-clip-ninja-sprint')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const timeline = page.getByLabel('Inspector animation timeline');
  await expect(timeline).not.toHaveValue('0');
  await timeline.fill('0.38');
  await expect(timeline).toHaveValue('0.38');
  const download = page.waitForEvent('download');
  await page.getByTestId('bottom-export-glb-btn').click();
  const data = await readFile(await (await download).path());
  const gltf = JSON.parse(
    data.subarray(20, 20 + data.readUInt32LE(12)).toString(),
  );
  expect(gltf.animations.map((a: { name: string }) => a.name)).toContain(
    'Ninja_Sprint',
  );
  await page.getByTestId('anim-clip-rest').click();
  await expect(timeline).toBeDisabled();
  expect(errors).toEqual([]);
});

test('Alex switches between Ninja Sprint and Ninja Jump & Landing', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(creator + '/?motion=ninja-jump#/studio');
  const jump = page.getByTestId('anim-clip-ninja-jump');
  await expect(jump).toHaveAttribute('aria-pressed', 'true');
  const timeline = page.getByLabel('Inspector animation timeline');
  await expect(timeline).not.toHaveValue('0');
  await page.getByTestId('anim-clip-ninja-sprint').click();
  await expect(timeline).not.toHaveValue('0');
  await jump.click();
  await expect(timeline).not.toHaveValue('0');
  await timeline.fill('0.61');
  const download = page.waitForEvent('download');
  await page.getByTestId('bottom-export-glb-btn').click();
  const data = await readFile(await (await download).path());
  const gltf = JSON.parse(
    data.subarray(20, 20 + data.readUInt32LE(12)).toString(),
  );
  expect(gltf.animations.map((a: { name: string }) => a.name)).toContain(
    'Ninja_Jump_Landing',
  );
  expect(errors).toEqual([]);
});

test('Ninja Idle opens directly and exports only breathing motion', async ({ page }) => {
  await page.goto(creator + '/?motion=ninja-idle#/studio');
  await expect(page.getByTestId('anim-clip-ninja-idle')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Inspector animation timeline')).not.toHaveValue('0');
  const download = page.waitForEvent('download');
  await page.getByTestId('bottom-export-glb-btn').click();
  const data = await readFile(await (await download).path());
  const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
  const clip = gltf.animations.find((a: { name: string }) => a.name === 'Ninja_Idle');
  const animated = clip.channels.filter((c: { sampler: number }) =>
    gltf.accessors[clip.samplers[c.sampler].input].count > 2,
  );
  expect(animated.map((c: { target: { node: number } }) => gltf.nodes[c.target.node].name).sort())
    .toEqual(['Chest', 'Spine', 'UpperChest']);
  await page.getByTestId('anim-clip-rest').click();
  await expect(page.getByLabel('Inspector animation timeline')).toBeDisabled();
});

test('Basic Ninja Attack 1 buffers taps, guards, then sheathes after ten seconds', async ({page})=>{
  await page.goto(creator + '/?motion=ninja-attack-1#/studio');
  const status=page.getByTestId('attack-status');
  await expect(page.getByTestId('anim-clip-ninja-attack-1')).toHaveAttribute('aria-pressed','true');
  await page.getByTestId('attack-tap').click();
  await expect(status).toHaveText('Guard · 1 hit');
  const canvas=page.getByTestId('viewport-container').locator('canvas').first();
  await canvas.click({position:{x:100,y:240}});
  await page.getByTestId('attack-tap').click();
  await expect(status).toHaveText('Guard · 3 hits');
  await expect(status).toHaveText('Ready · 3 hits',{timeout:14000});
  await page.getByTestId('anim-clip-rest').click();
  await expect(status).toHaveCount(0);
});
