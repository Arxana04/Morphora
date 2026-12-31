import * as T from 'three';
import type { TopDesign } from '@character-studio/shared-types';
import { Surface, type Anchor, type BodyForm } from './body.js';
import { hoodRolls, sleeveFolds } from './humanoit/folds.js';
import { pressFolds, Sheet, sweep, type Fold } from './sheet.js';

const V = T.Vector3;
const { clamp, lerp, smoothstep } = T.MathUtils;

/** Half the columns around the torso, and how they split into front, underarm and back. */
const HALF = 50, FRONT = 20, NECK = 9, RISE = 15;
/** Columns 2 and 3 carry the two sides of the placket edge. */
const PLACKET = [0, 0.0085, 0.0155, 0.0175];

/** Palette entries of a top. */
export const CLOTH = 0, LINE = 1, COLLAR = 2;

export interface TopCut {
  sheet: Sheet;
  folds: Fold[];
  /** Inner cuffs that show past the sleeves. */
  cuffs: Sheet | null;
  /** Where buttons sit, by sheet vertex. */
  buttons: number[];
  /** Long toggles instead of round buttons. */
  toggles: boolean;
  /** Collar rows from the neckline up, for the head-turn weights. */
  collar: Map<number, number>;
  sleeve: Map<number, { side: 'Left' | 'Right'; reach: number }>;
  /** Center-front vertices from hem to neckline or collar top. */
  front: number[];
  hem: number;
  /** Below this height a coat hangs free of the legs. */
  crotch: number;
}

/** Convex outline: cloth spans hollows such as the spine and the gap between the legs. */
export function drapeOutline(radii: (number | null)[], angles: number[]): number[] {
  const points = radii.flatMap((r, i) => (r === null ? [] : [[Math.sin(angles[i]!) * r, Math.cos(angles[i]!) * r] as const]));
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: readonly [number, number], a: readonly [number, number], b: readonly [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: typeof sorted) => {
    const hull: (readonly [number, number])[] = [];
    for (const p of list) {
      while (hull.length > 1 && cross(hull.at(-2)!, hull.at(-1)!, p) <= 0) hull.pop();
      hull.push(p);
    }
    hull.pop();
    return hull;
  };
  const hull = [...half(sorted), ...half(sorted.reverse())];
  return radii.map((r, i) => {
    const dx = Math.sin(angles[i]!), dz = Math.cos(angles[i]!);
    let far = r ?? 0;
    for (let k = 0; k < hull.length; k++) {
      const a = hull[k]!, b = hull[(k + 1) % hull.length]!;
      const ex = b[0] - a[0], ez = b[1] - a[1], det = dx * ez - dz * ex;
      if (Math.abs(det) < 1e-9) continue;
      const t = (a[0] * ez - a[1] * ex) / det, s = (a[0] * dz - a[1] * dx) / det;
      if (t > 0 && s >= -1e-6 && s <= 1 + 1e-6) far = Math.max(far, t);
    }
    return far;
  });
}

