import { neutralFace, type FaceDesign } from '@character-studio/shared-types';
import { planFace, type Placement } from './facePaint.js';
import { rubyDoll } from './rubyDoll.js';
import { pinkDoll } from './pinkDoll.js';

// Evaluate the quadratic and cubic segments of our authored eyelid paths
// at matching horizontal positions. The lower path runs from inside to outside.
function contour(path: string, start: readonly number[], x: number) {
  let [px, py] = start as [number, number];
  for (const [segment] of path.matchAll(/[MCQ][^MCQ]+/g)) {
    const coords = segment.slice(1).trim().split(/\s+/).map(Number);
    const end = coords.at(-2)!;
    if (segment[0] !== 'M' && (x-px)*(x-end) <= 0) {
      const at = (axis:number, t:number) => {
        const values = [axis ? py : px, ...coords.filter((_,i)=>i%2===axis)];
        for (let n=values.length-1; n>0; n--)
          for (let i=0;i<n;i++) values[i] = values[i]!*(1-t)+values[i+1]!*t;
        return values[0]!;
      };
      let low=0, high=1;
      for (let i=0; i<22; i++) {
        const t=(low+high)/2;
        if ((at(0,t)<x)===(end>px)) low=t;
        else high=t;
      }
      return at(1,(low+high)/2);
    }
    px=end;
    py=coords.at(-1)!;
  }
  return py;
}

// Semantic surface coordinates in portrait pixels. These heads paint their
// features on UV0. A painted aperture is not a physical eyeball or socket.
export function portraitAnatomy(
  body: string,
  head: string,
  design: FaceDesign = neutralFace(),
  alexComposed = false,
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
  const iris = style?.iris ?? (anya ? ([316, 352] as const) : ([327, 354] as const));
  const eyes = [false, true].map((mirror) => {
    const point = (x: number, y: number) => place(plan.eye, x, y, mirror);
    const coords = style?.upper.match(/\d+/g)?.map(Number);
    const samples = Array.from({ length: 17 }, (_, i) => {
      const t = i / 16,
        h = 4 * t * (1 - t),
        x = composed ? 199 + t * 251 : 216 + t * 230;
      if (style && coords) {
        const u = coords[0]!*(1-t) + coords.at(-2)!*t;
        const upper = contour(style.upper,coords,u), lower = contour(style.lower,coords.slice(-2),u);
        return {upper:point(u,upper), lower:point(u,lower), closed:point(u,.13*upper+.87*lower)};
      }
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
      (anya ? 690 - 22 * t * t : 691 + 8 * t * t) - 26 * plan.mouthCurve * Math.max(1, 1 / plan.mouth.inverse[0]) * ((half * t / 66) ** 2 - 0.35),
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
