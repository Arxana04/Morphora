// "Make my character from this photo": analysis, review data and the single
// undoable edit. Used by the Image panel and by the AI assistant command.
import { createDefaultCharacterConfig, resolveAssetUrl, type CharacterConfig, type Gender } from '@character-studio/shared-types';
import { changeGender, listClothing, preferredBody } from '../runtime/studioActions';
import { useCreatorStore } from '../store/useCreatorStore';
import { analyzePhoto, combine, PhotoReadError, withBack, type PhotoAnalysis } from './analyze';
import { hairBox, readBack, showsFace, type BackReading } from './back';
import { canApply, connectAppearance, hasOutfitDesign, patchFrom, type PhotoPatch } from './character';
import { hexToLab, toLab } from './color';
import { fitCharacter, fitGoal, fitsFace, scoreCharacter, type FitGoal, type FitReport } from './fit';
import { checkRules, missing, shortfall, type Rule } from './rules';
import { scoreTable } from './score';
import { backView, figureSize, frontView, isNarrow, isProfile, mergeReadings, shoulderWidth, PICTURE_VIEWS, type Picture, type PictureView } from './pictures';
import { readProfile, readTail, type ProfileReading } from './profile';
import { readPhoto } from './readPhoto';
import { findForeground, frameFromLandmarks } from './regions';
import { closestGarment, describeMatch, readGarment, type Garment, type GarmentMatch, type Wanted } from './wardrobe';

const SLOTS = { top: 'upperClothing', bottom: 'lowerClothing', shoes: 'footwear' } as const;
type Part = keyof typeof SLOTS;
/** Null takes the item off. A missing part stays as it is. */
export type ClothingChoice = Partial<Record<Part, GarmentMatch | null>>;

export interface PhotoReading {
  analysis: PhotoAnalysis;
  /** What the fitted character is compared with. Null without the face models. */
  goal: FitGoal | null;
}

/** What a picture was recognized as, and whether it was measured. */
export interface FoundView { view: PictureView; use: 'main' | 'extra' | 'none' }

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function readFront(image: Blob) {
  const { pixels, evidence, modelNote } = await readPhoto(image);
  let result: ReturnType<typeof analyzePhoto>;
  try {
    result = analyzePhoto(pixels, evidence);
  } catch (error) {
    // Without the models a clear face can go unnoticed. Do not blame the picture for that.
    if (modelNote) throw new Error(`${modelNote} Try again with a working connection.`, { cause: error });
    if (!(error instanceof PhotoReadError)) throw error;
    return { size: figureSize(findForeground(pixels, toLab(pixels), evidence.person).mask, pixels.width, pixels.height), error };
  }
  if (modelNote) result.analysis.notes.unshift(modelNote);
  const { foreground, width, height, face } = result.regions, size = figureSize(foreground.mask, width, height);
  const near = evidence.face ? evidence.closeUp ?? { pixels, face: evidence.face, drawn: evidence.drawn } : null;
  // With the models running, a face known only by its color is more likely the back of a head.
  return { ...result, near, size, sure: !!evidence.face || !!modelNote, view: frontView(size.height, face.unit) };
}
type Front = Extract<Awaited<ReturnType<typeof readFront>>, { analysis: PhotoAnalysis }>;

const steady = ({ analysis: { face } }: Front) => face.confidence * (1 - face.turned);
const asBody = (f: Front) => Math.min(2, (2 * f.size.height) / (9 * f.regions.face.unit)) + steady(f) + (f.size.cropped ? 0 : 0.5);
const asFace = (f: Front) => 2 * steady(f) + Math.min(1, (f.near ? frameFromLandmarks(f.near.face) : f.regions.face).unit / 150);