export function cutTop(design: TopDesign, body: BodyForm, under: Surface | null, inner = false): TopCut {
  const sheet = new Sheet();
  const { skin, trunk } = body;
  const jacket = design.kind !== 'shirt', wrap = design.closure === 'wrap' && !inner, open = (design.closure === 'open' || wrap) && !inner;
  const fit = design.fit;
  const ease = inner ? 0.004 : lerp(jacket ? 0.01 : 0.007, jacket ? 0.034 : 0.036, fit);
  const shoulderJoint = body.joint('LeftUpperArm'), hips = body.joint('Hips'), spine = body.joint('Spine');
  const size = shoulderJoint.y / 1.253;
  const side = design.closure === 'side' && !inner;
  const placket = !side && !open && !inner && (jacket ? !(design.closure === 'hidden' && (design.collar === 'none' || design.collar === 'crew')) : design.closure !== 'hidden');

  // Landmarks.
  const right = new V(1, 0, 0), up = new V(0, 1, 0);
  const o = new V(), d = new V();
  const gap = lerp(0.016, 0.034, inner ? 0 : fit) * size;
  let pit = shoulderJoint.y - 0.02, pitX = 0.12, pitGap = gap;
  for (; pit > spine.y; pit -= 0.002) {
    const out = trunk.exit(o.set(0, pit, 0), right);
    if (!out) continue;
    const next = skin.exit(o.set(out.distance + 0.0005, pit, 0), right, 0.3);
    if (next && next.distance < 0.0005) continue;
    pitX = out.distance;
    pitGap = next ? next.distance : 0.05;
    if (pitGap >= gap) break;
  }
  const crotch = skin.exit(o.set(0, hips.y, 0), new V(0, -1, 0))?.point.y ?? hips.y - 0.07;
  const waist = lerp(spine.y, body.joint('Chest').y, 0.12);
  const thigh = lerp(hips.y, body.joint('LeftLowerLeg').y, 0.5), ankle = body.joint('LeftFoot').y;
  const hem = inner ? waist - 0.05 + (design.innerCrop??0)*Math.max(0,Math.min(.125*size,pit-waist-.005))
    : design.kind === 'coat' ? lerp(thigh, ankle + 0.05, design.length) : lerp(waist + 0.01, thigh + 0.02, design.length);

  // Column angles, dense at the center front for a crisp placket.
  const spread = 1.28;
  const frontAngle = T.MathUtils.degToRad(66), backAngle = T.MathUtils.degToRad(116);
  const angle = Array.from({ length: HALF + 1 }, (_, c) => {
    const start = 0.23;
    if (c < 4) return Math.asin(PLACKET[c]! / 0.1);
    if (c <= FRONT) return lerp(start, frontAngle, (c - 4) / (FRONT - 4));
    if (c <= HALF - FRONT) return lerp(frontAngle, backAngle, (c - FRONT) / (HALF - 2 * FRONT));
    return lerp(backAngle, Math.PI, (c - HALF + FRONT) / FRONT);
  });
  const N = HALF * 2, columns = open ? N + 1 : N;
  const signed = (c: number) => (c <= HALF ? c : c - N);
  const apart = 1 + 1.3 * (design.opening ?? 0);
  // A wrapped front meets below the waist and opens in a V above it.
  const partAt = (y: number) => (wrap ? (0.045 + 0.05 * (design.opening ?? 0.5)) * smoothstep(y, waist - 0.01, pit + 0.02) ** 0.8 : open ? Math.min(0.095, apart * lerp(0.075, 0.035, smoothstep(y, hem, pit + 0.12))) : 0);
  const theta = (c: number, y: number) => {
    const k = signed(c), side = k < 0 || (open && c === N) ? -1 : 1;
    let a = angle[Math.abs(k)]!;
    const cutaway = partAt(y) / 0.1;
    if (open && a < frontAngle) a = lerp(cutaway, frontAngle, a / frontAngle);
    return side * a;
  };
  const wide = (a: number) => Math.atan2(Math.sin(a) * spread, Math.cos(a));

  // Torso tube, hem to underarm.
  const rows = Math.max(6, Math.round((pit - hem) / (0.0108 * size)));
  const levels = [0, 0.0045, 0.009, ...Array.from({ length: rows }, (_, r) => lerp(0.0185, pit - hem, r / (rows - 1)))].map((h) => hem + h);
  const flat: number[][] = [];
  const reachOf: number[][] = [];
  const anchors: (Anchor | null)[][] = [];
  for (const y of levels) {
    const angles = Array.from({ length: columns }, (_, c) => wide(theta(c, y)));
    const free = y < crotch + 0.02;
    const hits = angles.map((a) => {
      o.set(0, y, 0);
      d.set(Math.sin(a), 0, Math.cos(a));
      return free ? trunk.reach(o, d, 0.35) : trunk.exit(o, d, 0.4);
    });
    const need = hits.map((hit, c) => {
      let r = hit ? hit.distance : null;
      const layer = under?.reach(o.set(0, y, 0), d.set(Math.sin(angles[c]!), 0, Math.cos(angles[c]!)), (r ?? 0.12) + 0.07);
      if (layer) r = Math.max(r ?? 0, layer.distance + 0.004 - ease * 0.55);
      return r;
    });
    const hull = drapeOutline(need, angles);
    flat.push(angles);
    reachOf.push(hull);
    anchors.push(hits.map((hit) => (free ? null : hit?.anchor ?? null)));
  }
  // Cloth falls from the chest and shoulder blades instead of following the waist inward.
  const hang = inner ? 0.05 : lerp(jacket ? 0.935 : 0.8, 0.99, fit);
  for (let r = levels.length - 2; r >= 0; r--) for (let c = 0; c < columns; c++) {
    const above = reachOf[r + 1]![c]!, own = reachOf[r]![c]!;
    if (above > own) reachOf[r]![c] = lerp(own, above, Math.pow(hang, (levels[r + 1]! - levels[r]!) / (0.05 * size)));
  }
  // Below the waist a tailored skirt falls in one straight line to the hem instead of rounding the hips.
  if (jacket && !inner && design.kind !== 'coat') {
    const turn = levels.findIndex((y) => y > waist);
    for (let c = 0; c < columns; c++) {
      let slope = -Infinity;
      for (let r = turn - 1; r >= 0; r--) slope = Math.max(slope, (reachOf[r]![c]! - reachOf[turn]![c]!) / (levels[turn]! - levels[r]!));
      // The steepest tangent from the waist, eased so the hem does not flare past the hips.
      const wide = Math.max(...reachOf.slice(0, turn).map((row) => row[c]!));
      for (let r = 0; r < turn; r++) reachOf[r]![c] = Math.min(wide, reachOf[turn]![c]! + Math.max(0, slope) * (levels[turn]! - levels[r]!));
    }
  }
  // Pattern distance from the center front, measured once around the chest.
  const chestRow = levels.length - 1;
  const arc = [0];
  for (let c = 1; c <= HALF; c++) {
    const at = (k: number) => { const a = flat[chestRow]![k]!, q = reachOf[chestRow]![k]!; return [Math.sin(a) * q, Math.cos(a) * q] as const; };
    const [x0, z0] = at(c - 1), [x1, z1] = at(c);
    arc.push(arc[c - 1]! + Math.hypot(x1 - x0, z1 - z0));
  }
  const ring: number[][] = levels.map((y, r) => {
    const flare = inner ? 0 : 0.004 * smoothstep(waist - y, -0.02, 0.16) + (design.kind === 'coat' ? (0.1 + 0.2 * (design.flare ?? 0)) * (wrap ? clamp((waist - y) / 0.8, 0, 1) : smoothstep(waist - y, 0.08, 0.8)) : 0);
    return Array.from({ length: columns }, (_, c) => {
      const a = flat[r]![c]!, k = Math.abs(signed(c));
      d.set(Math.sin(a), 0, Math.cos(a));
      // Leave room for a relaxed arm at the side seam.
      const tight = 1 - 0.55 * smoothstep(Math.abs(d.x), 0.86, 1) * smoothstep(y, hips.y, hips.y + 0.12);
      const radius = reachOf[r]![c]! + ease * tight + flare;
      const p = d.clone().multiplyScalar(radius).setY(y);
      if (k < 4 && !open) p.x = Math.sign(signed(c)) * PLACKET[k]!;
      return sheet.add(p, anchors[r]![c] ?? trunk.nearest(p).anchor, d, { part: 'torso', s: Math.sign(d.x || 1) * arc[k]!, t: y }, [c / N, (y - hem) / 1.2]);
    });
  });
  const line = (c: number) => placket && (c === 2 || c === N - 3);
  sheet.weave(ring, !open, (r, c) => (r === 0 || line(c) ? LINE : CLOTH));

  // Shoulders and neckline.
  const neck = body.joint('Neck'), zNeck = -0.008 * size;
  const neckHit = skin.exit(o.set(0, neck.y, zNeck), right, 0.2);
  const neckRadius = neckHit?.distance ?? 0.045;
  const scoop = { none: [1.75, 0.05], crew: [1.5, 0.026], stand: [1.42, 0.02], high: [1.5, 0.024], cowl: [1.72, 0.034] }[inner ? 'crew' : design.collar] as [number, number];
  const ridge = (x: number) => skin.leave(o.set(x, shoulderJoint.y - 0.03 * size, shoulderJoint.z), up, 0.4)?.point.y ?? shoulderJoint.y;
  // A wide neckline still leaves a shoulder on a narrow frame.
  const tipX = shoulderJoint.x - 0.01 * size, neckX = Math.min(neckRadius * scoop[0], tipX * 0.68), neckY = ridge(neckX);
  const tipY = ridge(tipX);
  const pad = design.kind === 'shirt' || inner ? 0 : 0.022 * size;
  // A tailored shoulder runs straight from the collar to its tip.
  const level = (x: number) => {
    const seam = clamp((x - neckX) / (tipX - neckX), 0, 1);
    return design.kind === 'shirt' || inner ? 0 : Math.max(0, lerp(neckY, tipY, seam) - ridge(x) + 0.01 * size * Math.sin((Math.PI / 2) * Math.min(1, seam * 1.4)));
  };
  const top = ring.at(-1)!;
  const panel = (c: number, side: 1 | -1, back: boolean) => {
    // c counts from the center line outward, on either face.
    const column = back ? HALF - c : c;
    const wrap = side > 0 ? column : column === 0 ? (open ? N : 0) : N - column;
    return { start: top[column === HALF ? HALF : wrap]!, wrap: column === HALF ? HALF : wrap };
  };
  const shoulderTops = new Map<string, number>();
  const neckline: { index: number; angle: number }[] = [];
  const faces: number[][][] = [];
  const armhole: Record<'1' | '-1', { front: number[]; back: number[] }> = { '1': { front: [], back: [] }, '-1': { front: [], back: [] } };
  const origin = new V(), aim = new V(), from = new V(), to = new V();
  const build = (c: number, side: 1 | -1, back: boolean): number[] => {
    const { start } = panel(c, side, back);
    const sign = back ? -1 : 1, column = [start];
    const p0 = sheet.position[start]!.clone(), x0 = Math.abs(p0.x);
    const own = arc[back ? HALF - c : c]!, ratio = c && x0 > 1e-4 ? (back ? arc[HALF]! - own : own) / x0 : 1;
    const atNeck = c < NECK;
    let bend = (c / NECK) * (Math.PI / 2);
    if (c < 4) bend = Math.min(bend, Math.asin(PLACKET[c]! / neckX));
    else if (atNeck) bend = lerp(0.36, Math.PI / 2, (c - 3) / (NECK - 3));
    const slit = open && !back ? Math.min(1.1, partAt(neckY) / neckX * (wrap ? 1 : 0.55)) : 0;
    if (atNeck) bend = lerp(slit, Math.PI / 2, bend / (Math.PI / 2));
    const seam = (c - NECK) / (FRONT - NECK);
    const xTop = atNeck ? neckX * Math.sin(bend) : lerp(neckX, tipX, seam);
    const yTop = atNeck ? neckY - (back ? 0.004 : scoop[1]) * size * Math.cos(bend) ** 1.4 : ridge(xTop);
    const raise = atNeck ? 0 : level(xTop);
    const missed = new Set<number>();
    for (let r = 1; r <= RISE; r++) {
      const t = r / RISE;
      const key = `${side}:${c}`;
      if (r === RISE && !atNeck && back) {
        column.push(shoulderTops.get(key)!);
        break;
      }
      const lift = Math.pow(t, 1.05);
      const x = lerp(x0, xTop, t) - (atNeck ? 0 : 0.007 * size * Math.sin(Math.PI * t) * seam);
      if (atNeck) {
        origin.set(x * lerp(0.9, 0.2, t), lerp(pit, yTop - 0.012 * (1 - t), lift), lerp(0, zNeck, t));
        to.set(Math.sin(bend) * 1, 0.12 * (1 - t), sign * Math.cos(bend));
      } else {
        origin.set(x, lerp(pit, yTop - 0.045 * size, lift), lerp(0, shoulderJoint.z, t));
        to.set(0, 1, 0);
      }
      from.set(0.12 * (c / FRONT), 0, sign);
      const turn = atNeck ? smoothstep(t, 0.55, 1) : smoothstep(t, 0.32, 1);
      aim.lerpVectors(from, to, turn).normalize();
      if (!atNeck && r === RISE) aim.set(0, 1, 0);
      origin.x *= side;
      aim.x *= side;
      // Beside the armpit a ray can start in open air, below the arm.
      const hit = atNeck ? skin.exit(origin, aim, 0.3) : skin.leave(origin, aim, 0.3);
      if (!hit) missed.add(r);
      const base = hit?.point ?? origin.clone().addScaledVector(aim, 0.08);
      const give = ease * lerp(1, 0.42, smoothstep(t, 0.4, 1)) + (atNeck ? 0 : pad * seam ** 2 * t);
      const p = base.clone().addScaledVector(aim, give);
      p.y += raise * smoothstep(t, 0.45, 1);
      if (c < 4 && !open) p.x = side * PLACKET[c]!;
      // The edge of a V runs straight from the waist to the neck instead of following the chest inward.
      if (wrap && atNeck && !back) p.x = side * Math.max(Math.abs(p.x), lerp(x0, xTop, t));
      const index = sheet.add(p, hit?.anchor ?? skin.nearest(p).anchor, aim,
        { part: 'torso', s: side * (back ? arc[HALF]! - x * ratio : x * ratio), t: p.y }, [((back ? HALF - c : c) * side + N) % N / N, (p.y - hem) / 1.2]);
      column.push(index);
      if (r === RISE && !atNeck) shoulderTops.set(key, index);
    }
    if (!atNeck) {
      const at = (r: number) => sheet.position[column[r]!]!;
      // A wide neck can leave the shoulder line itself without a hit. The ridge gives its height.
      if (missed.delete(RISE)) {
        const p = at(RISE);
        p.y = yTop + raise + ease * 0.42;
        Object.assign(sheet.anchor[column[RISE]!]!, skin.nearest(p).anchor);
      }
      for (const r of missed) {
        let low = r - 1, high = r + 1;
        while (missed.has(low)) low--;
        while (missed.has(high)) high++;
        const p = at(low).clone().lerp(at(high), (r - low) / (high - low));
        at(r).copy(p);
        Object.assign(sheet.anchor[column[r]!]!, skin.nearest(p).anchor);
      }
      // An even armhole and shoulder instead of the bumps of the muscles below.
      for (let pass = 0; pass < 3; pass++) {
        const even = column.map((_, r) => (r && r < RISE ? at(r).clone().multiplyScalar(2).add(at(r - 1)).add(at(r + 1)).multiplyScalar(0.25) : at(r).clone()));
        even.forEach((p, r) => at(r).copy(p));
      }
    }
    if (c <= NECK) neckline.push({ index: column.at(-1)!, angle: side * (back ? Math.PI - bend : bend) });
    return column;
  };
  for (const back of [false, true]) {
    const across: number[][] = [];
    const split = open && !back;
    const left = Array.from({ length: FRONT + 1 }, (_, c) => build(c, 1, back));
    const mirrored = Array.from({ length: FRONT + 1 }, (_, c) => (c === 0 && !split ? left[0]! : build(c, -1, back)));
    armhole['1'][back ? 'back' : 'front'] = left[FRONT]!;
    armhole['-1'][back ? 'back' : 'front'] = mirrored[FRONT]!;
    if (split) faces.push(left, mirrored);
    else {
      across.push(...mirrored.slice(1).reverse(), ...left);
      faces.push(across);
    }
  }
  for (const face of faces) sheet.weave(face, false, (column) => (placket && face === faces[0] && (column === FRONT - 3 || column === FRONT + 2) ? LINE : CLOTH));

  // Sleeves grow out of the armhole, so the shoulder seam is one surface.
  const sleeve: TopCut['sleeve'] = new Map();
  const cuffs = design.cuffColor && design.sleeve >= 0.03 && !inner ? new Sheet() : null;
  const bare = design.sleeve < 0.03;
  let begun = 0;
  for (const [side, name] of [[1, 'Left'], [-1, 'Right']] as const) {
    const a = armhole[side === 1 ? '1' : '-1'];
    const lower = Array.from({ length: HALF - 2 * FRONT - 1 }, (_, i) => FRONT + 1 + i).map((c) => top[side > 0 ? c : N - c]!);
    // Shoulder point, down the front, under the arm, up the back.
    const loop = [...a.front.slice().reverse(), ...lower, ...a.back.slice(0, -1)];
    if (bare || inner) continue;
    const M = loop.length;
    const joint = body.joint(name + 'UpperArm'), elbow = body.joint(name + 'LowerArm'), wrist = body.joint(name + 'Hand');
    const pivot = new V(side * (pitX + pitGap * 0.5), pit - 0.004 * size, joint.z);
    const upper = joint.distanceTo(elbow), fore = elbow.distanceTo(wrist), whole = upper + fore;
    const axis = (s: number) => (s < upper
      ? { p: joint.clone().lerp(elbow, s / upper), t: elbow.clone().sub(joint).normalize() }
      : { p: elbow.clone().lerp(wrist, (s - upper) / fore), t: wrist.clone().sub(elbow).normalize() });
    const first = axis(0).t;
    const begin = Math.max(0.02, pivot.clone().sub(joint).dot(first));
    begun = begin;
    const end = lerp(begin + 0.03, whole + 0.006, design.sleeve) - (cuffs ? 0.012 : 0);
    const shoulder = sheet.position[loop[0]!]!.clone().sub(pivot).setZ(0).normalize();
    const outwardEnd = new V(0, 0, 1).cross(first).normalize();
    if (outwardEnd.x * side < 0) outwardEnd.negate();
    // Heights above the underarm that lie well inside the shoulder, also when the arm is raised away from the body.
    const depth = (toward: V3) => {
      const enter = skin.exit(pivot, toward, 0.12), start = enter && enter.normal.dot(toward) < 0 ? enter.distance : 0;
      const leave = skin.exit(pivot.clone().addScaledVector(toward, start + 5e-4), toward, 0.2);
      return Math.max(0.055 * size, start + Math.min(0.034 * size, (leave?.distance ?? 0) * 0.5));
    };
    const rooted = depth(shoulder), level = depth(outwardEnd);
    const fan = 9, step = 0.0112 * size;
    const straight = Math.max(3, Math.round((end - begin) / step));
    // Angles as seen on the armhole relax to even spacing along the first rows.
    const e = new V(), f = new V();
    const seen = loop.map((i) => {
      e.copy(sheet.position[i]!).sub(pivot).addScaledVector(shoulder, -rooted);
      return Math.atan2(e.z, e.dot(shoulder));
    });
    const wanted = Array.from({ length: M }, (_, m) => {
      const even = (m / M) * 2 * Math.PI;
      let own = seen[m]!;
      while (own < even - Math.PI) own += 2 * Math.PI;
      while (own > even + Math.PI) own -= 2 * Math.PI;
      return { even, own };
    });
    const loops: number[][] = [loop];
    const radii: { center: V3; dirs: V3[]; r: number[]; anchors: (Anchor | null)[]; reach: number }[] = [];
    const stations = [
      ...Array.from({ length: fan }, (_, i) => ({ turn: (i + 1) / fan, s: begin })),
      ...Array.from({ length: straight }, (_, i) => ({ turn: 1, s: begin + ((end - begin - 0.011) * (i + 1)) / straight })),
      { turn: 1, s: end - 0.0045 }, { turn: 1, s: end },
    ];
    const locate = (turn: number, s: number, row: number) => {
      const place = axis(s);
      const center = new V();
      if (turn < 1) {
        const swing = new T.Quaternion().setFromUnitVectors(shoulder, outwardEnd);
        e.copy(shoulder).applyQuaternion(new T.Quaternion().slerp(swing, turn));
        // A close fit moves the pivot into the open air below the arm; the center must stay inside the shoulder.
        const above = pivot.clone().setZ(joint.z), roof = skin.reach(above, e, 0.14 * size)?.distance ?? Infinity;
        const target = above.addScaledVector(e, Math.min(lerp(rooted, level, turn), Math.max(0.02 * size, roof - 0.022 * size)));
        center.copy(target).setZ(joint.z);
      } else {
        const blend = smoothstep(s, begin, begin + 0.06);
        const bendAt = smoothstep(s, upper - 0.05, upper + 0.05);
        const t = first.clone().lerp(wrist.clone().sub(elbow).normalize(), bendAt).normalize();
        e.set(0, 0, 1).cross(t).normalize();
        if (e.x * side < 0) e.negate();
        const near = pivot.clone().addScaledVector(e, level).addScaledVector(first, s - begin);
        center.copy(near.lerp(place.p, blend));
      }
      f.set(0, 0, 1);
      const even = smoothstep(row, 0, 13);
      const dirs = wanted.map(({ even: g, own }) => {
        const a2 = lerp(own, g, even);
        return e.clone().multiplyScalar(Math.cos(a2)).addScaledVector(f, Math.sin(a2)).normalize();
      });
      const hits = dirs.map((v) => skin.exit(center, v, 0.16));
      return {
        center: center.clone(), dirs, reach: s / whole,
        r: hits.map((h) => h?.distance ?? 0.05 * size), anchors: hits.map((h) => h?.anchor ?? null),
      };
    };
    stations.forEach(({ turn, s }, row) => radii.push(locate(turn, s, row)));
    // A sleeve keeps its width past the elbow and narrows toward the cuff.
    for (let r = fan + 4; r < radii.length; r++) radii[r]!.r = radii[r]!.r.map((own, m) => {
      const mean = radii[r]!.r.reduce((x, y) => x + y, 0) / M;
      const round = lerp(own, mean, 0.35);
      return Math.max(round, own, lerp(own, radii[r - 1]!.r[m]!, lerp(jacket ? 0.95 : 0.86, 0.985, fit)));
    });
    radii.forEach(({ center, dirs, r, anchors: held, reach }, row) => {
      const turn = Math.min(1, (row + 1) / fan);
      loops.push(dirs.map((dir, m) => {
        // The inner side stays slim so a hanging arm does not cut into the body panel.
        const inside = smoothstep(-dir.x * side, 0.2, 0.95);
        const cuff = smoothstep(reach, 0.72, 1) * (1 - fit) * (jacket ? 0.12 : 0.35);
        const fullness=(design.sleeveVolume??0)*size*.034*(1-inside*.7)*smoothstep(reach,.12,.48)*(1-smoothstep(reach,.73,.92));
        const give = fullness + ease * lerp(0.82, 0.5, inside) * (1 - cuff) + pad * (1 - turn) * Math.max(0, dir.y);
        const p = center.clone().addScaledVector(dir, r[m]! + give);
        const index = sheet.add(p, held[m] ?? skin.nearest(p).anchor, dir,
          { part: name, s: signedTurn(m / M) * 0.05 * size, t: reach * whole - 0.03 * (1 - turn) }, [m / M, reach]);
        sleeve.set(index, { side: name, reach });
        return index;
      }));
    });
    sheet.weave(loops, true, (row) => (row === loops.length - 2 ? LINE : CLOTH));
    if (cuffs) {
      const rows = Array.from({ length: 7 }, (_, k) => {
        const s = end + lerp(-0.024, 0.021, k / 6), found = locate(1, s, 40);
        const mean = found.r.reduce((x, y) => x + y, 0) / M;
        return found.dirs.map((dir, m) => {
          const radius = lerp(found.r[m]!, mean, 0.5) + Math.max(0.0035, ease * 0.62 - 0.0045);
          const p = found.center.clone().addScaledVector(dir, Math.max(radius, found.r[m]! + 0.003));
          return cuffs.add(p, found.anchors[m] ?? skin.nearest(p).anchor, dir, { part: name, s: 0, t: s }, [m / M, k / 6]);
        });
      });
      cuffs.weave(rows, true);
    }
  }

  // Collar.
  const collar: TopCut['collar'] = new Map();
  neckline.sort((x, y) => x.angle - y.angle);
  let base = neckline.map((n) => n.index).filter((v, i, l) => l.indexOf(v) === i);
  let bends = base.map((i) => neckline.find((n) => n.index === i)!.angle);
  // An open front leaves both collar ends free.
  const front = bends.findIndex((b) => b >= 0);
  if (open) { base = [...base.slice(front), ...base.slice(0, front)]; bends = [...bends.slice(front), ...bends.slice(0, front)]; }
  const collarRows: number[][] = [base], hood: number[][] = [];
  const kind = inner ? 'crew' : design.collar;
  const roots = base.map((i) => sheet.position[i]!.clone());
  // Collars follow an even line around the neck, not the small steps of the shoulder seams.
  let even = roots.map((p) => p.y);
  if (!open) for (let pass = 0; pass < 6; pass++) even = even.map((y, m, l) => (y * 2 + l[(m + 1) % l.length]! + l[(m + l.length - 1) % l.length]!) / 4);
  const pleat = roots.map((p, m) => PLACKET.some((x) => Math.abs(Math.abs(p.x) - x) < 1e-5) && Math.cos(bends[m]!) > 0);
  const chin = chinHeight(body);
  if (kind === 'cowl') {
    const deep = lerp(0.8, 1.25, design.collarHeight) * size;
    const torso = new Surface(sheet.position.flatMap((p) => [p.x, p.y, p.z]), sheet.triangles());
    const layer = (points: (facing: number, bend: number) => readonly (readonly [number, number])[], count: number, part: string, gap: (t: number) => number, roll: number) => {
      const curves = roots.map((_, m) => new T.SplineCurve(points(Math.cos(bends[m]!), bends[m]!).map(([x, y]) => new T.Vector2(x * deep, y * deep))).getSpacedPoints(count));
      const placed = Array.from({ length: count + 1 }, (_, r) => roots.map((b, m) => {
        const bend = bends[m]!, t = r / count, q = curves[m]![r]!;
        d.set(Math.sin(bend), 0, Math.cos(bend));
        const ripple = 1 + 0.05 * Math.sin(bend * 2 + 0.7) + 0.04 * Math.sin(bend * 5 + 2);
        const rolls = roll * deep * hoodRolls(Math.abs(bend) / Math.PI, t, Math.sign(bend) || 1) * Math.sin(Math.PI * Math.min(1, t * 1.3));
        const p = b.clone().addScaledVector(d, q.x * ripple + rolls);
        p.y += q.y + (even[m]! - b.y) * Math.min(1, t * 3);
        const wall = skin.exit(o.set(0, p.y, zNeck), d, 0.16), own = Math.hypot(p.x, p.z - zNeck);
        if (wall && own < wall.distance + 0.008) p.addScaledVector(d, wall.distance + 0.008 - own);
        return p;
      }));
      // Rest on the shoulders and the back, then settle.
      const rest = () => placed.forEach((row, r) => row.forEach((p) => {
        const hit = torso.nearest(p), away = p.clone().sub(hit.point), want = gap(r / count);
        const inside = away.dot(hit.normal) < 0;
        if (hit.distance > 0.05 || (!inside && hit.distance >= want)) return;
        p.copy(hit.point).addScaledVector(inside || hit.distance < 1e-5 ? hit.normal : away.divideScalar(hit.distance), want);
      }));
      if (part === 'hood') for (let pass = 0; pass < 5; pass++) {
        rest();
        const now = placed.map((row) => row.map((p) => p.clone())), M = roots.length;
        for (let r = 1; r < count; r++) for (let m = 0; m < M; m++) {
          if (open && (m === 0 || m === M - 1)) continue;
          const mean = now[r]![(m + 1) % M]!.clone().add(now[r]![(m + M - 1) % M]!).add(now[r - 1]![m]!).add(now[r + 1]![m]!).multiplyScalar(0.25);
          placed[r]![m]!.lerp(mean, 0.3);
        }
      }
      if (part === 'hood') rest();
      const lengths = curves.map((list) => list.reduce((sum, p, k) => sum + (k ? p.distanceTo(list[k - 1]!) : 0), 0));
      return placed.map((row, r) => row.map((p, m) => {
        const t = r / count, bend = bends[m]!;
        d.set(Math.sin(bend), 0.2, Math.cos(bend));
        const held = part === 'hood' ? torsoAnchor(sheet, torso, p) : t < 0.2 ? sheet.anchor[base[m]!]! : skin.exit(o.set(0, p.y, zNeck), d.clone().setY(0).normalize(), 0.16)?.anchor ?? sheet.anchor[base[m]!]!;
        const index = sheet.add(p, held, d, { part, s: bend * neckX, t: t * lengths[m]! }, [bend / (2 * Math.PI) + 0.5, t]);
        collar.set(index, part === 'hood' ? 0 : Math.min(1, t * 1.4));
        return index;
      }));
    };
    // A tall band stands around the neck and folds back inside. It dips under the chin.
    const band = layer((facing) => {
      const front = smoothstep(facing, 0.05, 0.85), rise = Math.min(lerp(0.079, 0.058, front), Math.max(0.036, lerp(1, (chin + lerp(0, 0.016, design.collarHeight) - neckY + 0.034 * size) / deep, front)));
      return [[0, 0], [0.012, rise * 0.12], [0.017, rise * 0.45], [0.016, rise * 0.8], [0.01, rise], [0.003, rise * 0.96], [0, rise * 0.7], [-0.002, rise * 0.4]];
    }, 20, 'collar', () => 0, 0.00022);
    collarRows.push(...band.slice(1));
    hood.push(...layer((facing, bend) => {
      // Short in front, over the shoulders at the sides, and a rounded point between the shoulder blades.
      const behind = smoothstep(-facing, 0.1, 1), long = lerp(lerp(0.009, 0.022, smoothstep(facing, 0.1, 0.8)), 0.058, behind ** 1.2);
      const w = lerp(lerp(0.042, 0.026, smoothstep(facing, 0, 0.9)), 0.03, behind) + 0.002 * Math.sin(bend * 3);
      const high = lerp(0.032, 0.013, smoothstep(facing, -0.1, 0.8));
      return [[0.004, high - 0.008], [0.014, high], [w * 0.8, high * 0.7], [w, 0.002], [w * 1.02, -long * 0.5], [w * 0.92, -long], [w * 0.7, -long - 0.003], [w * 0.55, -long * 0.75], [w * 0.4, -long * 0.3]];
    }, 24, 'hood', (t) => (t < 0.7 ? 0.0135 : lerp(0.0135, 0.0045, smoothstep(t, 0.7, 0.8))), 0.0004));
    torso.dispose();
    sheet.weave(hood, !open, COLLAR);
    sheet.weave(collarRows, !open, COLLAR);
  } else if (kind !== 'none') {
    const height = kind === 'crew' ? lerp(0.012, 0.024, design.collarHeight) * size
      : kind === 'stand' ? lerp(0.022, 0.044, design.collarHeight) * size : lerp(0.045, 0.088, design.collarHeight) * size;
    const steps = Math.max(3, Math.round(height / 0.0075));
    const flare = kind === 'crew' ? -0.1 : kind === 'stand' ? 0.12 : jacket ? 0.3 : 0.02;
    for (let r = 1; r <= steps + 1; r++) {
      const t = r > steps ? 1 : (r / steps) * (1 - 0.0035 / height);
      collarRows.push(roots.map((b, m) => {
        const bend = bends[m]!, facing = Math.cos(bend);
        d.set(Math.sin(bend), 0, Math.cos(bend));
        // Dips under the chin, stands taller at the nape.
        let rise = height * (kind === 'crew' ? 1 : 1 + 0.1 * -facing);
        const limit = chin - 0.002 * size + lerp(-0.004, 0.012, design.collarHeight) * size * Number(kind === 'high');
        if (facing > -0.2 && kind !== 'crew') rise = Math.min(rise, lerp(limit + 0.02 * size, limit, smoothstep(facing, -0.2, 0.75)) - even[m]!);
        rise = Math.max(rise, 0.012);
        const p = b.clone().addScaledVector(up, rise * t + (even[m]! - b.y) * t);
        const curve = kind === 'crew' ? flare * rise * t : flare * rise * t ** 1.4 + 0.0035 * Math.sin(Math.PI * t);
        p.addScaledVector(d, curve);
        // Stand clear of the neck so the head can turn inside it.
        const wall = skin.exit(o.set(0, p.y, zNeck), d, 0.14);
        const room = kind === 'crew' ? 0.004 : jacket ? 0.012 : 0.006;
        const own = Math.hypot(p.x, p.z - zNeck);
        if (wall && own < wall.distance + room) p.addScaledVector(d, wall.distance + room - own);
        if (pleat[m] && !open) p.x = b.x;
        const index = sheet.add(p, wall?.anchor ?? sheet.anchor[base[m]!]!, d, { part: 'collar', s: bend * neckX, t: rise * t }, [bend / (2 * Math.PI) + 0.5, t]);
        collar.set(index, t);
        return index;
      }));
    }
    // Smooth the entire closed rib band in 3D, retaining the sewn base.
    // Recheck clearance after averaging so curves cannot cut through skin.
    if (kind === 'crew' && !open && !placket) {
      for (const row of collarRows.slice(1)) for (let pass = 0; pass < 3; pass++) {
        const ring = row.map(i => sheet.position[i]!.clone());
        row.forEach((i,m) => {
          const p = sheet.position[i]!;
          p.lerp(ring[(m+1)%row.length]!.clone().lerp(ring[(m+row.length-1)%row.length]!, .5), .4);
          d.set(p.x,0,p.z-zNeck);
          const radius = d.length();
          const wall = skin.exit(o.set(0,p.y,zNeck),d.normalize(),.14);
          if (wall && radius < wall.distance+.004) p.addScaledVector(d,wall.distance+.004-radius);
        });
      }
    }
    sheet.weave(collarRows, !open, (r, c) => {
      const next = (c + 1) % base.length;
      const strip = placket && pleat[c] && pleat[next] && Math.abs(Math.abs(roots[c]!.x) - Math.abs(roots[next]!.x)) < 0.003 && Math.abs(roots[c]!.x) > 0.01;
      return (r === collarRows.length - 2 && !design.collarColor) || strip ? LINE : COLLAR;
    });
  }

  // Let the cloth settle, then restore clearance.
  for (const row of [...collarRows.slice(1), ...hood]) for (const i of row) sheet.pinned.add(i);
  const straight = open || side ? [] : sheet.position.flatMap((p, i) => (sheet.chart[i]!.part !== 'Left' && sheet.chart[i]!.part !== 'Right' && Math.abs(p.x) < 0.0176 && p.z > 0 && PLACKET.some((x) => Math.abs(Math.abs(p.x) - x) < 1e-5) ? [[i, p.x] as const] : []));
  sheet.smooth(inner ? 2 : 5);
  for (const [i, x] of straight) sheet.position[i]!.x = x;
  sheet.clear(skin, inner ? 0.003 : 0.0065, (i) => collar.has(i));
  if (under) sheet.clear(under, 0.004, (i) => sheet.position[i]!.y > waist + 0.06 || sleeve.has(i));
  sheet.smooth(1, 0.4);
  for (const [i, x] of straight) sheet.position[i]!.x = x;

  const armLength = body.joint('LeftUpperArm').distanceTo(body.joint('LeftLowerArm')) + body.joint('LeftLowerArm').distanceTo(body.joint('LeftHand'));
  const middle = [...ring.map((row) => row[0]!), ...(open ? [] : faces[0]![FRONT]!.slice(1)), ...(kind === 'cowl' ? [] : collarRows.slice(1).map((row) => row[bends.indexOf(0)] ?? row[0]!))];
  const folds: Fold[] = [], buttons: number[] = [];
  if (!inner) {
    folds.push(...topFolds(design, { hem, waist, pit, size, arc: arc[HALF]!, flank: arc[HALF / 2]!, armhole: Math.max(0.02, begun), shoulder: (x) => ridge(x) + level(x), sleeveEnd: design.sleeve }));
    const closest = (part: string, s: number, t: number) => sheet.chart.reduce((best, c, i) => {
      const far = c.part === part ? Math.hypot(c.s - s, c.t - t) : Infinity;
      return far < best.far ? { far, i } : best;
    }, { far: Infinity, i: 0 }).i;
    if (side) {
      const k = size, edge = 0.092 * k, high = pit + 0.062 * k;
      folds.push({ part: 'torso', kind: 'edge', width: 0.0013, height: 0.003, path: [[edge * 0.97, hem - 0.02], ...sweep([[edge * 0.95, waist], [edge * 0.98, pit - 0.03 * k], [edge * 0.98, high - 0.012 * k]]), ...sweep([[edge * 0.95, high], [edge * 0.6, high + 0.014 * k], [edge * 0.05, high + 0.03 * k]])] });
      const low = Math.max(hem + 0.04, high - 0.09 * k);
      buttons.push(closest('torso', edge * 0.84, high - 0.012 * k), closest('torso', edge * 0.8, (high - 0.012 * k + low - 0.0) / 2 - 0.018 * k));
    }
    if (kind === 'cowl') {
      // The front flap crosses both layers, one button on each.
      const edge = -0.017 * size, deep = lerp(0.8, 1.25, design.collarHeight) * size;
      for (const part of ['collar', 'hood']) folds.push({ part, kind: 'edge', dark: true, width: 0.0014, height: -0.002, path: [[edge, -0.01], [edge, 0.085 * deep]] });
      buttons.push(closest('collar', 0.003, 0.036 * deep), closest('hood', 0.003, 0.043 * deep));
      // Cloth gathers under the band and sags toward the point of the hood.
      const shade = (part: string, side: number, path: [number, number][], width: number) => folds.push({ part, kind: 'shade', width: width * size, height: 0, path: sweep(path.map(([s, t]) => [side * (s / 0.3) * Math.PI * neckX, t * deep])) });
      shade('hood', 1, [[0.13, 0.03], [0.19, 0.05], [0.262, 0.062]], 0.0088);
      shade('hood', -1, [[0.12, 0.034], [0.185, 0.058], [0.27, 0.084]], 0.0092);
      shade('hood', 1, [[0.16, 0.075], [0.205, 0.09], [0.25, 0.112]], 0.006);
      shade('hood', 1, [[0.05, 0.045], [0.08, 0.036], [0.12, 0.042]], 0.0038);
      shade('hood', -1, [[0.045, 0.036], [0.075, 0.046], [0.11, 0.04]], 0.0038);
      shade('collar', 1, [[0.04, 0.05], [0.08, 0.034], [0.13, 0.04]], 0.0036);
      shade('collar', -1, [[0.15, 0.026], [0.2, 0.04], [0.25, 0.036]], 0.0042);
    }
    if (kind !== 'none' && kind !== 'cowl') for (const i of base) sheet.relief[i]! -= 0.0012;
    // Raised front strip with a step on either side.
    if (placket) for (const [i, x] of straight) if (Math.abs(x) < 0.0165) sheet.relief[i]! += 0.0024;
    if (design.closure === 'buttons' || (open && design.buttonColor)) {
      const top = wrap ? pit - 0.1 * size : kind === 'cowl' || kind === 'none' || kind === 'crew' ? pit + 0.06 * size : Math.max(...middle.map((i) => sheet.position[i]!.y)) - 0.018;
      const reach = Math.min(top - hem - 0.05, 0.62), count = Math.max(3, Math.round(reach / 0.085));
      for (let n = 0; n < count; n++) {
        const y = top - (n / (count - 1)) * reach;
        if (wrap) buttons.push(closest('torso', -partAt(y) - 0.026, y));
        else if (open) buttons.push(closest('torso', partAt(y) + 0.02, y));
        else buttons.push(middle.reduce((best, i) => (Math.abs(sheet.position[i]!.y - y) < Math.abs(sheet.position[best]!.y - y) ? i : best), middle[0]!));
      }
    }
    // Sleeve compression runs under the drawn creases.
    const deep = 0.001 * size * lerp(0.32, 0.75, fit) * (jacket ? 1 : 0.8);
    pressFolds(sheet, folds, ({ part, s, t }) => (part === 'Left' || part === 'Right'
      ? deep * sleeveFolds(Math.PI - s / (0.05 * size), t / armLength, part === 'Left' ? 1 : -1) : 0));
  }
  sheet.emboss();
  sheet.clear(skin, inner ? 0.0028 : 0.0045, (i) => collar.has(i));
  return { sheet, folds, cuffs, buttons, toggles: wrap, collar, sleeve, front: middle, hem, crotch };
}

