// Renders README brand images from Mahi's brand art (apps/creator/src/assets) and the site's fonts.
//   node scripts/render-brand.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fonts = path.join(root, 'apps/creator/node_modules/@fontsource-variable');
// Inline the fonts: a setContent page cannot load file:// URLs.
const font = (rel) => `data:font/woff2;base64,${fs.readFileSync(path.join(fonts, rel)).toString('base64')}`;
const inter = font('inter/files/inter-latin-wght-normal.woff2');
const asset = (name, type) =>
  `data:${type};base64,${fs.readFileSync(path.join(root, 'apps/creator/src/assets', name)).toString('base64')}`;
const emblem = asset('morphora-icon.png', 'image/png');
const wordmark = asset('morphora-wordmark.png', 'image/png');
const dunes = asset('morphora-hero-bg.jpg', 'image/jpeg');

const html = `<!doctype html><html><head><style>
@font-face { font-family: Inter; src: url(${inter}); font-weight: 100 900; }
html, body { margin: 0; background: transparent; }
#banner { width: 1280px; height: 400px; position: relative; overflow: hidden; border-radius: 28px;
  background:
    radial-gradient(55% 90% at 78% 70%, rgba(181,162,244,.35) 0%, rgba(224,64,251,0) 60%),
    radial-gradient(45% 80% at 18% 20%, rgba(92,60,255,.55) 0%, rgba(92,60,255,0) 65%),
    url(${dunes}) center / cover, #07060b;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; }
#banner .row { display: flex; align-items: center; gap: 26px; }
#banner .emblem { width: 120px; height: 120px; filter: drop-shadow(0 14px 36px rgba(146,117,232,.6)); }
#banner .wordmark { height: 76px; }
#banner p { margin: 0; font: 500 26px/1.3 Inter; color: rgba(245,240,255,.82); letter-spacing: -0.01em; }
#mark { width: 512px; height: 512px; }
#mark img { width: 512px; height: 512px; }
</style></head><body>
<div id="banner"><div class="row"><img class="emblem" src="${emblem}"><img class="wordmark" src="${wordmark}" alt="MORPHORA"></div><p>Shape anime characters in real-time 3D — by hand or with your AI.</p></div>
<div id="mark"><img src="${emblem}"></div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2 });
await page.setContent(html);
await page.evaluate(async () => {
  await document.fonts.ready;
  if (!document.fonts.check('500 20px Inter')) throw new Error('Inter did not load');
  await Promise.all([...document.images].map((img) => img.decode()));
});
await page.locator('#banner').screenshot({ path: path.join(root, 'docs/brand/banner.png'), omitBackground: true });
await page.locator('#mark').screenshot({ path: path.join(root, 'docs/brand/logo.png'), omitBackground: true });
await browser.close();
console.log('wrote docs/brand/banner.png and docs/brand/logo.png');
