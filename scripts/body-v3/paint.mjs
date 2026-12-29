// Draws the textures of the V3 bodies from the shape itself, so they need no image source.
import { png } from './png.mjs';

const mix = (a, b, t) => a + (b - a) * t;
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The studio's base skin tone. Its material multiplies this by the chosen tone. */
const SKIN = [255, 209, 182];

/** Runs `paint(position, normal)` for every texel the body covers. */
export function skinTexture(part, body, spec, size = 2048) {
  const px = new Uint8Array(size * size * 3), covered = new Uint8Array(size * size);
  for (let i = 0; i < px.length; i++) px[i] = SKIN[i % 3];
  const { position: p, uv, tris } = part, { world } = body;
  const eye = world.LeftEye, innerAt = part.verts.map((v) => body.inner[v]), faceFrom = world.Head.y - 0.03;
  for (let i = 0; i < tris.length; i += 3) {
    const c = [tris[i], tris[i + 1], tris[i + 2]];
    if (c.every((v) => p[v * 3 + 1] < faceFrom) ) continue;
    const u = c.map((v) => [uv[v * 2] * size, uv[v * 2 + 1] * size]);
    const x0 = Math.max(0, Math.floor(Math.min(...u.map((q) => q[0])) - 1)), x1 = Math.min(size - 1, Math.ceil(Math.max(...u.map((q) => q[0])) + 1));
    const y0 = Math.max(0, Math.floor(Math.min(...u.map((q) => q[1])) - 1)), y1 = Math.min(size - 1, Math.ceil(Math.max(...u.map((q) => q[1])) + 1));
    const area = (u[1][0] - u[0][0]) * (u[2][1] - u[0][1]) - (u[2][0] - u[0][0]) * (u[1][1] - u[0][1]);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const X = x + 0.5, Y = y + 0.5;
      const b = ((u[2][0] - X) * (u[0][1] - Y) - (u[0][0] - X) * (u[2][1] - Y)) / area, d = ((u[0][0] - X) * (u[1][1] - Y) - (u[1][0] - X) * (u[0][1] - Y)) / area, a = 1 - b - d;
      const inside = a >= 0 && b >= 0 && d >= 0;
      if (!inside && (covered[y * size + x] || Math.min(a, b, d) < -0.35)) continue;
      const at = [0, 1, 2].map((k) => p[c[0] * 3 + k] * a + p[c[1] * 3 + k] * b + p[c[2] * 3 + k] * d);
      const rgb = faceColour(at, eye, innerAt[c[0]] * a + innerAt[c[1]] * b + innerAt[c[2]] * d, spec);
      if (inside) covered[y * size + x] = 1;
      for (let k = 0; k < 3; k++) px[(y * size + x) * 3 + k] = rgb[k];
    }
  }
  return png(size, size, 3, px);
}

function faceColour([x, y, z], eye, inner, spec) {
  const rgb = [...SKIN], ax = Math.abs(x);
  const blend = (to, t) => { for (let k = 0; k < 3; k++) rgb[k] = mix(rgb[k], to[k], t); };
  blend([112, 44, 48], 0.9 * step(0.4, 0.9, inner));
  if (z < eye.z - 0.03) return rgb;
  // Soft warmth on the cheeks and nose.
  blend([246, 165, 145], 0.34 * Math.exp(-(((ax - 0.036) / 0.02) ** 2) - ((y - (eye.y - 0.033)) / 0.014) ** 2));
  // Lips: a bow above the line where they meet, a fuller curve below.
  const across = ax / (0.0212 * spec.lips + 0.0006), off = y - (eye.y - spec.mouth);
  if (across < 1) {
    const upper = 0.0102 * spec.lips * (1 - across ** 2) ** 0.85 * (1 - 0.17 * Math.exp(-((x / 0.0032) ** 2))), lower = 0.0108 * spec.lips * (1 - across ** 2.4);
    const edge = off > 0 ? off / Math.max(1e-4, upper) : -off / Math.max(1e-4, lower);
    blend(spec.lip, 0.66 * (1 - step(0.82, 1.08, edge)));
    blend([150, 70, 72], 0.4 * Math.exp(-((off / 0.0011) ** 2)) * (1 - across ** 4));
  }
  // Brow: a tapered arch of short strokes.
  const start = 0.0115, end = 0.053, t = (ax - start) / (end - start);
  if (t > -0.05 && t < 1.02) {
    const arch = eye.y + 0.0185 + 0.0053 * spec.eyes * spec.tall + 0.006 * Math.sin(Math.min(1, Math.max(0, t)) * 2.2) - 0.004 * step(0.6, 1, t);
    const half = 0.0031 * spec.brow * (1 - 0.75 * step(0.45, 1.02, t)) * step(-0.05, 0.12, t);
    blend([84, 58, 52], 0.82 * (1 - step(half - 0.0011, half + 0.0008, Math.abs(y - arch))));
  }
  // Upper lid line and a light lower one, just outside the lashes.
  const ex = (ax - Math.abs(eye.x)) / 0.0165, ey = y - eye.y;
  const upper = 0.0062 * (1 - ex * ex * 0.9), rim = Math.abs(ey - upper);
  if (Math.abs(ex) < 1.05 && ey > -0.001) blend([92, 60, 58], 0.45 * (1 - step(0.0005, 0.0017, rim)));
  return rgb;
}

