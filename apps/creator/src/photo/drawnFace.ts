// Reads a drawn face without a model. The landmark detector was trained on people: with very
// large, wide-set eyes it squeezes them together, turns the face or finds nothing. Eyes, mouth and
// chin of a drawing are plain shapes on even skin, so they are measured, and a standard set of
// landmarks is bent to fit them.
import { distance, labAt, typicalColor, type Lab, type Pixels } from './color';
import { FACE_TEMPLATE } from './faceTemplate';
import { couldBeSkin, findFaceByColor, type FaceFrame, type Point } from './regions';

interface Box { x0: number; x1: number; y0: number; y1: number; size: number }
export interface DrawnShape { eyes: [Box, Box]; mouth: { x0: number; x1: number; ends: number; middle: number }; /** Null when nothing is drawn there. */ nose: Point | null; chin: Point; /** Left and right edge of the cheeks and jaw. */ sides: [Point, Point][] }

/** `rough` comes from the skin color and needs both eyes. Null unless eyes, mouth and chin are all there. */
export function measureDrawnFace(lab: Float32Array, w: number, h: number, rough: FaceFrame): DrawnShape | null {
  if (rough.eyes.length !== 2) return null;
  const [a, b] = rough.eyes as [Point, Point], apart = b.x - a.x, cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  if (apart < 16 || Math.abs(a.y - b.y) > 0.15 * apart) return null;
  const at = (x: number, y: number) => labAt(lab, Math.round(y) * w + Math.round(x)), inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w - 0.5 && y < h - 0.5;
  const gather = (x0: number, x1: number, y0: number, y1: number, keep: (c: Lab) => boolean = () => true) => {
    const out: Lab[] = [];
    for (let y = Math.round(y0); y <= y1; y++) for (let x = Math.round(x0); x <= x1; x++) if (inside(x, y) && keep(at(x, y))) out.push(at(x, y));
    return out;
  };
  // Between and below the eyes lies nothing but skin and a small nose.
  const middle = gather(cx - 0.12 * apart, cx + 0.12 * apart, cy + 0.1 * apart, cy + 0.4 * apart), plain = middle.filter(couldBeSkin);
  if (plain.length < 0.6 * middle.length || plain.length < 6) return null;
  const skin = typicalColor(plain, 0.4), above = gather(cx - 0.4 * apart, cx + 0.4 * apart, cy - 1.1 * apart, cy - 0.7 * apart), hair = above.length ? typicalColor(above) : null;
  const isSkin = (c: Lab) => distance(c, skin, 0.7) < 6.5, isHair = (c: Lab) => !!hair && distance(hair, skin) > 14 && distance(c, hair, 0.5) < 13;

  /** Connected cells that pass, starting from all that lie in the inner box. */
  const spot = (x0: number, x1: number, y0: number, y1: number, passes: (c: Lab) => boolean) => {
    const wide = Math.floor(x1) - Math.ceil(x0) + 1, tall = Math.floor(y1) - Math.ceil(y0) + 1, seen = new Uint8Array(Math.max(0, wide * tall)), all: number[][] = [];
    const ok = (k: number) => { const x = Math.ceil(x0) + (k % wide), y = Math.ceil(y0) + Math.floor(k / wide); return inside(x, y) && passes(at(x, y)); };
    for (let start = 0; start < seen.length; start++) {
      if (seen[start] || !ok(start)) continue;
      const members = [start];
      seen[start] = 1;
      for (let q = 0; q < members.length; q++) for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) {
        const x = (members[q]! % wide) + dx, y = Math.floor(members[q]! / wide) + dy, j = y * wide + x;
        if (x < 0 || y < 0 || x >= wide || y >= tall || seen[j] || !ok(j)) continue;
        seen[j] = 1;
        members.push(j);
      }
      all.push(members);
    }
    return all.map((members) => members.map((k) => ({ x: Math.ceil(x0) + (k % wide), y: Math.ceil(y0) + Math.floor(k / wide) })));
  };
  const range = (values: number[], cut: number) => { const s = values.sort((p, q) => p - q); return [s[Math.floor(cut * (s.length - 1))]!, s[Math.ceil((1 - cut) * (s.length - 1))]!] as const; };

  const eyes = [a, b].map((eye): Box | null => {
    const pixels = spot(eye.x - 0.42 * apart, eye.x + 0.42 * apart, eye.y - 0.45 * apart, eye.y + 0.45 * apart, (c) => !isSkin(c) && !isHair(c)).sort((p, q) => q.length - p.length)[0];
    if (!pixels || pixels.length < 0.03 * apart * apart) return null;
    // An eye has a dark part and either white or a color of its own.
    const colors = pixels.map(({ x, y }) => at(x, y)), dark = colors.filter((c) => c[0] < 45).length / colors.length;
    const other = colors.filter((c) => c[0] > skin[0] - 4 || (c[0] > 25 && distance(c, skin, 0) > 22 && !(hair && distance(c, hair, 0) < 10))).length / colors.length;
    if (dark < 0.08 || other < 0.08) return null;
    // Single lashes and hair lines reach further than the eye.
    const [x0, x1] = range(pixels.map((p) => p.x), 0.025), [y0, y1] = range(pixels.map((p) => p.y), 0.02);
    return { x0, x1, y0, y1, size: pixels.length };
  });
  const [left, right] = eyes;
  if (!left || !right) return null;
  const even = (p: number, q: number, least: number) => Math.min(p, q) / Math.max(p, q) > least;
  // A turned face shows one eye much narrower. Its landmarks need the depth only the detector knows.
  if (!even(left.x1 - left.x0, right.x1 - right.x0, 0.68) || !even(left.y1 - left.y0, right.y1 - right.y0, 0.68) || right.x0 <= left.x1) return null;
  const mx = (left.x0 + left.x1 + right.x0 + right.x1) / 4, span = (right.x0 + right.x1 - left.x0 - left.x1) / 2, low = Math.max(left.y1, right.y1), eyeY = (left.y0 + left.y1 + right.y0 + right.y1) / 4;

  const lines = spot(mx - 0.55 * span, mx + 0.55 * span, low + 0.04 * span, eyeY + 1.6 * span, (c) => c[0] < skin[0] - 3 && !isHair(c))
    // In a small picture a thin line fades into the skin, but somewhere it is clearly darker.
    .filter((p) => p.some((q) => at(q.x, q.y)[0] < skin[0] - 8))
    .map((p) => ({ p, x0: Math.min(...p.map((q) => q.x)), x1: Math.max(...p.map((q) => q.x)), y0: Math.min(...p.map((q) => q.y)), y1: Math.max(...p.map((q) => q.y)) }))
    .filter((l) => l.x0 < mx && l.x1 > mx && l.x1 - l.x0 > 0.12 * span && Math.abs((l.x0 + l.x1) / 2 - mx) < 0.15 * span);
  // Strands and the jaw begin higher at the sides, so what counts is where a line crosses the middle.
  const crossing = (l: (typeof lines)[number]) => Math.min(Infinity, ...l.p.filter((q) => Math.abs(q.x - mx) < 0.05 * span + 1).map((q) => q.y));
  const mouth = lines.sort((p, q) => crossing(p) - crossing(q))[0];
  // The first line across the face is the mouth. When it reaches both ends of the search it is the jaw.
  if (!mouth || mouth.x1 - mouth.x0 > 1.02 * span || mouth.y1 - mouth.y0 > 0.5 * span) return null;
  const mean = (list: Point[]) => list.reduce((s, q) => s + q.y, 0) / Math.max(1, list.length), wide = mouth.x1 - mouth.x0;
  const ends = mean(mouth.p.filter((q) => q.x < mouth.x0 + 0.12 * wide || q.x > mouth.x1 - 0.12 * wide)), centre = mean(mouth.p.filter((q) => Math.abs(q.x - (mouth.x0 + mouth.x1) / 2) < 0.12 * wide));

  // A nose is a dot or a short stroke between the eyes and the mouth.
  const nose = spot(mx - 0.14 * span, mx + 0.14 * span, eyeY + 0.12 * span, mouth.y0 - 0.06 * span, (c) => c[0] < skin[0] - 10).sort((p, q) => q.length - p.length)[0];

  const drops: number[] = [];
  for (const u of [-0.12, -0.08, -0.04, 0, 0.04, 0.08, 0.12]) for (let y = mouth.y1 + 0.06 * span; y < eyeY + 2 * span && inside(mx, y); y++) if (!isSkin(at(mx + u * span, y)) && at(mx + u * span, y)[0] < skin[0] - 6) {
    drops.push(y);
    break;
  }
  if (drops.length < 5) return null;
  const chinY = drops.sort((p, q) => p - q)[drops.length >> 1]!, unit = chinY - eyeY;
  if (unit < 0.55 * span || unit > 1.9 * span) return null;

  const sides = [0.5, 0.65, 0.8].map((level): [Point, Point] => {
    const y = eyeY + level * unit, edge = (way: 1 | -1) => {
      let last = mx + way * 0.3 * span;
      for (let x = last, gap = 0; inside(x, y) && Math.abs(x - mx) < 1.4 * span && gap < 0.05 * span; x += way) if (isSkin(at(x, y)) || (y > mouth.y0 - 2 && y < mouth.y1 + 2 && x > mouth.x0 - 3 && x < mouth.x1 + 3)) [last, gap] = [x, 0]; else gap++;
      return { x: last, y };
    };
    return [edge(-1), edge(1)];
  });
  return { eyes: [left, right], mouth: { x0: mouth.x0, x1: mouth.x1, ends, middle: centre }, nose: nose ? { x: nose.reduce((s, q) => s + q.x, 0) / nose.length, y: Math.max(...nose.map((q) => q.y)) } : null, chin: { x: mx, y: chinY }, sides };
}