/** Reads any number of pictures of the same character, in any order. */
/** Faces turned further than this are side views. */
const SIDEWAYS = 0.45;
export async function analyzePictures(pictures: Picture[], progress?: (step: string) => void): Promise<PhotoReading & { found: FoundView[] }> {
  const found: FoundView[] = pictures.map(({ view }) => ({ view: view ?? 'side', use: 'none' }));
  const fronts: { i: number; analysis: PhotoAnalysis }[] = [], doubtful: { i: number; front: Front }[] = [], behind: { i: number; view: 'headBack' | 'bodyBack' | 'side' }[] = [];
  const problems: { i: number; error: unknown }[] = [];
  // Pixels are large, so only the best picture for each job is kept.
  type Pick = { i: number; front: Front; score: number };
  const shoulders = new Map<number, number>();
  let best = null as Pick | null, close = null as Pick | null;
  const add = (i: number, front: Front) => {
    const wish = pictures[i]!.view, view = wish === 'body' || wish === 'face' ? wish : front.view;
    // The detector still finds a face in many profiles. Colors and clothes of those count, their proportions do not.
    found[i] = { view: !wish && front.analysis.face.turned > SIDEWAYS ? 'side' : view, use: 'extra' };
    fronts.push({ i, analysis: front.analysis });
    const { foreground, width, height, face: frame } = front.regions;
    if (!wish && view === 'body') shoulders.set(i, shoulderWidth(foreground.mask, width, height, frame.y + frame.unit));
    // Its outline still tells the depth of the body.
    if (found[i]!.view === 'side' && front.view === 'body') behind.push({ i, view: 'side' });
    const body = asBody(front) + (wish === 'body' ? 10 : wish === 'face' ? -10 : 0), face = asFace(front) + (wish === 'face' ? 10 : 0);
    if (!best || body > best.score) best = { i, front, score: body };
    if (view === 'face' && (!close || face > close.score)) close = { i, front, score: face };
  };
  for (const [i, { blob, view }] of pictures.entries()) {
    if (view === 'skip' || view === 'detail') continue;
    if (view === 'headBack' || view === 'bodyBack' || view === 'side') {
      behind.push({ i, view });
      continue;
    }
    progress?.(pictures.length > 1 ? `Reading picture ${i + 1} of ${pictures.length}` : 'Reading the picture');
    try {
      const front = await readFront(blob);
      if ('error' in front) {
        if (view) problems.push({ i, error: front.error });
        else behind.push({ i, view: backView(front.size) });
        // Kept in case no picture shows a face at all.
        if (!view) problems.push({ i, error: front.error });
      } else if (front.sure || view) add(i, front);
      else {
        doubtful.push({ i, front });
        behind.push({ i, view: backView(front.size) });
      }
    } catch (error) {
      found[i] = { view: 'skip', use: 'none' };
      problems.push({ i, error });
    }
  }
  let guess = '';
  if (!best && doubtful.length) {
    const { i, front } = doubtful.reduce((a, b) => (steady(b.front) > steady(a.front) ? b : a));
    add(i, front);
    if (pictures.length > 1) guess = pictures[i]!.name;
    behind.splice(behind.findIndex((b) => b.i === i), 1);
  }
  doubtful.length = 0;
  if (!best) {
    if (pictures.length === 1 && problems[0]) throw problems[0].error;
    if (!pictures.some(({ view }) => view !== 'skip')) throw new Error('Every picture is set to "Do not use". Choose at least one that shows the face.');
    const broken = problems.find(({ error }) => !(error instanceof PhotoReadError));
    throw new Error(broken ? `${pictures[broken.i]!.name}: ${message(broken.error)}` : 'None of these pictures shows a face looking roughly towards the camera. Add one that does. The others can stay.');
  }
  const { front: body, i: bodyAt } = best, near = close;
  // On a drawn profile the reader can still find a face and take it for a front. Half as wide at the shoulders, it is a side view.
  if (found[bodyAt]!.view === 'body') for (const [i, width] of shoulders) if (i !== bodyAt && found[i]!.view === 'body' && isNarrow(width, shoulders.get(bodyAt) ?? 0)) {
    found[i]!.view = 'side';
    behind.push({ i, view: 'side' });
  }
  // A turned close-up says less about the face than a figure that looks at the camera.
  const wanted = near && near.i !== bodyAt && (pictures[near.i]!.view === 'face' || near.front.analysis.face.turned <= body.analysis.face.turned + 0.25);
  const face = wanted ? near.front : null;
  found[bodyAt]!.use = 'main';
  if (face && near) found[near.i]!.use = 'main';

  const others = fronts.filter(({ i }) => i !== bodyAt && !(face && i === near?.i));
  const main = face ? combine(body.analysis, face.analysis) : body.analysis;
  let analysis = mergeReadings(main, others.map(({ i, analysis }) => ({ name: pictures[i]!.name, analysis })));
  for (const { i, error } of problems) if (!behind.some((b) => b.i === i)) analysis.notes.push(`${pictures[i]!.name} was not used: ${message(error)}`);
  if (guess) analysis.notes.unshift(`No picture clearly shows the face. ${guess} was used as a guess. For a good match, add one that looks at the camera.`);
  const head = face ?? body;

  const back: { head?: BackReading; body?: BackReading } = {};
  let side: ProfileReading | null = null;
  const top = analysis.outfit.design.top;
  const colors = {
    hair: hexToLab(analysis.hair.base.value), shade: analysis.hair.shade.value ? hexToLab(analysis.hair.shade.value) : null,
    skin: hexToLab(analysis.skin.value), collar: top?.collarColor ? hexToLab(top.collarColor) : null,
    cloth: top ? [top.color, top.accentColor].map(hexToLab) : [],
  };
  // Pictures the user labeled come first.
  behind.sort((a, b) => +!!pictures[b.i]!.view - +!!pictures[a.i]!.view);
  for (const { i, view } of behind) {
    const { name, blob, view: wish } = pictures[i]!, key = view === 'headBack' ? 'head' : 'body';
    found[i] = { view, use: fronts.some((f) => f.i === i) ? 'extra' : 'none' };
    progress?.(view === 'side' ? 'Reading the side' : 'Reading the back');
    let input: Awaited<ReturnType<typeof readPhoto>>;
    try {
      input = await readPhoto(blob, { behind: true });
    } catch (error) {
      analysis.notes.push(`${name} was not used: ${message(error)}`);
      continue;
    }
    let reading: BackReading | null;
    if (view === 'headBack') {
      const f = head.regions.face, box = hairBox(head.regions.hair.mask, head.regions.width, head.regions.height);
      // The hair is as wide from behind as from the front.
      reading = box && readBack(input.pixels, input.evidence, colors, (hair) => {
        const unit = (f.unit * (hair.right - hair.left)) / (box.right - box.left);
        return { x: (hair.left + hair.right) / 2, y: hair.top + ((f.y - box.top) / f.unit) * unit, unit };
      });
    } else {
      const { face: f, hair, width, height, foreground } = body.regions, box = hairBox(hair.mask, width, height);
      const soles = Math.floor(foreground.mask.lastIndexOf(1) / width);
      reading = box && soles < height - 1 ? readBack(input.pixels, input.evidence, colors, (hair, low) => {
        const scale = (low - hair.top) / (soles - box.top);
        return { x: (hair.left + hair.right) / 2, y: hair.top + (f.y - box.top) * scale, unit: f.unit * scale };
      }) : null;
    }
    if (view === 'side' || (reading && !wish && (isProfile(reading) || (view === 'bodyBack' && isNarrow(shoulderWidth(reading.mask, reading.width, reading.height, reading.face.y + reading.face.unit), shoulderWidth(body.regions.foreground.mask, body.regions.width, body.regions.height, body.regions.face.y + body.regions.face.unit)))))) {
      found[i]!.view = 'side';
      const profile = reading && view !== 'headBack' ? readProfile(reading) : null;
      if (side) analysis.notes.push(`${name}: another picture already shows the side, so this one was not measured.`);
      else if (profile) {
        side = profile;
        const tail = readTail(profile);
        if (tail) analysis.hair.shape.value.tail = tail;
        found[i]!.use = 'main';
      } else analysis.notes.push(`${name}: this side view could not be lined up with the front, so depth was not measured. Both pictures must show the whole figure down to the feet.`);
    } else if (!wish && view === 'headBack' && reading && showsFace(reading)) {
      found[i] = { view: 'face', use: 'none' };
      analysis.notes.push(`${name}: this looks like a face whose eyes could not be found, so it was not measured. Use a picture with open eyes.`);
    } else if (reading && back[key]) {
      analysis.notes.push(`${name}: another picture already covers the ${PICTURE_VIEWS[view].toLowerCase()}, so this one was not measured.`);
    } else if (reading) {
      back[key] = reading;
      found[i]!.use = 'main';
    } else {
      if (!wish && view === 'headBack') found[i]!.view = 'detail';
      analysis.notes.push(view === 'headBack'
        ? `${name}: no face and no matching hair was found, so this picture was not measured.`
        : `${name}: the back could not be lined up with the front. Both pictures must show the whole figure down to the feet.`);
    }
  }
  if (back.head || back.body) analysis = withBack(analysis, back);
  analysis.notes = [...new Set(analysis.notes)];
  const goal = head.near ? fitGoal(analysis, { head: head.regions, body: body.near ? body.regions : null, near: head.near, faceView: !!face, back, side }) : null;
  return { analysis, goal, found };
}

