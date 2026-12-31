import { fieldAt, SIDE_VALUES, type SideInput } from '@character-studio/mo-engine';

/** Where the skin points of one side end up, in the region frame. */
export function movedSkin({ shape, skin }: SideInput, output: ArrayLike<number>, side: number): Float64Array {
  const points = Float64Array.from(skin!.positions), out = new Float64Array(6), o = side * SIDE_VALUES;
  for (let i = 0; i < points.length; i += 3) {
    fieldAt(shape, output, o, points[i]!, points[i + 1]!, points[i + 2]!, out);
    for (let a = 0; a < 3; a++) points[i + a]! += out[a]! + output[o + 12]! * out[3 + a]!;
  }
  return points;
}

/** Volume swept between the wall plane and the skin, in cubic meters. */
export function skinVolume(points: ArrayLike<number>, triangles: ArrayLike<number>): number {
  let six = 0;
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [3 * triangles[i]!, 3 * triangles[i + 1]!, 3 * triangles[i + 2]!];
    six += points[a]! * (points[b + 1]! * points[c + 2]! - points[b + 2]! * points[c + 1]!) + points[a + 1]! * (points[b + 2]! * points[c]! - points[b]! * points[c + 2]!) + points[a + 2]! * (points[b]! * points[c + 1]! - points[b + 1]! * points[c]!);
  }
  return six / 6;
}

/** Smallest local volume ratio of the field on a grid through the region. Zero or less is a fold. */
export function smallestStretch({ shape }: SideInput, output: ArrayLike<number>, side: number, n = 14): number {
  const at = (x: number, y: number, z: number) => { const out = new Float64Array(6), o = side * SIDE_VALUES, s = output[o + 12]!; fieldAt(shape, output, o, x, y, z, out); return [x + out[0]! + s * out[3]!, y + out[1]! + s * out[4]!, z + out[2]! + s * out[5]!]; };
  const h = 1e-5; let least = Infinity;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    const f = (v: number, a: number) => shape.centre[a]! + shape.radius[a]! * ((2 * v + 1) / n - 1), z = shape.centre[2] - shape.depth * 0.5 + (shape.depth * 1.6 * k) / (n - 1), x = f(i, 0), y = f(j, 1);
    const p = at(x, y, z), cols = [at(x + h, y, z), at(x, y + h, z), at(x, y, z + h)].map((q) => q.map((v, a) => (v - p[a]!) / h)) as number[][];
    const [a, b, c] = cols as [number[], number[], number[]];
    least = Math.min(least, a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) + a[1]! * (b[2]! * c[0]! - b[0]! * c[2]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!));
  }
  return least;
}
