// Captures the landing page's Image → 3D demo with the real pipeline:
// concept image of an original prop → self-contained GLB → attached to a
// character's right hand through the MCP bridge → viewport capture.
// Needs `pnpm dev:creator`; the prop itself is built in apps/creator/tools/prop-lab.html.
//   node scripts/capture-image-to-3d.mjs [http://localhost:5173] [view]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createBridgeClient } from '../packages/morphora-mcp/lib/bridge-client.mjs';
import { readServers } from '../packages/morphora-mcp/lib/bridge.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = process.argv[2] ?? 'http://localhost:5173';
const view = process.argv[3] ?? 'threeQuarterLeft';
const out = path.join(root, 'apps/creator/public/site');
const server = readServers(path.join(root, '.morphora/agent.json')).find((s) => s.url === url);
if (!server) throw new Error(`No studio bridge for ${url}. Is pnpm dev:creator running?`);
const agent = createBridgeClient({ env: { MORPHORA_URL: server.url, MORPHORA_TOKEN: server.token } });

const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl'] });

// 1. Concept image and GLB of the prop.
const lab = await browser.newPage({ viewport: { width: 900, height: 1200 } });
await lab.goto(`${url}/tools/prop-lab.html`);
await lab.waitForFunction(() => window.__ready === true);
const concept = await lab.evaluate(() => window.__renderConcept(900, 1200));
fs.writeFileSync(path.join(out, 'demo-reference.jpg'), Buffer.from(concept.split(',')[1], 'base64'));
const glb = Buffer.from(await lab.evaluate(() => window.__exportGlb()), 'base64');
fs.mkdirSync(path.join(root, 'test-results'), { recursive: true });
fs.writeFileSync(path.join(root, 'test-results/data-shard.glb'), glb);
await lab.close();
console.log('concept + GLB', glb.length, 'bytes');

// 2. The character holds it.
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
// Skip the once-per-session brand intro, then leave the studio home menu.
await page.addInitScript(() => {
  sessionStorage.setItem('morphora.intro.seen', '1');
  localStorage.setItem('morphora.studio.theme', 'light');
});
await page.goto(`${url}/#/studio`, { waitUntil: 'networkidle' });
await page.getByTestId('home-create-character').click();
await page.getByTestId('choose-archetype-female').click();
await page.waitForSelector('[data-testid="bottom-export-glb-btn"]:enabled');
await page.waitForTimeout(1200);
await agent.command('update_character', {
  name: 'Nyx Vale', gender: 'female',
  preset: 'female_athletic',
  height: 1.68,
  skinTone: '#F0CDBB',
  upperClothing: 'anya_hoodie_v2',
  lowerClothing: 'anya_shorts_v2',
});
await page.getByTestId('category-imageTo3d').click();
await page.getByTestId('reference-dropzone').locator('input[type=file]').setInputFiles({
  name: 'concept.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync(path.join(out, 'demo-reference.jpg')),
});
await page.getByTestId('reference-card').waitFor();
const reference = await agent.command('get_reference_image');
if (reference.dataUrl !== concept) throw new Error('Reference did not reach the bridge intact');
const blobId = await agent.upload(glb, 'model/gltf-binary', 'data-shard.glb');
const imported = await agent.command('import_model', { blobId, name: 'Data shard', placement: 'hand_r', size: 0.34 });
console.log('imported', JSON.stringify(imported.imported));
await page.getByRole('button', { name: 'Idle', exact: true }).click();
await page.getByRole('button', { name: 'Pause', exact: true }).waitFor();
await page.waitForTimeout(800);
const shot = await agent.command('screenshot', { view });
const jpeg = await page.evaluate(async (src) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  canvas.getContext('2d').drawImage(img, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.88);
}, shot.dataUrl);
fs.writeFileSync(path.join(out, 'demo-result.jpg'), Buffer.from(jpeg.split(',')[1], 'base64'));
await page.getByTestId('prop-list').waitFor({ state: 'attached' });
await page.mouse.move(0, 0);
await page.screenshot({ path: path.join(out, 'studio-prop.jpg'), type: 'jpeg', quality: 94 });
console.log('wrote demo-reference.jpg, demo-result.jpg and studio-prop.jpg');
await browser.close();
