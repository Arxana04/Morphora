import { expect, test, type Page } from '@playwright/test';

/** Waits for a page transition to finish: Chrome ignores clicks while one is running. */
async function settled(page: Page) {
  await page.waitForFunction(
    () => !document.getAnimations().some((a) => String((a.effect as KeyframeEffect | null)?.pseudoElement ?? '').startsWith('::view-transition')),
  );
}

const CREATOR_URL = 'http://localhost:4173';

test.describe('Landing page', () => {
  test('renders the layered hero and every product section without errors', async ({ page }) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text());
    });

    await page.goto(CREATOR_URL, { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle(/Morphora/);
    await expect(page.getByTestId('landing-page')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Shape anime');
    // Layered hero: sky canvas, wordmark, near-tower canvas.
    await expect(page.locator('section#overview canvas')).toHaveCount(2);
    await expect(page.locator('.hero-wordmark').getByTestId('morphora-wordmark-art')).toBeVisible();

    for (const id of ['overview', 'statement', 'how-it-works', 'image-to-3d', 'ai', 'developers']) {
      await expect(page.locator(`section#${id}`)).toHaveCount(1);
    }
    await expect(page.getByAltText(/Morphora studio/i)).toBeVisible();
    expect(problems).toEqual([]);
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

  test('section deep links scroll to their section', async ({ page }) => {
    await page.goto(`${CREATOR_URL}/#/ai`, { waitUntil: 'networkidle' });
    await expect(page.locator('section#ai')).toBeInViewport({ timeout: 10_000 });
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
    expect(await page.locator('.hero-wordmark').evaluate((el) => getComputedStyle(el).transform)).toBe('none');
    await context.close();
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
