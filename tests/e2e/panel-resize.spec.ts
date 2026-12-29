import { expect, test } from '@playwright/test';

const CREATOR_URL = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

test('side panel resize handles support keyboard and pointer resizing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(`${CREATOR_URL}/#/studio`, { waitUntil: 'domcontentloaded' });

  await page.getByTestId('home-create-character').click();
  await page.getByTestId('choose-archetype-male').click();

  const leftPanel = page.getByRole('complementary', { name: 'Studio sections' });
  const rightPanel = page.locator('main > aside').last();
  const leftHandle = page.getByRole('separator', { name: 'Resize left panel' });
  const rightHandle = page.getByRole('separator', { name: 'Resize right panel' });

  await expect(leftHandle).toBeVisible({ timeout: 15_000 });
  await expect(leftHandle).toHaveAttribute('aria-orientation', 'vertical');
  await expect(leftHandle).toHaveAttribute('aria-valuemin', '170');
  await expect(leftHandle).toHaveAttribute('aria-valuemax', '320');
  await expect(leftHandle).toHaveAttribute('aria-valuenow', '210');

  await expect(rightHandle).toHaveAttribute('aria-orientation', 'vertical');
  await expect(rightHandle).toHaveAttribute('aria-valuemin', '270');
  await expect(rightHandle).toHaveAttribute('aria-valuemax', '440');
  await expect(rightHandle).toHaveAttribute('aria-valuenow', '320');

  const widthOf = async (locator: typeof leftPanel) => Math.round((await locator.boundingBox())!.width);

  // Keyboard resizing: left panel (ArrowRight widens, ArrowLeft narrows, Home/End jump to limits).
  await leftHandle.focus();
  await expect(leftHandle).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(leftHandle).toHaveAttribute('aria-valuenow', '220');
  expect(await widthOf(leftPanel)).toBe(220);

  await page.keyboard.press('ArrowLeft');
  await expect(leftHandle).toHaveAttribute('aria-valuenow', '210');
  expect(await widthOf(leftPanel)).toBe(210);

  await page.keyboard.press('Home');
  await expect(leftHandle).toHaveAttribute('aria-valuenow', '170');
  expect(await widthOf(leftPanel)).toBe(170);

  await page.keyboard.press('ArrowLeft');
  await expect(leftHandle).toHaveAttribute('aria-valuenow', '170');

  await page.keyboard.press('End');
  await expect(leftHandle).toHaveAttribute('aria-valuenow', '320');
  expect(await widthOf(leftPanel)).toBe(320);

  await page.keyboard.press('ArrowRight');
  await expect(leftHandle).toHaveAttribute('aria-valuenow', '320');

  // Keyboard resizing: right panel (ArrowLeft widens, ArrowRight narrows, Home/End jump to limits).
  await rightHandle.focus();
  await expect(rightHandle).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(rightHandle).toHaveAttribute('aria-valuenow', '330');
  expect(await widthOf(rightPanel)).toBe(330);

  await page.keyboard.press('ArrowRight');
  await expect(rightHandle).toHaveAttribute('aria-valuenow', '320');
  expect(await widthOf(rightPanel)).toBe(320);

  await page.keyboard.press('Home');
  await expect(rightHandle).toHaveAttribute('aria-valuenow', '270');
  expect(await widthOf(rightPanel)).toBe(270);

  await page.keyboard.press('End');
  await expect(rightHandle).toHaveAttribute('aria-valuenow', '440');
  expect(await widthOf(rightPanel)).toBe(440);

  // Pointer drag resizing on the left handle.
  const box = (await leftHandle.boundingBox())!;
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(250, startY, { steps: 4 });
  await page.mouse.up();
  await expect(leftHandle).toHaveAttribute('aria-valuenow', '250');
  expect(await widthOf(leftPanel)).toBe(250);
});
