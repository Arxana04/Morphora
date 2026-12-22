import * as T from 'three';
import { Surface, type BodyForm } from './body.js';
import { Sheet } from './sheet.js';
import { drapeOutline, type TopCut } from './top.js';

const V = T.Vector3;
const { lerp, smoothstep } = T.MathUtils;

/** A wrapped cloth band around the waist, tied beside the center front, with two hanging tails. */
export function cutSash(cut: TopCut, body: BodyForm): { band: Sheet; tails: Sheet } {
  const { trunk } = body, spine = body.joint('Spine'), size = body.joint('LeftUpperArm').y / 1.253;
  const middle = lerp(spine.y, body.joint('Chest').y, 0.05), half = 0.036 * size;
  // Only the torso panels: a sleeve hangs at the same height.
  const all = cut.sheet.triangles(), torso: number[] = [];
  for (let i = 0; i < all.length; i += 3) if ([0, 1, 2].every((k) => cut.sheet.chart[all[i + k]!]!.part === 'torso')) torso.push(all[i]!, all[i + 1]!, all[i + 2]!);
  const coat = new Surface(cut.sheet.position.flatMap((p) => [p.x, p.y, p.z]), torso);
  const o = new V(), d = new V();
  const around = (y: number, angles: number[]) => drapeOutline(angles.map((a) => {
    o.set(0, y, 0);
    d.set(Math.sin(a), 0, Math.cos(a));
    const skin = trunk.reach(o, d, 0.35)?.distance ?? null, cloth = coat.reach(o, d, 0.45)?.distance ?? null;
    return skin === null ? cloth : Math.max(skin, cloth ?? 0);
  }), angles);

  const band = new Sheet(), N = 72, R = 12;
  const angles = Array.from({ length: N }, (_, c) => { const a = (c / N) * 2 * Math.PI; return Math.atan2(Math.sin(a) * 1.25, Math.cos(a)); });
  const levels = Array.from({ length: R + 1 }, (_, r) => lerp(middle - half, middle + half, r / R));
  const outlines = levels.map((y) => around(y, angles));
  // Wound cloth is one firm band, so every row shares the widest outline.
  const wide = angles.map((_, c) => Math.max(...outlines.map((row) => row[c]!)));
  const radius = (c: number, r: number) => lerp(outlines[r]![c]!, wide[c]!, 0.7) + 0.007;
  band.weave(levels.map((y, r) => angles.map((a, c) => {
    // Three slanted wraps.
    const wrap = (r / R) * 3 + 0.35 * Math.sin(a + 0.6);
    const ridge = 0.0032 * Math.abs(Math.sin(Math.PI * wrap));
    d.set(Math.sin(a), 0, Math.cos(a));
    const p = d.clone().multiplyScalar(radius(c, r) + ridge).setY(y + 0.006 * size * Math.sin(a));
    return band.add(p, trunk.nearest(p).anchor, d, { part: 'sash', s: a * 0.13, t: y }, [c / N, r / R]);
  })), true);

  const tails = new Sheet(), at = 0.62, long = [0.34, 0.27];
  long.forEach((length, k) => {
    const rows = 18, columns = 6, turn = at + (k ? 0.17 : -0.12);
    let out = 0;
    tails.weave(Array.from({ length: rows + 1 }, (_, r) => {
      const t = r / rows, y = middle + 0.004 - t * length * size;
      const spread = lerp(0.1, 0.17, smoothstep(t, 0, 0.5));
      const across = Array.from({ length: columns + 1 }, (_, c) => turn + (c / columns - 0.5) * spread * 2 + 0.05 * Math.sin(t * 3 + k));
      const found = around(y, angles);
      const reach = across.map((a) => {
        let near = 0;
        angles.forEach((b, c) => { if (Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.16) near = Math.max(near, found[c]!); });
        return near;
      });
      // Hangs straight down from the band and over whatever stands out below it.
      out = Math.max(out, ...reach);
      return across.map((a, c) => {
        d.set(Math.sin(a), 0, Math.cos(a));
        const p = d.clone().multiplyScalar(out + 0.016 + k * 0.007 + 0.003 * Math.sin((c / columns) * 2 * Math.PI)).setY(y - (r === rows ? 0.012 * (c / columns) : 0));
        return tails.add(p, trunk.nearest(p).anchor, d, { part: 'tail' + k, s: a * 0.13, t: y }, [c / columns, t]);
      });
    }), false);
  });
  coat.dispose();
  return { band, tails };
}