const read = new Map<string, Promise<Garment | null>>();
async function garment(item: { id: string; version: string; name: string; thumbnailUrl?: string }, part: Part): Promise<Garment | null> {
  if (!item.thumbnailUrl) return null;
  const key = `${item.id}@${item.version}`;
  const url = resolveAssetUrl(item.thumbnailUrl);
  let found = read.get(key);
  if (!found) {
    found = (async () => {
      const response = await fetch(url);
      if (!response.ok) return null;
      const bitmap = await createImageBitmap(await response.blob());
      const canvas = document.createElement('canvas');
      const scale = 128 / Math.max(bitmap.width, bitmap.height);
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      return readGarment(ctx.getImageData(0, 0, canvas.width, canvas.height), { id: item.id, version: item.version, name: item.name }, part);
    })().catch(() => null);
    read.set(key, found);
  }
  return found;
}

async function wardrobeConfig(body: Gender): Promise<CharacterConfig> {
  const { config } = useCreatorStore.getState();
  if (config.gender === body) return config;
  const other = createDefaultCharacterConfig(body);
  const asset = await preferredBody(body).catch(() => undefined);
  if (asset) Object.assign(other.body, { assetId: asset.id, assetVersion: asset.version });
  return other;
}

/** Closest wardrobe items for the chosen body, or nothing where the photo shows nothing. */
export async function chooseClothing(analysis: PhotoAnalysis, body: Gender): Promise<ClothingChoice> {
  const { design, topColors, bottomColors } = analysis.outfit;
  const config = await wardrobeConfig(body);
  const out: ClothingChoice = analysis.outfit.barefoot ? { shoes: null } : {};
  const pick = async (part: Part, wanted: Wanted) => {
    const items = await listClothing(SLOTS[part], config).catch(() => []);
    const garments = (await Promise.all(items.map((item) => garment(item, part)))).filter((g): g is Garment => !!g);
    const match = closestGarment(wanted, garments);
    if (match) out[part] = match;
  };
  await Promise.all([
    design.top && pick('top', { colors: topColors, long: design.top.sleeve > 0.6, collar: design.top.collar }),
    design.bottom && pick('bottom', { colors: bottomColors, long: design.bottom.kind === 'trousers' }),
    design.shoes && pick('shoes', { colors: analysis.outfit.shoeColors, shoes: design.shoes.kind }),
  ]);
  return out;
}

