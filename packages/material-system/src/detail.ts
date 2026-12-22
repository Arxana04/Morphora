// Procedural surface detail for the realistic look. Everything is generated from
// integer hashes, so the same bytes come out on every machine, and every tile
// wraps without a seam. Heights are turned into tangent-space slopes here so the
// viewport and the glTF export share one source.
import * as THREE from 'three';

export type FabricWeave = 'jersey' | 'twill' | 'fleece' | 'plain' | 'leather';
export type SurfaceKind = 'skin' | 'hair' | 'metal' | FabricWeave;

/** Chooses a physical surface from an asset's material name. */
export function surfaceKind(name: string): SurfaceKind {
  const matches: [RegExp, SurfaceKind][] = [
    [/hair/i, 'hair'],
    [/skin/i, 'skin'],
    [/metal|button|zip|buckle|steel|plate/i, 'metal'],
    [/leather|glove|sole|rubber|sandal|strap|vest|armou?r/i, 'leather'],
    [/fleece|hood|knit|sweater|slipper|flannel/i, 'fleece'],
    [/twill|denim|trouser|pants|track|gakuran|shorts/i, 'twill'],
    [/shinobi|jacket|canvas/i, 'plain'],
  ];
  return matches.find(([pattern]) => pattern.test(name))?.[1] ?? 'jersey';
}

function hash(x: number, y: number, seed: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const wrap = (v: number, n: number) => ((v % n) + n) % n;
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

type Noise = (x: number, y: number) => number;
/** Periodic value noise in [-1, 1]. Arguments are in cells; the lattice repeats after px and py. */
export function tileNoise(px: number, py: number, seed: number): Noise {
  const table = new Float32Array(px * py);
  for (let j = 0; j < py; j++) for (let i = 0; i < px; i++) table[j * px + i] = hash(i, j, seed) * 2 - 1;
  return (x, y) => {
    const xf = Math.floor(x),
      yf = Math.floor(y);
    const u = fade(x - xf),
      v = fade(y - yf);
    const x0 = wrap(xf, px),
      y0 = wrap(yf, py) * px;
    const x1 = x0 + 1 === px ? 0 : x0 + 1,
      y1 = y0 + px === px * py ? 0 : y0 + px;
    const a = table[y0 + x0]!,
      b = table[y0 + x1]!,
      c = table[y1 + x0]!,
      d = table[y1 + x1]!;
    const top = a + (b - a) * u;
    return top + (c + (d - c) * u - top) * v;
  };
}
/** Octaves of the same noise over the unit tile. */
function fractal(cells: number, octaves: number, seed: number): Noise {
  const layers = Array.from({ length: octaves }, (_, i) => tileNoise(cells << i, cells << i, seed + i));
  return (x, y) => {
    let sum = 0;
    for (let i = 0; i < octaves; i++) sum += layers[i]!(x * (cells << i), y * (cells << i)) / (2 << i);
    return sum;
  };
}

/** Nearest and second nearest feature point of a periodic jittered grid, plus the nearest point's id. */
function cells(n: number, seed: number, jitter = 0.7) {
  const px = new Float32Array(n * n),
    py = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      px[j * n + i] = 0.5 + jitter * (hash(i, j, seed) - 0.5);
      py[j * n + i] = 0.5 + jitter * (hash(i, j, seed + 7) - 0.5);
    }
  const out = { near: 0, next: 0, id: 0 };
  return (x: number, y: number) => {
    const fx = Math.floor(x * n),
      fy = Math.floor(y * n);
    let first = 99,
      second = 99,
      id = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const k = wrap(fy + j, n) * n + wrap(fx + i, n);
        const dx = fx + i + px[k]! - x * n,
          dy = fy + j + py[k]! - y * n;
        const d = dx * dx + dy * dy;
        if (d < first) {
          second = first;
          first = d;
          id = k;
        } else if (d < second) second = d;
      }
    out.near = Math.sqrt(first);
    out.next = Math.sqrt(second);
    out.id = hash(id, 0, seed + 13);
    return out;
  };
}

export interface DetailImage {
  data: Uint8Array;
  width: number;
  height: number;
}
const byte = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)));

