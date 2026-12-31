// Reads clothing from the figure below the chin: colors, coverage and cut.
import { chroma, distance, hexToLab, hue, labAt, labToHex, palette, typicalColor, type Lab, type Swatch } from './color';
import { readHangingArms, readRobe, readSpreadArms, type Figure } from './costume';
import { couldBeSkin, type FaceFrame, type Foreground } from './regions';

/** Matches the planned `appearance.outfitDesign`. Numbers run 0 to 1. */
export interface OutfitDesign {
  version: 1;
  equipment?:import('@character-studio/shared-types').EquipmentDesign[];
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
    bandHeight?:number;
    sashTail?: number;
    flare?: number;
    underlayer?: 'shirt' | 'none';
    innerColor?:string;
    outerOff?: boolean;
    innerCrop?:number;
    sleeveVolume?:number;
    armband?: { side: 'left' | 'right'; color: string };
    collarColor?: string;
    cuffColor?: string;
    buttonColor?: string;
  };
  bottom?: { kind: 'trousers' | 'shorts' | 'skirt'; color: string; length: number; fit: number; flare: number; sockColor?: string; sockHeight?: number; hemColor?: string; hemWidth?: number };
  shoes?: { kind: 'dress' | 'boots' | 'sneakers'; color: string; soleColor: string; height?: number; laces?: boolean };
}

export interface OutfitReading {
  sheet?:import('./sheetClothing').SheetEvidence;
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
const HEMS = { trousers: [0.19, 0.039], shorts: [0.458, 0.285], skirt: [0.5, 0.07] } as const;
const hemLength = (kind: keyof typeof HEMS, height: number) => {
  const [short, long] = HEMS[kind];
  // Measured from the chin down, while the hems count from the crown.
  height *= 0.864;
  return Math.round(Math.min(1, Math.max(0, (short - height) / (short - long))) * 100) / 100;
};

/** The same for sleeves, by how much of the arm shows below them. Measured on renders of both bodies in seven cuts. */
const sleeveLength = (bare: number) => unit((0.865 - bare) / 0.64);
/** The hem of a shirt or jacket as a part of the way from chin to soles, at length 0 and 1. A coat goes on from its own shortest cut. */
const TOP_HEMS = [0.247, 0.47] as const, COAT_HEMS = [0.495, 0.865] as const, COAT = 0.483;
/** How far the hem of a shirt or jacket moves over its whole slider. */
export const hemStep = TOP_HEMS[1] - TOP_HEMS[0];
/** The same for trousers. */
export const legStep = (HEMS.trousers[0] - HEMS.trousers[1]) / 0.864;
/** Least share of a colored upper above a white sole. */
const UPPER = 0.15;
/** Where socks end above the soles, as a part of the way from chin to soles, at height 0 and 1. */
const SOCKS = [0.207, 0.59] as const;
const topLength = (hem: number) => {
  const [short, long] = hem > COAT ? COAT_HEMS : TOP_HEMS;
  return unit((hem - short) / (long - short));
};

/** The collar that leaves this much of the neck bare, from the chin down in face units. Measured on renders of both bodies in eleven collars. */
export function collarFor(neck: number, tee = false): { collar: 'none' | 'crew' | 'stand' | 'high'; collarHeight: number } {
  // Even a T-shirt with a band around the neck ends higher than this.
  if (neck > 0.7) return { collar: tee && neck < 0.88 ? 'crew' : 'none', collarHeight: 0 };
  if (tee || neck > 0.42) return { collar: 'crew', collarHeight: Math.min(0.6, unit((0.6 - neck) / 0.2)) };
  if (neck > 0.08) return { collar: 'stand', collarHeight: unit((0.36 - neck) / 0.27) };
  return { collar: 'high', collarHeight: neck > 0.03 ? 0.35 : 0.65 };
}

interface Spot { x: number; y: number; w: number; h: number; pixels: number[] }
/** Connected pixels of one kind inside a rectangle. */
function spotsOf(w: number, [x0, y0, x1, y1]: [number, number, number, number], own: (i: number) => boolean): Spot[] {
  const seen = new Set<number>(), out: Spot[] = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (seen.has(y * w + x) || !own(y * w + x)) continue;
    const pixels = [y * w + x];
    let [a, b, c, d] = [x, y, x, y];
    seen.add(pixels[0]!);
    for (let k = 0; k < pixels.length; k++) {
      const px = pixels[k]! % w, py = Math.floor(pixels[k]! / w);
      [a, b, c, d] = [Math.min(a, px), Math.min(b, py), Math.max(c, px), Math.max(d, py)];
      for (const [nx, ny] of [[px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]] as const) {
        const j = ny * w + nx;
        if (nx < x0 || nx >= x1 || ny < y0 || ny >= y1 || seen.has(j) || !own(j)) continue;
        seen.add(j);
        pixels.push(j);
      }
    }
    out.push({ x: (a + c) / 2, y: (b + d) / 2, w: c - a + 1, h: d - b + 1, pixels });
  }
  return out;
}
/** Small round spots below each other at even distances. Folds have the color of buttons as well, but they are long. */
export function buttonRow(spots: Spot[], u: number): Spot[] | null {
  const round = spots.filter((s) => s.w < 0.3 * u && s.h < 0.3 * u && s.pixels.length > 3 && s.w < 2 * s.h && s.h < 2 * s.w && s.pixels.length > 0.5 * s.w * s.h);
  let best: Spot[] | null = null;
  for (const one of round) {
    const column = round.filter((s) => Math.abs(s.x - one.x) < 0.07 * u && s.pixels.length < 3 * one.pixels.length && one.pixels.length < 3 * s.pixels.length).sort((a, b) => a.y - b.y);
    const steps = column.slice(1).map((s, k) => s.y - column[k]!.y);
    if (column.length < 3 || Math.min(...steps) < 0.35 * u || Math.max(...steps) > 1.5 * Math.min(...steps)) continue;
    if (!best || column.length > best.length) best = column;
  }
  return best;
}

