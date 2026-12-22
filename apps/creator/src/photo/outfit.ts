// Reads clothing from the figure below the chin: colors, coverage and cut.
import { chroma, distance, hue, labAt, labToHex, palette, typicalColor, type Lab, type Swatch } from './color';
import { couldBeSkin, type FaceFrame, type Foreground } from './regions';

/** Matches the planned `appearance.outfitDesign`. Numbers run 0 to 1. */
export interface OutfitDesign {
  version: 1;
  top?: {
    kind: 'jacket' | 'shirt' | 'coat';
    color: string;
    accentColor: string;
    collar: 'none' | 'crew' | 'stand' | 'high';
    collarHeight: number;
    sleeve: number;
    length: number;
    fit: number;
    closure: 'hidden' | 'buttons' | 'zip' | 'open';
  };
  bottom?: { kind: 'trousers' | 'shorts' | 'skirt'; color: string; length: number; fit: number; flare: number };
  shoes?: { kind: 'dress' | 'boots' | 'sneakers'; color: string; soleColor: string };
}

export interface OutfitReading {
  design: OutfitDesign;
  /** Fields measured in the image, such as "top.color". Everything else is a default. */
  measured: string[];
  confidence: { top: number; bottom: number; shoes: number };
  topColors: Swatch[];
  bottomColors: Swatch[];
  shoeColors: Swatch[];
  /** The feet show and wear nothing. */
  barefoot: boolean;
}

const unit = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;

