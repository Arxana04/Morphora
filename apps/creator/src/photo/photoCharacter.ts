// "Make my character from this photo": analysis, review data and the single
// undoable edit. Used by the Image panel and by the AI assistant command.
import { createDefaultCharacterConfig, resolveAssetUrl, type CharacterConfig, type Gender } from '@character-studio/shared-types';
import { changeGender, listClothing, preferredBody } from '../runtime/studioActions';
import { useCreatorStore } from '../store/useCreatorStore';
import { analyzePhoto, combine, type PhotoAnalysis } from './analyze';
import { connectAppearance, hasOutfitDesign, patchFrom, type PhotoPatch } from './character';
import { fitCharacter, fitGoal, type FitGoal, type FitReport } from './fit';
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

/** Reads a picture, and an optional close-up of the same face. */
export async function analyzeBlob(blob: Blob, closeUp?: Blob | null): Promise<PhotoReading> {
  const read = async (image: Blob) => {
    const { pixels, evidence, modelNote } = await readPhoto(image);
    const result = analyzePhoto(pixels, evidence);
    if (modelNote) result.analysis.notes.unshift(modelNote);
    return { ...result, near: evidence.face ? evidence.closeUp ?? { pixels, face: evidence.face } : null };
  };
  if (!closeUp) {
    const only = await read(blob);
    return { analysis: only.analysis, goal: only.near ? fitGoal(only.analysis, only.regions, only.regions, only.near) : null };
  }
  const face = await read(closeUp).catch((error) => { throw new Error(`Face close-up: ${error instanceof Error ? error.message : error}`); });
  // The figure may show a face too small to find. Its clothing still needs one, so say which picture failed.
  const body = await read(blob).catch((error) => { throw new Error(`Full picture: ${error instanceof Error ? error.message : error}`); });
  const analysis = combine(body.analysis, face.analysis);
  return { analysis, goal: face.near ? fitGoal(analysis, face.regions, body.near ? body.regions : null, face.near) : null };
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
  const { patch: fitted, shape, report } = await fitCharacter(goal, patch, await (await import('./models')).photoModels(), { seconds, progress });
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
    fit.body && `body outline overlap ${percent(fit.body.overlap[1])} → ${percent(fit.body.overlap[2])} in the pose of the picture`,
    fit.hairColor && `hair color difference ${fit.hairColor[0].toFixed(0)} → ${fit.hairColor[1].toFixed(0)}`,
  ].filter(Boolean);
  return `Compared with the picture ${fit.renders} times in ${fit.seconds} s: ${parts.join(', ') || 'nothing could be compared'}.`;
}
