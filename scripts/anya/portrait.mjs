import { chromium } from '@playwright/test';
import fs from 'node:fs';

const outFile = process.argv[2];
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const dataUrl = await page.evaluate(() => {
    const el = document.createElement('canvas');
    el.width = 1024;
    el.height = 1024;
    const c = el.getContext('2d');
    c.scale(4, 4);
    c.translate(128, -156);
    const ink = '#241c30';
    const skin = '#ffd1b6';
    c.fillStyle = skin;
    c.fillRect(-128, 156, 256, 256);

    function path2d(d, col = ink, w = 0) {
      const p = new Path2D(d);
      if (w) {
        c.strokeStyle = col;
        c.lineWidth = w;
        c.lineCap = 'round';
        c.stroke(p);
      } else {
        c.fillStyle = col;
        c.fill(p);
      }
      return p;
    }
    function dot(x, y, r, col, ry = r) {
      c.beginPath();
      c.ellipse(x, y, r, ry, 0, 0, Math.PI * 2);
      c.fillStyle = col;
      c.fill();
    }

    for (const side of [1, -1]) {
      c.save();
      c.scale(side, 1);
      path2d('M16 216 Q49 194 79 214 Q50 201 16 220Z', '#572c37');
      const blush = c.createRadialGradient(66, 274, 1, 66, 274, 27);
      blush.addColorStop(0, '#f9868180');
      blush.addColorStop(1, '#ff909000');
      dot(66, 274, 27, blush, 12);
      c.save();
      c.clip(path2d('M17 250 Q39 211 78 231 Q74 270 43 267 Q23 265 17 250', '#fffafa'));
      dot(49, 244, 19, ink, 23.7);
      dot(49, 244, 17, '#15505c', 22);
      dot(49, 253, 15, '#26b9aa', 12.4);
      dot(49, 257, 11.7, '#75e6ce', 7.2);
      dot(49, 242, 10.3, '#182036', 16);
      path2d('M10 216 L86 213 L82 244 Q44 229 12 253Z', '#20193348');
      dot(41, 236, 4.5, '#fff');
      dot(56, 254, 2.35, '#efffff');
      dot(47, 230, 1.4, '#fff');
      c.restore();
      path2d('M16 251 Q32 214 71 226 L84 221 L79 229 L87 227 L77 235 L72 244 L73 233 Q39 218 16 251');
      path2d('M25 261 Q30 266 39 266 M60 266 Q68 263 73 255', '#713842', 1.2);
      path2d('M29 228 Q47 215 68 221', '#bd6d5c', 1.1);
      path2d('M59 277 L62 273 M65 277 L68 273 M71 277 L74 273', '#cf7468', 1);
      c.restore();
    }
    path2d('M0 284 L-3.5 294 L1 297.5 L4.5 294.5 L0 295.5Z', '#d98974');
    path2d('M-1.5 289 L-3.5 294.5 L-0.5 296.5', '#723f39', 1.35);
    path2d('M-17 323 Q0 330 17 323 Q0 337 -17 323', '#36212c');
    path2d('M-17 323 Q0 333 17 323', '#241c30', 1.15);
    path2d('M-6 339 Q0 341 6 339', '#cf8474', 1.0);
    return el.toDataURL('image/png');
  });
  fs.writeFileSync(outFile, Buffer.from(dataUrl.split(',')[1], 'base64'));
} finally {
  await browser.close();
}