export function eyeTexture(size = 512) {
  const px = new Uint8Array(size * size * 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size * 2 - 1, v = 1 - (y + 0.5) / size * 2, r = Math.hypot(u, v), a = Math.atan2(v, u);
    let c = [246, 243, 241];
    const iris = 0.6, pupil = 0.23;
    if (r < iris) {
      const fibre = 0.5 + 0.5 * Math.sin(a * 46 + 3 * Math.sin(a * 11)), shade = step(-0.45, 0.5, v), deep = [46, 74, 92], light = [118, 172, 178];
      const t = 0.25 + 0.6 * (1 - shade) + 0.15 * fibre * step(pupil, iris, r);
      c = c.map((_, k) => mix(deep[k], light[k], Math.min(1, t)));
      c = c.map((q) => mix(q, 26, 0.85 * step(iris - 0.07, iris, r)));
      if (r < pupil + 0.02) c = c.map((q) => mix(16, q, step(pupil - 0.01, pupil + 0.02, r)));
    } else c = c.map((q) => mix(26, q, step(iris, iris + 0.03, r)));
    // Shade from the upper lid, then two highlights.
    c = c.map((q) => q * mix(1, 0.72, step(0.12, 0.62, v)));
    const spark = Math.max(1 - step(0.075, 0.1, Math.hypot(u + 0.17, v - 0.2)), 0.7 * (1 - step(0.03, 0.05, Math.hypot(u - 0.2, v + 0.2))));
    c = c.map((q) => mix(q, 255, spark));
    px.set(c.map(Math.round), (y * size + x) * 3);
  }
  return png(size, size, 3, px);
}

/** Solid dark lashes. The strips are thin, so they read as one drawn line. */
export function lashTexture() {
  const px = new Uint8Array(4 * 4 * 4);
  for (let i = 0; i < 16; i++) px.set([38, 26, 32, 255], i * 4);
  return png(4, 4, 4, px);
}

/** Teeth are white, the tongue is pink. Each part has its own place in the shared layout. */
export function mouthTexture(src, size = 256) {
  const px = new Uint8Array(size * size * 3).fill(240);
  const fill = (group, rgb) => {
    for (const f of src.groups[group]) {
      const us = f.map(([, t]) => src.uvs[t][0] * size), vs = f.map(([, t]) => (1 - src.uvs[t][1]) * size);
      for (let y = Math.floor(Math.min(...vs)) - 1; y <= Math.max(...vs) + 1; y++) for (let x = Math.floor(Math.min(...us)) - 1; x <= Math.max(...us) + 1; x++) if (x >= 0 && y >= 0 && x < size && y < size) px.set(rgb, (y * size + x) * 3);
    }
  };
  fill('helper-tongue', [205, 112, 112]);
  fill('helper-upper-teeth', [244, 240, 234]);
  fill('helper-lower-teeth', [240, 236, 230]);
  return png(size, size, 3, px);
}