const lighter = ([l, a, b]: Lab): Lab => [Math.min(96, l + 12), a, b];

/**
 * A dress: one cloth to a wide hem, from which two thin legs come. Trousers under a coat fill far more of it.
 * `hem` is a part of the way from chin to soles, `band` a trim in another color with its share of the skirt.
 */
export function readDress({ lab, fg, hair, h, w, chin, body }: Figure, cloth: Lab, skin: Lab): { hem: number; flare: number; band: { color: Lab; share: number } | null; legs: Lab | null } | null {
  const WAIST = 0.33, at = (part: number) => Math.min(h - 1, Math.round(chin.y + part * body));
  /** Runs of the figure in one row, near the middle. */
  const runs = (part: number) => {
    const y = at(part), out: [number, number][] = [];
    for (let x = Math.max(0, Math.round(chin.x - 0.45 * body)), from = -1; x <= Math.min(w - 1, chin.x + 0.45 * body) + 1; x++) {
      const on = x < w && x <= chin.x + 0.45 * body && !!fg.mask[y * w + x];
      if (on && from < 0) from = x;
      if (!on && from >= 0) { out.push([from, x]); from = -1; }
    }
    return out;
  };
  const middle = (part: number) => runs(part).find(([a, b]) => a <= chin.x && b >= chin.x);
  let hem = 0, span = 0;
  for (let part = 0.46; part < 0.9 && !hem; part += 0.01) {
    const one = middle(part);
    if (!one) return null;
    const wide = one[1] - one[0], below = runs(part + 0.05).filter(([a, b]) => b > one[0] && a < one[1]), legs = below.reduce((s, [a, b]) => s + b - a, 0);
    if (wide > 0.2 * body && below.length === 2 && legs < 0.45 * wide) [hem, span] = [part + 0.02, wide];
  }
  if (!hem) return null;
  // Rows across the skirt, from the hips down. A trim is the last stretch in another color.
  const row = (part: number) => {
    const colors: Lab[] = [], y = at(part);
    for (let x = Math.max(0, Math.round(chin.x - 0.1 * body)); x < Math.min(w, chin.x + 0.1 * body); x++) if (fg.core[y * w + x] && !hair[y * w + x]) colors.push(labAt(lab, y * w + x));
    return colors;
  };
  const same = (part: number) => { const colors = row(part); return colors.filter((c) => distance(c, cloth, 0.6) < 14).length > 0.5 * colors.length; };
  let trim = hem;
  while (trim > WAIST && !same(trim - 0.01)) trim -= 0.01;
  // Hardly anything in the color of the top: that is a skirt of its own.
  if (trim < WAIST + 0.08) return null;
  const share = (hem - trim) / (hem - WAIST), edge: Lab[] = [];
  for (let part = trim + 0.02; part < hem - 0.015; part += 0.005) edge.push(...row(part));
  const color = share > 0.08 && edge.length > 20 ? typicalColor(edge, 0.3) : null;
  const shin: Lab[] = [];
  for (let part = hem + 0.08; part < 0.88; part += 0.01) for (const [a, b] of runs(part)) for (let x = a; x < b; x++) if (fg.core[at(part) * w + x]) shin.push(labAt(lab, at(part) * w + x));
  // The dress shades the legs, so the lit half tells their color.
  // White tights are only a little paler than skin.
  const legs = shin.length > 20 ? typicalColor(shin, 0.5) : null;
  // The hips are about a quarter as wide as this height, and the cut widens with the length.
  const flare = unit(((span / body - 0.27) / (2 * (hem - WAIST)) - 0.08) / 0.55);
  return { hem, flare, band: color && distance(color, cloth, 0.6) > 16 ? { color, share } : null, legs: legs && distance(legs, skin, 0.3) > 7 ? legs : null };
}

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
  const chest = band(at(0.06), at(0.25), 0.17 * body);
  // Strands over the shoulders that the hair outline missed are no cloth.
  const strands: Lab[] = [];
  for (let i = 0; i < hair.length; i += 3) if (hair[i]) strands.push(labAt(lab, i));
  const tress = strands.length > u ? typicalColor(strands) : null, notHair = (c: Lab) => !tress || distance(c, tress, 0.15) > 11;
  const topColors = chest.colors.length > u * u * 0.5 && chest.seen > 0.3 ? swatches(chest.colors).filter((s, i) => !i || notHair(s.color)) : [];
  if (topColors.length) {
    const main = topColors[0]!.color, second = topColors[1]?.color ?? main;
    confidence.top = fg.confidence * Math.min(1, 0.45 + 0.6 * chest.seen) * (0.6 + 0.4 * topColors[0]!.share);

    // Neck skin between the chin and the first cloth.
    // Shaded neck skin keeps its hue, so compare hue here instead of the lit color.
    // Brown and beige cloth has the hue of skin too, so the nearer of the two decides.
    const likeCloth = (c: Lab) => distance(c, main, 0.5) < distance(c, skin, 0.5) * 0.6;
    const neckSkin = (c: Lab) => !likeCloth(c) && (isSkin(c) || (couldBeSkin(c) && Math.abs(hue(c) - hue(skin)) < 28));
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

    // Arms hang or reach outside the torso. Bare arms show skin there well above the hands.
    let armSkin = 0, armCloth = 0;
    for (let y = Math.max(0, Math.round(at(0.1))); y < Math.min(h, at(0.5)); y++) {
      const all = row(y), torso = row(y, chin.x - 0.1 * body, chin.x + 0.1 * body);
      armSkin += all.skin - torso.skin;
      armCloth += all.cloth - torso.cloth;
    }
    const armsSeen = armSkin + armCloth > 1.2 * u * u && chest.seen > 0.6;
    // Hands alone are about a fifth of what shows beside the torso.
    const bareArm = whole ? readHangingArms({ lab, fg, hair, w, h, chin, body, isSkin }) : null;
    const cut = bareArm === null ? null : sleeveLength(bareArm);
    // Short sleeves with a low collar are a T-shirt. The neck of our bodies is short, so its collar reads high.
    const tee = cut !== null && cut < 0.7 && neck > 0.25;
    const seen = collarFor(neck, tee);
    const middle = band(at(0.1), at(0.28), 0.022 * body).colors, flank = (_: Lab, i: number) => Math.abs((i % w) - chin.x) > 0.05 * body, flanks = band(at(0.1), at(0.28), 0.1 * body, flank).colors;
    const side = flanks.length > 12 ? typicalColor(flanks) : null, open = middle.length > 12 && !!side && distance(typicalColor(middle), side, 0.8) > 28;
    // Under an open front the neck of the shirt shows, not the collar beside it.
    const { collar, collarHeight } = open && seen.collar === 'crew' ? { collar: 'stand' as const, collarHeight: 0.3 } : seen;
    const formal = collar === 'high' || collar === 'stand';
    const shown = cut ?? (armsSeen ? unit(1 - (armSkin / (armSkin + armCloth) - 0.22) / 0.6) : formal ? 1 : 0.35);
    // Turned hands show more skin than hanging ones. A jacket that nearly reaches the wrist reaches it.
    const sleeve = formal && shown > (cut === null ? 0.7 : 0.85) ? 1 : shown;


    // Hem: the first lasting change of color below the ribs. An open front shows other cloth in the middle.
    let hem = 0;
    if (whole) for (let part = 0.24; part < 0.95; part += 0.01) {
      const here = band(at(part), at(part + 0.03), (part > 0.5 && open ? 0.2 : 0.13) * body);
      if (open) {
        if (here.colors.length > 8 && here.colors.filter((c) => distance(c, side!, 0.6) < 13 && distance(c, side!, 0) < 8).length < 0.12 * here.colors.length) { hem = part; break; }
        continue;
      }
      const color = here.colors.length > 8 ? typicalColor(here.colors) : null;
      // Shade changes how light cloth is, so between dark cloths the hue has to tell.
      const other = !!color && (distance(color, main, 0.7) > 16 || distance(color, main, 0) > 9) && topColors.slice(1).every((s) => distance(color, s.color, 0.7) > 10);
      // Two legs come out below a coat. In its own color they are the legs of trousers, and the hem does not show.
      const legs = part > 0.45 && !fg.mask[Math.min(h - 1, Math.round(at(part + 0.02))) * w + Math.round(chin.x)];
      if (here.skin > 0.55 || other || (legs && distance(typicalColor(band(at(part + 0.04), at(part + 0.07), 0.13 * body).colors), main, 0.7) > 8)) hem = part;
      if (hem || legs) break;
    }
    // Down to the thighs in one cloth and trousers below: a coat. Bare legs may as well belong to a skirt in the color of the jacket.
    if (hem > COAT && hem < 0.64 && band(at(hem + 0.03), at(hem + 0.12), 0.13 * body).skin > 0.4) hem = 0;
    const length = hem ? topLength(hem) : 0.35;
    design.top = {
      kind: hem > COAT ? 'coat' : open || (sleeve > 0.75 && formal) ? 'jacket' : 'shirt',
      // The shirt under an open jacket can cover more of the chest than the jacket.
      color: labToHex(open && distance(main, side!, 0.6) > 16 ? side! : main),
      accentColor: labToHex(open && distance(main, side!, 0.6) > 16 ? main : second),
      collar,
      collarHeight,
      sleeve,
      length,
      fit: 0.5,
      closure: open ? 'open' : 'hidden',
      ...(open && distance(main,side!,0.6)>16 ? {underlayer:'shirt' as const,innerColor:labToHex(main)} : {}),
    };
    measured.push('top.color', 'top.collar', 'top.collarHeight', 'top.kind');
    if (topColors[1]) measured.push('top.accentColor');
    if (armsSeen || cut !== null) measured.push('top.sleeve');
    if (hem) measured.push('top.length');
    if (open) measured.push('top.closure');
    if(design.top.innerColor) measured.push('top.innerColor');

    // A collar in its own color sits between the chin and the chest.
    // Fold highlights belong to the main cloth, a strongly different second color may be the collar itself.
    const cloth = topColors.filter((s) => distance(s.color, main, 0.6) < 35);
    const unlike = (c: Lab) => cloth.every((s) => distance(c, s.color, 0.6) > 16);
    const collarBand = band(chin.y + 0.1 * u, at(0.075), 0.9 * u).colors;
    const collarColor = collarBand.length > u * u * 0.15 ? palette(collarBand, 4, 16, 0.4).find((s) => s.share > 0.35 && unlike(s.color) && notHair(s.color)) : undefined;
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
    const area: [number, number, number, number] = [Math.max(0, Math.round(chin.x - 0.12 * body)), Math.round(at(0.02)), Math.min(w, Math.round(chin.x + 0.12 * body)), Math.min(h, Math.round(at(clampTo(hem || 0.36, 0.3, 0.5))))];
    const marks = spotsOf(w, area, (i) => !!fg.core[i] && !hair[i] && distance(labAt(lab, i), main, 0.6) > 14);
    const small = new Set(marks.filter((s) => Math.max(s.w, s.h) < 0.5 * u).flatMap((s) => s.pixels)), buttons = open ? null : buttonRow(marks, u);
    const spots: { c: Lab; x: number; y: number }[] = [];
    for (let y = Math.round(at(0.05)); y < Math.min(h, at(0.36)); y++) for (let x = Math.round(chin.x - 0.12 * body); x < chin.x + 0.12 * body; x++) {
      const i = y * w + x;
      if (x < 0 || x >= w || !fg.core[i] || hair[i] || !small.has(i)) continue;
      const c = labAt(lab, i);
      const H = hue(c);
      if (unlike(c) && (!collarColor || distance(c, collarColor.color, 0.6) > 22) && c[0] > main[0] + 14 && chroma(c) > 24 && H > 68 && H < 110) spots.push({ c, x, y });
    }
    const x0 = [...spots].sort((p, q) => p.x - q.x)[spots.length >> 1]?.x ?? 0;
    const column = spots.filter((s) => Math.abs(s.x - x0) < 0.35 * u);
    const rows = [...new Set(column.map((s) => s.y))].sort((a, b) => a - b);
    const groups = rows.filter((y, k) => k === 0 || y - rows[k - 1]! > 0.2 * u).length;
    if (buttons) {
      const x = buttons.reduce((sum, s) => sum + s.x, 0) / buttons.length;
      design.top.buttonColor = labToHex(typicalColor(buttons.flatMap((s) => s.pixels.map((i) => labAt(lab, i)))));
      design.top.closure = Math.abs(x - chin.x) > 0.35 * u ? 'side' : 'buttons';
      measured.push('top.buttonColor', 'top.closure');
    } else if (spots.length > 6 && spots.length < u * u * 0.5 && groups >= 2 && column.length > spots.length * 0.5) {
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

  const dress = whole && !robe && design.top?.kind === 'coat' && design.top.closure !== 'open' ? readDress(figure, hexToLab(design.top.color), skin) : null;
  if (dress) {
    // One cloth from the shoulders to the hem: a top and a skirt that share their color.
    design.top = { ...design.top!, kind: 'shirt', length: 0.14, accentColor: labToHex(lighter(hexToLab(design.top!.color))) };
    design.bottom = { kind: 'skirt', color: design.top.color, length: hemLength('skirt', 1 - dress.hem), fit: 0.4, flare: dress.flare };
    if (dress.band) Object.assign(design.bottom, { hemColor: labToHex(dress.band.color), hemWidth: unit((dress.band.share - 0.04) / 0.46) });
    if (dress.legs) Object.assign(design.bottom, { sockColor: labToHex(dress.legs), sockHeight: 1 });
    confidence.bottom = confidence.top;
    measured.push('bottom.color', 'bottom.kind', 'bottom.length', 'bottom.flare', ...(dress.band ? ['bottom.hemColor'] : []), ...(dress.legs ? ['bottom.sockColor', 'bottom.sockHeight'] : []));
  }

  // Bottom: thighs. Legs below tell trousers from shorts and skirts.
  const coatHem = design.top?.kind === 'coat' && !robe ? COAT_HEMS[0] + design.top.length * (COAT_HEMS[1] - COAT_HEMS[0]) : 0;
  // The shortest cuts end above the thighs.
  const thighBand = band(at(0.47), at(0.58), 0.2 * body), hips = whole && !coatHem && thighBand.skin > 0.6 ? band(at(0.38), at(0.45), 0.12 * body) : null;
  const thighs = hips && hips.skin < 0.3 ? hips : coatHem ? band(at(coatHem + 0.03), at(Math.min(0.92, coatHem + 0.25)), 0.2 * body) : thighBand;
  const bottomColors = dress ? [{ color: hexToLab(design.bottom!.color), share: 1 }] : robe ? [] : thighs.seen > 0.5 && thighs.colors.length > u * u * 0.3 ? swatches(thighs.colors) : [];
  /** What shows between the hem and the shoes, for skirts and shorts. */
  let below = null as { hem: number; legs: (part: number) => { colors: Lab[]; bare: number }; bareLeg: (c: Lab) => boolean } | null;
  if (bottomColors.length && !dress) {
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
    else if (whole) for (let part = Math.max(thighs === hips ? 0.44 : 0.5, coatHem + 0.03); part < 0.92; part += 0.01) if (legs(part).bare > 0.5) {
      end = part;
      break;
    }
    const wide = (part: number) => {
      const r = row(Math.min(h - 1, Math.round(at(part))), chin.x - 0.24 * body, chin.x + 0.24 * body);
      return { span: r.max - r.min + 1, fill: r.total / Math.max(1, r.max - r.min + 1) };
    };
    const short = end < 0.85;
    const low = wide(Math.max(0.5, end - 0.04)), high = wide(0.42);
    const skirt = !!skirtHem || (short && !coatHem && low.fill > 0.93 && low.span > high.span * 1.2);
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
    if (whole && design.bottom.kind !== 'trousers') below = { hem: 1 - end, legs, bareLeg };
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
  if (whole && (visible > 8 || dress)) {
    // Brown leather can look like brown skin, but a bare foot does not stand on a dark sole.
    const ground = band(feet - 0.01 * body, feet - 0.002 * body, 0.35 * body), soled = ground.colors.length > 0.7 * ground.total && typicalColor(ground.colors)[0] < 28;
    const skinned = soled ? (c: Lab) => distance(c, skin, 0.8) < 7 : isSkin;
    const foot = band(feet - 0.055 * body, feet + 1, 0.35 * body, undefined, skinned);
    barefoot = foot.skin > 0.6;
    if (foot.skin < 0.35 && foot.colors.length > u * u * 0.1) {
      shoeColors = swatches(foot.colors);
      const low = shoeColors[0]!.color, under = bottomColors[0]?.color;
      // From the front a white rubber sole and toe cap cover more than the cloth above them.
      const rubber = low[0] > 75 && chroma(low) < 15;
      const part = (colors: Lab[], like: Lab) => colors.filter((c) => distance(c, like, 0.6) < 25).length / Math.max(1, colors.length);
      const above = rubber ? band(feet - 0.08 * body, feet - 0.035 * body, 0.35 * body, (c) => !under || distance(c, under, 0.6) > 16).colors : [];
      const cloth = above.filter((c) => distance(c, low, 0.6) > 25);
      // Neither a sock nor the shadow under a trouser leg is part of the shoe. A sock does not go on lower down, and a
      // shadow covers little of a white shoe, while a real upper covers much of what is above the sole.
      const upper = cloth.length > UPPER * above.length ? palette(cloth, 4, 14, 0.7).find((s) => s.share > 0.2 && chroma(s.color) + Math.abs(s.color[0] - low[0]) > 30 && part(foot.colors, s.color) > 0.05) : undefined;
      // Seen from the front, a thick dark sole can cover as much as the leather above it.
      const leather = !upper && low[0] < 20 && chroma(low) < 10 ? palette(band(feet - 0.055 * body, feet - 0.018 * body, 0.35 * body, (c) => c[0] < 80 && distance(c, low, 0.6) > 12 && (!under || distance(c, under, 0.6) > 9), skinned).colors, 4, 14, 0.7).find((s) => s.share > 0.4 && shoeColors.some((t) => distance(t.color, s.color, 0.6) < 12)) : undefined;
      const color = upper?.color ?? leather?.color ?? low;
      const sole = upper ? low : typicalColor(band(feet - 0.012 * body, feet + 1, 0.35 * body).colors);
      const dark = color[0] < 30 && chroma(color) < 14, polished = dark || (!upper && color[0] < 22 && chroma(color) < 24 && sole[0] < 22);
      // How far up the leg the shoe color goes tells boots from low shoes.
      let shaft = 0;
      for (let part = 0.02; part < 0.4; part += 0.005) {
        const here = band(feet - part * body, feet - (part - 0.012) * body, 0.35 * body, undefined, skinned).colors;
        // Skip the sole.
        if (part < 0.05) continue;
        if (!here.length || distance(typicalColor(here), color, 0.5) > 18 || (dark && distance(typicalColor(here), color, 0) > 7)) break;
        shaft = part;
      }
      // Socks on bare legs: cloth from the shoe up to where the skin begins.
      if (!robe && below && design.bottom) {
        const { hem, legs, bareLeg } = below;
        let up = 0, bare = 0;
        for (let part = Math.max(shaft, 0.06) + 0.01; part < hem && bare < 3; part += 0.01) {
          const here = legs(1 - part);
          if (here.colors.length < 5) break;
          if (here.bare < 0.4 && !bare) up = part; else bare++;
        }
        const colors = up ? band(feet - up * body, feet - (Math.max(shaft, 0.06) + 0.02) * body, 0.24 * body, (c) => !bareLeg(c), () => false).colors : [];
        if (bare >= 3 && up > SOCKS[0] - 0.03 && colors.length > 20) {
          design.bottom.sockColor = labToHex(typicalColor(colors));
          design.bottom.sockHeight = unit((up - SOCKS[0]) / (SOCKS[1] - SOCKS[0]));
          measured.push('bottom.sockColor', 'bottom.sockHeight');
        }
      }
      // On a bare leg or a sock even a low shoe shows up to its opening. Trousers cover that part.
      // A photograph from above shows the toes below the heels, so a white sneaker seems taller. White boots reach clearly higher.
      const boots = shaft > (design.bottom && design.bottom.kind !== 'trousers' ? 0.115 : rubber && !upper ? 0.1 : 0.075) && (robe ? shaft > 0.12 : !design.bottom || distance(color, bottomColors[0]!.color, 0.6) > 16);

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
      design.shoes = { kind: boots || leather ? 'boots' : polished ? 'dress' : 'sneakers', color: labToHex(color), soleColor: labToHex(sole) };
      // Our plain boots end at about a tenth of the way up. Only clearly taller shafts count.
      if (boots) {
        // Drawn laces, eyelets and buckles break up the leather. A plain shaft is one tone with thin highlights.
        const upper = band(feet - 0.13 * body, feet - 0.02 * body, 0.35 * body).colors;
        if (upper.filter((c) => c[0] > color[0] + 22 || chroma(c) > chroma(color) + 16).length < upper.length * 0.05) design.shoes.laces = false;
      }
      // Trousers of the same color hide where the shaft ends.
      if (boots && robe) design.shoes.height = 0.6;
      else if (boots && shaft > 0.135) {
        design.shoes.height = unit((shaft - 0.16) / 0.185);
        measured.push('shoes.height');
      }
      confidence.shoes = 0.6 * fg.confidence;
      measured.push('shoes.color', 'shoes.soleColor');
    }
  }
  return { design, measured, confidence, topColors, bottomColors, shoeColors, barefoot };
}