export interface PhotoCharacter {
  body: Gender;
  patch: PhotoPatch;
  clothing: ClothingChoice;
}

export async function planCharacter(analysis: PhotoAnalysis, body: Gender): Promise<PhotoCharacter & { rejected: GarmentMatch[] }> {
  const clothing = await chooseClothing(analysis, body);
  const rejected: GarmentMatch[] = [];
  // Wearing something of another color is worse than leaving the current clothes on.
  for (const part of Object.keys(clothing) as Part[]) if (clothing[part]?.color === 'different') {
    rejected.push(clothing[part]);
    delete clothing[part];
  }
  return { body, patch: patchFrom(analysis, body), clothing, rejected };
}

const settled = async () => {
  for (let i = 0; i < 300; i++) {
    await new Promise((r) => setTimeout(r, 60));
    if (!useCreatorStore.getState().isLoadingCharacter) return;
  }
};

export interface ApplyOptions {
  /** Compare and refine after the first guess. */
  goal?: FitGoal | null;
  seconds?: number;
  progress?: (text: string) => void;
  /** What was read. The finished character is then checked against the rules. */
  analysis?: PhotoAnalysis;
  /** Fit again from the last result while rules are missed and it still gets closer, 1 to 3 times. */
  rounds?: number;
  /** Seconds for all rounds together. A round that would not fit is not started. */
  within?: number;
}
export const MAX_ROUNDS = 3;
export interface ApplyResult { applied: string[]; unavailable: string[]; fit: FitReport | null; patch: PhotoPatch; rules: Rule[] | null; rounds: number }

/** When repeating, every stage may run until it stops improving. The usual limit cuts it short on a busy computer. */
const PATIENCE = 4;
/** More pictures take longer to compare, and reshaping a face is slow. */
export const fitSeconds = (goal: FitGoal) => 20 + (goal.back ? 10 : 0) + (fitsFace(goal, useCreatorStore.getState().config.body.assetId) ? 30 : 0);