/** Cloth lying on the jacket moves with the jacket below it. */
function torsoAnchor(sheet: Sheet, torso: Surface, p: T.Vector3): Anchor {
  const { v, w } = torso.nearest(p).anchor;
  return { v: v.flatMap((i) => sheet.anchor[i]!.v), w: v.flatMap((i, k) => sheet.anchor[i]!.w.map((x) => x * w[k]!)) };
}
const signedTurn = (f: number) => (f > 0.5 ? f - 1 : f) * 2 * Math.PI;

type V3 = T.Vector3;

/** Underside of the jaw at the center line. */
function chinHeight(body: BodyForm): number {
  const head = body.joint('Head'), jaw = body.joint('Jaw');
  let low = Infinity;
  for (let i = 0; i < body.count; i++) {
    const x = body.position[i * 3]!, y = body.position[i * 3 + 1]!, z = body.position[i * 3 + 2]!;
    if (Math.abs(x) < 0.02 && z > jaw.z + 0.02 && y > head.y - 0.06 && y < head.y + 0.1) low = Math.min(low, y);
  }
  return Number.isFinite(low) ? low : head.y;
}

interface Landmarks {
  hem: number; waist: number; pit: number; size: number;
  /** Pattern distance from center front to center back, and to the side seam. */
  arc: number; flank: number;
  /** Where the straight part of the sleeve begins along the arm. */
  armhole: number;
  shoulder: (x: number) => number;
  sleeveEnd: number;
}

