// Reads a character image into plain numbers the studio can use. No DOM, no
// network. It describes colors and shapes only and never guesses who is pictured.
import { readHood, type BackReading } from './back';
import { distance, hexToLab, labToHex, toLab, type Pixels } from './color';
import { measureDetails, measureUndercut, type Strokes } from './details';
import { readFaceMarks, type FaceMarks } from './faceMarks';
import { measureFace, measureFlatness, measureHair, measureHairColors, measureIris, type FaceRatios, type HairColors, type HairShape } from './measure';
import { readOutfit, type OutfitReading } from './outfit';
import { findFaceByColor, findForeground, findHair, frameFromLandmarks, fromHead, skinColor, toHead, type Evidence, type FaceFrame, type Foreground, type HairRegion } from './regions';

export interface Reading<T> {
  value: T;
  /** 0 to 1. Below 0.4 treat the value as a guess. */
  confidence: number;
}

export interface PhotoAnalysis {
  sheetEyes?: ReturnType<typeof import('./headSheet').sheetEyes>;
  /** How the face and the outline were found. */
  face: { method: FaceFrame['method']; confidence: number; turned: number; tiltDegrees: number };
  outline: { method: Foreground['method']; confidence: number };
  skin: Reading<string>;
  hair: {
    found: boolean;
    base: Reading<string>;
    tip: Reading<string | null>;
    accent: Reading<string | null>;
    accentShare: number;
    /** The painted shadow color, when the hair is drawn in two tones. */
    shade: Reading<string | null>;
    /** Lengths in face units, eyes to chin. */
    shape: Reading<HairShape>;
    leaked: boolean;
    /** Much darker sides under the main hair. */
    undercut: Reading<string | null>;
  };
  brows: { color: Reading<string | null> };
  /** Brow angle and thickness and the bend of the mouth, unscaled. */
  strokes: Reading<Strokes>;
  underEye: { side: 'both'; color: string } | null;
  /** Shut eye, scar, pupil, brow slant and earrings. Null without landmarks or in a photograph. */
  marks: FaceMarks | null;
  iris: Reading<string | null>;
  /** Null when only pixels were available. */
  ratios: Reading<FaceRatios | null>;
  look: Reading<'anime' | 'realistic'>;
  outfit: OutfitReading;
  /** From pictures of the back. Lengths of the hair are below the eyes in face units, those of the hood in eye heights. */
  back: { hairline: number | null; nape: number | null; hood: { depth: number; hang: number; color: string } | null } | null;
  notes: string[];
}

export class PhotoReadError extends Error {}

const round = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;

/** The regions behind an analysis, for tests and debugging overlays. */
export interface PhotoRegions {
  width: number;
  height: number;
  foreground: Foreground;
  face: FaceFrame;
  hair: HairRegion;
  lab: Float32Array;
}

