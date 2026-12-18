// Renders README brand images from the SVG mark and the site's fonts.
//   node scripts/render-brand.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fonts = path.join(root, 'apps/creator/node_modules/@fontsource-variable');
// Inline the fonts: a setContent page cannot load file:// URLs.
const font = (rel) => `data:font/woff2;base64,${fs.readFileSync(path.join(fonts, rel)).toString('base64')}`;
const unbounded = font('unbounded/files/unbounded-latin-wght-normal.woff2');
const inter = font('inter/files/inter-latin-wght-normal.woff2');
const mark = fs.readFileSync(path.join(root, 'docs/brand/morphora-logo.svg'), 'utf8');

const html = `<!doctype html><html><head><style>
@font-face { font-family: Unbounded; src: url(${unbounded}); font-weight: 200 900; }
@font-face { font-family: Inter; src: url(${inter}); font-weight: 100 900; }
html, body { margin: 0; background: transparent; }
#banner { width: 1280px; height: 400px; position: relative; overflow: hidden; border-radius: 28px;
  background:
    radial-gradient(55% 90% at 78% 70%, rgba(224,64,251,.75) 0%, rgba(224,64,251,0) 60%),
    radial-gradient(45% 80% at 18% 20%, rgba(92,60,255,.7) 0%, rgba(92,60,255,0) 65%),
    #07060b;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; }
#banner .row { display: flex; align-items: center; gap: 26px; }
#banner svg { width: 112px; height: 112px; filter: drop-shadow(0 18px 40px rgba(124,92,255,.55)); }
#banner h1 { margin: 0; font: 700 104px/1 Unbounded; letter-spacing: -0.045em;
  background: linear-gradient(180deg,#fff 0%,#efe6ff 55%,#d4bcff 100%); -webkit-background-clip: text; color: transparent; }
#banner p { margin: 0; font: 500 26px/1.3 Inter; color: rgba(245,240,255,.82); letter-spacing: -0.01em; }
#mark { width: 512px; height: 512px; }
#mark svg { width: 512px; height: 512px; }
</style></head><body>
<div id="banner"><div class="row">${mark}<h1>morphora</h1></div><p>Shape anime characters in real-time 3D — by hand or with your AI.</p></div>
<div id="mark">${mark}</div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2 });
await page.setContent(html);
await page.evaluate(async () => {
  await document.fonts.ready;
  if (!document.fonts.check('700 40px Unbounded')) throw new Error('Unbounded did not load');
});
await page.locator('#banner').screenshot({ path: path.join(root, 'docs/brand/banner.png'), omitBackground: true });
await page.locator('#mark').screenshot({ path: path.join(root, 'docs/brand/logo.png'), omitBackground: true });
await browser.close();
console.log('wrote docs/brand/banner.png and docs/brand/logo.png');
