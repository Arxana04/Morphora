// Captures the landing page's V2 section images from the running dev server:
//   pnpm dev:creator   (then)   node scripts/capture-v2-assets.mjs [http://localhost:5173]
// Writes apps/creator/public/site/v2-hair.jpg and v2-anatomy.jpg. The Anatomy View is
// development-only, so this needs the dev server, not a production preview.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createBridgeClient } from '../packages/morphora-mcp/lib/bridge-client.mjs';
import { readServers } from '../packages/morphora-mcp/lib/bridge.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = process.argv[2] ?? 'http://localhost:5173';
const out = path.join(root, 'apps/creator/public/site');
const server = readServers(path.join(root, '.morphora/agent.json')).find((s) => s.url === url);
if (!server) throw new Error(`No studio bridge for ${url}. Is pnpm dev:creator running?`);
const agent = createBridgeClient({ env: { MORPHORA_URL: server.url, MORPHORA_TOKEN: server.token } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
// Skip the once-per-session brand intro, then leave the studio home menu.
await page.addInitScript(() => {
  sessionStorage.setItem('morphora.intro.seen', '1');
  localStorage.setItem('morphora.studio.theme', 'light');
});
await page.goto(`${url}/#/studio`, { waitUntil: 'networkidle' });
await page.getByTestId('home-create-character').click();
await page.getByTestId('choose-archetype-female').click();
await page.waitForSelector('[data-testid="bottom-export-glb-btn"]:enabled');
await sleep(2500);

/** Agent screenshots are PNG data URLs; re-encode as JPEG for the site. */
async function save(dataUrl, name) {
  const jpeg = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    canvas.getContext('2d').drawImage(img, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.88);
  }, dataUrl);
  fs.writeFileSync(path.join(out, name), Buffer.from(jpeg.split(',')[1], 'base64'));
  console.log('wrote', name);
}

// Twin tails from three-quarter view.
await agent.command('update_character', { name: 'Nyx Vale', gender: 'female', preset: 'female_athletic', skinTone: '#F0CDBB' });
await page.getByRole('button', { name: 'Idle', exact: true }).click();
await page.getByRole('button', { name: 'Pause', exact: true }).waitFor();
await sleep(1500);
await save((await agent.command('screenshot', { view: 'threeQuarterLeft' })).dataUrl, 'v2-hair.jpg');

// Developer Anatomy View (Shift+A), captured as the whole viewport panel.
await page.mouse.click(720, 450);
await page.keyboard.press('Shift+A');
await sleep(2500);
const viewport = page.locator('main').first();
await viewport.screenshot({ path: path.join(out, 'v2-anatomy.jpg'), type: 'jpeg', quality: 86 });
console.log('wrote v2-anatomy.jpg');
await browser.close();