export function analyzePhoto(image: Pixels, evidence: Evidence = {}): { analysis: PhotoAnalysis; regions: PhotoRegions } {
  const { width: w, height: h } = image;
  const lab = toLab(image);
  const foreground = findForeground(image, lab, evidence.person, evidence.hair);
  if (!foreground.mask.some(Boolean)) throw new PhotoReadError('No character stands out from the background. Try an image with one clearly visible figure.');

  const read = (face: FaceFrame) => {
    const skin = skinColor(lab, w, h, face, evidence.face);
    return { face, skin, hair: findHair(image, lab, foreground.mask, face, skin.color, evidence.hair) };
  };
  let best: ReturnType<typeof read> | null = null;
  if (evidence.face) best = read(frameFromLandmarks(evidence.face));
  else {
    // Several patches can look like skin. A face has hair or a head above it.
    let high = 0;
    const rows = foreground.mask.reduce((r, v, i) => (v ? [Math.min(r[0]!, (i / w) | 0), (i / w) | 0] : r), [h, 0]);
    for (const { score, frame } of findFaceByColor(image, lab, foreground.mask)) {
      // Hands, flowers and clouds: a face sits in the upper part of the figure and is not a speck.
      const tall = rows[1]! - rows[0]!;
      if (frame.y > rows[0]! + 0.55 * tall || frame.unit < 0.03 * tall || !frame.eyes.length) continue;
      const found = read(frame);
      const value = score * (0.25 + Math.min(1, found.hair.coverage * 1.5));
      if (evidence.person && found.hair.coverage < 0.35) continue;
      if (value > high) [best, high] = [found, value];
    }
  }
  if (!best) throw new PhotoReadError('No face was found. Use an image with one face looking roughly towards the camera, not cropped or covered.');

  const { face, hair } = best;
  let { skin } = best;
  const near = evidence.closeUp;
  const nearLab = near && toLab(near.pixels), nearFace = near && frameFromLandmarks(near.face);
  if (near && nearLab && nearFace) skin = skinColor(nearLab, near.pixels.width, near.pixels.height, nearFace, near.face);

  const shape = measureHair(hair.mask, w, h, face, lab);
  const colors: HairColors | null = measureHairColors(lab, hair.mask.map((v, i) => v & foreground.core[i]!), w, h, face, shape);
  const iris = near && nearLab && nearFace
    ? measureIris(nearLab, near.pixels.width, near.pixels.height, nearFace, skin.color, near.face)
    : measureIris(lab, w, h, face, skin.color, evidence.face);
  const landmarks = near?.face ?? evidence.face;
  const ratios = landmarks ? measureFace(landmarks) : null;
  // Fine strokes need the larger head picture, whose hair mask is resampled from the figure.
  let details = null, marks: FaceMarks | null = null;
  if (landmarks) {
    const [dl, dw, dh, df] = near && nearLab && nearFace ? [nearLab, near.pixels.width, near.pixels.height, nearFace] as const : [lab, w, h, face] as const;
    let mask = hair.mask;
    if (df !== face) {
      mask = new Uint8Array(dw * dh);
      for (let i = 0; i < mask.length; i++) {
        const p = fromHead(face, ...toHead(df, i % dw, (i / dw) | 0));
        const x = Math.round(p.x), y = Math.round(p.y);
        mask[i] = x >= 0 && y >= 0 && x < w && y < h ? hair.mask[y * w + x]! : 0;
      }
    }
    const close = df !== face && near;
    if (df.unit > 60) marks = readFaceMarks(dl, dw, dh, df, landmarks, skin.color, mask, (x, y) => {
      if (!close) return !!foreground.mask[y * w + x];
      const p = fromHead(face, ...toHead(df, x, y)), i = Math.round(p.y) * w + Math.round(p.x);
      return !!foreground.mask[i];
    });
    if (df.unit > 45) details = measureDetails(dl, dw, dh, df, landmarks, skin.color, mask);
  }
  let undercut = colors ? measureUndercut(lab, foreground.core, w, h, face, skin.color, colors.base) : null;
  const outfit = readOutfit(lab, foreground, hair.mask, w, h, face, skin.color);

  // Loose strands over the shoulders are hair, not a second clothing color.
  if (colors) outfit.topColors = outfit.topColors.filter((s, i) => i === 0 || Math.min(distance(s.color, colors.base), distance(s.color, colors.tip)) > 14);

  const steady = Math.max(0.1, 1 - 1.2 * face.turn);
  const hairTrust = hair.colors.length ? Math.min(1, 0.35 + hair.coverage) * foreground.confidence * (evidence.face ? 1 : 0.7) : 0;
  const notes: string[] = [];
  if (face.method === 'skin area') notes.push('The face was located by color only. Check the skin and hair colors before applying.');
  if (face.turn > 0.35) notes.push('The face is turned away, so face proportions are mostly left at the default.');
  if (Math.abs(face.roll) > 0.3) notes.push('The head is tilted. Hair volume and parting are approximate.');
  if (!hair.colors.length) notes.push('No hair was recognized. Add a clear front view to reconstruct hair.');
  if (hair.leaked) notes.push('Hair and clothing have similar colors, so hair length below the neck could not be measured.');
  if (foreground.method === 'busy background') notes.push('The background is busy. Hair and clothing may include background colors.');
  if (!outfit.design.bottom) notes.push('The legs are not visible, so the current bottoms stay.');

  // Drawn faces have larger eyes and flatter shading than photographs.
  const eyes = ratios?.eyeSize;
  const flat = near && nearLab && nearFace ? measureFlatness(nearLab, near.pixels.width, near.pixels.height, nearFace) : measureFlatness(lab, w, h, face);
  // Small eyes are common in drawings of grown men. Skin of one even color is not found in photographs.
  const drawn = eyes === undefined ? 0.7 : flat > 0.45 ? 0.9 : Math.min(1, Math.max(0, (eyes - 0.29) * 5 + Math.min(1, flat * 6) * 0.6));
  // In photographs that is only shadow.
  if (drawn < 0.5) undercut = marks = null;
  return {
    regions: { width: w, height: h, foreground, face, hair, lab },
    analysis: {
      face: { method: face.method, confidence: round(face.confidence), turned: round(face.turn), tiltDegrees: Math.round((face.roll * 180) / Math.PI) },
      outline: { method: foreground.method, confidence: round(foreground.confidence) },
      skin: { value: labToHex(skin.color), confidence: round(skin.confidence * (evidence.face ? 1 : 0.7)) },
      hair: {
        found: !!colors,
        base: { value: colors ? labToHex(colors.base) : '#4A3A32', confidence: round(colors ? hairTrust : 0) },
        tip: { value: colors?.tipShare && !hair.leaked ? labToHex(colors.tip) : null, confidence: round(hairTrust * 0.8) },
        accent: { value: colors?.accent ? labToHex(colors.accent) : null, confidence: round(hairTrust * 0.6) },
        accentShare: colors?.accentShare ?? 0,
        shade: { value: colors?.shade && drawn >= 0.5 ? labToHex(colors.shade) : null, confidence: round(colors?.shade ? hairTrust * 0.7 : 0) },
        shape: { value: shape, confidence: round(colors ? hairTrust * (0.5 + 0.4 * steady) * (hair.leaked ? 0.6 : 1) : 0) },
        leaked: hair.leaked,
        undercut: { value: undercut ? labToHex(undercut) : null, confidence: round(undercut ? hairTrust * 0.8 : 0) },
      },
      brows: { color: { value: details?.browColor ? labToHex(details.browColor) : null, confidence: round(details?.browColor ? 0.7 * steady : 0) } },
      strokes: { value: details?.strokes ?? { browAngle: null, browThickness: null, mouthCurve: null }, confidence: round(details ? 0.6 * steady : 0) },
      underEye: details?.underEye ? { side: details.underEye.side, color: labToHex(details.underEye.color) } : null,
      marks,
      iris: { value: iris ? labToHex(iris.color) : null, confidence: round(iris?.confidence ?? 0) },
      ratios: { value: ratios, confidence: ratios ? round(0.75 * steady) : 0 },
      look: { value: drawn >= 0.5 ? 'anime' : 'realistic', confidence: round(eyes === undefined ? 0.2 : 0.35 + Math.abs(drawn - 0.5)) },
      outfit,
      back: null,
      notes,
    },
  };
}

