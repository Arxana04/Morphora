import type { FaceDesign } from '@character-studio/shared-types';

// Anya UV0, anatomical right. Mirror the complete lid and iris about the nose.
export const pinkDoll = {
  id: 'female_pink_doll_v1',
  name: 'Pink Doll Eyes',
  version: '1.0.0',
  body: 'body_female_anya_v2',
  iris: [322, 361],
  radii: [84, 93],
  upper: 'M202 332 C232 303 281 283 339 284 Q411 282 457 368',
  lower: 'Q448 398 429 416 C345 422 256 435 211 406 Q203 389 202 332',
} as const;

export function drawPinkDoll(ctx: CanvasRenderingContext2D, design: Partial<FaceDesign>, skin: string) {
  const ink = '#100a15';
  const fill = (d: string, color = ink) => {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(d));
  };
  const oval = (x: number, y: number, w: number, h: number, c: string) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  const aperture = new Path2D(pinkDoll.upper + ' ' + pinkDoll.lower + ' Z');
  const weight = design.lashWeight ?? 0;
  for (const mirror of [false, true]) {
    ctx.save();
    if (mirror) {
      ctx.translate(1024, 0);
      ctx.scale(-1, 1);
    }
    fill('M121 245 H320 L468 300 V405 L371 446 H265 Q217 435 192 355 H121 Z', skin);
    fill('M167 318 Q345 181 458 365 Q354 229 167 318', '#e5a0b6');
    fill('M232 280 Q329 211 414 294 Q330 219 232 280', '#63354b');
    fill('M186 384 Q220 448 423 418 Q235 460 186 384', '#e9a9b7');
    ctx.save();
    ctx.clip(aperture);
    ctx.fillStyle = '#fffafb';
    ctx.fillRect(150, 258, 320, 190);
    fill('M156 350 Q342 240 462 383 L470 240 H150Z', '#ecd4e2');
    ctx.translate(pinkDoll.iris[0], pinkDoll.iris[1]);
    const size = 1 + 0.22 * (design.irisSize ?? 0),
      eye = design.eyeSize ?? 0,
      open = design.eyeOpen ?? 0;
    const width = 1 + eye * (eye < 0 ? 0.13 : 0.16);
    const height = (1 + eye * (eye < 0 ? 0.32 : 0.28)) * (1 + open * (open < 0 ? 0.5 : 0.36));
    ctx.scale(size, (size * width) / height);
    oval(0, 0, ...pinkDoll.radii, '#360d28');
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, 80, 89, 0, 0, Math.PI * 2);
    ctx.clip();
    const gradient = ctx.createLinearGradient(0, -80, 0, 68);
    gradient.addColorStop(0, '#32071e');
    gradient.addColorStop(0.34, '#601033');
    gradient.addColorStop(0.59, '#a42d65');
    gradient.addColorStop(1, '#ff86bf');
    ctx.fillStyle = gradient;
    ctx.fillRect(-84, -94, 168, 188);
    fill('M-79 -36 Q-57 -5 -52 33 Q-48 7 -54 -54Z M48 -46 Q38 3 61 29 Q55 -12 72 -25Z', '#721c5160');
    const lower = ctx.createRadialGradient(0, 62, 3, 0, 62, 65);
    lower.addColorStop(0, '#ffdeed');
    lower.addColorStop(0.4, '#ffa0cf');
    lower.addColorStop(1, '#dc4788');
    ctx.fillStyle = lower;
    ctx.fill(new Path2D('M-80 48 Q-14 -35 79 38 L80 96 H-80Z'));
    fill('M-67 33 L-43 13 L-55 45Z M44 14 L71 32 L63 42Z', '#f078b76b');
    oval(0, -3, 29, 28, '#480b29');
    if (design.irisColor) {
      ctx.globalCompositeOperation = 'color';
      ctx.fillStyle = design.irisColor;
      ctx.fillRect(-84, -94, 168, 188);
      ctx.globalCompositeOperation = 'source-over';
    }
    fill('M-72 -64 Q-10 -106 70 -66 Q6 -12 -72 -64', '#f5b8d5');
    fill('M-65 -65 Q-5 -100 66 -67 Q8 -27 -65 -65', '#fff6fb');
    oval(0, 58, 18, 7, '#fff4fa');
    ctx.restore();
    ctx.restore();

    // Follow the same cubic in reverse along the lash underside.
    const crown = 248 - 8 * weight;
    fill(
      `M150 288 Q187 304 219 285 C277 ${crown} 395 ${crown - 18} 457 368 Q411 282 339 284 C281 283 232 303 202 332 Q174 320 150 288`,
    );
    fill('M208 315 Q180 319 158 338 Q175 317 202 305Z');
    fill('M212 311 Q173 328 148 316 Q179 316 194 301Z');
    fill('M208 312 Q180 302 157 269 Q190 296 226 285Z');
    fill('M235 294 Q217 276 199 248 Q227 276 254 279Z');
    fill('M258 276 Q244 254 237 241 Q258 263 284 269Z');
    fill('M306 268 L298 240 Q311 259 325 269Z');
    fill('M360 274 L362 253 L373 281Z');
    fill('M394 290 L401 277 L404 299Z');
    fill('M194 384 Q208 413 255 415 Q313 421 440 415 C348 423 254 439 211 410 Q188 399 194 384Z');
    fill('M209 405 L193 421 L221 411Z');
    fill('M244 414 L235 436 L257 417Z');
    fill('M294 418 L286 438 L305 418Z');
    fill('M347 418 L343 432 L354 418Z');
    ctx.restore();
  }
}
