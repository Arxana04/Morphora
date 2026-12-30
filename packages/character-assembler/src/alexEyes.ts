import { eyeContours } from './eyeContours.js';
import * as THREE from 'three';

// Mirror the left half of Alex V2's 1024px portrait around the nose.
export function composedPortrait(source: THREE.Texture) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  const image = source.image as CanvasImageSource;
  ctx.drawImage(image, 0, 0);
  const skin = ctx.getImageData(320, 182, 1, 1).data;
  const ink = '#241d32';
  function fill(path: string, color: string) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  }
  const eye = eyeContours(false, true);
  const edge = (lower: boolean, offset = 0) =>
    eye.map(({ x, upper, lower: bottom }, i) =>
      [x, (lower ? bottom : upper) + offset * Math.sin((Math.PI * i) / 16) ** 0.5].join(' '),
    );
  const upper = edge(false).join(' L');
  const aperture = new Path2D('M' + upper + ' L' + edge(true).reverse().join(' L') + ' Z');
  for (const mirror of [false, true]) {
    ctx.save();
    if (mirror) {
      ctx.translate(1024, 0);
      ctx.scale(-1, 1);
    }
    ctx.fillStyle = 'rgb(' + skin.slice(0, 3).join(',') + ')';
    ctx.fillRect(155, 192, 310, 236);
    fill('M178 239 L258 216 Q323 208 447 253 Q457 256 454 278 Q346 233 266 236 Z', ink);

    ctx.save();
    ctx.clip(aperture);
    ctx.fillStyle = '#fffaf6';
    ctx.fillRect(175, 280, 290, 160);
    // The live shadow follows the resolved lash in the material.
    // Bake once in the portrait's sRGB canvas. The gaze and blink shaders
    // then sample the same texture, including its occluded highlights.
    function oval(x: number, y: number, rx: number, ry: number, paint: string | CanvasGradient) {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = paint;
      ctx.fill();
    }
    oval(316, 356, 68, 76, '#70401b');
    const gold = ctx.createLinearGradient(316, 315, 316, 426);
    gold.addColorStop(0, '#70401b');
    gold.addColorStop(0.22, '#a86b18');
    gold.addColorStop(0.42, '#e7a125');
    gold.addColorStop(0.71, '#f9c641');
    gold.addColorStop(1, '#ffe184');
    oval(316, 356, 62, 70, gold);
    const amber = ctx.createRadialGradient(316, 350, 42, 316, 350, 61);
    amber.addColorStop(0, 'rgba(156,76,15,.37)');
    amber.addColorStop(1, 'rgba(156,76,15,0)');
    oval(316, 350, 61, 61, amber);
    oval(316, 349.6, 41, 52, '#241b19');
    // Keep the key light on the same screen side across the mirrored UVs.
    const direction = mirror ? 1 : -1;
    oval(316 + direction * 33, 359, 9, 7, '#fff8e8');
    oval(316 - direction * 43, 384, 4, 3, '#ffe184');
    ctx.restore();
    fill('M' + upper + ' L' + edge(false, -12).reverse().join(' L') + ' Z', ink);
    fill('M' + edge(true).join(' L') + ' L' + edge(true, 3).reverse().join(' L') + ' Z', '#633c3c');
    ctx.restore();
  }
  const map = source.clone();
  // Texture.clone shares Source. Isolate the edit from cached bodies.
  map.source = new THREE.Source(canvas);
  map.name = 'AlexComposedEyes';
  map.needsUpdate = true;
  return map;
}