/** Adds what only the back shows: the shaved nape, where the hair ends and a hanging hood. */
export function withBack(front: PhotoAnalysis, { head, body }: { head?: BackReading; body?: BackReading }): PhotoAnalysis {
  const out = structuredClone(front), from = head ?? body;
  if (!from) return out;
  const { top } = out.outfit.design;
  // Larger is clearer.
  const undercut = head?.undercut ?? (head ? null : body?.undercut ?? null);
  if (undercut) out.hair.undercut = { value: labToHex(undercut), confidence: head ? 0.9 : 0.7 };
  const hood = body && top ? readHood(body, body.mask.lastIndexOf(1) / body.width | 0, hexToLab(top.color), top.collarColor ? hexToLab(top.collarColor) : null, top.accentColor ? hexToLab(top.accentColor) : null) : null;
  out.back = { hairline: from.hairline, nape: from.nape, hood: hood && { depth: hood.depth, hang: hood.hang, color: labToHex(hood.color) } };
  if (hood && top) {
    top.collarColor ??= labToHex(hood.color);
    // A stiff collar ends level. A lowered hood hangs down in the middle.
    if (hood.hang > 0.012 && hood.depth > 0.04) {
      top.collar = 'cowl';
      out.outfit.measured.push('top.hood');
    }
  }
  return out;
}

/** Face, eyes and hair from a close-up, clothing from the full figure. */
export function combine(body: PhotoAnalysis, face: PhotoAnalysis): PhotoAnalysis {
  const source = body.outfit.design.top || body.outfit.design.bottom ? body : face, top = source.outfit.design.top, near = face.outfit.design.top;
  // In the small figure the chin is easily taken too low, which turns a wide neckline into a band around the neck.
  const bare = top?.collar === 'crew' && near?.collar === 'none' && top.closure !== 'open' && near.closure !== 'open';
  const outfit = bare ? { ...source.outfit, design: { ...source.outfit.design, top: { ...top, collar: 'none' as const, collarHeight: 0 } } } : source.outfit;
  const notes = face.notes.filter((n) => !/legs/.test(n)).map((n) => `Close-up: ${n}`);
  return { ...face, outfit, notes: [...body.notes.filter((n) => !/face|head|hair/i.test(n)), ...notes] };
}
