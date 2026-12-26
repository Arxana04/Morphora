// What to draw, as data. Every picture after the first is drawn from the approved master, so mistakes do not add up.
export type SheetAge = 'unknown' | 'adult' | 'minor';
export interface SheetBrief { description: string; style: 'anime' | 'semi-realistic' | 'realistic'; /** Only a person sets this, in the studio. */ age: SheetAge }

/** What a finished picture is measured for. */
export type CheckId = 'one-figure' | 'background' | 'height-lines' | 'outline-back' | 'outline-sides' | 'colours' | 'facing-left' | 'facing-right' | 'facing-away' | 'one-object' | 'same-head' | 'five-fingers' | 'thumb-left' | 'thumb-right' | 'fabric';
export interface SheetRecipe {
  id: string; version: number; group: 'Master' | 'Turnaround' | 'Head' | 'Face' | 'Body' | 'Head turns' | 'Hands' | 'Feet and shoes' | 'Clothing' | 'Details';
  label: string;
  /** Pictures sent along. */
  references: string[];
  camera: string; change: string;
  shape: 'portrait' | 'square';
  checks: CheckId[];
  adultsOnly?: boolean;
  /** The sheet that shows the same thing from the opposite side, for the mirrored outline. */
  pair?: string;
  /** Not needed to build a character. It is kept as a reference. */
  extra?: boolean;
}

const whole = 'The whole figure is visible from the top of the hair to the soles, with a little space above and below. The character stands upright with arms held about 25 degrees away from the body, palms in, fingers relaxed, feet slightly apart.';
const head = 'Only the head and neck fill the picture, down to the collarbones, nothing cropped at the top or sides.';
const turnaround = (id: string, label: string, camera: string, checks: CheckId[], more: Partial<SheetRecipe> = {}): SheetRecipe => ({
  id: 'turnaround.' + id, version: 1, group: 'Turnaround', label, references: ['master'], camera: `${camera} ${whole}`, change: 'Only the camera moves. The pose, the size in the picture and the height of head, waist, knees and soles stay exactly as in the reference.', shape: 'portrait', checks: ['one-figure', 'background', ...checks, 'colours'], ...more,
});
const face = (id: string, label: string, change: string, extra = false): SheetRecipe => ({ id: 'face.' + id, version: 2, group: 'Face', label, references: ['master', 'head.front'], camera: `Straight on from the front, orthographic. ${head}`, change, shape: 'square', checks: ['background', 'same-head'], ...(extra && { extra }) });
const body = (id: string, label: string, camera: string, checks: CheckId[]): SheetRecipe => ({
  id: 'body.' + id, version: 1, group: 'Body', label, references: ['master'], camera: `${camera} ${whole}`, change: 'Replace the clothes with a plain, opaque, matte grey athletic base layer that covers the torso, arms and thighs, as used for costume fitting. Bare feet. Hair, face and proportions stay the same. Neutral technical reference.', shape: 'portrait', checks: ['one-figure', 'background', ...checks], adultsOnly: true,
});

const FRONT = 'Straight on from the front, orthographic, at mid-body height.', BACK = 'Straight on from behind, orthographic, at mid-body height. The face is not visible.';
const LEFT = 'Exact side view of the character’s own left side, orthographic. The nose points to the left edge of the picture.', RIGHT = 'Exact side view of the character’s own right side, orthographic. The nose points to the right edge of the picture.';

