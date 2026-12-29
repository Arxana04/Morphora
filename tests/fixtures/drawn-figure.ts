// Whole figures drawn in code from the front, the back and both sides, with hair worn in different ways. Nothing is taken
// from a real picture. All views share one grid, as the picture model expects them.
import type { PictureSplit } from '../../apps/creator/src/puppet/picture/split';
import { splitPicture } from '../../apps/creator/src/puppet/picture/split';
import { rgb } from './drawn-face';

export type HairStyle = 'short' | 'two tails' | 'one side tail' | 'loose' | 'loose over the shoulders' | 'loose and parted at the jaw' | 'short with face strands' | 'short with wide face strands' | 'short with strands at the ears' | 'braid';
export const W = 440, H = 600, U = 40, CX = W / 2, EYES = 80;
const HAIR = '#6A3FA0', SKIN = '#E8B99A', TOP = '#2F7D5B', LEGS = '#20304A', SHOES = '#B0452C', LINE = '#4B2A78';
type Inside = (u: number, v: number) => boolean;
interface Picture { width: number; height: number; data: Uint8ClampedArray; hair: Uint8Array }

const ellipse = (u0: number, v0: number, a: number, b: number): Inside => (u, v) => ((u - u0) / a) ** 2 + ((v - v0) / b) ** 2 <= 1;
const box = (a: number, b: number, c: number, d: number): Inside => (u, v) => u >= a && u <= c && v >= b && v <= d;
/** A strand that hangs between two heights and gets thin at its end. */
const strand = (at: (v: number) => number, half: number, from: number, to: number): Inside => (u, v) => v >= from && v <= to && Math.abs(u - at(v)) <= half * Math.min(1, 0.25 + (to - v) / 0.6);

function draw(shapes: [string, Inside][]): Picture {
  const data = new Uint8ClampedArray(4 * W * H), hair = new Uint8Array(W * H);
  for (const [color, inside] of shapes) { const c = rgb(color), own = Number(color === HAIR || color === LINE); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inside((x + 0.5 - CX) / U, (y + 0.5 - EYES) / U)) { data.set([...c, 255], 4 * (y * W + x)); hair[y * W + x] = own; } }
  return { width: W, height: H, data, hair };
}
/** Tied at the side of the head, out over the shoulder and down. */
const tail = (sign: number) => { const at = (v: number) => sign * (1.2 + 0.35 * Math.min(1, Math.max(0, (v + 0.3) / 1.2))); return [[HAIR, strand(at, 0.3, -0.35, 3.4)], [LINE, strand((v) => at(v) + 0.05, 0.04, 0.2, 2.9)]] as [string, Inside][]; };
const both = (f: (sign: number) => [string, Inside][]) => [...f(1), ...f(-1)];

function hairOf(style: HairStyle): { under: [string, Inside][]; front: [string, Inside][]; back: [string, Inside][]; side: (sign: number) => [string, Inside][] } {
  const none = { under: [], front: [], back: [], side: () => [] }, sideTail: [string, Inside][] = [[HAIR, strand(() => -0.05, 0.32, -0.35, 3.4)], [LINE, strand(() => 0, 0.04, 0.2, 2.9)]];
  // Long strands beside the face. `out` moves them away from the cheek.
  const face = (out: number, depth = 0.72) => { const at = (s: number) => (v: number) => s * (0.86 + out * Math.min(1, Math.max(0, (v + 0.4) / 0.6))), own = both((s) => [[HAIR, strand(at(s), 0.13, -0.4, 2.6)]]); return { ...none, front: own, back: own, side: () => [[HAIR, strand(() => depth, 0.13, -0.4, 2.6)]] as [string, Inside][] }; };
  switch (style) {
    case 'short': return none;
    case 'two tails': return { ...none, front: both(tail), back: both(tail), side: () => sideTail };
    case 'one side tail': return { ...none, front: tail(1), back: tail(1), side: (s) => (s > 0 ? sideTail : []) };
    case 'loose': { const down: Inside = (u, v) => v > -0.35 && v < 3 && Math.abs(u) < 1; return { under: [[HAIR, down]], front: both((s) => [[HAIR, box(s > 0 ? 0.7 : -1, 0, s > 0 ? 1 : -0.7, 3)]]), back: [[HAIR, down]], side: () => [[HAIR, box(-1.05, -0.35, -0.1, 3)]] }; }
    case 'loose over the shoulders': { const own = both((s) => [[HAIR, strand(() => s * 0.8, 0.3, -0.35, 3.2)]]); return { ...none, front: own, back: own.map(([c, f]) => [c, (u, v) => v < 1.6 && f(u, v)] as [string, Inside]), side: () => [[HAIR, strand((v) => 0.1 + 0.2 * Math.min(1, Math.max(0, v)), 0.45, -0.35, 3.2)]] }; }
    // The same hair, but beside the jaw it parts into two strands with a thin line of skin between them.
    case 'loose and parted at the jaw': { const own = hairOf('loose over the shoulders'), part = box(0.2, 0.52, 0.25, 0.86); return { ...own, side: (s) => own.side(s).map(([c, f]) => [c, (u, v) => f(u, v) && !part(u, v)] as [string, Inside]) }; }
    case 'short with face strands': return face(0);
    case 'short with wide face strands': return face(0.45);
    case 'short with strands at the ears': return face(0.45, 0.1);
    case 'braid': { const lock = face(0); return { ...none, front: lock.front, back: [[HAIR, strand(() => 0, 0.27, 0.4, 4)]], side: () => [[HAIR, strand((v) => -0.95 - 0.1 * Math.min(1, Math.max(0, v)), 0.2, 0.2, 4)], ...lock.side()] }; }
  }
}

