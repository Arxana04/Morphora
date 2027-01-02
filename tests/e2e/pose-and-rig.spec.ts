import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';

const STUDIO = process.env.STUDIO_URL ?? 'http://localhost:4173';
type Gltf = { animations: { name: string; channels: { target: { node: number; path: string } }[] }[]; nodes: { name: string }[] };

async function openPose(page: Page, gender: 'male' | 'female') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(STUDIO + '/#/studio');
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-' + gender).click();
  await expect(page.getByTestId('export-glb-btn')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('category-pose').click();
  await expect(page.getByTestId('pose-panel')).toBeVisible();
  return errors;
}
async function exported(page: Page): Promise<Gltf> {
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 45_000 }), page.getByTestId('export-glb-btn').click()]);
  const glb = await readFile(await file.path());
  return JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
}
/** Screen position of the selected joint, found by its color. */
async function sampleJoint(page: Page) {
  const shot = await page.screenshot(), box = (await page.locator('canvas').first().boundingBox())!;
  const at = await page.evaluate(async ([data, area]) => {
    const picture = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob());
    const canvas = new OffscreenCanvas(picture.width, picture.height), context = canvas.getContext('2d')!;
    context.drawImage(picture, 0, 0);
    const { data: pixels } = context.getImageData(0, 0, canvas.width, canvas.height);
    let x = 0, y = 0, n = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const px = (i / 4) % canvas.width, py = Math.floor(i / 4 / canvas.width);
      if (px < area.x || px > area.x + area.width || py < area.y || py > area.y + area.height) continue;
      if (Math.abs(pixels[i]! - 252) < 12 && Math.abs(pixels[i + 1]! - 192) < 12 && Math.abs(pixels[i + 2]! - 73) < 22) { x += px; y += py; n++; }
    }
    return n > 20 ? [x / n, y / n] : null;
  }, [shot.toString('base64'), box] as const);
  return at as [number, number] | null;
}

async function selectedJoint(page: Page, target?: [number, number]) {
  let at: [number, number] | null = null;
  // The compositor may still show the previous frame after pointer-up.
  await expect.poll(async () => {
    at = await sampleJoint(page);
    if (!at) return false;
    return !target || Math.hypot(at[0]-target[0], at[1]-target[1]) < 8;
  }, { message: 'selected joint on screen at the requested position' }).toBe(true);
  return at!;
}
const value = (page: Page, id: string) => page.getByTestId(id).inputValue().then(Number);

