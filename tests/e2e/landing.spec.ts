import { expect, test, type Page } from '@playwright/test';

/** Waits for a page transition to finish: Chrome ignores clicks while one is running. */
async function settled(page: Page) {
  await page.waitForFunction(
    () => !document.getAnimations().some((a) => String((a.effect as KeyframeEffect | null)?.pseudoElement ?? '').startsWith('::view-transition')),
  );
}

const CREATOR_URL = 'http://localhost:4173';

test.describe('Landing page', () => {
  test('renders the hero reel and every product section without errors', async ({ page }) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text());
    });

    await page.goto(CREATOR_URL, { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle(/Morphora/);
    await expect(page.getByTestId('landing-page')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Shape anime');
    // Hero reel: one WebGL canvas over a poster, no visible chrome. Tapping the picture changes it;
    // keyboard users get a pause control that appears on focus.
    await expect(page.getByTestId('hero-reel')).toHaveCount(1);
    await expect.poll(() => page.getByTestId('hero-reel').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    const pause = page.getByRole('button', { name: 'Pause the background animation' });
    await pause.focus();
    await expect(pause).toBeVisible();
    await pause.press('Enter');
    await expect(page.getByRole('button', { name: 'Play the background animation' })).toBeAttached();
    const label = page.locator('section#overview [aria-live="polite"]');
    const before = await label.textContent();
    await page.locator('section#overview').click({ position: { x: 900, y: 160 } });
    await expect(label).not.toHaveText(before ?? '');
    const hero = page.locator('section#overview');
    await hero.dblclick({ position: { x: 300, y: 145 } });
    await expect(label).toHaveText('Itachi');

    for (const id of ['overview', 'platform', 'statement', 'how-it-works', 'image-to-3d', 'ai', 'developers']) {
      await expect(page.locator(`section#${id}`)).toHaveCount(1);
    }
    await expect(page.getByAltText(/Morphora studio/i)).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('a first visit on a slow connection never shows an empty hero', async ({ page }) => {
    const asked: string[] = [];
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/site/hero/*.webp', async (route) => {
      asked.push(route.request().url().split('/').pop()!);
      await held;
      await route.continue();
    });
    await page.goto(CREATOR_URL, { waitUntil: 'domcontentloaded' });
    // The page itself asks for the first picture, and a small inlined copy stands in for it.
    await expect(page.locator('link[rel="preload"][as="image"]')).toHaveAttribute('href', /naruto\.webp$/);
    const look = page.getByTestId('hero-first-look');
    await expect(look).toBeVisible();
    expect(await look.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('data:image/webp');
    await page.waitForTimeout(1500);
    expect(new Set(asked)).toEqual(new Set(['naruto.webp']));
    release();
    await expect.poll(() => page.getByTestId('hero-reel').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    await expect.poll(() => asked).toContain('itachi.webp');
  });

  test('the Studio tab and hero CTA open the studio, and the studio links home', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
    await page.goto(CREATOR_URL, { waitUntil: 'networkidle' });
    await page.getByTestId('nav-studio-tab').click();
    await expect(page).toHaveURL(/#\/studio$/);
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await settled(page);

    await page.getByTestId('home-back-to-site').click();
    await expect(page.getByTestId('landing-page')).toBeVisible();
    await settled(page);

    await page.getByTestId('hero-open-studio').click();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await page.getByTestId('home-create-character').click();
    await expect(page.getByTestId('start-screen')).toBeVisible();
    await settled(page);

    await page.goBack();
    await expect(page.getByTestId('landing-page')).toBeVisible();
  });

  test('the Image to 3D demo shows real captures and the hero has no scroll cue', async ({ page }) => {
    await page.goto(`${CREATOR_URL}/#/image-to-3d`);
    await expect(page.getByText('Scroll to explore')).toHaveCount(0);
    for (const file of ['demo-reference.jpg', 'demo-result.jpg']) {
      const img = page.locator(`#image-to-3d img[src$="${file}"]`);
      await img.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(400);
    }
  });

  test('studio preview switches between real editor and prop captures', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(CREATOR_URL);
    const shot = page.locator('.product-shot img');
    for (const [name, file] of [['Image → 3D', 'studio-prop.jpg'], ['Character editor', 'studio.jpg']] as const) {
      await page.getByRole('group', { name: 'Studio preview' }).getByRole('button', { name }).click();
      await expect(shot).toHaveAttribute('src', '/site/' + file);
      await shot.evaluate((img: HTMLImageElement) => img.decode());
    }
  });

  test('section deep links scroll to their section', async ({ page }) => {
    await page.goto(`${CREATOR_URL}/#/ai`, { waitUntil: 'networkidle' });
    await expect(page.locator('section#ai')).toBeInViewport({ timeout: 10_000 });
    await page.goto(`${CREATOR_URL}/#/community`);
    await expect(page.locator('#community-title')).toBeInViewport();
  });

  test('works on a phone-sized screen without horizontal scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(CREATOR_URL, { waitUntil: 'networkidle' });
    await expect(page.getByTestId('hero-open-studio')).toBeVisible();
    const overflow = await page.evaluate(() => {
      const site = document.querySelector('.site') as HTMLElement;
      return site.scrollWidth - site.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test('scroll drives the hero, the statement and the nav', async ({ page }) => {
    await page.goto(CREATOR_URL, { waitUntil: 'networkidle' });
    const site = page.locator('.site');
    const progress = (selector: string) =>
      page.locator(selector).first().evaluate((el) => Number(getComputedStyle(el).getPropertyValue('--p') || 0));

    expect(await progress('section#overview')).toBeLessThan(0.05);
    await site.evaluate((el) => el.scrollTo({ top: el.clientHeight * 0.8, behavior: 'instant' }));
    await expect.poll(() => progress('section#overview')).toBeGreaterThan(0.4);
    await expect(page.locator('.site')).toHaveAttribute('data-nav-hidden', 'true');

    await page.locator('section#statement').evaluate((node) => {
      const el = node as HTMLElement;
      const root = el.closest('.site') as HTMLElement;
      root.scrollTo({ top: el.offsetTop + el.offsetHeight - root.clientHeight, behavior: 'instant' });
    });
    await expect.poll(() => progress('section#statement')).toBeGreaterThan(0.95);
    const lastWord = page.locator('.statement-word').last();
    await expect.poll(() => lastWord.evaluate((el) => Number(getComputedStyle(el).opacity))).toBeGreaterThan(0.95);

    await site.evaluate((el) => el.scrollBy({ top: -200, behavior: 'instant' }));
    await expect(page.locator('.site')).toHaveAttribute('data-nav-hidden', 'false');
  });

  test('reduced motion shows everything without scroll effects', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(CREATOR_URL, { waitUntil: 'networkidle' });
    const firstWord = page.locator('.statement-word').first();
    expect(await firstWord.evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(1);
    expect(await page.locator('.hero-reel').evaluate((el) => getComputedStyle(el).transform)).toBe('none');
    // No animated reel with reduced motion: just the still poster.
    await expect(page.getByTestId('hero-reel')).toHaveCSS('opacity', '0');
    await expect(page.getByRole('button', { name: 'Pause the background animation' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Next artwork' }).press('Enter');
    await expect(page.locator('.hero-reel-poster')).toHaveAttribute('src', /sakura.webp$/);
    await expect(page.getByTestId('hero-reel')).toHaveCSS('opacity', '0');
    await context.close();
  });

  test('the gallery opens each portrait and supports keyboard navigation on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(CREATOR_URL, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Section menu' }).click();
    await page.getByRole('link', { name: 'Community', exact: true }).click();
    const gallery = page.locator('#community');
    await expect(gallery.getByRole('heading')).toBeInViewport();
    const tiles = gallery.locator('button[aria-haspopup="dialog"]');
    await expect(tiles).toHaveCount(8);
    const viewer = gallery.getByRole('dialog');
    for (const tile of await tiles.all()) {
      await tile.click();
      await expect(viewer).toBeVisible();
      await expect(viewer.locator('img')).toHaveAttribute('src', (await tile.locator('img').getAttribute('src'))!);
      await viewer.locator('img').evaluate((img: HTMLImageElement) => img.decode());
      await page.keyboard.press('Escape');
      await expect(tile).toBeFocused();
    }
    await tiles.first().click();
    await page.keyboard.press('ArrowLeft');
    await expect(viewer).toContainText('8 / 8');
    await viewer.getByRole('button', { name: 'Next artwork' }).click();
    await expect(viewer).toContainText('1 / 8');
    await viewer.getByRole('button', { name: 'Close artwork' }).click();
    await expect(viewer).toBeHidden();
    await expect(gallery.getByRole('link', { name: 'Create a character' })).toHaveAttribute('href', '#/studio');
  });

  test('the footer links to the studio, docs and community', async ({ page }) => {
    await page.goto(CREATOR_URL, { waitUntil: 'networkidle' });
    const footer = page.locator('footer');
    await expect(footer.getByRole('link', { name: 'Studio', exact: true })).toHaveAttribute('href', '#/studio');
    for (const name of ['Architecture', 'Character schema', 'MCP server', 'Contributing', 'Code of conduct', 'Report an issue']) {
      await expect(footer.getByRole('link', { name })).toHaveAttribute('href', /^https:\/\/github\.com\/Arxana04\/Morphora\//);
    }
    // The giant wordmark ends inside the page, fully opaque once in view.
    await page.evaluate(() => {
      const site = document.querySelector<HTMLElement>('.site')!;
      site.style.scrollBehavior = 'auto';
      site.scrollTop = site.scrollHeight;
    });
    const wordmark = page.locator('.footer-wordmark');
    await expect(wordmark).toBeInViewport({ ratio: 1 });
    const fits = await wordmark.locator('.footer-wordmark-img').evaluate((el) => {
      const word = el.getBoundingClientRect();
      return word.left >= 0 && word.right <= document.documentElement.clientWidth && word.bottom <= window.innerHeight + 1;
    });
    expect(fits).toBe(true);
    await footer.getByRole('button', { name: /Back to top/ }).click();
    // Smooth-scrolling the whole page is slow under software WebGL; allow for it.
    await expect.poll(() => page.locator('.site').evaluate((el) => el.scrollTop), { timeout: 15_000 }).toBeLessThan(5);
  });
});
