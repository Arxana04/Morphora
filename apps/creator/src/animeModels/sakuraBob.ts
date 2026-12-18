import * as T from 'three';
import type { EquippedSlotRef } from '@character-studio/shared-types';

export type Bob = NonNullable<EquippedSlotRef['bob']>;
export const controls = [
  'Length',
  'Crown volume',
  'Width',
  'Depth',
  'Front length',
  'Front curvature',
  'Part width',
  'Side projection',
  'Rear length',
  'Tip sharpness',
  'Thickness',
  'Wind',
  'Stiffness',
  'Damping',
  'Gravity',
] as const;
export const palette = Object.freeze({ Base: '#f5a5b8', Highlight: '#ffd6df', Shadow: '#b95472' });
export const sections = ['Crown', 'Front', 'Temple', 'Side', 'Upper', 'Middle', 'Nape'];
const { sin, cos, PI, abs, pow } = Math;
const smooth = T.MathUtils.smoothstep;

// Dimensions are millimetres in Sakura's bind frame. The control rings are
// shared by the authoring tools and runtime tessellator.
export function layeredBob(settings: Bob = {}, band = false) {
  const read = (key: string) => Number(settings[key] ?? 0);
  const colors = Object.entries(palette).map(([key, value]) => new T.Color(String(settings[key] ?? value)));
  const [base, light, shadow] = colors as [T.Color, T.Color, T.Color];
  const positions: number[] = [],
    rgb: number[] = [],
    flex: number[] = [],
    indices: number[] = [],
    groups: string[] = [];
  const width = 1 + 0.1 * read('Width'),
    depth = 1 + 0.1 * read('Depth'),
    thick = 1 + 0.28 * read('Thickness');
  const sharp = 1 + 0.42 * read('Tip sharpness');
  function vertex(group: string, x: number, y: number, z: number, f: number, tone: number) {
    const id = groups.length;
    groups.push(group);
    const bend = smooth(1450 - y, 0, 190);
    const fit = band ? smooth(35 - abs(z - 9), 0, 22) * smooth(y, 1310, 1370) : 0;
    const scale = 1 + 0.08 * read(group + ' width') * bend;
    x *= scale * (1 + (width - 1) * (1 - fit));
    z *= 1 + (depth - 1) * (1 - fit);
    y += read('Crown volume') * 9 * smooth(y, 1410, 1490) * (1 - fit);
    y -= bend * (16 * read('Length') + 14 * read(group + ' length'));
    if (fit > 0) {
      const r = Math.hypot(x, (y - 1371) * 0.84);
      const k = 1 - fit * Math.max(0, 1 - 106 / Math.max(1, r));
      x *= k;
      y = 1371 + (y - 1371) * k;
    }
    const c = base.clone().lerp(tone < 0 ? shadow : light, Math.min(1, abs(tone)));
    const offset = (axis: number) => read(group + ' ' + id + ' ' + axis) * 0.025;
    positions.push(x * 0.001 + offset(0), y * 0.001 + offset(1), z * 0.001 + offset(2));
    rgb.push(c.r, c.g, c.b);
    flex.push(f);
    return id;
  }
  // Rings run down the outside, returning up the inside of the crown.
  function sweep(
    n: number,
    rows: number,
    sample: (i: number, j: number) => number,
    top: number,
    bottom: () => number,
  ) {
    let prev: number[] = [];
    for (let i = 0; i < rows; i++) {
      const row = Array.from({ length: n }, (_, j) => sample(i, j));
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n;
        if (i === 0) indices.push(top, row[j]!, row[k]!);
        else indices.push(prev[j]!, row[j]!, row[k]!, prev[j]!, row[k]!, prev[k]!);
      }
      prev = row;
    }
    const end = bottom();
    for (let j = 0; j < n; j++) indices.push(prev[j]!, end, prev[(j + 1) % n]!);
  }
  const peak = 1490;
  sweep(
    96,
    32,
    (i, j) => {
      const a = (2 * PI * j) / 96,
        inner = i >= 16,
        u = (inner ? 32 - i : i + 1) / 16;
      const distance = Math.acos(cos(a));
      const part = 0.34 + 0.085 * read('Part width');
      const front = 1 - smooth(distance, 0.49, 1.18);
      const rear = smooth(distance, 1.45, 2.03);
      const arch = Math.min(1, distance / part);
      const edge = 1.067 - 0.22 * arch * (1.38 - 0.38 * arch) + 0.56 * smooth(distance, part, 0.95) + 0.39 * rear;
      const v = u * edge;
      const x = sin(a) * sin(v);
      const split = Math.exp(-pow(x / (part * 0.41), 2));
      const root = Math.exp(-pow((abs(x) - part * 0.82) / 0.24, 2));
      const growth = smooth(u, 0, 0.52);
      const lift =
        (11 * root - 7 * split) * front * growth + 4 * Math.exp(-pow((abs(x) - 0.235) / 0.21, 2)) * (1 - growth);
      const inset = inner ? 12 * thick : 0;
      // Roll the inner lip down behind each raised half of the part.
      const lip = inner ? smooth(u, 0.76, 1) * front : 0;
      const y = 1370 + (125 - inset) * cos(v) + lift - 19 * lip * arch - 3 * (1 - growth);
      const fullness = 3 * sin(v) ** 2 - rear * 10 * smooth(u, 0.58, 1);
      const fold = Math.exp(-pow((u - .48 - .16 * split) / .065, 2));
      const projection = front * growth * (10 * root - 3 * split - 3 * fold);
      return vertex(
        'Crown',
        (103 + fullness - inset) * x,
        y,
        (109 + fullness + projection - inset) * sin(v) * cos(a) - 4,
        0,
        inner ? -0.99 : 0.52 - 0.22 * u - 0.17 * (split + fold) * front * growth - 0.35 * front * smooth(u, 0.93, 1),
      );
    },
    vertex('Crown', 0, peak, -4, 0, 0.62),
    () => vertex('Crown', 0, peak - 10 * thick, -4, 0, -0.83),
  );
  type Point = [number, number, number];
  function lock(group: string, a: number, path: Point[], w: number, d: number, tone: number) {
    const curve = new T.CatmullRomCurve3(path.map((p) => new T.Vector3(...p)));
    const at = (u: number, t: number) => {
      const p = curve.getPoint(u);
      const front = group === 'Front';
      const upper = group === 'Upper';
      const spread = Math.min(1, u / (front ? 0.32 : 0.42));
      const taper = Math.max(0, (u - (upper ? 0.56 : 0.55)) / (upper ? 0.44 : 0.45));
      const shape = Math.sin((spread * PI) / 2) * pow(Math.max(0, 1 - taper ** (upper ? 1.4 : 2.1)), 1.16 * sharp);
      const l = w * shape * sin(t);
      // Bow the section across its width, keeping the inside shallow.
      const r = d * shape * thick * (cos(t) * (cos(t) > 0 ? 0.86 : 0.36) - 0.46 * sin(t) ** 2);
      const angle = front ? a * (0.2 + 0.8 * smooth(u, 0.05, 0.5)) : a;
      const f = smooth(u, 0.32, 1);
      return vertex(
        group,
        p.x + l * cos(angle) + r * sin(angle),
        p.y,
        p.z - l * sin(angle) + r * cos(angle),
        f,
        tone + 0.12 * cos(t) - 0.23 * u * u - 0.83 * Math.max(0, -cos(t)),
      );
    };
    sweep(
      12,
      11,
      (i, j) => at((i + 1) / 12, (j * PI) / 6),
      at(0, 0),
      () => at(1, 0),
    );
  }
  // Interleave the valleys of each tier with the points of the next.
  for (const [group, count, offset, tip, radius, w, tone] of [
    ['Nape', 9, 0.34, 1257, 89, 28, -0.53],
    ['Middle', 7, 0.46, 1282, 114, 36, 0.03],
    ['Upper', 5, 0.64, 1310, 126, 42, 0.43],
  ] as const) {
    for (let j = -Math.floor(count / 2); j <= Math.floor(count / 2); j++) {
      const angle = j * offset + 0.036 * sin(2.5 * j) + (group === 'Middle' ? 0.027 : 0);
      const a = PI + angle;
      const side = abs(angle) / 1.5;
      const radial = (r: number, y: number, spread = 1): Point => [
        r * sin(PI + angle * spread),
        y,
        r * cos(PI + angle * spread) - 4,
      ];
      const upper = group === 'Upper';
      const y = tip + side * (upper ? 27 : 24) + sin(j * 4) * 2 + (abs(j) % 2) * 5 - 17 * read('Rear length');
      const radiusTip = radius + (upper ? 9 * side : 0) + side * read('Side projection') * 12;
      lock(
        group,
        a,
        [
          radial(upper ? 32 : 53, upper ? 1480 : 1440, 0.78),
          radial(upper ? 81 : 72, 1430, 0.88),
          radial(radius * (upper ? 0.83 : 0.8), 1377, 0.94),
          radial(radius * (upper ? 0.92 : 0.89), (1377 + y) / 2),
          radial(radiusTip, y, upper ? 1.09 : 1.04),
        ],
        w * (1 - 0.07 * side),
        upper ? 12 : 10,
        tone,
      );
    }
  }
  for (const s of [-1, 1]) {
    const lateral = read('Side projection') * 13;
    lock(
      'Side',
      s * 1.41,
      [
        [s * 58, 1456, 20],
        [s * 91, 1402, 14],
        [s * 103, 1354, 6],
        [s * (113 + lateral), 1294, -12],
      ],
      23,
      14,
      0.28,
    );
    lock(
      'Temple',
      s * 1.13,
      [
        [s * 47, 1463, 48],
        [s * 81, 1416, 53],
        [s * 90, 1340, 39],
        [s * 91, 1274, 32],
      ],
      21,
      14,
      0.4,
    );
    lock(
      'Front',
      s * 0.71,
      [
        [s * 2, 1468, 54],
        [s * 33, 1461, 65],
        [s * 63, 1424, 79],
        [s * 78, 1362, 67],
        [s * 75, 1300, 65],
        [s * (55 - 11 * read('Front curvature')), 1237 - 18 * read('Front length') + s * 1.4, 69],
      ],
      24,
      12,
      0.48,
    );
    lock(
      'Temple',
      s * 0.52,
      [
        [s * 24, 1451, 59],
        [s * 47, 1421, 86],
        [s * 49, 1364, 85],
      ],
      12,
      9,
      0.29,
    );
  }
  const g = new T.BufferGeometry();
  g.setIndex(indices);
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  g.setAttribute('_hairflex', new T.Float32BufferAttribute(flex, 1));
  g.setAttribute(
    '_section',
    new T.Float32BufferAttribute(
      groups.map((k) => sections.indexOf(k)),
      1,
    ),
  );
  g.computeVertexNormals();
  // Blend the overlapping petals into the crown while keeping their free edges crisp.
  const normals = g.getAttribute('normal');
  const n = new T.Vector3(),
    radial = new T.Vector3();
  for (let i = 0; i < groups.length; i++) {
    const frontal = groups[i] === 'Front' || groups[i] === 'Temple';
    if (groups[i] === 'Crown' || groups[i] === 'Nape') continue;
    radial.fromArray(positions, i * 3);
    const blend = frontal ? smooth(radial.y, 1.397, 1.45) : smooth(radial.y, 1.322, 1.39);
    radial.y = (radial.y - 1.37) * 0.74;
    radial.normalize();
    n.fromBufferAttribute(normals, i);
    if (n.dot(radial) < 0) continue;
    n.lerp(radial, blend).normalize();
    normals.setXYZ(i, n.x, n.y, n.z);
    const c = base.clone().lerp(light, frontal ? 0.36 : 0.28);
    const attr = g.getAttribute('color');
    c.lerp(new T.Color().fromBufferAttribute(attr, i), 1 - blend);
    attr.setXYZ(i, c.r, c.g, c.b);
  }
  return g;
}
