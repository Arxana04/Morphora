// Reads a picture of the whole figure from its side. Like a picture from behind it has no face to
// measure by, so the scale comes from the height of the figure in the front view.
import { HAIR, SKIN, UNDERCUT, type BackReading } from './back';
import { readDrawing, type Drawing } from './align/outline';
import type { FaceFrame } from './regions';
import type { Sample } from './score';

export interface ProfileReading extends Sample { drawing: Drawing; face: FaceFrame }

/** Which way a profile looks: 1 to the right, -1 to the left. The face is in front of the hair. */
export function facing({ labels, width: w, height: h, face }: Pick<BackReading, 'labels' | 'width' | 'height' | 'face'>): 1 | -1 | null {
  const at = { skin: [0, 0], hair: [0, 0] };
  for (let y = Math.max(0, Math.round(face.y - 1.2 * face.unit)); y < Math.min(h, face.y + face.unit); y++) for (let x = 0; x < w; x++) {
    const label = labels[y * w + x], own = label === SKIN ? at.skin : label === HAIR || label === UNDERCUT ? at.hair : null;
    if (Math.abs(x - face.x) > 2.5 * face.unit || !own) continue;
    own[0]! += x;
    own[1]!++;
  }
  const least = 0.1 * face.unit * face.unit;
  if (at.skin[1]! < least || at.hair[1]! < least) return null;
  const ahead = at.skin[0]! / at.skin[1]! - at.hair[0]! / at.hair[1]!;
  return Math.abs(ahead) < 0.15 * face.unit ? null : ahead > 0 ? 1 : -1;
}

/**
 * One tail tied at the back of the head. From the side open space shows between it and the neck, which loose hair never
 * leaves. Null when there is none. Lengths are in face units.
 */
export function readTail({ mask, labels, width: w, height: h, drawing: { pixels }, face }: ProfileReading): { tie: number; length: number } | null {
  const u = face.unit, hair = (i: number) => labels[i] === HAIR || labels[i] === UNDERCUT;
  let from = -1, clear = 0, low = -1;
  for (let y = Math.max(0, Math.round(face.y - 1.4 * u)); y < Math.min(h, face.y + 9 * u); y++) {
    // The rearmost piece of the row, and the gap in front of it.
    let a = 0;
    while (a < w && !mask[y * w + a]) a++;
    let b = a, own = 0;
    while (b < w && mask[y * w + b]) { own += +hair(y * w + b); b++; }
    let c = b;
    while (c < w && !mask[y * w + c]) c++;
    const isHair = own > 0.8 * (b - a) && b > a;
    if (isHair && b - a > 0.12 * u && c < w && c - b > 0.08 * u && a < pixels.x) {
      if (from < 0) from = y;
      clear++;
      low = y;
    } else if (from >= 0 && isHair && y - low < 0.4 * u) low = y;
    else if (from >= 0 && y - low > 0.15 * u) {
      if (clear > 0.6 * u) break;
      [from, clear, low] = [-1, 0, -1];
    }
  }
  // Hair that only parts from the back further down is loose.
  if (from < 0 || clear < 0.6 * u || from > face.y + 0.9 * u) return null;
  return { tie: (face.y - from) / u, length: (low - from) / u };
}

/** The outline facing to the right, which is how the character is drawn from its side. Null when that cannot be told. */
export function readProfile(reading: BackReading): ProfileReading | null {
  const way = facing(reading);
  if (!way) return null;
  const { width: w, height: h } = reading;
  let { lab, mask, labels, face } = reading;
  if (way < 0) {
    const from = (i: number) => ((i / w) | 0) * w + w - 1 - (i % w);
    lab = Float32Array.from(lab, (_, k) => reading.lab[3 * from((k / 3) | 0) + (k % 3)]!);
    mask = Uint8Array.from(mask, (_, i) => reading.mask[from(i)]!);
    labels = Uint8Array.from(labels, (_, i) => reading.labels[from(i)]!);
    face = { ...face, x: w - 1 - face.x };
  }
  const drawing = readDrawing(mask, Uint8Array.from(labels, (v) => +(v === HAIR || v === UNDERCUT)), w, h, face);
  return drawing && { width: w, height: h, lab, mask, labels, drawing, face };
}
