import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const creator = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

test('Ninja Sprint opens on Alex, scrubs, exports and returns to rest', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(creator + '/?motion=ninja-sprint#/studio');
  await expect(page.getByTestId('anim-clip-ninja-sprint')).toHaveAttribute('aria-pressed', 'true');
  const timeline = page.getByLabel('Inspector animation timeline');
  await expect(timeline).not.toHaveValue('0');
  await timeline.fill('0.38');
  await expect(timeline).toHaveValue('0.38');
  const download = page.waitForEvent('download');
  await page.getByTestId('bottom-export-glb-btn').click();
  const data = await readFile(await (await download).path());
  const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
  expect(gltf.animations.map((a: { name: string }) => a.name)).toContain('Ninja_Sprint');
  expect(gltf.scenes[gltf.scene].extras.motion).toMatchObject({
    id: 'Ninja_Sprint',
    revision: 2,
    loop: true,
    rootMotion: 'in-place',
    rig: 'humanoid_v1',
  });
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { AnimationMixer, Vector3 } = await import('three');
  const loader = new GLTFLoader();
  loader.register((parser) => ({
    name: 'AnimationReview',
    beforeRoot() {
      parser.json.materials = parser.json.materials.map(() => ({}));
      return Promise.resolve();
    },
  }));
  const result = await loader.parseAsync(Uint8Array.from(data).buffer, '');
  const motion = result.animations.find((c) => c.name === 'Ninja_Sprint')!;
  const mixer = new AnimationMixer(result.scene);
  mixer.clipAction(motion).play();
  const toe = result.scene.getObjectByName('LeftToes')!;
  mixer.setTime(0);
  const start = toe.getWorldPosition(new Vector3());
  mixer.setTime(0.08);
  const planted = toe.getWorldPosition(new Vector3());
  expect(planted.z).toBeLessThan(start.z - 0.25);
  mixer.setTime(0.32);
  expect(toe.getWorldPosition(new Vector3()).y).toBeGreaterThan(planted.y + 0.1);
  mixer.stopAllAction();
  await page.getByLabel('Export with root motion').check();
  const movingDownload = page.waitForEvent('download');
  await page.getByTestId('bottom-export-glb-btn').click();
  const moving = await readFile(await (await movingDownload).path());
  const forward = await loader.parseAsync(Uint8Array.from(moving).buffer, '');
  const stride = forward.animations.find((c) => c.name === 'Ninja_Sprint')!;
  expect(forward.scene.userData.motion.rootMotion).toBe('forward');
  const hips = stride.tracks.find((t) => t.name === 'Hips.position')!;
  expect(hips.values.at(-1)).toBeCloseTo(forward.scene.userData.motion.speed * stride.duration, 4);
  await page.getByLabel('Export with root motion').uncheck();
  await page.getByTestId('anim-clip-rest').click();
  await expect(timeline).toBeDisabled();
  expect(errors).toEqual([]);
});

test('Alex switches between Ninja Sprint and Ninja Jump & Landing', async ({ page }) => {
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
  const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
  expect(gltf.animations.map((a: { name: string }) => a.name)).toContain('Ninja_Jump_Landing');
  expect(errors).toEqual([]);
});

test('Shinobi idles preview and round-trip the selected clips', async ({ page }) => {
  await page.goto(creator + '/?motion=ninja-idle#/studio');
  const idle = page.getByTestId('anim-clip-ninja-idle');
  await expect(idle).toHaveAttribute('aria-pressed', 'true');
  const timeline = page.getByLabel('Inspector animation timeline');
  await expect(timeline).not.toHaveValue('0');
  const names = ['Relaxed', 'Alert', 'Combat', 'Casual'];
  await expect(page.getByRole('button', { name: 'Relaxed', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const save = async () => {
    const download = page.waitForEvent('download');
    await page.getByTestId('bottom-export-glb-btn').click();
    const bytes = await readFile(await (await download).path());
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const loader = new GLTFLoader();
    loader.register((parser) => ({
      name: 'Review',
      beforeRoot() {
        parser.json.materials = parser.json.materials.map(() => ({}));
        return Promise.resolve();
      },
    }));
    return loader.parseAsync(Uint8Array.from(bytes).buffer, '');
  };
  const single = await save();
  expect(single.animations.filter((c) => c.name.startsWith('Shinobi_')).map((c) => c.name)).toEqual(
    ['Shinobi_Idle_Relaxed'],
  );
  for (const name of names.slice(1)) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(timeline).not.toHaveValue('0');
  }
  await page.getByText('Export clips', { exact: false }).click();
  for (const name of names.slice(0, 3))
    await page.getByRole('checkbox', { name, exact: true }).check();
  const result = await save();
  const { AnimationMixer, Vector3 } = await import('three');
  expect(result.scene.userData.motions).toHaveLength(4);
  const mixer = new AnimationMixer(result.scene);
  for (const name of names) {
    const clip = result.animations.find((a) => a.name === 'Shinobi_Idle_' + name)!;
    expect(clip.validate()).toBeTruthy();
    mixer.clipAction(clip).play();
    const foot = result.scene.getObjectByName('LeftFoot')!;
    mixer.setTime(0);
    const start = foot.getWorldPosition(new Vector3());
    for (let i = 1; i <= 24; i++) {
      mixer.setTime((i * clip.duration) / 24);
      expect(foot.getWorldPosition(new Vector3()).distanceTo(start)).toBeLessThan(0.001);
    }
    mixer.stopAllAction();
  }
  await page.getByTestId('anim-clip-rest').click();
  await expect(timeline).toBeDisabled();
});

test('Basic Ninja Attack 1 buffers taps, guards, then sheathes after ten seconds', async ({
  page,
}) => {
  await page.goto(creator + '/?motion=ninja-attack-1#/studio');
  const status = page.getByTestId('attack-status');
  await expect(page.getByTestId('anim-clip-ninja-attack-1')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByTestId('attack-tap').click();
  await expect(status).toHaveText('Guard · 1 hit');
  const canvas = page.getByTestId('viewport-container').locator('canvas').first();
  await canvas.click({ position: { x: 100, y: 240 } });
  await page.getByTestId('attack-tap').click();
  await expect(status).toHaveText('Guard · 3 hits');
  await expect(status).toHaveText('Ready · 3 hits', { timeout: 14000 });
  await page.getByTestId('anim-clip-rest').click();
  await expect(status).toHaveCount(0);
});

test('Alex finishes both sprint transitions without looping the one-shots', async ({ page }) => {
  await page.goto(creator + '/?motion=ninja-idle#/studio');
  await page.getByRole('button', { name: 'Start sprint', exact: true }).click();
  await expect(page.getByTestId('anim-clip-ninja-sprint')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Stop sprint', exact: true }).click();
  await expect(page.getByTestId('anim-clip-ninja-idle')).toHaveAttribute('aria-pressed', 'true');
});
