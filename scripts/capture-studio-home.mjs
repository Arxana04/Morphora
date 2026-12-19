// Captures the studio home menu (live terrain) for the README.
// Usage: node scripts/capture-studio-home.mjs [baseUrl]  (with `pnpm dev:creator` running)
import { chromium } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const url = process.argv[2] ?? 'http://localhost:5173';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5 });
await page.addInitScript(() => { sessionStorage.setItem('morphora.intro.seen', '1'); localStorage.setItem('morphora.studio.theme', 'light'); });
await page.goto(`${url}/#/studio`, { waitUntil: 'networkidle' });
await page.getByTestId('home-screen').waitFor();
await page.waitForTimeout(2500);
await page.getByTestId('home-anime-models').hover();
await page.waitForTimeout(900);
const out = path.join(root, 'docs/media/studio-home.jpg');
await page.screenshot({ path: out, type: 'jpeg', quality: 86 });
console.log('wrote', path.relative(root, out));
await browser.close();
