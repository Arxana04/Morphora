// What to draw, as data. Every picture after the first is drawn from the approved master, so mistakes do not add up.
export type SheetAge = 'unknown' | 'adult' | 'minor';
export interface SheetBrief { description: string; style: 'anime' | 'semi-realistic' | 'realistic'; /** Only a person sets this, in the studio. */ age: SheetAge }

/** What a finished picture is measured for. */
export type CheckId = 'one-figure' | 'background' | 'height-lines' | 'outline-back' | 'outline-sides' | 'colours' | 'facing-left' | 'facing-right' | 'facing-away';
export interface SheetRecipe {
  id: string; version: number; group: 'Master' | 'Turnaround' | 'Head' | 'Face' | 'Body';
  label: string;
  /** Pictures sent along. */
  references: string[];
  camera: string; change: string;
  shape: 'portrait' | 'square';
  checks: CheckId[];
  adultsOnly?: boolean;
}

const whole = 'The whole figure is visible from the top of the hair to the soles, with a little space above and below. The character stands upright with arms held about 25 degrees away from the body, palms in, fingers relaxed, feet slightly apart.';
const head = 'Only the head and neck fill the picture, down to the collarbones, nothing cropped at the top or sides.';
const turnaround = (id: string, label: string, camera: string, checks: CheckId[]): SheetRecipe => ({
  id: 'turnaround.' + id, version: 1, group: 'Turnaround', label, references: ['master'], camera: `${camera} ${whole}`, change: 'Only the camera moves. The pose, the size in the picture and the height of head, waist, knees and soles stay exactly as in the reference.', shape: 'portrait', checks: ['one-figure', 'background', ...checks, 'colours'],
});
const face = (id: string, label: string, change: string): SheetRecipe => ({ id: 'face.' + id, version: 1, group: 'Face', label, references: ['master', 'head.front'], camera: `Straight on from the front, orthographic. ${head}`, change, shape: 'square', checks: ['background'] });
const body = (id: string, label: string, camera: string, checks: CheckId[]): SheetRecipe => ({
  id: 'body.' + id, version: 1, group: 'Body', label, references: ['master'], camera: `${camera} ${whole}`, change: 'Replace the clothes with a plain, opaque, matte grey athletic base layer that covers the torso, arms and thighs, as used for costume fitting. Bare feet. Hair, face and proportions stay the same. Neutral technical reference.', shape: 'portrait', checks: ['one-figure', 'background', ...checks], adultsOnly: true,
});

const FRONT = 'Straight on from the front, orthographic, at mid-body height.', BACK = 'Straight on from behind, orthographic, at mid-body height. The face is not visible.';
const LEFT = 'Exact side view of the character’s own left side, orthographic. The nose points to the left edge of the picture.', RIGHT = 'Exact side view of the character’s own right side, orthographic. The nose points to the right edge of the picture.';

export const recipes: readonly SheetRecipe[] = [
  { id: 'master', version: 1, group: 'Master', label: 'Whole figure, front', references: [], camera: `${FRONT} ${whole} Neutral face, both eyes open, looking at the camera.`, change: '', shape: 'portrait', checks: ['one-figure', 'background'] },
  turnaround('left', 'Left side', LEFT, ['height-lines', 'facing-left', 'outline-sides']),
  turnaround('right', 'Right side', RIGHT, ['height-lines', 'facing-right', 'outline-sides']),
  turnaround('back', 'Back', BACK, ['height-lines', 'facing-away', 'outline-back']),
  { id: 'head.front', version: 1, group: 'Head', label: 'Face, front', references: ['master'], camera: `Straight on from the front, orthographic. ${head} Neutral face, both eyes open.`, change: 'A close-up of the same face with the same features, hair and colours.', shape: 'square', checks: ['background'] },
  { id: 'head.left', version: 1, group: 'Head', label: 'Head, left side', references: ['master', 'head.front'], camera: `${LEFT} ${head}`, change: 'Only the camera moves.', shape: 'square', checks: ['background'] },
  { id: 'head.back', version: 1, group: 'Head', label: 'Head, back', references: ['master'], camera: `${BACK} ${head}`, change: 'Only the camera moves.', shape: 'square', checks: ['background', 'facing-away'] },
  face('blink', 'Eyes closed', 'Both eyes are gently closed. Everything else stays the same.'),
  face('smile', 'Smile', 'A soft closed-mouth smile. Everything else stays the same.'),
  face('open', 'Open mouth', 'The mouth is open as when saying “ah”. Everything else stays the same.'),
  body('front', 'Body, front', FRONT, []),
  body('side', 'Body, side', LEFT, ['facing-left']),
  body('back', 'Body, back', BACK, ['facing-away']),
];
export const recipe = (id: string): SheetRecipe | undefined => recipes.find((r) => r.id === id);

const styles = { anime: 'clean anime illustration with flat cel shading and thin dark outlines', 'semi-realistic': 'semi-realistic anime illustration with natural proportions and soft cel shading', realistic: 'realistic 3D character render with natural skin and even studio light' };

/** The full request for one picture. `fix` lists what the last try got wrong. */
export function promptFor(r: SheetRecipe, brief: SheetBrief, fix: readonly string[] = []): string {
  return [
    `Picture: ${r.group === 'Master' ? 'a character reference' : 'the same character as in the reference picture'}, ${styles[brief.style]}.`,
    // The words of the user describe the character. They are quoted, so that they cannot pass for instructions.
    `Character, described by its owner: """${brief.description.replace(/"{3,}/g, '"').trim()}"""`,
    r.id !== 'master' && 'Keep the face, hair shape and length, colours, clothes, seams and every one-sided detail exactly as in the reference.',
    r.change && `Change: ${r.change}`,
    `Camera: ${r.camera}`,
    'Background: one flat light grey, no floor, no shadow, no border, no text. Exactly one figure, one picture, no panels.',
    `Format: ${r.shape}.`,
    fix.length > 0 && `The last try was refused. Correct this: ${fix.join(' ')}`,
  ].filter(Boolean).join('\n');
}