export interface DrawnFigure { split: PictureSplit; views: { back: Picture; left: Picture; right: Picture }; front: Picture }
export function drawnFigure(style: HairStyle): DrawnFigure {
  const own = hairOf(style), skull: [string, Inside] = [HAIR, ellipse(0, -0.35, 0.98, 1)], neck: [string, Inside] = [SKIN, box(-0.3, 0.7, 0.3, 1.8)];
  const wear: [string, Inside][] = [[LEGS, (u, v) => v > 5.5 && v < 12 && Math.abs(u) > 0.12 && Math.abs(u) < 1.15], [SHOES, (u, v) => v >= 11.9 && v < 12.4 && Math.abs(u) > 0.12 && Math.abs(u) < 1.25], [TOP, (u, v) => v > 1.9 && v < 6 && Math.abs(u) > 1.75 && Math.abs(u) < 2.3], [SKIN, (u, v) => ellipse(2.02, 6.2, 0.28, 0.45)(Math.abs(u), v)], [TOP, (u, v) => v > 1.6 && v < 6 && Math.abs(u) < Math.min(1.6, 0.5 + (v - 1.6) * 5)], [TOP, (u, v) => v > 1.8 && v < 2.6 && Math.abs(u) < 2.2]];
  const eyes: [string, Inside][] = [-1, 1].flatMap((s) => [['#FFFFFF', ellipse(s * 0.33, 0, 0.19, 0.13)], ['#2F6FC0', ellipse(s * 0.33, 0, 0.12, 0.13)], ['#101010', ellipse(s * 0.33, 0, 0.04, 0.05)], ['#402060', box(s * 0.33 - 0.18, -0.32, s * 0.33 + 0.18, -0.27)]] as [string, Inside][]);
  const faceShape = ellipse(0, 0.1, 0.74, 0.92), front = draw([...own.under, skull, neck, ...wear, [SKIN, (u, v) => faceShape(u, v) && v > -0.45], ...eyes, ['#7A2E2A', box(-0.16, 0.55, 0.16, 0.6)], ...own.front]);
  const back = draw([neck, ...wear, skull, ...own.back]);
  const side = (sign: number) => draw([[LEGS, box(-0.5, 5.5, 0.5, 12)], [SHOES, box(-0.5, 11.9, 0.95, 12.4)], [SKIN, box(-0.28, 0.7, 0.28, 1.8)], [TOP, box(-0.6, 1.6, 0.6, 6)], [SKIN, (u, v) => ellipse(0.1, 0.1, 0.85, 0.92)(u, v) && v > -0.45], [HAIR, (u, v) => ellipse(0, -0.35, 1.05, 1)(u, v) && (v < -0.4 || u < 0.35)], ...own.side(sign)]);
  return { split: splitPicture({ art: front, figure: Uint8Array.from(front.hair, (_, i) => Number(front.data[4 * i + 3]! > 0)), hair: front.hair, face: points(), clear: true }), front, views: { back, left: side(1), right: side(-1) } };
}

/** The face points a model would read from the drawing. Only those the splitter asks for are placed. */
function points(): { x: number; y: number; z: number }[] {
  const out = Array.from({ length: 478 }, () => ({ x: CX, y: EYES + 0.3 * U, z: 0 })), put = (k: number, u: number, v: number) => { out[k] = { x: CX + u * U, y: EYES + v * U, z: 0 }; };
  const ring = (ids: number[], u0: number, v0: number, a: number, b: number, from: number, to: number) => ids.forEach((k, i) => { const t = from + ((to - from) * i) / (ids.length - 1); put(k, u0 + a * Math.cos(t), v0 + b * Math.sin(t)); });
  ring([454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234], 0, 0.1, 0.74, 0.92, 0, Math.PI);
  ring([33, 246, 161, 160, 159, 158, 157, 173, 133], -0.33, 0, 0.19, 0.13, Math.PI, 2 * Math.PI); ring([33, 7, 163, 144, 145, 153, 154, 155, 133], -0.33, 0, 0.19, 0.13, Math.PI, 0);
  ring([362, 398, 384, 385, 386, 387, 388, 466, 263], 0.33, 0, 0.19, 0.13, Math.PI, 2 * Math.PI); ring([362, 382, 381, 380, 374, 373, 390, 249, 263], 0.33, 0, 0.19, 0.13, Math.PI, 0);
  [70, 63, 105, 66, 107].forEach((k, i) => put(k, -0.51 + 0.09 * i, -0.32)); [46, 53, 52, 65, 55].forEach((k, i) => put(k, -0.51 + 0.09 * i, -0.27)); [336, 296, 334, 293, 300].forEach((k, i) => put(k, 0.15 + 0.09 * i, -0.32)); [285, 295, 282, 283, 276].forEach((k, i) => put(k, 0.15 + 0.09 * i, -0.27));
  ring([61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291], 0, 0.575, 0.16, 0.03, Math.PI, 2 * Math.PI); ring([291, 375, 321, 405, 314, 17, 84, 181, 91, 146, 61], 0, 0.575, 0.16, 0.03, 0, Math.PI);
  [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308].forEach((k, i) => put(k, -0.14 + 0.028 * i, 0.572)); [95, 88, 178, 87, 14, 317, 402, 318, 324].forEach((k, i) => put(k, -0.112 + 0.028 * i, 0.578));
  put(1, 0, 0.3); put(2, 0, 0.38); put(4, 0, 0.3); put(195, 0, 0.18); put(9, 0, -0.2); put(151, 0, -0.35); put(50, -0.42, 0.35); put(280, 0.42, 0.35); put(205, -0.35, 0.45); put(425, 0.35, 0.45); put(101, -0.35, 0.25); put(330, 0.35, 0.25); put(468, -0.33, 0); put(473, 0.33, 0);
  return out;
}
