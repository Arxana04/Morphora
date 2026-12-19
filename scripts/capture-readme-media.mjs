// Captures the README's screenshots and GIFs from the running dev server:
//   pnpm dev:creator   (then, in another terminal)
//   node scripts/capture-readme-media.mjs [http://localhost:5173]
// Writes docs/media/landing-hero.jpg, community-gallery.jpg, {studio,image-to-3d}.png and {demo,ai-assistant,site-tour-gallery}.gif.
// Needs ffmpeg on PATH for the GIFs. The studio is driven through the MCP bridge,
// so close other studio tabs first: commands go to the most recently focused one.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createBridgeClient } from '../packages/morphora-mcp/lib/bridge-client.mjs';
import { readServers } from '../packages/morphora-mcp/lib/bridge.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = process.argv[2] ?? 'http://localhost:5173';
// Optional third argument: capture only this item (stills, demo, ai-assistant or site-tour-gallery).
const only = process.argv[3];
const wanted = (name) => !only || only === name;
const out = path.join(root, 'docs/media');
fs.mkdirSync(out, { recursive: true });
const server = readServers(path.join(root, '.morphora/agent.json')).find((s) => s.url === url);
if (!server) throw new Error(`No studio bridge for ${url}. Is pnpm dev:creator running?`);
const agent = createBridgeClient({ env: { MORPHORA_URL: server.url, MORPHORA_TOKEN: server.token } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VIEW = { width: 1280, height: 800 };

const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl'] });

// The prop the AI attaches in the assistant GIF (apps/creator/tools/prop-lab.html).
const lab = await browser.newPage();
await lab.goto(`${url}/tools/prop-lab.html`);
await lab.waitForFunction(() => window.__ready === true);
const shardGlb = Buffer.from(await lab.evaluate(() => window.__exportGlb()), 'base64');
await lab.close();

/** Records `script` in a fresh page and converts the video to an optimised GIF. */
async function gif(name, script, { width = 800, fps = 12, trimStart = 0, colors = 128 } = {}) {
  if (!wanted(name)) return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'morphora-video-'));
  const context = await browser.newContext({ viewport: VIEW, recordVideo: { dir, size: VIEW } });
  const page = await context.newPage();
  await script(page);
  await context.close();
  const video = fs.readdirSync(dir).find((f) => f.endsWith('.webm'));
  const target = path.join(out, `${name}.gif`);
  const filters = `fps=${fps},scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${colors}:stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(trimStart), '-i', path.join(dir, video), '-vf', filters, '-loop', '0', target]);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`${name}.gif`, Math.round(fs.statSync(target).size / 1024), 'KB');
}

/** Shows the repository as ~/Morphora so captures never include a local home folder. */
async function hideLocalPaths(page) {
  await page.addInitScript((repoRoot) => {
    const scrub = (node) => {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      for (let t = walker.nextNode(); t; t = walker.nextNode()) {
        if (t.nodeValue.includes(repoRoot)) t.nodeValue = t.nodeValue.split(repoRoot).join('~/Morphora');
      }
    };
    new MutationObserver(() => scrub(document.body)).observe(document, { childList: true, subtree: true, characterData: true });
  }, root);
}

async function openStudio(page, gender = 'female') {
  await hideLocalPaths(page);
  // Skip the once-per-session brand intro, then leave the studio home menu.
  await page.addInitScript(() => { sessionStorage.setItem('morphora.intro.seen', '1'); localStorage.setItem('morphora.studio.theme', 'light'); });
  await page.goto(`${url}/#/studio`, { waitUntil: 'networkidle' });
  await page.getByTestId('home-create-character').click();
  await page.getByTestId(`choose-archetype-${gender}`).click();
  await page.waitForSelector('[data-testid="bottom-export-glb-btn"]:enabled');
  await page.getByRole('button', { name: 'Idle', exact: true }).click();
  await sleep(1500);
}

const NYX = {
  name: 'Nyx Vale',
  preset: 'female_athletic',
  height: 1.68,
  skinTone: '#F0CDBB',
  upperClothing: 'anya_hoodie_v2',
  lowerClothing: 'anya_shorts_v2',
};