export function readOutfit(lab: Float32Array, fg: Foreground, hair: Uint8Array, w: number, h: number, face: FaceFrame, skin: Lab): OutfitReading {
  const u = face.unit;
  const isSkin = (c: Lab) => distance(c, skin, 0.3) < 12 && c[0] > skin[0] - 40;
  // The chin moves sideways when the head tilts.
  const chin = { x: face.x - Math.sin(face.roll) * u, y: face.y + Math.cos(face.roll) * u };

  interface Row { min: number; max: number; cloth: number; skin: number; total: number }
  const row = (y: number, x0 = 0, x1 = w - 1): Row => {
    const r: Row = { min: w, max: -1, cloth: 0, skin: 0, total: 0 };
    for (let x = Math.max(0, Math.round(x0)); x <= Math.min(w - 1, x1); x++) {
      const i = y * w + x;
      if (!fg.mask[i]) continue;
      r.total++;
      r.min = Math.min(r.min, x);
      r.max = Math.max(r.max, x);
      if (hair[i]) continue;
      if (isSkin(labAt(lab, i))) r.skin++;
      else r.cloth++;
    }
    return r;
  };
  let feet = 0;
  for (let y = 0; y < h; y++) if (row(y).total > Math.max(2, u * 0.12)) feet = y;
  const cutOff = feet >= h - 3 - h * 0.01 && row(h - 1).total > u * 0.5;
  const visible = (feet - chin.y) / u;
  // A figure whose feet show gives its own scale. Otherwise assume usual proportions.
  const whole = !cutOff && visible > 6;
  const body = whole ? feet - chin.y : 13 * u;
  const at = (part: number) => chin.y + part * body;

  const band = (from: number, to: number, half: number, keep: (c: Lab, i: number) => boolean = () => true) => {
    const colors: Lab[] = [];
    let skinned = 0, total = 0;
    for (let y = Math.max(0, Math.round(from)); y < Math.min(h, to); y++) for (let x = Math.max(0, Math.round(chin.x - half)); x < Math.min(w, chin.x + half); x++) {
      const i = y * w + x;
      if (!fg.core[i] || hair[i]) continue;
      const c = labAt(lab, i);
      total++;
      if (isSkin(c)) skinned++;
      else if (keep(c, i)) colors.push(c);
    }
    return { colors, skin: total ? skinned / total : 0, total, seen: Math.max(0, Math.min(h, to) - Math.max(0, from)) / Math.max(1, to - from) };
  };
  const swatches = (colors: Lab[]) => palette(colors, 5, 14, 0.7).filter((s) => s.share > 0.06).slice(0, 3);
  const design: OutfitDesign = { version: 1 };
  const measured: string[] = [];
  const confidence = { top: 0, bottom: 0, shoes: 0 };
  let shoeColors: Swatch[] = [], barefoot = false;

  // Top: from just under the collar to above the waist.
  const chest = band(at(0.06), at(0.3), 0.17 * body);
  const topColors = chest.colors.length > u * u * 0.5 && chest.seen > 0.3 ? swatches(chest.colors) : [];
  if (topColors.length) {
    const main = topColors[0]!.color, second = topColors[1]?.color ?? main;
    confidence.top = fg.confidence * Math.min(1, 0.45 + 0.6 * chest.seen) * (0.6 + 0.4 * topColors[0]!.share);

    // Neck skin between the chin and the first cloth.
    // Shaded neck skin keeps its hue, so compare hue here instead of the lit color.
    const neckSkin = (c: Lab) => isSkin(c) || (couldBeSkin(c) && Math.abs(hue(c) - hue(skin)) < 28);
    let bare = 0, covered = 0;
    for (let y = Math.round(chin.y + 0.06 * u); y < Math.min(h, chin.y + 1.6 * u); y++) {
      let on = 0, off = 0;
      for (let x = Math.max(0, Math.round(chin.x - 0.3 * u)); x < Math.min(w, chin.x + 0.3 * u); x++) {
        const i = y * w + x;
        if (fg.mask[i] && !hair[i]) neckSkin(labAt(lab, i)) ? on++ : off++;
      }
      // One dark row is the jaw line, not a collar.
      covered = off > on * 1.2 ? covered + 1 : 0;
      if (covered > 0.14 * u) break;
      bare++;
    }
    bare = Math.max(0, bare - covered);
    const neck = bare / u;
    const collar = neck < 0.3 ? 'high' : neck < 0.52 ? 'stand' : neck < 1.15 ? 'crew' : 'none';

    // Arms hang or reach outside the torso. Bare arms show skin there well above the hands.
    let armSkin = 0, armCloth = 0;
    for (let y = Math.max(0, Math.round(at(0.1))); y < Math.min(h, at(0.5)); y++) {
      const all = row(y), torso = row(y, chin.x - 0.1 * body, chin.x + 0.1 * body);
      armSkin += all.skin - torso.skin;
      armCloth += all.cloth - torso.cloth;
    }
    const armsSeen = armSkin + armCloth > 1.2 * u * u && chest.seen > 0.6;
    const formal = collar === 'high' || collar === 'stand';
    // Hands alone are about a fifth of what shows beside the torso.
    const sleeve = armsSeen ? unit(1 - (armSkin / (armSkin + armCloth) - 0.22) / 0.6) : formal ? 1 : 0.35;

    // Hem: the first lasting change of color below the ribs.
    let hem = 0;
    if (whole) for (let part = 0.28; part < 0.8; part += 0.01) {
      const here = band(at(part), at(part + 0.03), 0.13 * body);
      if (here.skin > 0.55 || (here.colors.length > 8 && distance(typicalColor(here.colors), main, 0.7) > 16 && topColors.slice(1).every((s) => distance(typicalColor(here.colors), s.color, 0.7) > 10))) {
        hem = part;
        break;
      }
    }
    const middle = band(at(0.1), at(0.28), 0.022 * body).colors, sides = band(at(0.1), at(0.28), 0.1 * body, (_, i) => Math.abs((i % w) - chin.x) > 0.05 * body).colors;
    const open = middle.length > 12 && sides.length > 12 && distance(typicalColor(middle), typicalColor(sides), 0.8) > 28;
    const length = hem ? unit((hem - 0.3) / 0.45) : 0.35;
    design.top = {
      kind: length > 0.75 ? 'coat' : open || (sleeve > 0.75 && formal) ? 'jacket' : 'shirt',
      color: labToHex(main),
      accentColor: labToHex(second),
      collar,
      collarHeight: unit(collar === 'none' ? 0 : 1 - neck / 0.95),
      sleeve,
      length,
      fit: 0.5,
      closure: open ? 'open' : 'hidden',
    };
    measured.push('top.color', 'top.collar', 'top.collarHeight', 'top.kind');
    if (topColors[1]) measured.push('top.accentColor');
    if (armsSeen) measured.push('top.sleeve');
    if (hem) measured.push('top.length');
    if (open) measured.push('top.closure');
  }

  // Bottom: thighs. Legs below tell trousers from shorts and skirts.
  const thighs = band(at(0.47), at(0.58), 0.2 * body);
  const bottomColors = thighs.seen > 0.5 && thighs.colors.length > u * u * 0.3 ? swatches(thighs.colors) : [];
  if (bottomColors.length) {
    const main = bottomColors[0]!.color;
    confidence.bottom = fg.confidence * (whole ? 0.9 : 0.6) * (0.6 + 0.4 * bottomColors[0]!.share);
    let end = 0.96;
    if (whole) for (let part = 0.5; part < 0.92; part += 0.01) if (band(at(part), at(part + 0.03), 0.24 * body).skin > 0.5) {
      end = part;
      break;
    }
    const wide = (part: number) => {
      const r = row(Math.min(h - 1, Math.round(at(part))), chin.x - 0.24 * body, chin.x + 0.24 * body);
      return { span: r.max - r.min + 1, fill: r.total / Math.max(1, r.max - r.min + 1) };
    };
    const short = end < 0.85;
    const low = wide(Math.max(0.5, end - 0.04)), high = wide(0.42);
    const skirt = short && low.fill > 0.93 && low.span > high.span * 1.2;
    design.bottom = {
      kind: skirt ? 'skirt' : short ? 'shorts' : 'trousers',
      color: labToHex(main),
      length: unit((end - 0.42) / 0.52),
      fit: 0.5,
      flare: skirt ? unit(low.span / high.span - 1) : 0.2,
    };
    measured.push('bottom.color');
    if (whole) measured.push('bottom.kind', 'bottom.length');
    if (skirt) measured.push('bottom.flare');
  }

  if (whole && visible > 8) {
    const foot = band(feet - 0.055 * body, feet + 1, 0.35 * body);
    barefoot = foot.skin > 0.6;
    if (foot.skin < 0.35 && foot.colors.length > u * u * 0.1) {
      shoeColors = swatches(foot.colors);
      const color = shoeColors[0]!.color;
      const sole = typicalColor(band(feet - 0.012 * body, feet + 1, 0.35 * body).colors);
      const dark = color[0] < 30 && chroma(color) < 14;
      design.shoes = { kind: dark ? 'dress' : 'sneakers', color: labToHex(color), soleColor: labToHex(sole) };
      confidence.shoes = 0.6 * fg.confidence;
      measured.push('shoes.color', 'shoes.soleColor');
    }
  }
  return { design, measured, confidence, topColors, bottomColors, shoeColors, barefoot };
}
