import * as T from 'three';
import type { Extra, WardrobeSlot } from './nativeProfiles';

type Point = [number, number, number];
type Ring = [height: number, width: number, depth: number, centerZ?: number];
const { sin, cos, PI } = Math;
const vector = (p: Point) => new T.Vector3(...p);

// Sections use millimetres in the Anya bind frame. Positive X is anatomical left.
export function sakuraParts(slot: WardrobeSlot | Extra) {
  const parts: T.BufferGeometry[] = [];
  function add(g: T.BufferGeometry, tint: number) {
    g.deleteAttribute('uv');
    g.scale(0.001, 0.001, 0.001);
    const p = g.getAttribute('position'),
      c = new T.Color(tint);
    const colors = new T.BufferAttribute(new Float32Array(p.count * 3), 3);
    for (let i = 0; i < p.count; i++) colors.setXYZ(i, c.r, c.g, c.b);
    g.setAttribute('color', colors);
    parts.push(g);
    return g;
  }
  function surface(
    rows: number,
    tint: number,
    sample: (row: number, t: number) => Point,
    closed = true,
    count = 48,
  ) {
    const coords: number[] = [],
      faces: number[] = [];
    const stride = count + Number(!closed);
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < stride; j++) {
        coords.push(...sample(i, j / count));
        if (i) {
          if (j === count) continue;
          const a = (i - 1) * stride + j,
            b = (i - 1) * stride + ((j + 1) % stride);
          faces.push(a, b, a + stride, b, b + stride, a + stride);
        }
      }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
    g.setIndex(faces);
    g.computeVertexNormals();
    return add(g, tint);
  }
  function shell(tint: number, rings: Ring[], x = 0, split = false) {
    return surface(
      rings.length,
      tint,
      (i, t) => {
        const [y, w, d, z = 0] = rings[i]!;
        const gap = split ? 0.004 + Math.max(0, 815 - y) * 0.00042 : 0;
        const angle = gap + t * (2 * PI - 2 * gap);
        return [x + w * sin(angle), y, z + d * cos(angle)];
      },
      !split,
    );
  }
  function seam(color: number, r: number, ...path: Point[]) {
    add(new T.TubeGeometry(new T.CatmullRomCurve3(path.map(vector)), path.length * 4, r, 8), color);
  }
  function box(color: number, center: Point, size: Point) {
    add(new T.BoxGeometry(...size).translate(...center), color);
  }
  function cuff(color: number, a: Point, b: Point, r1: number, r2: number) {
    const axis = vector(b).sub(vector(a));
    const g = new T.CylinderGeometry(r2, r1, axis.length(), 32);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize()));
    add(g.translate(...vector(a).lerp(vector(b), 0.5).toArray()), color);
  }
  const steel = 0x92959d,
    pink = 0xdfc1c5,
    boot = 0x524451;
  if (slot === 'upperClothing') {
    shell(0x992b45, [
      [916, 110, 82, 5],
      [924, 111, 83, 5],
      [951, 99, 75, 5],
      [963, 101, 77, 5],
      [980, 95, 71, 5],
      [1013, 96, 74, 6],
      [1040, 99, 79, 6],
      [1050, 103, 81, 6],
      [1087, 109, 88, 7],
      [1120, 111, 90, 6],
      [1150, 103, 86, 1],
      [1180, 95, 90, -4],
      [1215, 87, 78, -7],
      [1235, 56, 56, -7],
      [1264, 44, 49, -6],
    ]);
    seam(
      steel,
      1.6,
      [48, 917, 80],
      [28, 951, 79],
      [17, 963, 83],
      [0, 984, 78],
      [0, 1040, 86],
      [0, 1050, 88],
      [0, 1087, 96],
      [0, 1120, 97],
      [0, 1150, 88],
      [0, 1180, 87],
      [0, 1215, 72],
      [0, 1235, 50],
      [0, 1264, 44],
    );
    box(steel, [0, 1220, 66], [5, 14, 4]);
    shell(0x651d34, [
      [1261, 45, 50, -6],
      [1265, 45, 50, -6],
    ]);
  }
  if (slot === 'lowerClothing') {
    shell(
      pink,
      [
        [632, 163, 100],
        [718, 160, 112],
        [785, 154, 115, -4],
        [830, 144, 105, -4],
        [875, 127, 96],
        [929, 105, 81, 4],
      ],
      0,
      true,
    );
    for (const s of [-1, 1]) {
      seam(0x37333e, 7, [158 * s, 635, 0], [153 * s, 745, 0], [138 * s, 831, 0], [104 * s, 917, 0]);
      box(pink, [139 * s, 810, 31], [31, 32, 74]);
      box(steel, [154 * s, 810, 22], [4, 34, 20]);
      box(0xbc969f, [157 * s, 810, 22], [3, 25, 12]);
    }
  }
  if (slot === 'shorts') {
    shell(0x37333e, [
      [709, 146, 95, -5],
      [808, 139, 101, -4],
      [900, 112, 83],
    ]);
    for (const s of [-1, 1])
      shell(
        0x37333e,
        [
          [589, 57, 67],
          [650, 64, 75],
          [711, 68, 78],
          [743, 68, 78],
        ],
        s * 72,
      );
  }
  if (slot === 'wraps')
    for (let j = 0; j < 4; j++) {
      const y = 563 + 19 * j,
        w = 53 + 3 * j;
      shell(
        j % 2 ? 0xd6d5d6 : 0xc3c2c4,
        [
          [y, w, w + 10],
          [y + 3, w + 2, w + 12],
          [y + 20, w + 3, w + 13],
        ],
        -72,
      );
    }
  if (slot === 'pouch') {
    box(0x292b42, [-159, 620, 0], [36, 130, 72]);
    box(0x34364d, [-178, 658, 0], [10, 55, 74]);
    add(new T.SphereGeometry(5).translate(-184, 640, 0), steel);
  }
  if (slot === 'sleeve') {
    cuff(pink, [251, 1089, -9], [295, 1057, -11], 39, 36);
    cuff(pink, [295, 1057, -11], [356, 1010, -2], 36, 33);
    cuff(0xbc969f, [351, 1014, -3], [357, 1009, -2], 34, 34);
  }
  if (slot === 'gloves')
    for (const s of [-1, 1]) {
      cuff(0x433b4b, [418 * s, 962, 7], [449 * s, 939, 11], 29, 26);
      cuff(0x362f3e, [418 * s, 962, 7], [425 * s, 957, 8], 30, 30);
    }
  if (slot === 'footwear')
    for (const s of [-1, 1]) {
      shell(
        boot,
        [
          [49, 39, 53, 9],
          [92, 34, 41],
          [103, 37, 43],
          [115, 33, 39],
          [126, 36, 40],
          [222, 41, 49, -7],
          [293, 47, 58, -13],
          [329, 48, 59, -13],
          [401, 50, 54],
          [409, 49, 53],
        ],
        72 * s,
      );
      shell(
        0x302731,
        [
          [-7, 47, 116, 69],
          [8, 48, 117, 69],
          [13, 46, 115, 69],
        ],
        72 * s,
      );
      shell(
        boot,
        [
          [9, 49, 83, 39],
          [45, 50, 82, 38],
          [70, 43, 65, 23],
          [100, 34, 41],
        ],
        72 * s,
      );
      surface(2, boot, (i, t) => [72 * s + 49 * sin(PI * (t - 0.5)), 10 + 47 * sin(PI * t), 92 + i * 38], false);
    }
  if (slot === 'protector') {
    function arch(color: number, r: number, halfAngle: number, depth: number) {
      surface(
        9,
        color,
        (i, t) => {
          const a = (2 * t - 1) * halfAngle,
            z = ((4 - i) * depth) / 4;
          return [(109 + r) * sin(a), 1371 + (129 + r) * cos(a) - (z * z) / 210, z + 9];
        },
        false,
      );
    }
    arch(0xa12d48, 3, 1.92, 23);
    arch(steel, 6, 0.48, 21);
    for (const s of [-1, 1])
      for (const z of [-3, 21]) add(new T.SphereGeometry(3).translate(s * 44, 1495, z), 0x444650);
    seam(
      0x413e46,
      1.5,
      [-13, 1505, 20],
      [-8, 1506, 5],
      [6, 1506, 3],
      [10, 1506, 12],
      [3, 1506, 16],
      [-2, 1506, 10],
      [4, 1506, 9],
    );
  }
  return parts;
}
