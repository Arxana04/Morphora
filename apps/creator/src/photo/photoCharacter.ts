// "Make my character from this photo": analysis, review data and the single
// undoable edit. Used by the Image panel and by the AI assistant command.
import { createDefaultCharacterConfig, resolveAssetUrl, type CharacterConfig, type Gender } from '@character-studio/shared-types';
import { changeGender, listClothing, preferredBody } from '../runtime/studioActions';
import { useCreatorStore } from '../store/useCreatorStore';
import { analyzePhoto, combine, withBack, type PhotoAnalysis } from './analyze';
import { hairBox, readBack, type BackReading } from './back';
import { canApply, connectAppearance, hasOutfitDesign, patchFrom, type PhotoPatch } from './character';
import { hexToLab } from './color';
import { fitCharacter, fitGoal, scoreCharacter, type FitGoal, type FitReport } from './fit';
import { scoreTable } from './score';
import { readPhoto } from './readPhoto';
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

/** The front of the whole figure is enough. The others add what it cannot show. */
export interface PhotoViews { body: Blob; face?: Blob | null; headBack?: Blob | null; bodyBack?: Blob | null }

const named = (name: string) => (error: unknown): never => { throw new Error(`${name}: ${error instanceof Error ? error.message : error}`); };

/** Reads up to four pictures of the same character. */
export async function analyzeViews({ body: front, face: closeUp, headBack, bodyBack }: PhotoViews): Promise<PhotoReading> {
  const read = async (image: Blob) => {
    const { pixels, evidence, modelNote } = await readPhoto(image);
    let result: ReturnType<typeof analyzePhoto>;
    try {
      result = analyzePhoto(pixels, evidence);
    } catch (error) {
      // Without the models a clear face can go unnoticed. Do not blame the picture for that.
      if (modelNote) throw new Error(`${modelNote} Try again with a working connection.`, { cause: error });
      throw error;
    }
    if (modelNote) result.analysis.notes.unshift(modelNote);
    return { ...result, near: evidence.face ? evidence.closeUp ?? { pixels, face: evidence.face } : null };
  };
  const face = closeUp ? await read(closeUp).catch(named('Face close-up')) : null;
  // The figure may show a face too small to find. Its clothing still needs one, so say which picture failed.
  const body = face ? await read(front).catch(named('Full picture')) : await read(front);
  let analysis = face ? combine(body.analysis, face.analysis) : body.analysis;
  const head = face ?? body;

  const back: { head?: BackReading; body?: BackReading } = {};
  if (headBack || bodyBack) {
    const top = analysis.outfit.design.top;
    const colors = {
      hair: hexToLab(analysis.hair.base.value), shade: analysis.hair.shade.value ? hexToLab(analysis.hair.shade.value) : null,
      skin: hexToLab(analysis.skin.value), collar: top?.collarColor ? hexToLab(top.collarColor) : null,
    };
    const load = async (image: Blob) => await readPhoto(image, { behind: true });
    if (headBack) {
      const f = head.regions.face, box = hairBox(head.regions.hair.mask, head.regions.width, head.regions.height);
      const { pixels, evidence } = await load(headBack).catch(named('Back of the head'));
      // The hair is as wide from behind as from the front.
      const found = box && readBack(pixels, evidence, colors, (hair) => {
        const unit = (f.unit * (hair.right - hair.left)) / (box.right - box.left);
        return { x: (hair.left + hair.right) / 2, y: hair.top + ((f.y - box.top) / f.unit) * unit, unit };
      });
      if (found) back.head = found;
      else analysis.notes.push('Back of the head: the hair could not be told apart, so this picture was not used.');
    }
    if (bodyBack) {
      const { face: f, hair, width, height, foreground } = body.regions, box = hairBox(hair.mask, width, height);
      const soles = Math.floor(foreground.mask.lastIndexOf(1) / width);
      const { pixels, evidence } = await load(bodyBack).catch(named('Back of the body'));
      const found = box && soles < height - 1 ? readBack(pixels, evidence, colors, (hair, low) => {
        const scale = (low - hair.top) / (soles - box.top);
        return { x: (hair.left + hair.right) / 2, y: hair.top + (f.y - box.top) * scale, unit: f.unit * scale };
      }) : null;
      if (found) back.body = found;
      else analysis.notes.push('Back of the body: it could not be lined up with the front. Both pictures must show the whole figure down to the feet.');
    }
    analysis = withBack(analysis, back);
  }
  const goal = head.near ? fitGoal(analysis, { head: head.regions, body: body.near ? body.regions : null, near: head.near, faceView: !!face, back }) : null;
  return { analysis, goal };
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
}
export interface ApplyResult { applied: string[]; unavailable: string[]; fit: FitReport | null; patch: PhotoPatch }

/** More pictures take longer to compare, and reshaping a face is slow. */
export const fitSeconds = (goal: FitGoal) => 20 + (goal.back ? 10 : 0) + (goal.portrait && canApply('faceDesign') ? 30 : 0);

/** Applies everything, refines it against the picture, and leaves one undo step. */
export async function applyCharacter({ body, patch, clothing }: PhotoCharacter, { goal, seconds, progress }: ApplyOptions = {}): Promise<ApplyResult> {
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
  store().patchCharacter('photo:' + Date.now(), { appearance, slots });
  oneStep();
  if (!goal) return { applied, unavailable, fit: null, patch };

  await settled();
  if (store().errorMessage) return { applied, unavailable, fit: null, patch };
  const after = store().config;
  const { patch: fitted, shape, report } = await fitCharacter(goal, patch, await (await import('./models')).photoModels(), { seconds: seconds ?? fitSeconds(goal), progress });
  // An edit made meanwhile belongs to the user and stays.
  if (store().config === after) {
    store().patchCharacter('photo:' + Date.now(), { appearance: connectAppearance(after.appearance, fitted).appearance, slots: {}, ...(shape ? { body: shape } : {}) });
    oneStep();
  }
  return { applied, unavailable, fit: report, patch: fitted };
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
    fit.backHair && `hair outline from behind ${percent(fit.backHair[0])} → ${percent(fit.backHair[1])}`,
    fit.hairColor && `hair color difference ${fit.hairColor[0].toFixed(0)} → ${fit.hairColor[1].toFixed(0)}`,
  ].filter(Boolean);
  return `Compared with the picture ${fit.renders} times in ${fit.seconds} s: ${parts.join(', ') || 'nothing could be compared'}.`;
}

/** Scores the character as it is now against the pictures, without changing it. */
export const scoreViews = async (goal: FitGoal) => scoreCharacter(goal, await (await import('./models')).photoModels());

/** Scores per view as text. */
export const describeScores = (fit: FitReport): string[] => (fit.scores ? scoreTable(fit.scores).split('\n') : []);