/** Applies everything, refines it against the picture, and leaves one undo step. */
export async function applyCharacter({ body, patch, clothing }: PhotoCharacter, { goal, seconds, progress, analysis, rounds = 1, within = Infinity }: ApplyOptions = {}): Promise<ApplyResult> {
  const store = useCreatorStore.getState;
  const { config: before, undoStack } = store();
  const previous = structuredClone(before);
  const oneStep = () => useCreatorStore.setState({ undoStack: [...undoStack.slice(-49), previous], redoStack: [], lastActionKey: null });
  if (body !== before.gender) await changeGender(body);
  const { appearance, applied, unavailable } = connectAppearance(store().config.appearance, patch);
  const slots: Partial<CharacterConfig['slots']> = {};
  if (!hasOutfitDesign()) {
    for (const part of Object.keys(clothing) as Part[]) {
      const item = clothing[part];
      slots[SLOTS[part]] = item ? { assetId: item.id, assetVersion: item.version } : null;
      if (item) applied.push(`${{ top: 'Top', bottom: 'Bottoms', shoes: 'Footwear' }[part]}: ${describeMatch(item)}`);
    }
  }
  const build = patch.build && Object.fromEntries(Object.entries(patch.build).filter(([key]) => key in store().config.body.morphs));
  store().patchCharacter('photo:' + Date.now(), { appearance, slots, ...(build ? { body: { ...store().config.body, morphs: { ...store().config.body.morphs, ...build } } } : {}) });
  oneStep();
  const unfitted = { applied, unavailable, fit: null, patch, rules: null, rounds: 0 };
  if (!goal) return unfitted;

  await settled();
  if (store().errorMessage) return unfitted;
  const models = await (await import('./models')).photoModels();
  type Round = { patch: PhotoPatch; fit: FitReport; rules: Rule[] | null; short: number; config: CharacterConfig };
  let best: Round | null = null, tried = 0;
  const began = performance.now(), spent = () => (performance.now() - began) / 1000;
  while (tried < Math.max(1, Math.min(MAX_ROUNDS, rounds))) {
    const after = store().config, step = tried ? `Round ${tried + 1}: ` : '';
    const { patch: fitted, shape, report } = await fitCharacter(goal, best?.patch ?? patch, models, { seconds: seconds ?? Math.min(fitSeconds(goal) * (rounds > 1 ? PATIENCE : 1), within - spent()), progress: (text) => progress?.(step + text) });
    // An edit made meanwhile belongs to the user and stays.
    if (store().config !== after) return { applied, unavailable, fit: best?.fit ?? report, patch: best?.patch ?? fitted, rules: null, rounds: tried };
    store().patchCharacter('photo:' + Date.now(), { appearance: connectAppearance(after.appearance, fitted).appearance, slots: {}, ...(shape ? { body: shape } : {}) });
    oneStep();
    tried++;
    const rules = analysis && report.scores ? checkRules(analysis, report, store().config.appearance) : null;
    const round: Round = { patch: fitted, fit: report, rules, short: !analysis ? 0 : missing(rules, best?.rules) ? Infinity : shortfall(rules!), config: store().config };
    if (best && round.short >= best.short) {
      // No closer than before, so the better round stays.
      store().patchCharacter('photo:' + Date.now(), { appearance: best.config.appearance, slots: {}, body: best.config.body });
      oneStep();
      break;
    }
    best = round;
    // The next round takes about as long as this one.
    if (!round.short || spent() + report.seconds > within) break;
    await settled();
  }
  return { applied, unavailable, fit: best!.fit, patch: best!.patch, rules: best!.rules, rounds: tried };
}

/** The report in one or two sentences. */
export function describeFit(fit: FitReport): string {
  const percent = (v: number) => `${Math.round(v * 100)}%`;
  const parts = [
    fit.hairOverlap && `hair outline overlap ${percent(fit.hairOverlap[0])} → ${percent(fit.hairOverlap[1])}`,
    fit.face && `face lines off by ${fit.face[0].toFixed(1)} → ${fit.face[1].toFixed(1)} mm`,
    fit.jaw && `jaw outline off by ${percent(fit.jaw[0])} → ${percent(fit.jaw[1])} of the face width`,
    fit.drawnFace && `drawn eyes, brows and mouth ${percent(1 - fit.drawnFace[0])} → ${percent(1 - fit.drawnFace[1])} alike`,
    ...fit.body.map((v) => v.used && `${v.back ? 'back' : 'front'} body outline overlap ${percent(v.overlap[1])} → ${percent(v.overlap[2])} in the pose of the picture`),
    fit.side?.used && `side body outline overlap ${percent(fit.side.overlap[0])} → ${percent(fit.side.overlap[1])}`,
    fit.backHair && `hair outline from behind ${percent(fit.backHair[0])} → ${percent(fit.backHair[1])}`,
    fit.hairColor && `hair color difference ${fit.hairColor[0].toFixed(0)} → ${fit.hairColor[1].toFixed(0)}`,
  ].filter(Boolean);
  return `Compared with the picture ${fit.renders} times in ${fit.seconds} s: ${parts.join(', ') || 'nothing could be compared'}.`;
}

/** Scores the character as it is now against the pictures, without changing it. */
export const scoreViews = async (goal: FitGoal) => scoreCharacter(goal, await (await import('./models')).photoModels());

/** Scores per view as text. */
export const describeScores = (fit: FitReport): string[] => (fit.scores ? scoreTable(fit.scores).split('\n') : []);
