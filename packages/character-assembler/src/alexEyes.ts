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
  for (const mirror of [false, true]) {
    ctx.save();
    if (mirror) {
      ctx.translate(1024, 0);
      ctx.scale(-1, 1);
    }
    ctx.fillStyle = 'rgb(' + skin.slice(0,3).join(',') + ')';
    ctx.fillRect(155, 192, 310, 236);
    fill('M178 239 L258 216 Q323 208 447 253 Q457 256 454 278 Q346 233 266 236 Z', ink);
    fill('M251 289 Q315 276 404 324 Q401 330 397 327 Q315 282 251 293 Z','#ac6959');
    ctx.save();
    ctx.clip(new Path2D('M194 313 L211 322 Q345 319 450 376 C411 448 222 452 194 313Z'));
    ctx.fillStyle = '#fffaf6';
    ctx.fillRect(175,280,290,160);
    fill('M175 280 H460 V388 Q303 330 175 348Z','#c6c1c6');
    // Retain the amber gradient, pupil and both catchlights under the new lid.
    ctx.beginPath();
    ctx.ellipse(316,356,68,76,0,0,Math.PI*2);
    ctx.clip();
    ctx.drawImage(image,253,285,126,142,248,280,136,152);
    ctx.restore();
    fill('M164 278 L237 296 Q367 294 450 376 Q345 321 211 324 L216 347 L193 314 Z',ink);
    fill('M219 369 Q231 392 263 409 Q263 416 257 412 Q229 398 216 373Z M368 416 Q400 413 419 399 Q423 403 419 405 Q395 420 368 421Z','#633c3c');
    ctx.restore();
  }
  const map = source.clone();
  // Texture.clone shares Source. Isolate the edit from cached bodies.
  map.source = new THREE.Source(canvas);
  map.name = 'AlexComposedEyes';
  map.needsUpdate = true;
  return map;
}
