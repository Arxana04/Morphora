import { expect, test, type Page } from '@playwright/test';

const creator = 'http://localhost:' + (process.env.CREATOR_TEST_PORT ?? 4173);

/** A plain test figure, drawn in the page. */
async function picture(page: Page, face: 'front' | 'left' | 'none', extra = false) {
  const url = await page.evaluate(({ face, extra }) => {
    const c = Object.assign(document.createElement('canvas'), { width: 800, height: 1000 }), g = c.getContext('2d')!;
    const box = (x: number, y: number, w: number, h: number, color: string) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
    box(0, 0, 800, 1000, '#d9d9d9'); box(344, 100, 112, 120, '#5a2d28');
    if (face !== 'none') box(face === 'left' ? 344 : 368, 128, face === 'left' ? 44 : 64, 92, '#f0c8af');
    box(300, 220, 200, 280, '#283c6e'); box(320, 500, 160, 100, '#4b4b4e'); box(320, 600, 68, 270, '#4b4b4e'); box(412, 600, 68, 270, '#4b4b4e'); box(316, 870, 72, 30, '#fafafa'); box(412, 870, 72, 30, '#fafafa');
    if (extra) box(40, 300, 100, 500, '#283c6e');
    return c.toDataURL('image/png');
  }, { face, extra });
  return { name: `${face}.png`, mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1]!, 'base64') };
}
const row = (page: Page, id: string) => page.getByTestId('sheet-' + id);
async function enter(page: Page) {
  await page.getByTestId('home-create-character').click(); await page.getByTestId('choose-archetype-female').click();
  await expect(page.getByTestId('render-stats-bar')).toContainText(/Draws [1-9]/, { timeout: 30_000 });
}
async function openSheets(page: Page) {
  await page.getByTestId('category-imageTo3d').click();
  await page.getByTestId('sheets-open').click();
  await expect(page.getByTestId('sheets-panel')).toBeVisible();
}

test('plans, measures, approves and hands over character sheets', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept());
  await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await page.goto(creator + '/#/studio');
  await enter(page);
  await openSheets(page);
  await expect(row(page, 'master')).toHaveAttribute('data-state', 'waiting');
  await page.getByTestId('sheets-description').fill('An original adult woman in a navy top');
  await expect(row(page, 'master')).toHaveAttribute('data-state', 'missing');
  await expect(row(page, 'body.front')).toHaveCount(0);
  await page.getByTestId('sheets-age').selectOption('adult'); await expect(row(page, 'body.front')).toBeVisible();

  // Pictures nobody has to draw stay folded away.
  await expect(row(page, 'hand.left-back')).toBeHidden();
  await page.getByTestId('sheets-group-hands').locator('summary').click(); await expect(row(page, 'hand.left-back')).toBeVisible();

  // Two figures miss a check. One figure passes, and still waits for a person.
  await page.getByTestId('sheet-drop-master').locator('input').setInputFiles(await picture(page, 'front', true));
  await expect(row(page, 'master')).toHaveAttribute('data-state', 'failed'); await expect(row(page, 'master')).toContainText('Show one figure only');
  await page.getByTestId('sheet-drop-master').locator('input').setInputFiles(await picture(page, 'front'));
  await expect(row(page, 'master')).toHaveAttribute('data-state', 'ready');
  await expect(row(page, 'turnaround.back')).toHaveAttribute('data-state', 'waiting');
  await page.getByTestId('sheet-approve-master').click(); await expect(row(page, 'turnaround.back')).toHaveAttribute('data-state', 'missing');

  // A front handed in as the back is caught.
  await row(page, 'turnaround.back').getByRole('button').first().click();
  await page.getByTestId('sheet-drop-turnaround.back').locator('input').setInputFiles(await picture(page, 'front'));
  await expect(row(page, 'turnaround.back')).toHaveAttribute('data-state', 'failed');
  await page.getByTestId('sheet-drop-turnaround.back').locator('input').setInputFiles(await picture(page, 'none'));
  await expect(row(page, 'turnaround.back')).toHaveAttribute('data-state', 'ready'); await page.getByTestId('sheet-approve-turnaround.back').click();

  await page.getByTestId('sheets-use').click();
  await expect(page.getByTestId('sheets-sent')).toContainText('2 pictures'); await expect(page.getByTestId('reference-picture')).toHaveCount(2);

  // The set is still there after a reload, and Start over removes it.
  // Its part opens by itself, because there is something in it.
  await page.reload(); await enter(page);
  await page.getByTestId('category-imageTo3d').click();
  await expect(page.getByTestId('sheets-panel')).toBeVisible();
  await expect(row(page, 'master')).toHaveAttribute('data-state', 'approved'); await expect(row(page, 'turnaround.back')).toHaveAttribute('data-state', 'approved');
  await page.getByTestId('sheets-clear').click(); await expect(row(page, 'master')).toHaveAttribute('data-state', 'waiting');
  expect(errors).toEqual([]);
});
