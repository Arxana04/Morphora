// Captures the landing-page studio shot by driving the studio like an AI
// assistant would (through the MCP bridge). Run against `pnpm dev:creator`:
//   node scripts/capture-site-assets.mjs [http://localhost:5173]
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

/** Original test character: a cyberpunk netrunner designed for Morphora. */
export const NETRUNNER = {
  name: 'Nyx Vale',
  gender: 'female',
  preset: 'female_athletic',
  height: 1.68,
  skinTone: '#F0CDBB',
  upperClothing: 'anya_hoodie_v2',
  lowerClothing: 'anya_shorts_v2',
  morphs: { muscularity: 0.35, bodyMass: 0.15 },
};

const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl'] });

/** Writes a viewport capture (PNG data URL from the agent) as a JPEG. */
async function saveJpeg(page, dataUrl, file) {
  const jpeg = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    canvas.getContext('2d').drawImage(img, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.86);
  }, dataUrl);
  fs.writeFileSync(path.join(out, file), Buffer.from(jpeg.split(',')[1], 'base64'));
  console.log('wrote', file);
}

// Start-screen cards: the default base bodies, framed full length.
if (!process.argv.includes('--studio-only')) for (const gender of ['male', 'female']) {
  const card = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  // Skip the once-per-session brand intro, then leave the studio home menu.
  await card.addInitScript(() => sessionStorage.setItem('morphora.intro.seen', '1'));
  await card.goto(`${url}/#/studio`, { waitUntil: 'networkidle' });
  await card.getByTestId('home-create-character').click();
  await card.getByTestId(`choose-archetype-${gender}`).click();
  await card.getByTestId('render-stats-bar').waitFor();
  await card.waitForTimeout(1500);
  const render = await agent.command('screenshot', { view: 'fullBody' });
  await saveJpeg(card, render.dataUrl, `archetype-${gender}.jpg`);
  await card.close();
}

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
await page.waitForTimeout(1500);

const edit = await agent.command('update_character', NETRUNNER);
console.log(JSON.stringify({ applied: edit.applied, warnings: edit.warnings, loadError: edit.loadError }, null, 2));
fs.mkdirSync(path.join(root, 'test-results'), { recursive: true });
const shot = await agent.command('screenshot', { view: 'threeQuarterRight' });
// Only write what is really a PNG from the studio.
const png = Buffer.from(String(shot.dataUrl).replace(/^data:image\/png;base64,/, ''), 'base64');
if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Studio screenshot is not a PNG.');
fs.writeFileSync(path.join(root, 'test-results/netrunner-agent-view.png'), png);
await agent.command('screenshot', { view: 'fullBody' });

// Base body panel: shows the sliders and never the user's local paths.
 await page.getByTestId('category-body').click();
await page.getByRole('button', { name: 'Idle', exact: true }).click();
await page.getByRole('button', { name: 'Pause', exact: true }).waitFor();
await page.waitForTimeout(800);
await page.mouse.move(0, 0);
await page.screenshot({ path: path.join(out, 'studio.jpg'), type: 'jpeg', quality: 86 });
console.log('wrote', path.join(out, 'studio.jpg'), fs.statSync(path.join(out, 'studio.jpg')).size, 'bytes');
await browser.close();
