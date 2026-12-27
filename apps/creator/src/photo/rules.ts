// When a character counts as matching its pictures. Every rule is measured on renders of the
// finished character or on its saved settings, never on what the reader hoped to apply.
import type { CharacterConfig } from '@character-studio/shared-types';
import type { PhotoAnalysis } from './analyze';
import type { FitReport } from './fit';
import type { ScorePart, ViewName } from './score';

export interface Rule {
  id: string;
  label: string;
  pass: boolean;
  /** What was measured and what is needed, for people. */
  detail: string;
  /** 0 when the rule holds, 1 when it is missed by its whole limit. */
  short: number;
}

// The limits say what looks the same side by side. They are goals, not what fitting usually reaches,
// so a character can be good and still miss some. Do not loosen them to make a result pass.
/** Outlines, lowest accepted overlap. */
export const OVERLAP: Record<ViewName, number> = { body: 0.88, face: 0.92, headBack: 0.9, bodyBack: 0.88, bodySide: 0.88 };
export const HAIR_OVERLAP = 0.85;
/** Drawn eyes, brows and mouth: ink, white and color in the same places. */
export const DRAWN_ALIKE = 0.6;
/** Outline of cheeks, jaw and chin, in face widths. */
export const JAW = 0.03;
/** Landmarks, largest accepted distance in percent of the head height. */
export const LANDMARKS: Record<ViewName, number> = { body: 8, face: 3, headBack: 8, bodyBack: 8, bodySide: 8 };
/** CIE76. Two colors this close look the same side by side in cel shading. */
export const COLOR = 6;
const VIEWS: Record<ViewName, string> = { body: 'the front', face: 'the face', headBack: 'the back of the head', bodyBack: 'the back', bodySide: 'the side' };
/** A part is judged where it is largest in the picture. */
const CLEAREST: Record<ScorePart, ViewName[]> = {
  skin: ['face', 'body'], hair: ['face', 'body', 'headBack'], undercut: ['headBack', 'bodyBack'],
  jacket: ['body', 'bodyBack'], collar: ['body', 'bodyBack'], trousers: ['body', 'bodyBack'], boots: ['body', 'bodyBack'],
};
const PART_NAMES: Record<ScorePart, string> = { skin: 'Skin', hair: 'Hair', undercut: 'Undercut', jacket: 'Top', collar: 'Collar', trousers: 'Legs', boots: 'Shoes' };

function measured(id: string, label: string, value: number, limit: number, atLeast: boolean, show: (v: number) => string): Rule {
  const short = Math.max(0, atLeast ? (limit - value) / limit : (value - limit) / limit);
  return { id, label, pass: short === 0, detail: `${show(value)}, needs ${atLeast ? 'at least' : 'at most'} ${show(limit)}`, short: Math.min(1, short) };
}

/** Details that make a character recognizable. Each one that was read must be on the finished character. */
function details(analysis: PhotoAnalysis, { faceDesign: face, outfitDesign: outfit }: CharacterConfig['appearance']): Rule[] {
  const { marks } = analysis, read = analysis.outfit.design.top, worn = outfit?.top;
  const out: Rule[] = [];
  const need = (id: string, label: string, seen: unknown, has: boolean) => {
    if (seen) out.push({ id, label, pass: has, detail: has ? 'read and applied' : 'read, but missing on the character', short: has ? 0 : 1 });
  };
  need('detail.closed', 'Shut eye', marks?.closed, !!face && face.eyesClosed === marks?.closed);
  need('detail.scar', 'Scar over the eye', marks?.scar, !!face?.marks?.some((m) => m.kind === 'eyeScar' && m.side === marks?.scar?.side));
  need('detail.earrings', 'Earrings', marks?.earrings, !!face?.earrings && face.earrings.side === marks?.earrings?.side);
  need('detail.sash', 'Sash', read?.sashColor, !!worn?.sashColor);
  need('detail.armband', 'Armband', read?.armband, !!worn?.armband && worn.armband.side === read?.armband?.side);
  need('detail.wrap', 'Open front', read?.closure === 'wrap', worn?.closure === 'wrap');
  need('detail.buttons', 'Buttons', read?.buttonColor, !!worn?.buttonColor);
  return out;
}

/** What fitting measured on the finished character. */
export type Measured = Pick<FitReport, 'scores' | 'hairOverlap' | 'drawnFace' | 'jaw'>;

export function checkRules(analysis: PhotoAnalysis, fit: Measured, appearance: CharacterConfig['appearance']): Rule[] {
  const scores = fit.scores?.after ?? [];
  const percent = (v: number) => `${Math.round(v * 100)}%`, out: Rule[] = [];
  if (fit.hairOverlap) out.push(measured('hair.outline', 'Hair outline', fit.hairOverlap[1], HAIR_OVERLAP, true, percent));
  if (fit.drawnFace) out.push(measured('face.drawn', 'Eyes, brows and mouth', 1 - fit.drawnFace[1], DRAWN_ALIKE, true, percent));
  if (fit.jaw) out.push(measured('face.jaw', 'Jaw and chin', fit.jaw[1], JAW, false, (v) => `${Math.round(v * 100)}% off`));
  for (const { view, overlap, landmarks } of scores) {
    out.push(measured(`outline.${view}`, `Outline from ${VIEWS[view]}`, overlap, OVERLAP[view], true, percent));
    if (landmarks !== null) out.push(measured(`landmarks.${view}`, `Proportions from ${VIEWS[view]}`, landmarks, LANDMARKS[view], false, (v) => `${v}% off`));
  }
  for (const [part, views] of Object.entries(CLEAREST) as [ScorePart, ViewName[]][]) {
    const value = views.map((name) => scores.find((s) => s.view === name)?.colors[part]).find((v) => v !== undefined);
    if (value !== undefined) out.push(measured(`color.${part}`, `${PART_NAMES[part]} color`, value, COLOR, false, (v) => `difference ${v}`));
  }
  return [...out, ...details(analysis, appearance)];
}

/** A result that could not be measured, or lacks a rule the best one has, hides its misses. It is never the better one. */
export function missing(rules: Rule[] | null, best?: Rule[] | null): boolean {
  return !rules || !!best?.some(({ id }) => !rules.some((r) => r.id === id));
}

/** How far all rules together are missed. Fitting goes on while this shrinks. */
export const shortfall = (rules: Rule[]) => rules.reduce((sum, r) => sum + r.short, 0);

/** Never read from pictures, so no rule can vouch for them. */
export const NOT_READ = 'Weapons and other carried objects, tattoos, and scars or muscle lines on the body are not read from pictures.';

export function describeRules(rules: Rule[]): string[] {
  const missed = rules.filter((r) => !r.pass);
  return [`${rules.length - missed.length} of ${rules.length} rules passed.`, ...missed.map((r) => `Missed: ${r.label} (${r.detail}).`), NOT_READ];
}
