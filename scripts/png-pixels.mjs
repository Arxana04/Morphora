// Dumps a PNG's RGBA pixels as JSON (used by scripts/trace-wordmark.py).
//   node scripts/png-pixels.mjs <in.png> <out.json>
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const src = process.argv[2];
const b = await chromium.launch(); const p = await b.newPage();
const data = 'data:image/png;base64,' + fs.readFileSync(src).toString('base64');
const out = await p.evaluate(async (data) => {
  const img = new Image(); img.src = data; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  return { w: img.width, h: img.height, px: Array.from(g.getImageData(0, 0, img.width, img.height).data) };
}, data);
fs.writeFileSync(process.argv[3], JSON.stringify(out));
await b.close();