/** Landmarks of the first drawn face on the figure. Without `mask` everything but the plain background is searched. */
export function readDrawnLandmarks(pixels: Pixels, lab: Float32Array, mask: Uint8Array = new Uint8Array(pixels.width * pixels.height).fill(1)): Point[] | undefined {
  for (const { frame } of findFaceByColor(pixels, lab, mask)) {
    const shape = measureDrawnFace(lab, pixels.width, pixels.height, frame);
    if (shape) return drawnLandmarks(shape);
  }
  return undefined;
}

/** The standard landmarks, bent so that eyes, mouth, cheeks and chin lie where they were measured. */
export function drawnLandmarks({ eyes: [left, right], mouth, nose, chin, sides }: DrawnShape): Point[] {
  const base = (k: number) => ({ x: FACE_TEMPLATE[3 * k]! / 1000, y: FACE_TEMPLATE[3 * k + 1]! / 1000 });
  const anchors: [number, Point][] = [];
  const middle = (e: Box) => ({ x: (e.x0 + e.x1) / 2, y: (e.y0 + e.y1) / 2 }), l = middle(left), r = middle(right), x = (l.x + r.x) / 2, y = (l.y + r.y) / 2, span = r.x - l.x, unit = chin.y - y;
  for (const [e, c, outer, inner, top, bottom, iris] of [[left, l, 33, 133, 159, 145, 468], [right, r, 263, 362, 386, 374, 473]] as const) {
    const out = e === left ? e.x0 : e.x1, into = e === left ? e.x1 : e.x0;
    anchors.push([outer, { x: out, y: c.y }], [inner, { x: into, y: c.y }], [top, { x: c.x, y: e.y0 }], [bottom, { x: c.x, y: e.y1 }], [iris, c]);
  }
  const centre = (mouth.x0 + mouth.x1) / 2, lip = 0.04 * unit;
  anchors.push([61, { x: mouth.x0, y: mouth.ends }], [291, { x: mouth.x1, y: mouth.ends }], [13, { x: centre, y: mouth.middle }], [0, { x: centre, y: mouth.middle - lip }], [17, { x: centre, y: mouth.middle + 1.6 * lip }], [152, chin]);
  // Without a mark the nose keeps its place between eyes and mouth.
  anchors.push([2, { x: nose?.x ?? x, y: nose?.y ?? y + (base(2).y / base(13).y) * (mouth.middle - y) }]);
  // Hair often covers the cheeks on one side, so both take the wider one.
  const half = (k: number) => Math.max(x - sides[k]![0].x, sides[k]![1].x - x), tall = base(152).y;
  const across = Math.max(half(0), half(1)), spread = across / (0.93 * base(454).x);
  for (const [a, b] of [[234, 454]] as const) anchors.push([a, { x: x - across / 0.93, y: y + base(a).y * spread }], [b, { x: x + across / 0.93, y: y + base(b).y * spread }]);
  for (const [a, b] of [[58, 288], [172, 397], [136, 365]] as const) {
    const level = base(a).y / tall, k = level < 0.575 ? 0 : level < 0.7 ? 1 : 2;
    anchors.push([a, { x: x - half(k), y: y + level * unit }], [b, { x: x + half(k), y: y + level * unit }]);
  }
  anchors.push([10, { x, y: y + base(10).y * span }]);
  const move = bend(anchors.map(([k]) => base(k)), anchors.map(([, p]) => p));
  return Array.from({ length: FACE_TEMPLATE.length / 3 }, (_, k) => ({ ...move(base(k)), z: (FACE_TEMPLATE[3 * k + 2]! / 1000) * spread }));
}