/** Eight directions around the straight front view, for a head that turns. */
const turns: SheetRecipe[] = ([['up-left', 'up and left'], ['up', 'up'], ['up-right', 'up and right'], ['left', 'left'], ['right', 'right'], ['down-left', 'down and left'], ['down', 'down'], ['down-right', 'down and right']] as const).map(([id, words]) => {
  const side = id.endsWith('left') ? 'left' : id.endsWith('right') ? 'right' : '', tilt = id.startsWith('up') ? 'The chin lifts 20 degrees.' : id.startsWith('down') ? 'The chin drops 20 degrees.' : 'The head stays level.';
  return { id: 'turn.' + id, version: 1, group: 'Head turns' as const, label: `Looking ${words}`, references: ['master', 'head.front'], camera: `The camera stays straight in front. ${head}`, change: `Only the head moves. ${tilt} ${side ? `It turns 30 degrees towards the ${side} edge of the picture.` : 'It does not turn sideways.'} The eyes look the same way as the nose. Neutral face, both eyes open.`, shape: 'square' as const, checks: ['background' as const, ...(side ? [`facing-${side}` as const] : [])], extra: true };
});
const SPREAD = 'Fingers straight, spread apart and pointing up, all five clearly separate.';
const alone = 'It is shown alone, large and complete, with space on every side.';
const hand = (id: string, label: string, side: 'left' | 'right', view: string, checks: CheckId[] = []): SheetRecipe => ({
  id: 'hand.' + id, version: 1, group: 'Hands', label, references: ['master'], camera: `Straight on, orthographic. ${view} ${alone}`, change: `Show only the character’s own ${side} hand, cut off just above the wrist, with the same skin, nails, rings and gloves. No body.`, shape: 'square', checks: ['one-object', 'background', ...checks], extra: true,
});
const shoe = (id: string, label: string, view: string): SheetRecipe => ({
  id: 'foot.' + id, version: 1, group: 'Feet and shoes', label, references: ['master'], camera: `Orthographic. ${view} ${alone}`, change: 'Show only the character’s left shoe with nobody in it, or the bare left foot cut off above the ankle if they wear none. One shoe, not a pair.', shape: 'square', checks: ['one-object', 'background'], extra: true,
});
const garment = (id: string, label: string, what: string, view: string, pair?: string): SheetRecipe => ({
  id: 'clothing.' + id, version: 1, group: 'Clothing', label, references: ['master', ...(pair ? [pair] : [])], camera: `Orthographic. ${view} ${alone}`, change: `Show only the character’s ${what}, laid out flat and symmetric as in a pattern book, with every seam, button and pocket. Nobody wears it. No mannequin, no hanger.`, shape: 'square', checks: ['one-object', 'background', ...(pair ? ['outline-sides' as const] : [])], ...(pair && { pair }), extra: true,
});
const detail = (id: string, label: string, what: string): SheetRecipe => ({
  id: 'detail.' + id, version: 1, group: 'Details', label, references: ['master'], camera: `Straight on, orthographic. ${alone}`, change: `Show only ${what}, exactly as in the reference. Skip this picture if the character has none.`, shape: 'square', checks: ['one-object', 'background'], extra: true,
});

