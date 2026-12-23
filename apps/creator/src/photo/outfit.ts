// Reads clothing from the figure below the chin: colors, coverage and cut.
import { chroma, distance, hexToLab, hue, labAt, labToHex, palette, typicalColor, type Lab, type Swatch } from './color';
import { readRobe, readSpreadArms, type Figure } from './costume';
import { couldBeSkin, type FaceFrame, type Foreground } from './regions';

/** Matches the planned `appearance.outfitDesign`. Numbers run 0 to 1. */
export interface OutfitDesign {
  version: 1;
  top?: {
    kind: 'jacket' | 'shirt' | 'coat';
    color: string;
    accentColor: string;
    collar: 'none' | 'crew' | 'stand' | 'high' | 'cowl';
    collarHeight: number;
    sleeve: number;
    length: number;
    fit: number;
    closure: 'hidden' | 'buttons' | 'zip' | 'open' | 'side' | 'wrap';
    /** Width of an open front. */
    opening?: number;
    sashColor?: string;
    sashTail?: number;
    flare?: number;
    underlayer?: 'shirt' | 'none';
    armband?: { side: 'left' | 'right'; color: string };
    collarColor?: string;
    cuffColor?: string;
    buttonColor?: string;
  };
  bottom?: { kind: 'trousers' | 'shorts' | 'skirt'; color: string; length: number; fit: number; flare: number; sockColor?: string; sockHeight?: number };
  shoes?: { kind: 'dress' | 'boots' | 'sneakers'; color: string; soleColor: string; height?: number; laces?: boolean };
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

const clampTo = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const unit = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;

/** Where the generated hems lie at length 0 and 1, as parts of the body height above the soles. */
const HEMS = { trousers: [0.19, 0.039], shorts: [0.424, 0.26], skirt: [0.459, 0.056] } as const;
const hemLength = (kind: keyof typeof HEMS, height: number) => {
  const [short, long] = HEMS[kind];
  // Measured from the chin down, while the hems count from the crown.
  height *= 0.864;
  return Math.round(Math.min(1, Math.max(0, (short - height) / (short - long))) * 100) / 100;
};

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

