import { neutralFace, type FaceDesign } from '@character-studio/shared-types';
import { planFace, type Placement } from './facePaint.js';
import { rubyDoll } from './rubyDoll.js';
import { pinkDoll } from './pinkDoll.js';

// Semantic surface coordinates in portrait pixels. These heads paint their
// features on UV0. A painted aperture is not a physical eyeball or socket.
export function portraitAnatomy(
  body: string,
  head: string,
  design: FaceDesign = neutralFace(),
  composed = false,
) {
  const anya = body === 'body_female_anya_v2';
  if ((!anya && body !== 'body_male_alex_v2') || head !== 'original')
    return { supported: false as const, body, head };
  const plan = planFace(design);
  function place(p: Placement, x: number, y: number, mirror = false) {
    const [a, b, c, d] = p.inverse;
    const u = x - p.source[0],
      v = y - p.source[1],
      det = a * d - b * c;
    const px = p.target[0] + (d * u - b * v) / det;
    return [mirror ? 1024 - px : px, p.target[1] + (a * v - c * u) / det] as const;
  }
  const style = anya ? [rubyDoll, pinkDoll].find((s) => s.id === design.eyeStyle) : undefined;
  const iris = style?.iris ?? (anya ? ([316, 352] as const) : ([327, 354] as const));
  const eyes = [false, true].map((mirror) => {
    const point = (x: number, y: number) => place(plan.eye, x, y, mirror);
    const samples = Array.from({ length: 17 }, (_, i) => {
      const t = i / 16,
        h = 4 * t * (1 - t),
        x = composed ? 199 + t * 251 : 216 + t * 230;
      const y = (anya ? 315 : composed ? 317 : 327) * (1 - t) + 378 * t;
      const upper = y - h * (anya ? 69 : composed ? 19 : 42),
        lower = y + h * (anya ? 98 : composed ? 78 : 76);
      return { upper: point(x, upper), lower: point(x, lower), closed: point(x, 0.13 * upper + 0.87 * lower) };
    });
    return {
      iris: point(iris[0], iris[1]),
      outer: samples[0]!.upper,
      inner: samples[16]!.upper,
      lids: samples,
      brow: [200, 310, 430].map((x) => place(plan.brow, x, 232, mirror)),
    };
  });
  const half = anya ? 69 : 64;
  const seam = Array.from({ length: 17 }, (_, i) => {
    const t = (i - 8) / 8;
    return place(
      plan.mouth,
      512 + half * t,
      (anya ? 690 - 22 * t * t : 691 + 8 * t * t) - 26 * plan.mouthCurve * (t * t - 0.35),
    );
  });
  return {
    supported: true as const,
    body,
    head,
    eyes,
    eyeStyle: style?.id ?? 'original',
    seam,
    corners: [seam[0]!, seam[16]!],
    lipContact: seam[8]!,
    jaw: 'Jaw',
    surface: 'UV0',
    painted: ['lids', 'irises', 'brows', 'lips', 'teeth', 'tongue', 'cavity'],
  };
}