export const recipes: readonly SheetRecipe[] = [
  { id: 'master', version: 1, group: 'Master', label: 'Whole figure, front', references: [], camera: `${FRONT} ${whole} Neutral face, both eyes open, looking at the camera.`, change: '', shape: 'portrait', checks: ['one-figure', 'background'] },
  turnaround('left', 'Left side', LEFT, ['height-lines', 'facing-left', 'outline-sides'], { pair: 'turnaround.right' }),
  turnaround('right', 'Right side', RIGHT, ['height-lines', 'facing-right', 'outline-sides'], { pair: 'turnaround.left' }),
  turnaround('back', 'Back', BACK, ['height-lines', 'facing-away', 'outline-back']),
  { id: 'head.front', version: 1, group: 'Head', label: 'Face, front', references: ['master'], camera: `Straight on from the front, orthographic. ${head} Neutral face, both eyes open.`, change: 'A close-up of the same face with the same features, hair and colours.', shape: 'square', checks: ['background'] },
  { id: 'head.left', version: 2, group: 'Head', label: 'Head, left side', references: ['master', 'head.front'], camera: `${LEFT} ${head}`, change: 'Only the camera moves.', shape: 'square', checks: ['background', 'facing-left'] },
  { id: 'head.back', version: 2, group: 'Head', label: 'Head, back', references: ['master'], camera: `${BACK} ${head}`, change: 'Only the camera moves.', shape: 'square', checks: ['background', 'facing-away'] },
  face('blink', 'Eyes closed', 'Both eyes are gently closed. Everything else stays the same.'),
  face('smile', 'Smile', 'A soft closed-mouth smile. Everything else stays the same.'),
  face('open', 'Open mouth', 'The mouth is open as when saying “ah”. Everything else stays the same.'),
  body('front', 'Body, front', FRONT, []),
  body('side', 'Body, side', LEFT, ['facing-left']),
  body('back', 'Body, back', BACK, ['facing-away']),
  turnaround('three-quarter-left', 'Three-quarter, left', `Turned 45 degrees, orthographic. The nose points towards the left edge of the picture, and both eyes are visible.`, ['height-lines', 'facing-left'], { extra: true }),
  turnaround('three-quarter-right', 'Three-quarter, right', `Turned 45 degrees, orthographic. The nose points towards the right edge of the picture, and both eyes are visible.`, ['height-lines', 'facing-right'], { extra: true }),
  { id: 'head.right', version: 1, group: 'Head', label: 'Head, right side', references: ['master', 'head.front'], camera: `${RIGHT} ${head}`, change: 'Only the camera moves.', shape: 'square', checks: ['background', 'facing-right'], extra: true },
  ...turns,
  face('i', 'Mouth says “ee”', 'The mouth says “ee”: lips stretched wide, teeth close together. Everything else stays the same.', true),
  face('u', 'Mouth says “oo”', 'The mouth says “oo”: lips small and pushed forward. Everything else stays the same.', true),
  face('e', 'Mouth says “eh”', 'The mouth says “eh”: half open and a little wide. Everything else stays the same.', true),
  face('o', 'Mouth says “oh”', 'The mouth says “oh”: open and round. Everything else stays the same.', true),
  face('angry', 'Angry', 'An angry look: brows low and drawn together, lips pressed. Everything else stays the same.', true),
  face('sad', 'Sad', 'A sad look: inner brows raised, corners of the mouth down. Everything else stays the same.', true),
  face('surprised', 'Surprised', 'A surprised look: brows high, eyes wide, mouth slightly open. Everything else stays the same.', true),
  hand('left-back', 'Left hand, back', 'left', 'The back of the hand faces the viewer, so the thumb points to the right edge of the picture. ' + SPREAD, ['five-fingers', 'thumb-right']),
  hand('left-palm', 'Left hand, palm', 'left', 'The palm faces the viewer, so the thumb points to the left edge of the picture. ' + SPREAD, ['five-fingers', 'thumb-left']),
  hand('right-back', 'Right hand, back', 'right', 'The back of the hand faces the viewer, so the thumb points to the left edge of the picture. ' + SPREAD, ['five-fingers', 'thumb-left']),
  hand('right-palm', 'Right hand, palm', 'right', 'The palm faces the viewer, so the thumb points to the right edge of the picture. ' + SPREAD, ['five-fingers', 'thumb-right']),
  hand('side', 'Hand from the side', 'left', 'Seen exactly from the thumb side, fingers straight and together, pointing up.'),
  hand('fist', 'Fist', 'left', 'Closed in a fist, seen from the front of the knuckles.'),
  hand('relaxed', 'Relaxed hand', 'left', 'Hanging relaxed, fingers slightly bent, seen from the back of the hand.'),
  shoe('front', 'Shoe, front', 'Straight on from the front.'), shoe('side', 'Shoe, side', 'Exact side view from the outer side, sole flat on the ground, toe pointing to the left edge of the picture.'),
  shoe('back', 'Shoe, back', 'Straight on from behind.'), shoe('sole', 'Shoe, sole', 'The sole from straight below, toe pointing up.'),
  garment('top-front', 'Top, front', 'top garment', 'Seen from the front.'), garment('top-back', 'Top, back', 'top garment', 'Seen from behind.', 'clothing.top-front'),
  garment('bottom-front', 'Bottom, front', 'trousers, skirt or shorts', 'Seen from the front.'), garment('bottom-back', 'Bottom, back', 'trousers, skirt or shorts', 'Seen from behind.', 'clothing.bottom-front'),
  { id: 'clothing.fabric', version: 1, group: 'Clothing', label: 'Fabric close-up', references: ['master'], camera: 'Straight down onto the cloth, very close.', change: 'Show only the cloth of the largest garment. It fills the whole picture and lies flat, with its weave, stitching and pattern. No person.', shape: 'square', checks: ['fabric'], extra: true },
  detail('accessory', 'Accessory', 'the main accessory, such as an earring, belt, bag or hair ornament'), detail('mark', 'Mark on the skin', 'the tattoo, scar or birthmark, flattened as a decal'), detail('held', 'Held object', 'the object the character carries, upright, tip at the top'),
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
    r.id === 'clothing.fabric' ? 'No text, no border, one picture, no panels.' : 'Background: one flat light grey, no floor, no shadow, no border, no text. ' + (r.group === 'Master' || r.group === 'Turnaround' || r.group === 'Body' ? 'Exactly one figure, one picture, no panels.' : 'One picture, no panels.'),
    `Format: ${r.shape}.`,
    fix.length > 0 && `The last try was refused. Correct this: ${fix.join(' ')}`,
  ].filter(Boolean).join('\n');
}