/** RG = slope (0.5 is flat), B and A = two scalar channels in 0..1. */
function pack(size: number, relief: number, height: (x: number, y: number) => number, extra: (x: number, y: number, h: number) => [number, number]): DetailImage {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = height((x + 0.5) / size, (y + 0.5) / size);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const at = (i: number, j: number) => h[wrap(y + j, size) * size + wrap(x + i, size)]!;
      const i = 4 * (y * size + x);
      const [b, a] = extra((x + 0.5) / size, (y + 0.5) / size, at(0, 0));
      data[i] = byte(0.5 - 0.5 * relief * (at(1, 0) - at(-1, 0)));
      data[i + 1] = byte(0.5 - 0.5 * relief * (at(0, 1) - at(0, -1)));
      data[i + 2] = byte(b);
      data[i + 3] = byte(a);
    }
  return { data, width: size, height: size };
}

/** Pores and fine creases. B = cavity, A = slow pigment and oil variation. */
function skinDetail() {
  const pores = cells(46, 3, 1),
    plates = cells(34, 23, 1),
    shift = tileNoise(9, 9, 5),
    grain = fractal(24, 3, 31),
    tone = fractal(3, 4, 71);
  return pack(
    512,
    1.7,
    (x, y) => {
      const p = pores(x, y);
      const pore = -(0.25 + 0.75 * p.id) * (1 - smooth(0.06, 0.38, p.near));
      const c = plates(x + 0.012 * shift(x * 9, y * 9), y);
      return pore - 0.2 * (1 - smooth(0.02, 0.24, c.next - c.near)) + 0.5 * grain(x, y);
    },
    (x, y, h) => [smooth(-1.1, 0.1, h), 0.5 + 0.72 * tone(x, y)],
  );
}

const THREADS = 32;
function weave(kind: FabricWeave) {
  const lint = fractal(40, 3, 51),
    tone = fractal(4, 4, 91);
  let at: Noise;
  if (kind === 'leather') {
    const grain = cells(22, 61),
      wear = fractal(12, 4, 67);
    at = (x, y) => {
      const c = grain(x, y);
      return 0.75 * smooth(0.02, 0.32, c.next - c.near) + 0.35 * wear(x, y);
    };
  } else if (kind === 'fleece') {
    // Brushed fibres lying in slowly turning directions.
    const turn = tileNoise(6, 6, 81),
      fibre = tileNoise(64, 24, 83),
      nap = fractal(40, 3, 87);
    at = (x, y) => 0.75 * fibre(x * 64 + 2.2 * turn(x * 6, y * 6), y * 24) + 0.55 * nap(x, y);
  } else {
    at = (x, y) => {
      const u = x * THREADS,
        v = y * THREADS;
      const cu = Math.floor(u),
        cv = Math.floor(v);
      const fu = u - cu - 0.5,
        fv = v - cv - 0.5;
      const fuzz = 0.18 * lint(x, y);
      if (kind === 'jersey') {
        // Interlocking knit columns: each stitch is a pair of leaning yarns.
        const row = wrap(v + Math.abs(fu) * 1.15, 1) - 0.5;
        const yarn = Math.sqrt(Math.max(0, 1 - 3.4 * row * row));
        return 0.75 * yarn * (0.45 + 0.55 * smooth(0, 0.16, Math.abs(fu))) * (1 - 0.6 * smooth(0.36, 0.5, Math.abs(fu))) + fuzz;
      }
      const over = kind === 'twill' ? wrap(cu + cv, 4) < 2 : wrap(cu + cv, 2) === 0;
      const across = over ? fu : fv,
        along = over ? fv : fu;
      if (kind === 'plain') return 0.8 * Math.cos(across * Math.PI) * Math.sqrt(Math.max(0, 1 - 2.6 * along * along)) + fuzz;
      const rib = Math.cos((wrap(u + v, 4) / 4 - 0.25) * 2 * Math.PI);
      return 0.5 * Math.cos(across * Math.PI) * (1 - 0.5 * along * along) + 0.3 * rib + fuzz;
    };
  }
  return pack(256, kind === 'leather' ? 1.5 : 0.85, at, (x, y, h) => [smooth(kind === 'fleece' ? -1.3 : -0.5, 0.7, h), 0.5 + (kind === 'fleece' ? 0.3 : 0.6) * tone(x, y)]);
}

/** Soft drapery: rounded ridges, warped so the repeat is hard to see. B = cavity. */
function folds() {
  const warpX = tileNoise(3, 3, 101),
    warpY = tileNoise(3, 3, 103),
    long = tileNoise(4, 3, 107),
    cross = tileNoise(3, 5, 109),
    soft = fractal(3, 2, 113),
    tone = tileNoise(4, 4, 117);
  const ridge = (n: number) => 1 - Math.sqrt(n * n + 0.018);
  return pack(
    256,
    4.2,
    (x, y) => {
      const wx = x + 0.1 * warpX(x * 3, y * 3),
        wy = y + 0.08 * warpY(x * 3, y * 3);
      return 0.55 * ridge(long(wx * 4 + wy * 4, wy * 3)) + 0.4 * ridge(cross(wx * 3, wy * 5 - wx * 5)) + 0.5 * soft(x, y);
    },
    (x, y, h) => [smooth(0.1, 0.8, h), 0.5 + 0.5 * tone(x * 4, y * 4)],
  );
}

