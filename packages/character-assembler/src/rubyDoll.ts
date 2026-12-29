import type { FaceDesign } from '@character-studio/shared-types';

// Anya V2 UV0, 1024 square. Coordinates describe anatomical right, reflected around u=.5.
export const rubyDoll = {
  id: 'female_ruby_doll_v1',
  name: 'Ruby Doll Eyes',
  version: '1.0.0',
  body: 'body_female_anya_v2',
  iris: [320, 357],
  radii: [82, 78],
  upper: 'M201 355 C232 286 326 248 403 315 Q430 337 450 355',
  lower: 'C415 411 373 442 307 444 Q230 444 201 355',
} as const;

export function drawRubyDoll(ctx: CanvasRenderingContext2D, design: Partial<FaceDesign>, skin: string) {
  const path = (d: string, color: string) => {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(d));
  };
  const ink = '#100c16';
  const lash = design.lashWeight ?? 0;
  const aperture = new Path2D(rubyDoll.upper + ' ' + rubyDoll.lower + ' Z');
  for (const flip of [false, true]) {
    ctx.save();
    if (flip) {
      ctx.translate(1024, 0);
      ctx.scale(-1, 1);
    }
    // Remove only Anya's original lid and iris, preserving her brows and cheek marks.
    path('M121 245 H320 L468 300 V405 L371 446 H265 Q217 435 192 355 H121 Z', skin);
    path('M199 355 Q248 209 385 278 Q423 296 447 345 Q310 218 199 355', '#f8b9a6');
    path('M233 280 Q315 209 400 295 Q315 216 233 280', '#512332');
    ctx.save();
    ctx.clip(aperture);
    ctx.fillStyle = '#fffafb';
    ctx.fillRect(120, 240, 350, 220);
    path('M151 367 Q305 233 455 369 L455 240 H151Z', '#e3cdd6');
    ctx.translate(rubyDoll.iris[0], rubyDoll.iris[1]);
    const size = 1.045 + 0.23 * (design.irisSize ?? 0);
    const eye = design.eyeSize ?? 0,
      open = design.eyeOpen ?? 0;
    const width = 1 + eye * (eye < 0 ? 0.13 : 0.16);
    const height = (1 + eye * (eye < 0 ? 0.32 : 0.28)) * (1 + open * (open < 0 ? 0.5 : 0.36));
    ctx.scale(size, (size * 0.967 * width) / height);
    const oval = (x: number, y: number, w: number, h: number, c: string) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    oval(0, 0, ...rubyDoll.radii, '#240911');
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, 78, 74, 0, 0, Math.PI * 2);
    ctx.clip();
    const g = ctx.createLinearGradient(0, -74, 0, 74);
    g.addColorStop(0, '#390713');
    g.addColorStop(0.47, '#720b14');
    g.addColorStop(1, '#b51d37');
    ctx.fillStyle = g;
    ctx.fillRect(-80, -75, 160, 150);
    path('M-78 17 L-48 -7 L-31 15 L-56 54Z M71 -40 L52 -19 L65 46 L84 12Z', '#570b19');
    path('M-74 47 Q-9 -18 75 41 L44 85 H-43Z', '#a20f24');
    path('M-61 46 L-30 18 L-46 62Z M32 21 L68 42 L49 64Z', '#8a0f20');
    oval(0, 71, 34, 23, '#ff233d');
    oval(0, 0, 33, 31, '#390713');
    if (design.irisColor) {
      ctx.globalCompositeOperation = 'color';
      ctx.fillStyle = design.irisColor;
      ctx.fillRect(-80, -75, 160, 150);
      ctx.globalCompositeOperation = 'source-over';
    }
    path('M-49 -48 Q-8 -84 48 -47 Q8 -22 -49 -48', '#ffbac4');
    path('M-47 -50 Q-6 -84 46 -49 Q6 -26 -47 -50', '#ffffff');
    ctx.restore();
    ctx.restore();

    // Shared curved roots keep the ink and pointed lashes joined as lash weight changes.
    const crown = 237 - 9 * lash;
    path(
      `M147 292 Q190 308 224 287 C269 ${crown} 363 ${crown - 8} 450 355 Q430 337 403 315 C326 248 232 286 201 355 L203 310 Q175 308 147 292`,
      ink,
    );
    path(
      'M200 352 Q205 330 219 309 L197 320 L179 335 L200 324 L188 347 L204 329Z M222 312 Q220 294 188 271 Q221 286 246 280 L237 298Z M254 273 L232 242 Q256 261 282 267Z M312 265 L295 240 L326 266Z M357 278 L358 257 L367 281Z',
      ink,
    );
    path('M224 405 Q291 475 409 402 Q303 484 224 405Z', ink);
    path('M242 422 L225 442 L251 428Z', ink);
    path('M268 432 L261 454 L278 435Z', ink);
    path('M305 439 L300 459 L316 439Z', ink);
    path('M348 433 L352 449 L355 430Z', ink);
    ctx.restore();
  }
}
