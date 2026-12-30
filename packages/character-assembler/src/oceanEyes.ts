import type { FaceDesign } from '@character-studio/shared-types';
import { ashEyes, ashIrisPlacement, ashIrisRadii } from './ashEyes.js';

export const oceanEyes = {
  id: 'male_ocean_blue_half_lidded_v1',
  name: 'Ocean Blue Half-Lidded Eyes',
  category: 'Male Eye Styles',
  version: '1.0.0',
  body: ashEyes.body,
  color: '#238FB8',
} as const;
export const oceanMasks = [
  'outer',
  'inner',
  'crease',
  'sclera',
  'iris',
  'corner',
  'contact',
  'cheek',
] as const;
export type OceanFrame = {
  left?: number;
  right?: number;
  gazeX?: number;
  gazeY?: number;
  wide?: number;
  wideLeft?: number;
  wideRight?: number;
  cheekLeft?: number;
  cheekRight?: number;
  relax?: number;
  smile?: number;
  isolate?: (typeof oceanMasks)[number] | 'base';
};
type Design = Partial<FaceDesign>;
type Curve = (u: number) => number;
const x = (u: number) => 454 - 288 * u;
const edge = (u: number) => Math.sin(Math.PI * u);
const stops = ['#08182F', '#102746', '#155C8A', '#238FB8', '#60D2E4', '#82E0EB'];

