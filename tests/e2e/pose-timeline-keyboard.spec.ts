import { expect, test, type Locator, type Page } from '@playwright/test';

const STUDIO = process.env.STUDIO_URL ?? 'http://localhost:4173';

async function openPoseAlex(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(STUDIO + '/#/studio');
  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();
  await expect(page.getByTestId('export-glb-btn')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('category-pose').click();
  await expect(page.getByTestId('pose-panel')).toBeVisible();
  return errors;
}

async function expectVisibleFocus(locator: Locator) {
  await expect(locator).toBeFocused();
  const focusRing = await locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      matchesFocusVisible: el.matches(':focus-visible'),
      outlineStyle: style.outlineStyle,
      outlineWidth: parseFloat(style.outlineWidth),
    };
  });
  expect(focusRing.matchesFocusVisible).toBe(true);
  expect(focusRing.outlineStyle).not.toBe('none');
  expect(focusRing.outlineWidth).toBeGreaterThanOrEqual(2);
}

test('edits animation length as a draft and commits once', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = await openPoseAlex(page);
  const duration = page.getByTestId('pose-duration');
  // Two edits of the same box within 350 ms count as one undo step, so leave a gap between them.
  const nextStep = () => page.waitForTimeout(400);

  await page.getByTestId('pose-body-guard').click();
  await page.getByTestId('pose-animate').click();
  await expect(duration).toHaveValue('1.5');

  await duration.fill('');
  await duration.pressSequentially('0.5');
  await expect(duration).toHaveValue('0.5');
  await duration.press('Enter');
  await expect(duration).toHaveValue('0.5');
  await expect(page.getByTestId('pose-time')).toHaveText('0.00 / 0.5 s');
  await nextStep();

  await duration.fill('12');
  await duration.press('Escape');
  await expect(duration).toHaveValue('0.5');

  await duration.fill('12');
  await duration.press('Tab');
  await expect(duration).toHaveValue('12');
  await nextStep();

  await duration.fill('31');
  await duration.press('Enter');
  await expect(duration).toHaveValue('30');

  await duration.fill('');
  await duration.press('Enter');
  await expect(duration).toHaveValue('30');

  await page.getByTestId('btn-undo').click();
  await expect(duration).toHaveValue('12');
  await page.getByTestId('btn-undo').click();
  await expect(duration).toHaveValue('0.5');
  await page.getByTestId('btn-undo').click();
  await expect(duration).toHaveValue('1.5');

  // The arrows still change the length at once.
  await duration.press('ArrowUp');
  await expect(duration).toHaveValue('1.6');
  await expect(page.getByTestId('pose-time')).toHaveText('0.00 / 1.6 s');

  expect(errors).toEqual([]);
});

