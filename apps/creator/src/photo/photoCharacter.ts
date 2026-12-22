// "Make my character from this photo": analysis, review data and the single
// undoable edit. Used by the Image panel and by the AI assistant command.
import { createDefaultCharacterConfig, resolveAssetUrl, type CharacterConfig, type Gender } from '@character-studio/shared-types';
import { changeGender, listClothing, preferredBody } from '../runtime/studioActions';
import { useCreatorStore } from '../store/useCreatorStore';
import { analyzePhoto, type PhotoAnalysis } from './analyze';
import { connectAppearance, hasOutfitDesign, patchFrom, type PhotoPatch } from './character';
import { readPhoto } from './readPhoto';
import { closestGarment, describeMatch, readGarment, type Garment, type GarmentMatch, type Wanted } from './wardrobe';

const SLOTS = { top: 'upperClothing', bottom: 'lowerClothing', shoes: 'footwear' } as const;
type Part = keyof typeof SLOTS;
/** Null takes the item off. A missing part stays as it is. */
export type ClothingChoice = Partial<Record<Part, GarmentMatch | null>>;

export async function analyzeBlob(blob: Blob): Promise<PhotoAnalysis> {
  const { pixels, evidence, modelNote } = await readPhoto(blob);
  const { analysis } = analyzePhoto(pixels, evidence);
  if (modelNote) analysis.notes.unshift(modelNote);
  return analysis;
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

/** Applies everything as one undo step. */
export async function applyCharacter({ body, patch, clothing }: PhotoCharacter): Promise<{ applied: string[]; unavailable: string[] }> {
  const store = useCreatorStore.getState;
  const { config: before, undoStack } = store();
  const previous = structuredClone(before);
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
  useCreatorStore.setState({ undoStack: [...undoStack.slice(-49), previous], redoStack: [], lastActionKey: null });
  return { applied, unavailable };
}