// U runs from nose to temple. V interpolates between the two moving margins.
// Both the live texture and exported portrait use these same paths.
export function drawOceanEyes(ctx: CanvasRenderingContext2D, d: Design = {}, frame: OceanFrame = {}) {
  const mask = (name: (typeof oceanMasks)[number]) => (!frame.isolate || frame.isolate === name ? 1 : 0);
  const orbit = 1 + (d.orbitalShadow ?? 0),
    lid = 1 + (d.lidShadow ?? 0),
    under = 1 + (d.underEyeShadow ?? 0);
  const [rx, ry] = ashIrisRadii(d),
    [cx, cy, shift] = ashIrisPlacement(d);
  for (const mirror of [false, true]) {
    ctx.save();
    if (mirror) {
      ctx.translate(1024, 0);
      ctx.scale(-1, 1);
    }
    const b = (mirror ? frame.left : frame.right) ?? 0;
    const wide = (mirror ? frame.wideLeft : frame.wideRight) ?? frame.wide ?? 0;
    const cheek = (mirror ? frame.cheekLeft : frame.cheekRight) ?? frame.smile ?? 0;
    // Move the eyelids, keeping the iris and its highlight at their authored scale.
    const travel = 4 * (frame.relax ?? 0) - 9 * wide;
    const open: Curve = (u) =>
      340 +
      4 * u -
      (8 - travel) * edge(u) -
      48 * u * Math.pow(1 - u, 7) +
      (mirror ? 0 : 3.2 * Math.exp(-(((x(u) - 411) / 11) ** 2)));
    const floor: Curve = (u) =>
      340 + 4 * u + (55 - 6 * u) * (1 - Math.pow(1 - u, 13)) * (1 - Math.pow(u, 5)) + 3 * edge(u);
    // The right cheek seam runs through the lower contour.
    const lift: Curve = (u) =>
      3 * cheek * edge(u) +
      (mirror
        ? 0
        : 1.8 * Math.exp(-(((x(u) - 329) / 17) ** 2)) - 3.7 * Math.exp(-(((x(u) - 350) / 16) ** 2)));
    const seam: Curve = (u) =>
      0.14 * open(u) + 0.86 * (floor(u) - lift(u)) - 3 * edge(u) * Math.cos(Math.PI * u);
    const upper: Curve = (u) => open(u) + b * (seam(u) - open(u));
    const lower: Curve = (u) => (1 - b) * (floor(u) - lift(u)) + b * seam(u);
    const at = (u: number, v: number) => upper(u) + v * (lower(u) - upper(u));
    const fill = (path: Path2D | string, color: string | CanvasGradient, alpha = 1) => {
      if (alpha <= 0) return;
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.fillStyle = color;
      ctx.fill(typeof path === 'string' ? new Path2D(path) : path);
      ctx.globalAlpha = 1;
    };
    const band = (a: Curve, z: Curve, start = 0, end = 1) => {
      const path = new Path2D();
      for (let i = 0; i <= 72; i++) {
        const u = start + ((end - start) * i) / 72;
        path.lineTo(x(u), a(u));
      }
      for (let i = 72; i >= 0; i--) {
        const u = start + ((end - start) * i) / 72;
        path.lineTo(x(u), z(u));
      }
      path.closePath();
      return path;
    };
    const oval = (a: number, y: number, w: number, h: number) => {
      const path = new Path2D();
      path.ellipse(a, y, w, h, 0, 0, Math.PI * 2);
      return path;
    };
    // Low-opacity multiply on the current portrait skin. The material applies
    // the selected skin tint and scene lighting once, after portrait sampling.
    ctx.globalCompositeOperation = 'multiply';
    fill('M164 340 Q194 302 257 278 Q239 304 236 331Z', '#6a443b', 0.115 * orbit * mask('outer'));
    fill('M356 289 Q410 282 428 297 L468 337 Q418 327 356 289', '#633f36', 0.105 * orbit * mask('inner'));
    const crease: Curve = (u) => upper(u) - 25 + 5 * b + 7 * (1 - edge(u));
    fill(
      band(crease, (u) => crease(u) + 4 * edge(u), 0.025, 0.96),
      '#815143',
      0.24 * orbit * mask('crease'),
    );
    fill(
      band(crease, (u) => crease(u) + 1.5 * edge(u), 0.025, 0.96),
      '#4c2a22',
      0.9 * mask('crease'),
    );
    ctx.save();
    ctx.translate(313, 414);
    ctx.scale(115, 37);
    const shade = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1);
    shade.addColorStop(0, '#38242a');
    shade.addColorStop(1, 'rgba(56,36,42,0)');
    fill(oval(0, 0, 1, 1), shade, 0.072 * under * mask('cheek'));
    ctx.restore();
    fill(
      band(lower, (u) => lower(u) + 6 * edge(u), 0.1, 0.96),
      '#56332c',
      0.085 * under * mask('contact'),
    );
    ctx.globalCompositeOperation = 'source-over';
    if (b < 1) {
      ctx.save();
      ctx.clip(band(upper, lower));
      const white = ctx.createLinearGradient(x(1), 0, x(0), 0);
      white.addColorStop(0, '#d1cdca');
      white.addColorStop(0.18, '#f4f1ec');
      white.addColorStop(0.85, '#f4f1ec');
      white.addColorStop(1, '#d1cdca');
      fill(band(upper, lower), white);
      const shadow = band(upper, (u) => at(u, 0.235));
      fill(shadow, '#b9b7b6', 0.86 * lid * mask('sclera'));
      const side = mirror ? -1 : 1;
      const ix = cx - 5 + side * (shift + 14 * (frame.gazeX ?? 0));
      const iy = cy + 8 * (frame.gazeY ?? 0);
      const iris = oval(ix, iy, rx * 1.105, ry * 1.105);
      ctx.save();
      ctx.clip(iris);
      ctx.save();
      ctx.translate(ix, iy);
      ctx.scale(rx / 51, ry / 51);
      fill(oval(0, 0, 57, 57), '#101d32');
      ctx.save();
      ctx.clip(oval(0, 0, 53, 53));
      const gradient = ctx.createLinearGradient(0, -53, 0, 53);
      [0, 0.25, 0.45, 0.65, 0.85, 1].forEach((t, i) => gradient.addColorStop(t, stops[i]!));
      fill(oval(0, 0, 55, 55), gradient);
      const glow = ctx.createRadialGradient(0, 44, 1, 0, 44, 32);
      glow.addColorStop(0, '#baf7fa');
      glow.addColorStop(1, 'rgba(152,242,251,0)');
      fill(oval(0, 42, 38, 20), glow, 0.6);
      if (d.irisColor && d.irisColor.toUpperCase() !== oceanEyes.color) {
        ctx.globalCompositeOperation = 'color';
        fill(oval(0, 0, 55, 55), d.irisColor);
        ctx.globalCompositeOperation = 'source-over';
      }
      fill(oval(0, 0, 16, 19), '#07121f');
      ctx.restore();
      ctx.restore();
      fill(
        band(upper, (u) => at(u, 0.28)),
        '#061328',
        0.8 * lid * mask('iris'),
      );
      fill(oval(ix + side * rx * 0.39, iy - ry * 0.07, rx * 0.15, ry * 0.062), '#fff');
      ctx.restore();
      ctx.restore();
    }
    const lowerInk: Curve = (u) =>
      lower(u) + (1 - b) * (2.5 * edge(u) + 10 * Math.pow(u, 5) * (1 - Math.pow(u, 20)));
    fill(band(lower, lowerInk, 0.12, 1), '#101012', 1 - b);
    fill(
      band(
        (u) => lower(u) + 10 * edge(u),
        (u) => lower(u) + 11.6 * edge(u),
        0.19,
        0.92,
      ),
      '#472823',
      0.85 * (1 - b) * mask('contact'),
    );
    fill(
      band(
        (u) => lowerInk(u) - 1,
        (u) => lowerInk(u) + ((8 * (u - 0.76)) / 0.24) * (1 - Math.pow(u, 26)),
        0.76,
        1,
      ),
      '#854b46',
      (0.91 - 0.42 * b) * (1 + (d.cornerAccent ?? 0)) * mask('corner'),
    );
    const width: Curve = (u) =>
      (1 + 0.38 * (d.lashWeight ?? 0)) * (14 - 4 * b) * Math.pow(Math.max(0, edge(u)), 0.54);
    fill(
      band(
        (u) => upper(u) - width(u),
        (u) => upper(u) + 0.7 * edge(u),
      ),
      '#080809',
    );
    fill(
      band(
        (u) => upper(u) - width(u) * 0.62,
        (u) => upper(u) + 4 * Math.sin((Math.PI * u) / 0.18),
        0,
        0.18,
      ),
      '#101012',
    );
    fill(
      band(
        (u) => upper(u) + 5 * (1 - u / 0.16),
        (u) => upper(u) + 7 * (1 - u / 0.16),
        0.012,
        0.16,
      ),
      '#242427',
      0.8 * (1 - b),
    );
    fill(
      band(
        (u) => upper(u) - width(u) * 0.8 - 2,
        (u) => upper(u) - width(u) * 0.65,
        0.74,
        0.93,
      ),
      '#242427',
      1 - b,
    );
    ctx.restore();
  }
}
