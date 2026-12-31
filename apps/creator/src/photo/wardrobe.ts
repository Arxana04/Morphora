// Picks the wardrobe item closest to the clothing in a photo, by the colors of
// its thumbnail plus sleeve and leg length.
import { distance, labAt, palette, toLab, type Pixels, type Swatch } from './color';
import { findForeground } from './regions';

export interface Garment {
  id: string;
  version: string;
  name: string;
  colors: Swatch[];
  /** Long sleeves or full-length legs. */
  long: boolean;
  collar: 'high' | 'stand' | 'hood' | 'other';
}
export interface GarmentMatch {
  thumbnailUrl?: string;
  id: string;
  version: string;
  name: string;
  /** 0 is identical. Above 20 only the general idea matches. */
  difference: number;
  color: 'close' | 'similar' | 'different';
  /** Known ways this item is unlike the photo, besides color. */
  differs: string[];
}
export interface Wanted {
  colors: Swatch[];
  long?: boolean;
  collar?: 'none' | 'crew' | 'stand' | 'high' | 'cowl';
  shoes?: 'dress' | 'boots' | 'sneakers';
}

const LONG_SLEEVES = /hoodie|jacket|gakuran|overshirt|coat|sweater/i;
const COLLARS: [Garment['collar'], RegExp][] = [['high', /spiral|shinobi/i], ['stand', /gakuran/i], ['hood', /hoodie|circuit/i]];

/** Reads colors and proportions from a thumbnail. */
export function readGarment(image: Pixels, item: { id: string; version: string; name: string }, part: 'top' | 'bottom' | 'shoes'): Garment {
  const lab = toLab(image);
  const { mask } = findForeground(image, lab);
  const { width: w } = image;
  const colors = [];
  let x0 = w, x1 = 0, y0 = image.height, y1 = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i]) {
    colors.push(labAt(lab, i));
    const x = i % w, y = (i / w) | 0;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const long = part === 'bottom' ? (y1 - y0) > 1.7 * (x1 - x0) : LONG_SLEEVES.test(`${item.id} ${item.name}`);
  return { ...item, colors: palette(colors, 5, 12, 0.8).filter((s) => s.share > 0.02), long, collar: COLLARS.find(([, name]) => name.test(`${item.id} ${item.name}`))?.[0] ?? 'other' };
}

export function closestGarment({ colors, long, collar, shoes }: Wanted, garments: Garment[]): GarmentMatch | null {
  let best: GarmentMatch | null = null;
  const tall = collar === 'high' || collar === 'stand';
  const cost = (from: Swatch[], to: Swatch[], weight: (share: number) => number) => {
    const total = from.reduce((s, c) => s + weight(c.share), 0);
    return from.reduce((s, c) => s + (weight(c.share) / total) * Math.min(...to.map((t) => distance(c.color, t.color, 0.8))), 0);
  };
  for (const g of garments) {
    if (!g.colors.length || !colors.length) continue;
    // Colors the garment adds count too: a neon stripe is small but changes the look.
    const color = 0.55 * cost(colors, g.colors, (s) => s) + 0.45 * cost(g.colors, colors, Math.sqrt);
    const fits = g.collar === 'high' || g.collar === 'stand';
    const difference = Math.round(color + (long !== undefined && long !== g.long ? 18 : 0) + ((collar === 'cowl' ? g.collar !== 'hood' : collar && tall !== fits) ? 5 : 0));
    if (best && difference >= best.difference) continue;
    const differs: string[] = [];
    if (long !== undefined && long !== g.long) differs.push(long ? 'too short' : 'too long');
    if (tall && !fits) differs.push(collar === 'high' ? 'no high collar' : 'no standing collar');
    if (collar === 'cowl' && g.collar !== 'hood') differs.push('no hood');
    else if (collar && collar !== 'cowl' && g.collar === 'hood') differs.push('has a hood');
    if (shoes && /sandal/i.test(g.name)) differs.push('open sandals');
    best = { id: g.id, version: g.version, name: g.name, difference, color: color < 12 ? 'close' : color < 20 ? 'similar' : 'different', differs };
  }
  return best;
}

export const describeMatch = (m: GarmentMatch) => `${m.name} (${m.color} color${m.differs.length ? `, ${m.differs.join(', ')}` : ''})`;
