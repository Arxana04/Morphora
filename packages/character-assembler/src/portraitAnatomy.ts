import { neutralFace, type FacePose, type FaceDesign } from '@character-studio/shared-types';
import { planFace, type Placement } from './facePaint.js';
import { rubyDoll } from './rubyDoll.js';
import { pinkDoll } from './pinkDoll.js';

import { resolveEyelids } from './eyelids.js';
import { eyeContours, resolveContour } from './eyeContours.js';

// Semantic surface coordinates in portrait pixels. These heads paint their
// features on UV0. A painted aperture is not a physical eyeball or socket.
export function portraitAnatomy(
  body: string,
  head: string,
  design: FaceDesign = neutralFace(),
  alexComposed = false,
  face: FacePose = {},
) {
  const anya = body === 'body_female_anya_v2';
  if ((!anya && body !== 'body_male_alex_v2') || head !== 'original')
    return { supported: false as const, body, head };
  const composed = !anya && alexComposed;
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
  const anatomy = eyeContours(anya, composed, style?.id);
  const iris = style?.iris ?? (anya ? ([316, 352] as const) : ([316, composed ? 356 : 355] as const));
  const intent = resolveEyelids(face);
  const margins = new Float32Array(anatomy.length * 4);

  const eyes = [false, true].map((mirror) => {
    const point = (x: number, y: number) => place(plan.eye, x, y, mirror);
    resolveContour(anatomy, { ...intent, ...(mirror ? intent.Left : intent.Right) }, margins);
    const side = mirror ? 'left' : 'right';
    const closure = design.eyesClosed === 'both' || design.eyesClosed === side ? 1 : intent[side];
    const samples = anatomy.map(({ x }, i) => {
      const seam = margins[4 * i + 2]!;
      const margin = (y: number) => point(x, y + closure * (seam - y));
      return { upper: margin(margins[4 * i]!), lower: margin(margins[4 * i + 1]!), closed: point(x, seam) };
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
      (anya ? 690 - 22 * t * t : 691 + 8 * t * t) -
        26 * plan.mouthCurve * Math.max(1, 1 / plan.mouth.inverse[0]) * (((half * t) / 66) ** 2 - 0.35),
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
