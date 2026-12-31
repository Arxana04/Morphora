import * as T from 'three';
import { Surface, type BodyForm } from './body.js';
import { Sheet } from './sheet.js';
import { drapeOutline, type TopCut } from './top.js';

const V = T.Vector3;
const { lerp, smoothstep } = T.MathUtils;

/** A wrapped cloth band around the waist, tied beside the center front, with two hanging tails. */
export function cutSash(cut: TopCut, body: BodyForm, tail?: number, bandHeight?:number): { band: Sheet; tails: Sheet } {
  const { trunk } = body, spine = body.joint('Spine'), size = body.joint('LeftUpperArm').y / 1.253;
  const middle = lerp(spine.y, body.joint('Chest').y, 0.05), half = (bandHeight===undefined?.036:.015+bandHeight*.075) * size;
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

  const tails = new Sheet(), at = 0.62, broad = tail !== undefined, long = broad ? [lerp(0.3, 0.72, tail)] : [0.34, 0.27];
  long.forEach((length, k) => {
    const rows = broad ? 30 : 18, columns = broad ? 20 : 6, turn = broad ? 0.66 : at + (k ? 0.17 : -0.12);
    let out = 0;
    tails.weave(Array.from({ length: rows + 1 }, (_, r) => {
      const t = r / rows, y = middle + 0.004 - t * length * size;
      const spread = broad ? lerp(0.17, 0.44, t ** 0.8) : lerp(0.1, 0.17, smoothstep(t, 0, 0.5));
      const across = Array.from({ length: columns + 1 }, (_, c) => turn + (c / columns - 0.5) * spread * 2 + 0.05 * Math.sin(t * 3 + k));
      const found = around(y, angles);
      const reach = across.map((a) => {
        let near = 0;
        angles.forEach((b, c) => { if (Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.16) near = Math.max(near, found[c]!); });
        return near;
      });
      // Hangs straight down from the band and over whatever stands out below it.
      out = Math.max(out, ...reach);
      // Gathered at the knot, the cloth opens into deeper pleats toward the hem.
      const pleat = broad ? lerp(0.004, 0.016, t) : 0.003, waves = broad ? 3 : 1;
      return across.map((a, c) => {
        d.set(Math.sin(a), 0, Math.cos(a));
        const p = d.clone().multiplyScalar(out + 0.016 + k * 0.007 + pleat * Math.sin((c / columns) * 2 * Math.PI * waves)).setY(y - (broad ? 0.05 * t * (c / columns) : r === rows ? 0.012 * (c / columns) : 0));
        return tails.add(p, trunk.nearest(p).anchor, d, { part: 'tail' + k, s: a * 0.13, t: y }, [c / columns, t]);
      });
    }), false);
  });
  coat.dispose();
  return { band, tails };
}

/** A strip of cloth tied around an upper arm over the sleeve, with a knot and two short ends on the outside. */
export function cutArmband(cut: TopCut, body: BodyForm, side: 'left' | 'right'): Sheet {
  const name = side === 'left' ? 'Left' : 'Right', s = side === 'left' ? 1 : -1;
  const joint = body.joint(name + 'UpperArm'), elbow = body.joint(name + 'LowerArm'), size = joint.y / 1.253;
  const along = elbow.clone().sub(joint).normalize(), length = joint.distanceTo(elbow);
  const front = new V(0, 0, 1).addScaledVector(along, -along.z).normalize(), outside = new V().crossVectors(along, front).normalize();
  if (outside.x * s < 0) outside.negate();
  const all = cut.sheet.triangles(), own: number[] = [];
  for (let i = 0; i < all.length; i += 3) if ([0, 1, 2].every((k) => cut.sheet.chart[all[i + k]!]!.part === name)) own.push(all[i]!, all[i + 1]!, all[i + 2]!);
  const sleeve = own.length ? new Surface(cut.sheet.position.flatMap((p) => [p.x, p.y, p.z]), own) : null;
  const band = new Sheet(), N = 32, R = 8, at = 0.66 * length, half = 0.03 * size, d = new V();
  const way = (a: number) => outside.clone().multiplyScalar(Math.cos(a)).addScaledVector(front, Math.sin(a));
  const radius = (c: T.Vector3, a: number) => {
    d.copy(way(a));
    return Math.max(body.skin.exit(c, d, 0.14)?.distance ?? 0.04 * size, sleeve?.reach(c, d, 0.16)?.distance ?? 0);
  };
  const around = Array.from({ length: N }, (_, c) => (c / N) * 2 * Math.PI);
  const levels = Array.from({ length: R + 1 }, (_, r) => joint.clone().addScaledVector(along, at + lerp(-half, half, r / R)));
  const outline = around.map((a) => Math.max(...levels.map((c) => radius(c, a))));
  const put = (p: T.Vector3, n: T.Vector3, u: number, v: number) => band.add(p, body.skin.nearest(p).anchor, n, { part: 'armband', s: u * 0.3, t: v * half * 2 }, [u, v]);
  band.weave(levels.map((c, r) => around.map((a, k) => {
    const pinch = 1 - 0.35 * Math.max(0, Math.cos(a)) ** 6;
    const p = c.clone().addScaledVector(along, (0.5 - r / R) * 2 * half * (1 - pinch)).addScaledVector(way(a), outline[k]! + 0.005 + 0.0022 * Math.abs(Math.sin((r / R) * 2.5 * Math.PI + a)));
    return put(p, way(a), k / N, r / R);
  })), true);
  const middle = joint.clone().addScaledVector(along, at), rim = outline[0]! + 0.006;
  // Two pointed ends leave the knot, one up the arm and one down.
  for (const turn of [-1, 1]) {
    const run = outside.clone().multiplyScalar(0.55).addScaledVector(along, turn * 0.75).addScaledVector(front, -0.35).normalize();
    const cross = new V().crossVectors(run, front).normalize(), n = new V().crossVectors(cross, run).normalize();
    band.weave(Array.from({ length: 9 }, (_, r) => {
      const t = r / 8, width = 0.021 * size * Math.min(1, 0.4 + 1.6 * t) * (1 - smoothstep(t, 0.6, 1) * 0.92);
      return Array.from({ length: 5 }, (_, c) => {
        const p = middle.clone().addScaledVector(outside, rim).addScaledVector(run, t * 0.085 * size).addScaledVector(cross, (c / 4 - 0.5) * 2 * width).addScaledVector(n, 0.004 * Math.sin(c * 1.6 + t * 4));
        return put(p, n, c / 4, t);
      });
    }), false);
  }
  sleeve?.dispose();
  return band;
}