// ── Stills ────────────────────────────────────────────────────────────────
if (wanted('stills')) {
  const page = await browser.newPage({ viewport: VIEW, deviceScaleFactor: 1.5 });
  await page.goto(`${url}/#/`, { waitUntil: 'networkidle' });
  await sleep(2500);
  await page.screenshot({ path: path.join(out, 'landing-hero.jpg'), type: 'jpeg', quality: 86 });

  await page.locator('#community').evaluate(el => el.scrollIntoView({ behavior: 'instant', block: 'center' }));
  await sleep(800);
  await page.evaluate(() => Promise.all([...document.querySelectorAll('#community img')].map((img) => { img.loading = 'eager'; return img.decode(); })));
  await sleep(500);
  await page.screenshot({ path: path.join(out, 'community-gallery.jpg'), type: 'jpeg', quality: 86 });

  await page.goto(`${url}/#/image-to-3d`);
  await sleep(1500);
  await page.locator('#image-to-3d img[src$="demo-result.jpg"]').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await sleep(1500);
  await page.screenshot({ path: path.join(out, 'image-to-3d.png') });

  await page.close();
  const editor = await browser.newPage({ viewport: VIEW, deviceScaleFactor: 1.5 });
  await openStudio(editor);
  await agent.command('update_character', NYX);
  await sleep(1500);
  await editor.screenshot({ path: path.join(out, 'studio.png') });
  await editor.close();
  console.log('stills done');
}

// ── Studio demo: presets, proportions, outfit ─────────────────────────────
await gif(
  'demo',
  async (page) => {
    await openStudio(page);
    const steps = [
      { preset: 'female_petite' },
      { preset: 'female_strong' },
      { morphs: { muscularity: 0.2 }, height: 1.62 },
      { upperClothing: 'anya_hoodie_v2' },
      { skinTone: '#E9BFA6' },
      { preset: 'female_athletic', height: 1.7 },
    ];
    for (const step of steps) {
      await agent.command('update_character', step);
      await sleep(1300);
    }
    await page.getByTestId('cam-preset-right').click().catch(() => {});
    await sleep(1200);
    await page.getByTestId('cam-preset-front').click().catch(() => {});
    await sleep(1200);
  },
  { trimStart: 3 },
);

// ── AI assistant: an MCP client edits and checks the character ───────────
await gif(
  'ai-assistant',
  async (page) => {
    await openStudio(page);
    await page.getByTestId('category-assistant').click().catch(() => {});
    await sleep(800);
    await agent.command('update_character', { name: 'Nyx Vale' });
    await sleep(1000);
    await agent.command('update_character', { preset: 'female_athletic', height: 1.68 });
    await sleep(1300);
    await agent.command('update_character', { upperClothing: 'anya_hoodie_v2', skinTone: '#F0CDBB' });
    await sleep(1300);
    await agent.command('screenshot', { view: 'fullBody' });
    await sleep(1200);
    const blobId = await agent.upload(shardGlb, 'model/gltf-binary', 'data-shard.glb');
    await agent.command('import_model', { blobId, name: 'Data shard', placement: 'hand_r', size: 0.34 });
    await sleep(2200);
  },
  { trimStart: 3 },
);

// ── Site tour: scroll from the hero reel down to the community gallery ───
await gif(
  'site-tour-gallery',
  async (page) => {
    await page.goto(`${url}/#/`, { waitUntil: 'networkidle' });
    await sleep(1800);
    const total = await page.evaluate(() => document.querySelector('.site').scrollHeight - innerHeight);
    for (let y = 0; y < total * 0.86; y += 26) {
      await page.evaluate((top) => {
        const site = document.querySelector('.site');
        site.style.scrollBehavior = 'auto';
        site.scrollTop = top;
      }, y);
      await sleep(16);
    }
    await sleep(1700);
    // Scrolling up a little brings the auto-hiding nav back.
    await page.evaluate(() => { document.querySelector('.site').scrollTop -= 140; });
    await sleep(900);
  },
  { width: 600, fps: 8, colors: 96, trimStart: 1.2 },
);

await browser.close();
