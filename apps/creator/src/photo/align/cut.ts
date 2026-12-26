// How loose the clothes are. A picture cannot tell a loose cut from a wide body for certain, but the gap
// between the legs and the space under the arms say a lot. Without this every garment kept a middling cut and
// the body was made thinner or wider to make up for it.
import type { Score } from './outline';

export interface Cut { top: number; bottom: number }
/** Height bands of an outline score: above and below the chest, legs, feet. The feet wear shoes. */
const BANDS = { top: [0, 1], bottom: [2] } as const;
const STEP = 0.35, LEAST = 0.002;
const two = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;

/**
 * Tries a tighter and a looser cut, then one in between. Tailoring takes about a second, so there are at
 * most four trials, and each one judges the top and the bottom at once.
 * @param wear Tailors a cut and scores every view of it.
 */
export async function searchCut(start: Cut, wear: (cut: Cut) => Promise<Score[]>, stop: () => boolean = () => false): Promise<Cut> {
  const parts = ['top', 'bottom'] as const;
  const seen: Record<(typeof parts)[number], Map<number, number>> = { top: new Map(), bottom: new Map() };
  const attempt = async (cut: Cut) => {
    const scores = await wear(cut);
    for (const part of parts) {
      const values = scores.flatMap(({ bands }) => BANDS[part].map((b) => bands[b])).filter((v): v is number => v != null);
      if (values.length) seen[part].set(cut[part], values.reduce((s, v) => s + v, 0) / values.length);
    }
  };
  const ranked = (part: (typeof parts)[number]) => [...seen[part]].sort((a, b) => b[1] - a[1]);
  const next = (move: (part: (typeof parts)[number]) => number): Cut => ({ top: two(move('top')), bottom: two(move('bottom')) });
  await attempt(start);
  for (const move of [-STEP, STEP]) if (!stop()) await attempt(next((part) => start[part] + move));
  // Outlines differ by an amount that grows evenly on both sides of the right cut, so it lies between the best two.
  // Where the last step to the outermost cut still gained as much as the one before, the right one lies beyond it.
  if (!stop()) await attempt(next((part) => {
    const [a, b, c] = ranked(part);
    if (a && b && c && (a[0] - b[0]) * (b[0] - c[0]) > 0 && a[1] - b[1] > 0.8 * (b[1] - c[1]) && b[1] - c[1] > LEAST) return a[0] + Math.sign(a[0] - b[0]) * STEP / 2;
    return a && b ? (a[0] + b[0]) / 2 : start[part];
  }));
  return next((part) => {
    const [best] = ranked(part), own = seen[part].get(start[part]);
    return best && own !== undefined && best[1] > own + LEAST ? best[0] : start[part];
  });
}