/** Tiles across a lock in u and along it in v. R = shade, G = sideways slope, B = strand end, A = clump. */
function strands(): DetailImage {
  const width = 512,
    height = 128;
  const data = new Uint8Array(width * height * 4);
  const layers = ([[170, 0.5, 137], [68, 0.32, 139], [26, 0.3, 141]] as const).map(([n, gain, seed]) => ({ n, gain, noise: tileNoise(n, 2, seed) }));
  const wander = tileNoise(6, 3, 131),
    ends = tileNoise(128, 1, 149),
    clump = tileNoise(24, 2, 151);
  const row = new Float32Array(width);
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const w = u + 0.006 * wander(u * 6, v * 3);
      row[x] = layers.reduce((sum, l) => sum + l.gain * l.noise(w * l.n, v * 2), 0);
    }
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width,
        i = 4 * (y * width + x);
      data[i] = byte(0.5 + 0.55 * row[x]!);
      data[i + 1] = byte(0.5 - 0.75 * (row[(x + 1) % width]! - row[(x + width - 1) % width]!));
      data[i + 2] = byte(0.5 + 0.5 * ends(u * 128, 0));
      data[i + 3] = byte(0.5 + 0.5 * clump(u * 24, v * 2));
    }
  }
  return { data, width, height };
}

const images = new Map<string, DetailImage>();
export type DetailName = 'skin' | 'folds' | 'strands' | FabricWeave;
/** Pixels are cached for the session; textures are not. */
export function detailImage(name: DetailName): DetailImage {
  let image = images.get(name);
  if (!image) {
    image = name === 'skin' ? skinDetail() : name === 'folds' ? folds() : name === 'strands' ? strands() : weave(name);
    images.set(name, image);
  }
  return image;
}

export function dataTexture(image: DetailImage, name: string, repeat = true) {
  const texture = new THREE.DataTexture(image.data, image.width, image.height, THREE.RGBAFormat);
  texture.name = name;
  texture.wrapS = texture.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
/** The caller owns the returned texture and must dispose it. */
export const detailTexture = (name: DetailName) => dataTexture(detailImage(name), 'detail_' + name);

/** Metres covered by one tile, sheen, roughness and drape strength of each fabric. */
export const FABRICS: Record<Exclude<SurfaceKind, 'skin' | 'hair'>, [number, number, number, number]> = {
  jersey: [0.034, 0.1, 0.86, 0.75],
  twill: [0.03, 0.05, 0.8, 0.6],
  plain: [0.032, 0.04, 0.78, 0.6],
  fleece: [0.045, 0.2, 0.95, 0.55],
  leather: [0.04, 0, 0.5, 0.2],
  metal: [0.04, 0, 0.3, 0],
};
export const PORE_TILE = 0.062;

/** A detail tile as a glTF normal map: +X along U, +Y against V, opaque. */
export function detailNormal(name: DetailName, strength: number): DetailImage {
  const source = detailImage(name);
  const data = new Uint8Array(source.data.length);
  for (let i = 0; i < data.length; i += 4) {
    // Strands store their sideways slope in G; every other tile stores X and Y in R and G.
    const x = (source.data[i + (name === 'strands' ? 1 : 0)]! / 255 - 0.5) * 2 * strength,
      y = name === 'strands' ? 0 : (0.5 - source.data[i + 1]! / 255) * 2 * strength;
    const l = 1 / Math.hypot(x, y, 1);
    data[i] = byte(0.5 + 0.5 * x * l);
    data[i + 1] = byte(0.5 + 0.5 * y * l);
    data[i + 2] = byte(0.5 + 0.5 * l);
    data[i + 3] = 255;
  }
  return { ...source, data };
}

/** Strand brightness as a grey colour map. Encoded so that its linear mean stays close to `level`. */
export function strandShade(level = 0.8): DetailImage {
  const source = detailImage('strands');
  const data = new Uint8Array(source.data.length).fill(255);
  for (let i = 0; i < data.length; i += 4) {
    const v = Math.min(1, level * (0.62 + 0.76 * (source.data[i]! / 255)));
    data[i] = data[i + 1] = data[i + 2] = byte(v ** (1 / 2.2));
  }
  return { ...source, data };
}