test('poses by slider, drag, library and keys, and exports the animation', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = await openPose(page, 'male'), id = (name: string) => page.getByTestId(name);

  // A slider stops at the human limit, and one undo takes it back.
  await page.getByText('Left arm', { exact: true }).click();
  await id('joint-leftLowerArm').click();
  await expect(id('pose-leftLowerArm-flex')).toHaveAttribute('max', '150');
  await id('pose-leftLowerArm-flex').fill('90');
  await expect(id('pose-joint')).toContainText('90°');
  await id('btn-undo').click();
  await expect(id('pose-leftLowerArm-flex')).toHaveValue('0');

  // Dragging the hand bends the arm. The whole drag is one undo step.
  await id('joint-leftHand').click();
  await page.keyboard.press('g');
  await expect(id('pose-tool-move')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(300);
  const [x, y] = await selectedJoint(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y - 170, { steps: 12 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.waitForTimeout(150);
  const [nx, ny] = await selectedJoint(page, [x + 60, y - 170]);
  expect(Math.hypot(nx - x - 60, ny - y + 170)).toBeLessThan(8);
  await id('joint-leftLowerArm').click();
  expect(await value(page, 'pose-leftLowerArm-flex')).toBeGreaterThan(20);
  await id('btn-undo').click();
  await expect(id('pose-leftLowerArm-flex')).toHaveValue('0');

  // Both sides follow with symmetry on.
  await id('pose-symmetry').click();
  await id('pose-leftLowerArm-flex').fill('60');
  await page.getByText('Right arm', { exact: true }).click();
  await id('joint-rightLowerArm').click();
  await expect(id('pose-rightLowerArm-flex')).toHaveValue('60');
  await id('pose-symmetry').click();

  // Two keys make an animation. Dragging a key changes its time.
  await id('pose-body-guard').click();
  await id('pose-animate').click();
  await expect(id('pose-key')).toHaveCount(1);
  const track = (await id('pose-track').boundingBox())!;
  await page.mouse.click(track.x + track.width / 2, track.y + track.height / 2);
  await id('pose-body-punch').click();
  await expect(id('pose-key')).toHaveCount(2);
  await page.mouse.move(track.x + track.width / 2, track.y + track.height / 2);
  await page.mouse.down();
  await page.mouse.move(track.x + track.width * 0.8, track.y + track.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(id('pose-key').nth(1)).toHaveAttribute('aria-label', 'Key at 1.20 seconds');
  await id('pose-play').click();
  await expect(id('pose-time')).not.toHaveText('1.20 / 1.5 s');
  await id('pose-play').click();

  // A clip takes the body, the hands and face stay posed, and the GLB carries it all.
  await id('pose-tab-hands').click();
  await id('hand-peace').click();
  const gltf = await exported(page);
  expect(gltf.animations.map((a) => a.name)).toEqual(expect.arrayContaining(['Custom_Animation', 'Idle', 'Walk_Forward', 'Run_Forward']));
  const moved = new Set(gltf.animations.find((a) => a.name === 'Custom_Animation')!.channels.map((c) => gltf.nodes[c.target.node]!.name));
  for (const bone of ['Hips', 'LeftUpperArm', 'RightLowerLeg', 'LIndex1']) expect(moved).toContain(bone);

  // It survives saving and reopening.
  await id('btn-save-character').click();
  await expect(id('unsaved-indicator')).toHaveCount(0);
  await page.reload();
  await id('home-saved-projects').click();
  await page.locator('[data-testid^="load-saved-"]').first().click();
  await expect(id('export-glb-btn')).toBeEnabled({ timeout: 30_000 });
  await expect(id('pose-timeline')).toBeVisible();
  await expect(id('pose-key').first()).toBeVisible();
  await id('pose-remove-animation').click();
  await expect(id('pose-key')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('shows expressions, keeps own poses, searches and saves pictures', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = await openPose(page, 'female'), id = (name: string) => page.getByTestId(name);
  await id('pose-body-wave').click();
  await id('pose-name').fill('Hello there');
  await id('pose-save').click();
  await id('pose-reset').click();
  await page.getByRole('button', { name: 'Hello there', exact: true }).click();
  await expect(id('pose-reset')).toBeEnabled();

  // The tabs move with the keyboard.
  await id('pose-tab-body').press('ArrowRight');
  await expect(id('pose-tab-hands')).toBeFocused();
  await expect(id('pose-tab-hands')).toHaveAttribute('aria-selected', 'true');
  await id('pose-tab-hands').press('Home');
  await expect(id('pose-tab-body')).toBeFocused();

  // Deleting a kept pose asks first, and Escape keeps it.
  const panel = id('pose-panel'), bin = panel.getByRole('button', { name: 'Delete Hello there' });
  await bin.click();
  const cancel = panel.getByRole('button', { name: 'Cancel', exact: true });
  await expect(cancel).toBeFocused();
  await expect(cancel).toHaveAccessibleDescription('Delete “Hello there”?');
  await page.keyboard.press('Escape');
  await expect(bin).toBeFocused();
  await bin.press('Enter');
  await panel.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Hello there', exact: true })).toHaveCount(0);

  await id('pose-tab-face').click();
  await page.waitForTimeout(900);
  await id('auto-blink').uncheck();
  const calm = await page.locator('canvas').first().screenshot();
  await id('expression-shout').click();
  await expect(id('expression-shout')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(300);
  expect((await page.locator('canvas').first().screenshot()).equals(calm)).toBe(false);
  expect(await value(page, 'face-pose-jawOpen')).toBeGreaterThan(0.5);
  await id('expression-intensity').press('Home');
  await expect.poll(()=>value(page,'face-pose-jawOpen')).toBe(0);
  await id('expression-intensity').press('End');
  await expect.poll(()=>value(page,'face-pose-jawOpen')).toBeCloseTo(.9);
  await id('expression-blinkRight').click();
  expect(await value(page,'face-pose-eyeCloseRight')).toBe(1);
  expect(await value(page,'face-pose-eyeCloseLeft')).toBe(0);
  await id('expression-neutral').click();
  await expect(id('expression-neutral')).toHaveAttribute('aria-pressed','true');

  await page.keyboard.press('ControlOrMeta+k');
  await id('studio-search-input').fill('hair');
  await page.keyboard.press('Enter');
  await expect(id('hair-physics')).toBeVisible();
  await expect(id('studio-search')).toHaveCount(0);

  await id('picture-menu').click();
  const [picture] = await Promise.all([page.waitForEvent('download'), id('save-cutout').click()]);
  expect(picture.suggestedFilename()).toMatch(/\.png$/);
  // Color type 6 means the PNG has an alpha channel.
  expect((await readFile(await picture.path()))[25]).toBe(6);

  // Anya's file carries the clip library too.
  const { animations } = await exported(page);
  expect(animations.map((a) => a.name)).toEqual(expect.arrayContaining(['Held_Pose', 'Idle', 'Run_Forward', 'Jump']));
  expect(errors).toEqual([]);
});

async function expectVisibleFocus(locator: Locator) {
  await expect(locator).toBeFocused();
  const focus = await locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      focusVisible: el.matches(':focus-visible'),
      outlineStyle: style.outlineStyle,
      outlineWidth: parseFloat(style.outlineWidth),
    };
  });
  expect(focus.focusVisible).toBe(true);
  expect(focus.outlineStyle).not.toBe('none');
  expect(focus.outlineWidth).toBeGreaterThanOrEqual(2);
}

async function moveFocusUntil(page: Page, key: 'Tab' | 'Shift+Tab', locator: Locator, maxSteps: number) {
  for (let i = 0; i < maxSteps; i++) {
    await page.keyboard.press(key);
    if (await locator.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error(`Did not reach target element within ${maxSteps} ${key} presses`);
}

test('poses and undoes a joint with keyboard navigation and visible focus', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(STUDIO + '/#/studio');
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();
  await expect(page.getByTestId('export-glb-btn')).toBeEnabled({ timeout: 30_000 });

  // Open Pose & rig using the documented keyboard shortcut (`P`).
  await page.keyboard.press('p');
  await expect(page.getByTestId('pose-panel')).toBeVisible();

  // Reach the Left arm joint group via Tab, verify visible focus, and expand it with Enter.
  const leftArmSummary = page.getByTestId('pose-panel').locator('summary', { hasText: 'Left arm' });
  await moveFocusUntil(page, 'Tab', leftArmSummary, 140);
  await expectVisibleFocus(leftArmSummary);
  await page.keyboard.press('Enter');

  // Reach Elbow (leftLowerArm) via Tab, verify visible focus, and select it with Enter.
  const elbowButton = page.getByTestId('joint-leftLowerArm');
  await moveFocusUntil(page, 'Tab', elbowButton, 15);
  await expectVisibleFocus(elbowButton);
  await page.keyboard.press('Enter');
  await expect(elbowButton).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('pose-joint')).toContainText('Left · Elbow');
  await expect(page.getByTestId('pose-joint')).toContainText('0°');

  // Navigate back to the flex slider via Shift+Tab and verify visible focus.
  const flexSlider = page.getByTestId('pose-leftLowerArm-flex');
  await moveFocusUntil(page, 'Shift+Tab', flexSlider, 40);
  await expectVisibleFocus(flexSlider);

  // Adjust the flex slider with the keyboard and verify the selected joint readout updates.
  await page.keyboard.press('ArrowRight');
  await expect(flexSlider).toHaveValue('1');
  await expect(page.getByTestId('pose-joint')).toContainText('1°');

  // Undo directly from the slider with the keyboard shortcut and verify reset.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(flexSlider).toHaveValue('0');
  await expect(page.getByTestId('pose-joint')).not.toContainText('1°');
  await expectVisibleFocus(flexSlider);
  expect(errors).toEqual([]);
});
