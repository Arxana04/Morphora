// Draws flat-color test characters, so no real or copyrighted picture is needed.
import { deflateSync } from 'node:zlib';

export type RGB = readonly [number, number, number];
export const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as RGB;

export interface DrawnFace {
  size?: number;
  skin?: string;
  hair?: string;
  tip?: string;
  iris?: string;
  top?: string;
  bottom?: string;
  /** A knee-length skirt over tights, in place of trousers. */
  skirt?: { color: string; tights: string };
  /** The lowest strip of the shoes. */
  sole?: string;
  /** Bare legs under the skirt, with socks up to this height: 5 is the waist and 12.4 the ankle. */
  socks?: { color: string; from: number };
  /** One cloth in the color of the top down to a wide hem, over thin legs. */
  dress?: { band?: string; legs: string };
  shoes?: string;
  /** Cloth above the soles, and how far up it goes. The shoes are then only the sole and toe cap. */
  upper?: { color: string; from: number; to: number };
  background?: string | 'busy' | 'clear';
  cut?: 'short' | 'long' | 'spiky' | 'bald';
  /** Zoomed-out figure with arms, hands, legs and feet. */
  fullBody?: boolean;
  sleeves?: 'long' | 'short';
  /** Shaved dark sides above the ears. */
  undercut?: string;
  /** Collar and cuffs in their own color, with buttons at the side. */
  trim?: { collar: string; buttons: string };
  /** Arms straight out. */
  tPose?: boolean;
  /** Original hand illustrations with clear finger gaps or a compact palm. */
  hands?: { left: 'spread' | 'closed' | 'pointing'; right: 'spread' | 'closed' | 'pointing'; glove?: string };
}