test('moves and deletes pose timeline keys with the keyboard', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = await openPoseAlex(page);
  const id = (name: string) => page.getByTestId(name);

  // Create a 2-key clip: key 0 at 0.00 s (0.00) and key 1 at 0.75 s (0.50).
  await id('pose-body-guard').click();
  await id('pose-animate').click();
  await expect(id('pose-key')).toHaveCount(1);
  const trackBox = (await id('pose-track').boundingBox())!;
  await page.mouse.click(trackBox.x + trackBox.width / 2, trackBox.y + trackBox.height / 2);
  await id('pose-body-punch').click();
  await expect(id('pose-key')).toHaveCount(2);

  const firstKey = id('pose-key').nth(0);
  const secondKey = id('pose-key').nth(1);
  await expect(firstKey).toHaveAttribute('aria-valuetext', '0.00 seconds');
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.75 seconds');
  await expect(secondKey).toHaveAttribute('title', /Shift\+.*Delete/);

  // Move the playhead away from key 1 first so we prove Shift+Arrow moves the key instead of the playhead.
  await page.mouse.click(trackBox.x + trackBox.width * 0.25, trackBox.y + trackBox.height / 2);
  const playheadBefore = await id('pose-time').textContent();
  expect(playheadBefore).not.toBe('0.75 / 1.5 s');
  expect(playheadBefore).not.toBe('0.77 / 1.5 s');

  // Focus key 1 via keyboard (Tab from the track) so :focus-visible engages cleanly.
  await id('pose-track').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expectVisibleFocus(secondKey);

  // Shift+ArrowRight moves key 1 by +0.01 (0.51 * 1.5 = 0.765 -> 0.77 seconds), keeps focus, and stops playhead hijack.
  await page.keyboard.press('Shift+ArrowRight');
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.77 seconds');
  await expect(id('pose-time')).toHaveText('0.77 / 1.5 s');
  await expectVisibleFocus(secondKey);

  // Shift+ArrowLeft moves key 1 back to 0.50 (0.75 seconds) and keeps focus.
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.75 seconds');
  await expect(id('pose-time')).toHaveText('0.75 / 1.5 s');
  await expectVisibleFocus(secondKey);

  // Undo reverts the last keyboard move cleanly.
  await id('btn-undo').click();
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.77 seconds');
  await id('btn-undo').click();
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.75 seconds');

  // A held Shift+ArrowRight stays one Undo entry even with a >350 ms initial repeat delay.
  await secondKey.focus();
  await secondKey.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, repeat: false, bubbles: true, cancelable: true })));
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.77 seconds');
  await page.waitForTimeout(500);
  await secondKey.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, repeat: true, bubbles: true, cancelable: true })));
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.78 seconds');
  await secondKey.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', shiftKey: true, bubbles: true })));
  await id('btn-undo').click();
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.75 seconds');

  // Pressing Shift mid-hold after an unshifted ArrowRight starts a fresh Undo entry.
  await secondKey.focus();
  await secondKey.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: false, repeat: false, bubbles: true, cancelable: true })));
  await secondKey.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, repeat: true, bubbles: true, cancelable: true })));
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.77 seconds');
  await secondKey.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', shiftKey: true, bubbles: true })));
  await page.keyboard.press('Shift+ArrowRight');
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.78 seconds');
  await id('btn-undo').click();
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.77 seconds');
  await id('btn-undo').click();
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.75 seconds');

  // Releasing the other arrow key does not split an active Shift+ArrowRight hold.
  await secondKey.focus();
  await secondKey.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, repeat: false, bubbles: true, cancelable: true })));
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.77 seconds');
  await secondKey.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft', shiftKey: true, bubbles: true })));
  await secondKey.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, repeat: true, bubbles: true, cancelable: true })));
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.78 seconds');
  await secondKey.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', shiftKey: true, bubbles: true })));
  await id('btn-undo').click();
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.75 seconds');

  // Remounting PoseTimeline (#/studio -> #/ -> #/studio) keeps keyboard move Undo entries distinct.
  await secondKey.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.77 seconds');
  await page.goto(STUDIO + '/#/');
  await expect(id('landing-page')).toBeVisible();
  await page.goto(STUDIO + '/#/studio');
  await expect(id('pose-timeline')).toBeVisible();
  await secondKey.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.78 seconds');
  await id('btn-undo').click();
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.77 seconds');
  await id('btn-undo').click();
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.75 seconds');

  // Collision at start boundary: key 0 already sits at 0.00 s, so Home must not overlap it.
  await secondKey.focus();
  await page.keyboard.press('Home');
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.75 seconds');
  await expect(id('pose-key')).toHaveCount(2);

  // End moves key 1 to the end bound (1.50 s) and repeated End / Shift+ArrowRight clamp at 1.50 s.
  await page.keyboard.press('End');
  await expect(secondKey).toHaveAttribute('aria-valuetext', '1.50 seconds');
  await expectVisibleFocus(secondKey);
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(secondKey).toHaveAttribute('aria-valuetext', '1.50 seconds');

  // Undo reverts End move back to 0.75 s.
  await id('btn-undo').click();
  await expect(secondKey).toHaveAttribute('aria-valuetext', '0.75 seconds');

  // Move key 1 back to end so we can verify key 0 cannot collide into 1.50 s and clamps at 0.00 s.
  await secondKey.focus();
  await page.keyboard.press('End');
  await expect(secondKey).toHaveAttribute('aria-valuetext', '1.50 seconds');

  await firstKey.focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(firstKey).toHaveAttribute('aria-valuetext', '0.00 seconds');
  await page.keyboard.press('End');
  await expect(firstKey).toHaveAttribute('aria-valuetext', '0.00 seconds');

  // Delete removes the focused key and moves focus gracefully to the remaining neighbor key.
  await page.keyboard.press('Delete');
  await expect(id('pose-key')).toHaveCount(1);
  await expect(id('pose-key').first()).toHaveAttribute('aria-valuetext', '1.50 seconds');
  await expectVisibleFocus(id('pose-key').first());

  // Cannot delete the last remaining key.
  await page.keyboard.press('Delete');
  await expect(id('pose-key')).toHaveCount(1);

  // Undo restores the deleted key.
  await id('btn-undo').click();
  await expect(id('pose-key')).toHaveCount(2);

  // Shortcut list documents the new timeline key controls.
  await id('pose-track').focus();
  await page.keyboard.press('Shift+?');
  await expect(id('studio-search')).toBeVisible();
  await expect(id('studio-search')).toContainText('Move focused key');
  await expect(id('studio-search')).toContainText('Move key to start');
  await expect(id('studio-search')).toContainText('Delete focused key');
  await page.keyboard.press('Escape');

  expect(errors).toEqual([]);
});