  const band = (from: number, to: number, half: number, keep: (c: Lab, i: number) => boolean = () => true, asSkin = isSkin) => {
    const colors: Lab[] = [];
    let skinned = 0, total = 0;
    for (let y = Math.max(0, Math.round(from)); y < Math.min(h, to); y++) for (let x = Math.max(0, Math.round(chin.x - half)); x < Math.min(w, chin.x + half); x++) {
      const i = y * w + x;
      if (!fg.core[i] || hair[i]) continue;
      const c = labAt(lab, i);
      total++;
      if (asSkin(c)) skinned++;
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
    const bareNeck = (half: number) => {
     let bare = 0, covered = 0;
     for (let y = Math.round(chin.y + 0.06 * u); y < Math.min(h, chin.y + 1.6 * u); y++) {
      let on = 0, off = 0;
      for (let x = Math.max(0, Math.round(chin.x - half * u)); x < Math.min(w, chin.x + half * u); x++) {
        const i = y * w + x;
        if (fg.mask[i] && !hair[i]) neckSkin(labAt(lab, i)) ? on++ : off++;
      }
      // One dark row is the jaw line, not a collar.
      covered = off > on * 1.2 ? covered + 1 : 0;
      if (covered > 0.14 * u) break;
      bare++;
     }
     return Math.max(0, bare - covered) / u;
    };
    // A stand collar rises beside the neck but leaves a notch in front. A high one closes all around.
    const sides = bareNeck(0.3), front = bareNeck(0.07);
    const neck = sides < 0.3 && front > sides + 0.2 ? clampTo(front, 0.4, 0.51) : sides;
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
    const shown = armsSeen ? unit(1 - (armSkin / (armSkin + armCloth) - 0.22) / 0.6) : formal ? 1 : 0.35;
    // Turned hands show more skin than hanging ones. A jacket that nearly reaches the wrist reaches it.
    const sleeve = formal && shown > 0.7 ? 1 : shown;

    // Hem: the first lasting change of color below the ribs.
    let hem = 0;
    if (whole) for (let part = 0.28; part < 0.8; part += 0.01) {
      const here = band(at(part), at(part + 0.03), 0.13 * body);
      if (here.skin > 0.55 || (here.colors.length > 8 && distance(typicalColor(here.colors), main, 0.7) > 16 && topColors.slice(1).every((s) => distance(typicalColor(here.colors), s.color, 0.7) > 10))) {
        hem = part;
        break;
      }
    }
    const middle = band(at(0.1), at(0.28), 0.022 * body).colors, flanks = band(at(0.1), at(0.28), 0.1 * body, (_, i) => Math.abs((i % w) - chin.x) > 0.05 * body).colors;
    const open = middle.length > 12 && flanks.length > 12 && distance(typicalColor(middle), typicalColor(flanks), 0.8) > 28;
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

    // A collar in its own color sits between the chin and the chest.
    // Fold highlights belong to the main cloth, a strongly different second color may be the collar itself.
    const cloth = topColors.filter((s) => distance(s.color, main, 0.6) < 35);
    const unlike = (c: Lab) => cloth.every((s) => distance(c, s.color, 0.6) > 16);
    const collarBand = band(chin.y + 0.1 * u, at(0.075), 0.9 * u).colors;
    const collarColor = collarBand.length > u * u * 0.15 ? palette(collarBand, 4, 16, 0.4).find((s) => s.share > 0.35 && unlike(s.color)) : undefined;
    if (formal && collarColor) {
      design.top.collarColor = labToHex(collarColor.color);
      const other = topColors.slice(1).find((s) => distance(s.color, collarColor.color, 0.6) > 16);
      design.top.accentColor = labToHex(other?.color ?? main);
      measured.push('top.collarColor');
    }

    // Cuffs: cloth right next to the skin of a hand.
    const cuffs: Lab[] = [], cuffSides = [0, 0];
    const reach = Math.max(2, Math.round(0.28 * u));
    for (let y = Math.round(at(0.02)); y < Math.min(h, at(0.62)); y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (Math.abs(x - chin.x) < 0.13 * body || !fg.core[i] || hair[i]) continue;
      const c = labAt(lab, i);
      if (isSkin(c) || couldBeSkin(c) || !unlike(c) || chroma(c) < 20) continue;
      const hand = [i - reach, i + reach, i + reach * w, i - reach * w].some((j) => j >= 0 && j < w * h && fg.core[j] && isSkin(labAt(lab, j)));
      const arm = [i - reach, i + reach, i + reach * w, i - reach * w].some((j) => j >= 0 && j < w * h && fg.core[j] && distance(labAt(lab, j), main, 0.5) < 14);
      if (hand || arm) {
        cuffs.push(c);
        cuffSides[x < chin.x ? 0 : 1]!++;
      }
    }
    const cuff = palette(cuffs, 3, 18, 0.4)[0];
    if (sleeve > 0.6 && cuff && Math.min(...cuffSides) > cuffs.length * 0.15 && cuffs.length * cuff.share > u * u * 0.08) {
      design.top.cuffColor = labToHex(cuff.color);
      measured.push('top.cuffColor');
    }

    // Buttons: a few small warm or pale spots on the chest, in one column.
    const spots: { c: Lab; x: number; y: number }[] = [];
    for (let y = Math.round(at(0.05)); y < Math.min(h, at(0.36)); y++) for (let x = Math.round(chin.x - 0.12 * body); x < chin.x + 0.12 * body; x++) {
      const i = y * w + x;
      if (x < 0 || x >= w || !fg.core[i] || hair[i]) continue;
      const c = labAt(lab, i);
      const H = hue(c);
      if (unlike(c) && (!collarColor || distance(c, collarColor.color, 0.6) > 22) && c[0] > main[0] + 14 && chroma(c) > 24 && H > 68 && H < 110) spots.push({ c, x, y });
    }
    const x0 = [...spots].sort((p, q) => p.x - q.x)[spots.length >> 1]?.x ?? 0;
    const column = spots.filter((s) => Math.abs(s.x - x0) < 0.35 * u);
    const rows = [...new Set(column.map((s) => s.y))].sort((a, b) => a - b);
    const groups = rows.filter((y, k) => k === 0 || y - rows[k - 1]! > 0.2 * u).length;
    if (spots.length > 6 && spots.length < u * u * 0.5 && groups >= 2 && column.length > spots.length * 0.5) {
      design.top.buttonColor = labToHex(typicalColor(spots.map((s) => s.c), 0.3, 0.9));
      design.top.closure = Math.abs(x0 - chin.x) > 0.35 * u ? 'side' : 'buttons';
      measured.push('top.buttonColor', 'top.closure');
    }
  }

  // A robe hides the waist and the thighs, so it is read as one piece instead of a top and a skirt.
  const figure: Figure = { lab, fg, hair, w, h, chin, body, isSkin };
  const robe = whole && design.top ? readRobe(figure) : null;
  if (robe) {
    const { buttonColor, sleeve, fit, color } = design.top!;
    design.top = { ...{ sleeve, fit, ...(buttonColor && { buttonColor }) }, ...robe.top } as typeof design.top;
    // The chest reading may have picked the sash or a highlight. Its color is kept when it is the same cloth.
    if (distance(hexToLab(color), hexToLab(robe.top.color), 0.45) < 8) design.top!.color = color;
    measured.splice(0, measured.length, ...measured.filter((m) => !/collarColor|cuffColor|closure/.test(m)), 'top.kind', 'top.length', 'top.flare', 'top.sashColor', 'top.closure');
  }
  if (whole && design.top) {
    const arms = readSpreadArms(figure, hexToLab(design.top.color));
    if (arms) {
      Object.assign(design.top, arms);
      if (arms.armband) measured.push('top.armband');
    }
  }

  // Bottom: thighs. Legs below tell trousers from shorts and skirts.
  const thighs = band(at(0.47), at(0.58), 0.2 * body);
  const bottomColors = robe ? [] : thighs.seen > 0.5 && thighs.colors.length > u * u * 0.3 ? swatches(thighs.colors) : [];
  if (bottomColors.length) {
    const main = bottomColors[0]!.color;
    confidence.bottom = fg.confidence * (whole ? 0.9 : 0.6) * (0.6 + 0.4 * bottomColors[0]!.share);
    // Pale cloth can pass for skin, so a pixel is skin only when it is closer to the skin than to the cloth.
    const bareLeg = (c: Lab) => isSkin(c) && distance(c, skin, 0.3) < bottomColors.reduce((least, s) => Math.min(least, distance(c, s.color, 0.3)), Infinity);
    const legs = (part: number) => {
      const { colors } = band(at(part), at(part + 0.03), 0.24 * body, () => true, () => false);
      return { colors, bare: colors.length ? colors.filter(bareLeg).length / colors.length : 0 };
    };
    // A skirt is one piece from hip to hem, then two much narrower legs come out of it.
    const across = (part: number) => {
      const y = Math.min(h - 1, Math.round(at(part))), x = Math.round(chin.x);
      let from = x, to = x;
      while (from > 0 && fg.mask[y * w + from - 1]) from--;
      while (to < w - 1 && fg.mask[y * w + to + 1]) to++;
      return fg.mask[y * w + x] ? to - from + 1 : 0;
    };
    let skirtHem = 0;
    if (whole && design.top?.kind !== 'coat') for (let part = 0.44; part < 0.9 && !skirtHem; part += 0.01) {
      const span = across(part);
      if (span < 0.17 * body) { if (part > 0.5) break; continue; }
      const below = Math.round(at(part + 0.035)), leg = below < h ? row(below, chin.x - span / 2, chin.x + span / 2).total : span;
      if (across(part + 0.035) < span * 0.6 && leg < span * 0.68) skirtHem = part + 0.015;
    }
    let end = 0.96;
    if (skirtHem) end = skirtHem;
    else if (whole) for (let part = 0.5; part < 0.92; part += 0.01) if (legs(part).bare > 0.5) {
      end = part;
      break;
    }
    const wide = (part: number) => {
      const r = row(Math.min(h - 1, Math.round(at(part))), chin.x - 0.24 * body, chin.x + 0.24 * body);
      return { span: r.max - r.min + 1, fill: r.total / Math.max(1, r.max - r.min + 1) };
    };
    const short = end < 0.85;
    const low = wide(Math.max(0.5, end - 0.04)), high = wide(0.42);
    const skirt = !!skirtHem || (short && low.fill > 0.93 && low.span > high.span * 1.2);
    design.bottom = {
      kind: skirt ? 'skirt' : short ? 'shorts' : 'trousers',
      color: labToHex(main),
      length: hemLength(skirt ? 'skirt' : short ? 'shorts' : 'trousers', 1 - end),
      fit: 0.5,
      flare: skirtHem ? unit(across(skirtHem - 0.02) / Math.max(1, across(0.34)) - 1) : skirt ? unit(low.span / high.span - 1) : 0.2,
    };
    measured.push('bottom.color');
    if (whole) measured.push('bottom.kind', 'bottom.length');
    if (skirt) measured.push('bottom.flare');
    // Tights or long socks: cloth of another color right under the hem.
    if (skirtHem) {
      const { colors, bare } = legs(skirtHem + 0.03), color = colors.length > 8 ? typicalColor(colors) : null;
      if (color && bare < 0.3 && distance(color, main, 0.7) > 16) {
        design.bottom.sockColor = labToHex(color);
        design.bottom.sockHeight = 1;
        measured.push('bottom.sockColor', 'bottom.sockHeight');
      }
      // No skin between the jacket and the waistband means the two meet.
      if (design.top && design.top.length < 0.14 && band(at(0.27), at(0.33), 0.08 * body, undefined, bareLeg).skin < 0.15) design.top.length = 0.14;
    }
  }

  if (robe?.below) {
    design.bottom = { kind: 'trousers', color: labToHex(robe.below), length: 0.85, fit: 0.5, flare: 0.1 };
    confidence.bottom = 0.6 * fg.confidence;
    measured.push('bottom.color');
  }
  if (whole && visible > 8) {
    const foot = band(feet - 0.055 * body, feet + 1, 0.35 * body);
    barefoot = foot.skin > 0.6;
    if (foot.skin < 0.35 && foot.colors.length > u * u * 0.1) {
      shoeColors = swatches(foot.colors);
      const color = shoeColors[0]!.color;
      const sole = typicalColor(band(feet - 0.012 * body, feet + 1, 0.35 * body).colors);
      const dark = color[0] < 30 && chroma(color) < 14;
      // How far up the leg the shoe color goes tells boots from low shoes.
      let shaft = 0;
      for (let part = 0.02; part < 0.3; part += 0.005) {
        const here = band(feet - part * body, feet - (part - 0.012) * body, 0.35 * body).colors;
        // Skip the sole.
        if (part < 0.05) continue;
        if (!here.length || distance(typicalColor(here), color, 0.5) > 18) break;
        shaft = part;
      }
      const boots = shaft > 0.075 && (robe ? shaft > 0.12 : !design.bottom || distance(color, bottomColors[0]!.color, 0.6) > 16);

      // Cropped trousers: the leg narrows between the hem and the shoe.
      if (!robe && design.bottom?.kind === 'trousers' && (boots || shaft > 0.02)) {
        const leg = (part: number) => row(Math.round(feet - part * body), chin.x - 0.24 * body, chin.x + 0.24 * body).total;
        const above = leg(shaft + 0.09);
        let hem = 0;
        for (let part = shaft + 0.008; part < shaft + 0.09; part += 0.005) if (leg(part) < above * 0.62) hem = part;
        if (hem) {
          const sock = band(feet - hem * body, feet - (shaft + 0.006) * body, 0.35 * body).colors;
          design.bottom.length = hemLength('trousers', hem);
          if (sock.length > 4) {
            design.bottom.sockColor = labToHex(typicalColor(sock));
            measured.push('bottom.sockColor');
          }
        }
      }
      // Trousers that reach the shoe leave no skin showing. Ours may ride up a little, so the ankle is covered too.
      if (design.bottom?.kind === 'trousers' && !design.bottom.sockColor && design.bottom.length > 0.8 && band(feet - 0.11 * body, feet - 0.045 * body, 0.35 * body).skin < 0.05) {
        design.bottom.sockColor = design.bottom.color;
      }
      if (boots) measured.push('shoes.kind');
      design.shoes = { kind: boots ? 'boots' : dark ? 'dress' : 'sneakers', color: labToHex(color), soleColor: labToHex(sole) };
      // Our plain boots end at about a tenth of the way up. Only clearly taller shafts count.
      if (boots) {
        // Drawn laces, eyelets and buckles break up the leather. A plain shaft is one tone with thin highlights.
        const upper = band(feet - 0.13 * body, feet - 0.02 * body, 0.35 * body).colors;
        if (upper.filter((c) => c[0] > color[0] + 22 || chroma(c) > chroma(color) + 16).length < upper.length * 0.05) design.shoes.laces = false;
      }
      // Trousers of the same color hide where the shaft ends.
      if (boots && robe) design.shoes.height = 0.6;
      else if (boots && shaft > 0.135) {
        design.shoes.height = unit((shaft - 0.105) / 0.165);
        measured.push('shoes.height');
      }
      confidence.shoes = 0.6 * fg.confidence;
      measured.push('shoes.color', 'shoes.soleColor');
    }
  }
  return { design, measured, confidence, topColors, bottomColors, shoeColors, barefoot };
}