/** Returns RGBA pixels. The eyes-to-chin distance is `unit`. */
export function drawFace({
  size = 320, skin = '#E8B99A', hair = '#5A3524', tip, iris = '#2F6FC0', top = '#B03030', bottom = '#20304A', shoes = '#181818', upper, socks, sole,
  background = '#8FB7A8', cut = 'short', fullBody = false, sleeves = 'long', undercut, trim, skirt, dress, tPose = false, hands,
}: DrawnFace = {}) {
  const width = tPose ? Math.round(size * 1.5) : size, height = fullBody ? Math.round(size * 1.5) : size;
  const data = new Uint8ClampedArray(width * height * 4);
  const unit = fullBody ? height / 15.5 : size / 6;
  const cx = width / 2, cy = fullBody ? unit * 1.9 : size * 0.42;
  const put = (x: number, y: number, [r, g, b]: RGB, a = 255) => {
    const i = (y * width + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a;
  };
  if (background !== 'clear' && background !== 'busy') {
    const paper = rgb(background);
    for (let x = 0; x < width; x++) put(x, 0, paper);
    for (let y = 1; y < height; y++) data.copyWithin(y * width * 4, 0, width * 4);
  } else for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (background === 'clear') put(x, y, [(x * 37) % 256, (y * 91) % 256, (x * y) % 256], 0); // garbage color under alpha 0
    else if (background === 'busy') put(x, y, [[40, 110, 70], [70, 90, 160], [150, 160, 60], [30, 40, 60]][((x >> 4) * 7 + (y >> 4) * 3) % 4]! as unknown as RGB);
  }
  // Shapes are tested in face units: u right, v down from between the eyes.
  const paint = (color: string, inside: (u: number, v: number) => boolean) => {
    const c = rgb(color);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (inside((x + 0.5 - cx) / unit, (y + 0.5 - cy) / unit)) put(x, y, c);
  };
  const ellipse = (u0: number, v0: number, a: number, b: number) => (u: number, v: number) => ((u - u0) / a) ** 2 + ((v - v0) / b) ** 2 <= 1;
  const box = (u0: number, v0: number, u1: number, v1: number) => (u: number, v: number) => u >= u0 && u <= u1 && v >= v0 && v <= v1;

  if (cut !== 'bald') {
    paint(hair, ellipse(0, -0.35, 0.98, 1.0));
    if (cut === 'long') {
      paint(hair, (u, v) => v > -0.35 && v < 3 && Math.abs(u) > 0.45 && Math.abs(u) < 1.0);
      if (tip) paint(tip, (u, v) => v > 1.7 && v < 3 && Math.abs(u) > 0.45 && Math.abs(u) < 1.0);
    }
    if (cut === 'spiky') paint(hair, (u, v) => {
      const a = Math.atan2(-(v + 0.35), u);
      if (a < -0.3 && a > -Math.PI + 0.3) return false;
      const wave = Math.abs((((a * 6) / Math.PI) % 1 + 1) % 1 - 0.5) * 2;
      return Math.hypot(u, v + 0.35) < 0.95 + 0.75 * wave;
    });
  }
  // Neck, then clothes, so long hair in front is painted last.
  paint(skin, box(-0.3, 0.7, 0.3, 1.7));
  if (fullBody) {
    if (dress) {
      const hem = (v: number) => 1.2 + (v - 5) * 0.4;
      paint(dress.legs, (u, v) => v > 5.5 && v < 12.4 && Math.abs(u) > 0.35 && Math.abs(u) < 0.95);
      paint(top, (u, v) => v > 5 && v < 9.4 && Math.abs(u) < hem(v));
      if (dress.band) paint(dress.band, (u, v) => v > 8.2 && v < 9.4 && Math.abs(u) < hem(v));
    } else paint(skirt?.tights ?? bottom, (u, v) => v > 5.5 && v < 12.4 && Math.abs(u) > 0.12 && Math.abs(u) < 1.15);
    if (socks) paint(socks.color, (u, v) => v > socks.from && v < 12.4 && Math.abs(u) > 0.12 && Math.abs(u) < 1.15);
    if (skirt) paint(skirt.color, (u, v) => v > 5.5 && v < 8.6 && Math.abs(u) < 1.2 + (v - 5.5) * 0.28);
    paint(shoes, (u, v) => v >= 12.4 && v < 13 && Math.abs(u) > 0.12 && Math.abs(u) < 1.4);
    if (sole) paint(sole, (u, v) => v >= 12.86 && v < 13 && Math.abs(u) > 0.12 && Math.abs(u) < 1.4);
    if (upper) {
      paint(shoes, (u, v) => v > 11.8 && v < 13 && Math.abs(u) > 0.12 && Math.abs(u) < 1.4);
      paint(upper.color, (u, v) => v > upper.from && v < upper.to && Math.abs(u) > 0.12 && Math.abs(u) < 1.4);
    }
    if (tPose) {
      paint(top, (u, v) => v > 1.9 && v < 2.7 && Math.abs(u) < 5.4);
      if (trim) paint(trim.collar, (u, v) => v > 1.9 && v < 2.7 && Math.abs(u) > 5 && Math.abs(u) < 5.4);
      paint(skin, (u, v) => v > 2 && v < 2.6 && Math.abs(u) >= 5.4 && Math.abs(u) < 6.6);
    } else if (!hands) paint(sleeves === 'long' ? top : skin, (u, v) => v > 1.9 && v < 6 && Math.abs(u) > 1.6 && Math.abs(u) < 2.3);
    if (!tPose && sleeves === 'short') paint(top, (u, v) => v > 1.9 && v < 2.9 && Math.abs(u) > 1.6 && Math.abs(u) < 2.3);
    if (!tPose && !hands) paint(skin, (u, v) => ellipse(1.95, 6.3, 0.4, 0.5)(Math.abs(u), v));
    if (!tPose && hands) {
      const centre = (v: number) => 1.60 + 0.20 * (v - 1.9), wrist = 5.65, mid = centre(wrist);
      paint(top, (u, v) => v > 1.85 && v < wrist + 0.06 && Math.abs(Math.abs(u) - centre(v)) < 0.28);
      for (const sign of [-1, 1] as const) {
        const pose = sign > 0 ? hands.left : hands.right;
        paint(hands.glove ?? skin, (u, v) => {
          if (sign * u < 0) return false;
          const x = (Math.abs(u) - mid) / 1.20, y = (v - wrist) / 1.20;
          if (y < 0 || y > 1) return false;
          if (pose === 'closed') return (y < 0.2 && Math.abs(x) < 0.22) || (x / 0.43) ** 2 + ((y - 0.52) / 0.48) ** 2 <= 1;
          if (pose === 'pointing') return (y < 0.6 && Math.abs(x) < 0.32) || (y > 0.5 && Math.abs(x - 0.12) < 0.075);
          return (y < 0.44 && Math.abs(x) < 0.35) || [-0.37, -0.12, 0.12, 0.37].some((p, i) => Math.abs(x - p) < 0.077 && y > 0.35 && y < 1 - (i === 0 ? 0.07 : 0));
        });
      }
    }
    paint(top, box(-1.6, 1.6, 1.6, 6));
    if (trim) {
      paint(trim.collar, box(-0.9, 0.95, 0.9, 1.9));
      for (const v of [2.6, 3.4, 4.2]) paint(trim.buttons, ellipse(0.8, v, 0.13, 0.13));
    }
  } else paint(top, (u, v) => v > 1.6 && Math.abs(u) < 1.2 + v * 0.35);
  paint(skin, (u, v) => ellipse(0, 0.1, 0.74, 0.92)(u, v) && (v > -0.45 || cut === 'bald'));
  if (cut === 'long') {
    paint(hair, (u, v) => v > 0 && v < (tip ? 1.7 : 3) && Math.abs(u) > 0.72 && Math.abs(u) < 1.0);
    if (tip) paint(tip, (u, v) => v > 1.7 && v < 3 && Math.abs(u) > 0.72 && Math.abs(u) < 1.0);
  }
  if (undercut) paint(undercut, (u, v) => Math.abs(u) > 0.62 && Math.abs(u) < 0.9 && v > -0.25 && v < 0.15);
  for (const side of [-1, 1]) {
    paint('#FFFFFF', ellipse(side * 0.33, 0, 0.19, 0.13));
    paint(iris, ellipse(side * 0.33, 0, 0.12, 0.13));
    paint('#101010', ellipse(side * 0.33, 0, 0.04, 0.05));
  }
  paint('#7A2E2A', box(-0.16, 0.55, 0.16, 0.6));
  return { width, height, data };
}

/** Minimal PNG encoder for upload tests. */
export function encodePng({ width, height, data }: { width: number; height: number; data: Uint8ClampedArray }): Buffer {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const chunk = (type: string, body: Buffer) => {
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4, 'latin1');
    body.copy(out, 8);
    let crc = 0xffffffff;
    for (const byte of out.subarray(4, body.length + 8)) crc = table[(crc ^ byte) & 255]! ^ (crc >>> 8);
    out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 8);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(rows, y * (width * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