function topFolds(design: TopDesign, { hem, waist, pit, size: k, arc, flank, armhole, shoulder, sleeveEnd }: Landmarks): Fold[] {
  const loose = lerp(0.8, 1.4, design.fit), jacket = design.kind !== 'shirt', folds: Fold[] = [];
  const add = (part: string, path: [number, number][], width: number, height: number, kind?: Fold['kind']) =>
    folds.push({ part, path: sweep(path), width: width * 0.001 * k, height: height * 0.001 * k * loose, kind });
  const y = (f: number) => lerp(waist, pit, f), low = (f: number) => lerp(waist, hem + 0.014, f);
  /** One long, tapered mark. `side` 1 is the wearer's left; the first point is the wide end. */
  const front = (side: number, path: [number, number][], width: number, height: number, kind?: Fold['kind']) => add('torso', path.map(([s, t]) => [side * s * k, t]), width, height, kind);
  const back = (side: number, path: [number, number][], width: number, height: number, kind?: Fold['kind']) => add('torso', path.map(([s, t]) => [side * (arc - s * k), t]), width, height, kind);
  // Cloth hangs from the shoulders and sweeps toward the closure.
  front(-1, [[0.134, pit + 0.078 * k], [0.09, pit + 0.036 * k], [0.026, pit + 0.012 * k]], 10, 3);
  front(1, [[0.136, pit + 0.07 * k], [0.095, pit + 0.034 * k], [0.044, pit + 0.022 * k]], 8.5, 3);
  // Pulls across the ribs, different on each side.
  front(-1, [[0.112, y(0.74)], [0.07, y(0.56)], [0.024, y(0.46)]], 7, 4.5);
  front(-1, [[0.128, y(0.4)], [0.08, y(0.32)], [0.022, y(0.13)]], 8, 5);
  front(1, [[0.142, y(0.62)], [0.098, y(0.4)], [0.026, y(0.18)]], 7, 5);
  front(1, [[0.12, y(0.86)], [0.095, y(0.7)], [0.062, y(0.61)]], 6, 0, 'shade');
  // The waist breaks, then the skirt of the garment falls open.
  front(-1, [[0.15, y(-0.1)], [0.09, y(0.0)], [0.024, y(0.07)]], 9, 5.5);
  front(1, [[0.146, y(0.02)], [0.095, y(-0.12)], [0.03, y(-0.05)]], 8, 5.5);
  if (y(-0.2) > hem + 0.07) {
    front(-1, [[0.082, low(0.3)], [0.099, low(0.62)], [0.101, low(0.95)]], 10, 4, 'rim');
    front(1, [[0.12, low(0.32)], [0.085, low(0.6)], [0.05, low(0.88)]], 6.5, 0, 'shade');
  }
  // A long light plane down each side seam.
  const seams: Fold[] = [];
  const seam = (part: string, path: [number, number][], width: number, kind: Fold['kind'] = 'rim') => seams.push({ part, path: sweep(path), width: width * k, height: 0, kind, full: true });
  for (const side of [1, -1]) {
    seam('torso', [[side * flank, pit + 0.01], [side * (flank - 0.004), y(0.5)], [side * (flank + 0.003), y(0.12)], [side * (flank - 0.003), y(-0.1)], [side * flank, low(0.5)], [side * flank, hem - 0.02]], jacket ? 0.029 : 0.012);
    // Light on the top of the shoulders, seen from behind as a yoke.
    if (jacket) seams.push({ part: 'torso', kind: 'rim', width: 0.012 * k, height: 0, path: sweep([0.07, 0.1, 0.125, 0.15].map((x) => [side * (arc - x * k * (arc / (2 * flank)) * 1.02), shoulder(x * k) - 0.004 * k] as [number, number])) });
  }
  back(1, [[0.128, y(1.0)], [0.08, y(0.82)], [0.018, y(0.74)]], 8.5, 4.5);
  back(-1, [[0.13, y(0.9)], [0.09, y(0.68)], [0.035, y(0.58)]], 8, 4.5);
  back(1, [[0.14, y(0.36)], [0.085, y(0.14)], [0.015, y(0.08)]], 9, 5);
  back(-1, [[0.142, y(0.16)], [0.09, y(0.06)], [0.02, y(0.16)]], 8.5, 5);
  back(1, [[0.03, low(0.08)], [0.06, low(0.45)], [0.068, low(0.85)]], 8, 3.5);
  back(-1, [[0.05, y(0.4)], [0.062, y(0.56)], [0.07, y(0.78)]], 6.5, 0, 'shade');
  if (design.kind === 'coat') for (const [n, s] of [0.055, 0.115, 0.2, 0.285, 0.35].entries()) {
    const low = hem + 0.012, high = lerp(hem, waist, 0.72 + 0.06 * (n % 3));
    for (const side of [1, -1]) if (s * k < arc) add('torso', [[side * s * k, low], [side * s * k * 0.99, (low + high) / 2], [side * s * k * 0.96, high]], 12, 11);
  }
  // Sleeves: s is metres from the outer side toward the front, t metres along the arm.
  const elbow = 0.262;
  for (const part of ['Left', 'Right']) {
    const swap = part === 'Left' ? 0 : 0.012;
    const line = (path: [number, number][], width: number, height: number, kind?: Fold['kind']) => {
      if (path.every(([, t]) => t < sleeveEnd * 0.5 - 0.008)) add(part, path.map(([s, t]) => [s * k, (t + swap) * k]), width, height, kind);
    };
    line([[0.09, 0.105], [0.055, 0.14], [0.03, 0.215]], 8, 4.5);
    line([[0.1, elbow - 0.006], [0.05, elbow - 0.036], [0.0, elbow - 0.09]], 8, 5.5);
    line([[0.095, elbow + 0.016], [0.045, elbow + 0.03], [-0.014, elbow + 0.012]], 7.5, 6);
    line([[0.085, elbow + 0.05], [0.045, elbow + 0.09], [0.02, elbow + 0.15]], 7.5, 4.5);
    line([[-0.09, 0.1], [-0.055, 0.135], [-0.02, 0.2]], 8, 4.5);
    line([[-0.1, elbow - 0.01], [-0.055, elbow - 0.04], [-0.01, elbow - 0.085]], 7.5, 4.5);
    line([[-0.095, elbow + 0.03], [-0.05, elbow + 0.062], [-0.02, elbow + 0.12]], 7.5, 5);
    line([[0.07, 0.462], [0.035, 0.434], [-0.012, 0.424]], 6, 4);
    seams.push({ part, kind: 'rim', width: (jacket ? 0.021 : 0.01) * k, height: 0, path: sweep([[0.01, armhole - 0.012], [0.008, 0.14 * k], [-0.003, 0.24 * k], [0.005, 0.3 * k], [0, 0.4 * k], [0, 0.66 * k]]) });
    if (jacket) seam(part, [[-0.15, armhole - 0.022], [0, armhole - 0.022], [0.15, armhole - 0.022]].map(([s, t]) => [s! * k, t!]), 0.0011, 'shade');
  }
  return [...folds.filter((f) => f.part !== 'torso' || f.path.every(([, t]) => t > hem + 0.008)), ...seams];
}