/** A thin plate spline: goes through every pair and bends as little as possible in between. */
function bend(from: Point[], to: Point[]): (p: Point) => Point {
  const n = from.length, size = n + 3, u = (p: Point, q: Point) => { const d = (p.x - q.x) ** 2 + (p.y - q.y) ** 2; return d ? d * Math.log(d) : 0; };
  const rows = Array.from({ length: size }, (_, i) => i < n
    ? [...from.map((q) => u(from[i]!, q)), 1, from[i]!.x, from[i]!.y, to[i]!.x, to[i]!.y]
    : [...from.map((q) => [1, q.x, q.y][i - n]!), 0, 0, 0, 0, 0]);
  for (let i = 0; i < size; i++) {
    let best = i;
    for (let k = i + 1; k < size; k++) if (Math.abs(rows[k]![i]!) > Math.abs(rows[best]![i]!)) best = k;
    [rows[i], rows[best]] = [rows[best]!, rows[i]!];
    for (let k = 0; k < size; k++) {
      const f = k === i ? 0 : rows[k]![i]! / rows[i]![i]!;
      if (f) for (let j = i; j < size + 2; j++) rows[k]![j]! -= f * rows[i]![j]!;
    }
  }
  const weights = rows.map((row, i) => [row[size]! / row[i]!, row[size + 1]! / row[i]!] as const);
  return (p) => {
    const terms = [...from.map((q) => u(p, q)), 1, p.x, p.y];
    return { x: terms.reduce((s, v, i) => s + v * weights[i]![0], 0), y: terms.reduce((s, v, i) => s + v * weights[i]![1], 0) };
  };
}
