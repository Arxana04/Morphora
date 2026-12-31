import { matchesWardrobe } from './outfitSelection';
import { getCreatorAssembler, getActiveCharacterInstance } from '../runtime/runtimeBridge';
// "Make my character from this photo": analysis, review data and the single
// undoable edit. Used by the Image panel and by the AI assistant command.
import { createDefaultCharacterConfig, resolveAssetUrl, type CharacterConfig, type Gender } from '@character-studio/shared-types';
import { changeGender, listClothing, preferredBody } from '../runtime/studioActions';
import { useCreatorStore } from '../store/useCreatorStore';
import { analyzePhoto, combine, PhotoReadError, withBack, type PhotoAnalysis } from './analyze';
import { extendHairMask, observeFlow, observeHair, type HairView } from './referenceHair';
import { HAIR, UNDERCUT, hairBox, readBack, showsFace, type BackReading } from './back';
import { hairDesignFrom, connectAppearance, hasOutfitDesign, patchFrom, type PhotoPatch } from './character';
import { hexToLab, toLab } from './color';
import { compareMountedHair, fitCharacter, fitGoal, fitsFace, scoreCharacter, type FitGoal, type FitReport } from './fit';
import { checkRules, missing, shortfall, type Rule } from './rules';
import { scoreTable } from './score';
import { backView, figureSize, frontView, isNarrow, isProfile, mergeReadings, shoulderWidth, PICTURE_VIEWS, type Picture, type PictureView } from './pictures';
import { readProfile, readTail, type ProfileReading } from './profile';
import {fitSheetClothes} from './sheetFit';
import {readSheetClothing} from './sheetClothing';
import {extractTurnaround,portraitFringe,sheetEyes,traceLowerFace,type HeadBox} from './headSheet';
import { readPhoto } from './readPhoto';
import { findForeground, frameFromLandmarks } from './regions';
import { closestGarment, describeMatch, readGarment, type Garment, type GarmentMatch, type Wanted } from './wardrobe';

const SLOTS = { top: 'upperClothing', bottom: 'lowerClothing', shoes: 'footwear' } as const;
type Part = keyof typeof SLOTS;
/** Null takes the item off. A missing part stays as it is. */
export type ClothingChoice = Partial<Record<Part, GarmentMatch | null>>;

export interface PhotoReading {
  hairViews: HairView[];
  portraitBox?:HeadBox;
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
  return { ...result, pixels, near, size, sure: !!evidence.face || !!modelNote, view: frontView(size.height, face.unit) };
}
type Front = Extract<Awaited<ReturnType<typeof readFront>>, { analysis: PhotoAnalysis }>;

const steady = ({ analysis: { face } }: Front) => face.confidence * (1 - face.turned);
const asBody = (f: Front) => Math.min(2, (2 * f.size.height) / (9 * f.regions.face.unit)) + steady(f) + (f.size.cropped ? 0 : 0.5);
const asFace = (f: Front) => 2 * steady(f) + Math.min(1, (f.near ? frameFromLandmarks(f.near.face) : f.regions.face).unit / 150);

/** A successful landmark pass supplies eye detail but does not measure
 * the flat base of the chin. Read that contour independently. */
export function applyPortraitContour(analysis:PhotoAnalysis,image:Parameters<typeof sheetEyes>[0],box:HeadBox,
  frame?:ReturnType<typeof frameFromLandmarks>){
  const detected=sheetEyes(image,box);
  const [left,right]=frame?.eyes??[];
  const lowerFace=detected?.lowerFace??(frame && left && right && frame.turn<.2 && Math.abs(frame.roll)<.12
    ? traceLowerFace(image,box,Math.round(frame.x),Math.round(frame.y),right.x-left.x)
    : undefined);
  if(!analysis.marks?.closed && detected?.irisColor){
    analysis.sheetEyes={...detected,lowerFace};
    analysis.iris={value:detected.irisColor,confidence:.75};
    analysis.notes.push('Measured paired pupils and eyelids from the front portrait.');
  }else if(lowerFace){
    analysis.sheetEyes={lowerFace};
  }
  if(lowerFace)analysis.notes.push(lowerFace.mouth
    ? 'Measured the jaw, chin and lip line from the portrait.'
    : 'Measured the jaw and chin. Lip line uncertain.');
}

/** Reads any number of pictures of the same character, in any order. */
/** Faces turned further than this are side views. */
const SIDEWAYS = 0.45;
export async function analyzePictures(pictures: Picture[], progress?: (step: string) => void,
  sheetOutfit?:(prior:PhotoAnalysis['outfit'])=>PhotoAnalysis['outfit'],order?:number[]): Promise<PhotoReading & { found: FoundView[] }> {
  if(pictures.length===1&&!pictures[0]!.view){
    const input=pictures[0]!;
    const sheet=await extractTurnaround(input.blob,input.name,order).catch(error=>{
      if(order || !(error instanceof DOMException))throw error;
      return undefined;
    });
    if(sheet){
      progress?.('Reading the full figure and portrait separately');
      const reading=await analyzePictures([
        {name:input.name+' · full figure',blob:sheet.body,view:'body'},
        {name:input.name+' · portrait',blob:sheet.portrait,view:'face'},
      ],progress,prior=>readSheetClothing(sheet.pixels,sheet.panels,input.name,prior));
      applyPortraitContour(reading.analysis,sheet.pixels,sheet.panels.portrait);
      const portrait=reading.hairViews.find(v=>v.source.endsWith('portrait'));
      const front=sheet.views[0]!;
      if(portrait?.recognized){
        const {shape,recognized,cropped,jagged,fringeCoverage,goggles}=portrait;
        Object.assign(front,{shape,recognized,cropped,jagged,fringeCoverage,goggles:front.goggles??goggles});
        // A clean cropped silhouette rules out a tie inferred from one wide temple.
        if(cropped && sheet.views.filter(v=>v.tieLocation && v.tieLocation.elDeg>10).length<2){
          for(const v of sheet.views)delete v.tieLocation;
          sheet.views[0]={...portrait,panel:sheet.panels.heads[0]};
        }
      }
      if(sheet.views.some(v=>v.tieLocation)){
        front.cropped=false;
        const trace=portraitFringe(sheet.pixels,sheet.panels.portrait);
        if(front.shape && trace){
          front.shape.fringe=trace;
          front.fringeCoverage=trace.filter(v=>v<=.66).length/trace.length;
        }
        reading.analysis.hair.base.value=sheet.pigment;
        reading.analysis.hair.tip.value=null;
      }
      reading.analysis.notes.push('Detected six turnaround views. '+(reading.found[0]?.use==='none'
        ? 'Body proportions unavailable. Clothing sampled independently from the six figure panels.'
        : 'Full figure and portrait measured separately.'));
      return {...reading,portraitBox:sheet.panels.portrait,hairViews:sheet.views,found:[{view:reading.found[0]!.use==='none'?'face':'body',use:'main'}]};
    }
  }
  const found: FoundView[] = pictures.map(({ view }) => ({ view: view ?? 'side', use: 'none' }));
  const fronts: { i: number; analysis: PhotoAnalysis }[] = [], doubtful: { i: number; front: Front }[] = [], behind: { i: number; view: 'headBack' | 'bodyBack' | 'side' }[] = [];
  const problems: { i: number; error: unknown }[] = [];
  // Pixels are large, so only the best picture for each job is kept.
  type Pick = { i: number; front: Front; score: number };
  const hairViews: HairView[] = [];
  const shoulders = new Map<number, number>();
  let best = null as Pick | null, close = null as Pick | null;
  const add = (i: number, front: Front) => {
    const wish = pictures[i]!.view, view = wish === 'body' || wish === 'face' ? wish : front.view;
    // The detector still finds a face in many profiles. Colors and clothes of those count, their proportions do not.
    found[i] = { view: !wish && front.analysis.face.turned > SIDEWAYS ? 'side' : view, use: 'extra' };
    const name = pictures[i]!.name;
    const angle = /front[ _-]+left/i.test(name) ? 'left45' : /front[ _-]+right/i.test(name) ? 'right45' : 'front';
    const hair = front.analysis.hair;
    if (hair.found && found[i]!.view !== 'side') {
      // The skin detector ends at the neck transition, often above the chin.
      // Use the same corrected scale for silhouette and flow, leaving landmarks intact.
      const face=front.regions.face;
      const frame=face.method==='skin area'?{...face,unit:Math.max(face.unit,face.width/1.5)}:face;
      const mask=extendHairMask(front.regions.hair.mask,front.pixels.data,front.regions.width,frame);
      const observation = observeHair(name, angle, mask, front.regions.width, frame, hair.shape.confidence, hair.shape.value);
      if (observation) {
        observeFlow(observation,front.pixels.data,front.pixels.width,frame);
        observation.recognized=hairDesignFrom(front.analysis);
        observation.colors={base:hair.base.value,tip:hair.tip.value??undefined,root:hair.shade.value??undefined};
        hairViews.push(observation);
      }
    }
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
      if (reading) {
        const observation = observeHair(name, /right/i.test(name) ? 'right' : 'left',
          reading.labels.map(v => +(v === HAIR || v === UNDERCUT)), reading.width, reading.face, 0.5);
        if (observation) {
          observeFlow(observation,input.pixels.data,reading.width,reading.face);
          const tail = profile && readTail(profile);
          if (tail) observation.tieLocation = {azDeg:180, elDeg:Math.min(65,Math.max(-40,tail.tie*50)), compact:tail.length < 1.4};
          hairViews.push(observation);
        }
      }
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
      const observation = observeHair(name, 'back', reading.labels.map(v => +(v === HAIR || v === UNDERCUT)), reading.width, reading.face, 0.6);
      if (observation) { observeFlow(observation,input.pixels.data,reading.width,reading.face); hairViews.push(observation); }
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
  if(sheetOutfit)analysis.outfit=sheetOutfit(analysis.outfit);
  else if((face||head.view==='face')&&analysis.look.value==='anime'){
    const image=head.pixels;
    applyPortraitContour(analysis,image,{x:0,y:0,width:image.width,height:image.height},head.regions.face);
  }
  const goal = head.near ? fitGoal(analysis, { head: head.regions, body: body.near ? body.regions : null, near: head.near, faceView: !!face, back, side }) : null;
  return { analysis, goal, found, hairViews };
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
    if (match) {
      const thumbnail = items.find(i => i.id === match.id)?.thumbnailUrl;
      out[part] = thumbnail ? { ...match, thumbnailUrl: resolveAssetUrl(thumbnail) } : match;
    }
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
  const clothing = analysis.outfit.sheet ? {} as ClothingChoice : await chooseClothing(analysis, body);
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
  removed?: ReadonlySet<string>;
  referenceHair?: CharacterConfig['appearance']['universalHairDesign'] | null;
  locked?: ReadonlySet<keyof PhotoPatch>;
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

// Resolve wardrobe substitutions, reconstructed hair and accessories in exactly one place.
async function preparePhoto(current: CharacterConfig, patch: PhotoPatch, clothing: ClothingChoice,
  { locked, removed, referenceHair }: ApplyOptions) {
  const useReference = referenceHair !== undefined && !locked?.has('hairDesign');
  const fields = new Set(locked);
  if (useReference) fields.add('hairDesign');
  const { appearance, applied, unavailable } = connectAppearance(current.appearance, patch, fields);
  const slots: Partial<CharacterConfig['slots']> = {};
  if (useReference && referenceHair && !removed?.has('hair')) {
    delete appearance.hairDesign;
    delete appearance.authoredHairEdit;
    appearance.universalHairDesign = referenceHair;
    slots.hair = null;
  } else if (removed?.has('hair') && !locked?.has('hairDesign')) {
    delete appearance.hairDesign;
    delete appearance.universalHairDesign;
    delete appearance.authoredHairEdit;
    slots.hair = null;
  } else if (useReference) unavailable.push('Hair (unchanged)');
  else if (!fields.has('hairDesign')) delete appearance.universalHairDesign;
  if (useReference && referenceHair && !removed?.has('goggles')) {

    const contact=referenceHair.construction?.observations.find(o=>o.goggles)?.goggles;
    if(contact && !locked?.has('outfitDesign')){
      const goggles=current.body.assetId==='body_female_anya_v2' &&
        (await listClothing('accessories',current)).find(a=>a.id==='accessory_gaby_goggles_v1');

      if(goggles && current.slots.accessories.length<16 && !current.slots.accessories.some(a=>a.assetId===goggles.id)){
        slots.accessories=[...current.slots.accessories,{assetId:goggles.id,assetVersion:goggles.version,hairContact:contact}];
        applied.push(goggles.name);
      } else if(!goggles) unavailable.push('Crown goggles · incompatible head');
      else if(!current.slots.accessories.some(a=>a.assetId===goggles.id)) unavailable.push('Crown goggles · accessory limit reached');
    }

  }
  if (!locked?.has('outfitDesign')) {
    if (removed?.has('goggles')) slots.accessories = current.slots.accessories.filter(a => a.assetId !== 'accessory_gaby_goggles_v1');
    for (const part of Object.keys(SLOTS) as Part[]) {
      if (removed?.has(part) && !patch.outfitDesign[part]) slots[SLOTS[part]] = null;
    }
    for (const part of Object.keys(clothing) as Part[]) {
      const item = clothing[part];
      if (hasOutfitDesign()) {
        if (item && (!matchesWardrobe(item) ||
          (part==='top' && appearance.outfitDesign?.top?.innerColor))) continue;
        if(appearance.outfitDesign){
          appearance.outfitDesign={...appearance.outfitDesign};
          delete appearance.outfitDesign[part];
          patch={...patch,outfitDesign:{...patch.outfitDesign}};
          delete patch.outfitDesign[part];
        }
      }
      slots[SLOTS[part]] = item ? { assetId: item.id, assetVersion: item.version } : null;
      if (item) applied.push(`${{ top: 'Top', bottom: 'Bottoms', shoes: 'Footwear' }[part]}: ${describeMatch(item)}`);
    }
  }
  const build = !locked?.has('build') && patch.build && Object.fromEntries(Object.entries(patch.build).filter(([key]) => key in current.body.morphs));
  if (build && Object.keys(build).length) applied.push('Body');
  return { appearance, slots, build, patch, applied, unavailable, fields, useReference };
}

export async function previewPhotoConfig(body: Gender, patch: PhotoPatch, clothing: ClothingChoice, options: ApplyOptions) {
  const current = await wardrobeConfig(body);
  const { appearance, slots, build } = await preparePhoto(current, patch, clothing, options);
  return {
    ...current, appearance, slots: { ...current.slots, ...slots },
    body: { ...current.body, morphs: { ...current.body.morphs, ...build } },
  };
}

/** Applies everything, refines it against the picture, and leaves one undo step. */
export async function applyCharacter({ body, patch, clothing }: PhotoCharacter, { goal, locked, removed, referenceHair, seconds, progress, analysis, rounds = 1, within = Infinity }: ApplyOptions = {}): Promise<ApplyResult> {
  const store = useCreatorStore.getState;
  const { config: before, undoStack } = store();
  const previous = structuredClone(before);
  const oneStep = () => useCreatorStore.setState({ undoStack: [...undoStack.slice(-49), previous], redoStack: [], lastActionKey: null });
  if (locked?.size && body !== before.gender) throw new Error('Keep the current body type when updating individual parts.');
  if (body !== before.gender) await changeGender(body);
  const current = store().config;
  const prepared = await preparePhoto(current, patch, clothing, { locked, removed, referenceHair });
  if (store().config !== current) throw new Error('Character changed during accessory matching.');
  const { appearance, applied, unavailable, slots, build, fields, useReference } = prepared;
  patch = prepared.patch;
  if (locked?.size && !applied.length && !Object.keys(slots).length) throw new Error('No selected parts could be matched from these pictures.');
  store().patchCharacter('photo:' + Date.now(), { appearance, slots, ...(build ? { body: { ...store().config.body, morphs: { ...store().config.body.morphs, ...build } } } : {}) });
  oneStep();
  if(useReference && referenceHair && !removed?.has('hair')){
    const target=store().config;
    let mounted=false;
    for(let n=0;n<300;n++){
      await new Promise(resolve=>setTimeout(resolve,60));
      if(store().config!==target) throw new Error('Character changed during hair application.');
      const active=getActiveCharacterInstance();
      const mesh=active?.object3D.getObjectByName('UniversalHair');
      if(!store().isLoadingCharacter && mesh?.visible && mesh.userData.hairDesignId===referenceHair.id &&
        !active?.config.appearance.hairDesign && active?.config.appearance.universalHairDesign?.id===referenceHair.id){
        mounted=true;
        break;
      }
      if(!store().isLoadingCharacter&&store().errorMessage) break;
    }
    if(!mounted) throw new Error('Could not verify the reconstructed hairstyle on this head. Check the selected character or undo the change.');
    if(referenceHair.construction?.observations.length){
      const assembler=await getCreatorAssembler();
      if(store().config!==target)throw new Error('Character changed during comparison.');
      const sheet=analysis?.outfit.sheet;
      let fitted=target.appearance.outfitDesign;
      if(sheet&&fitted&&!locked?.has('outfitDesign')&&!Object.keys(clothing).length){
        const result=fitSheetClothes(assembler,fitted,sheet);
        if(result){
          const means=Object.keys(result.best[0]!).map(key=>{
            const values=result.best.flatMap(v=>v[key]===undefined?[]:[v[key]]);
            return key+' '+Math.round(100*values.reduce((a,b)=>a+b,0)/values.length)+'%';
          });
          applied.push('Bind-pose mask overlap · '+means.join(', ')+' · cut '+(result.selected+1)+' of '+result.trials.length);
          fitted=result.winner;
          patch={...patch,outfitDesign:fitted};
        }else unavailable.push('Clothing comparison (incomplete mesh set)');
      }
      const selected=compareMountedHair(assembler,referenceHair);
      store().patchCharacter('photo:'+Date.now(),{appearance:{...target.appearance,outfitDesign:fitted,universalHairDesign:selected},slots:{}});
      oneStep();
    }
    applied.push('Hair · Universal Hair draft');
  }
  const unfitted = { applied, unavailable, fit: null, patch, rules: null, rounds: 0 };
  // The whole-character optimizer may write every native field.
  if (!goal || locked?.size) return unfitted;
  const target = store().config;

  await settled();
  if (store().errorMessage || store().config !== target) return unfitted;
  const models = await (await import('./models')).photoModels();
  if (store().config !== target) return unfitted;
  type Round = { patch: PhotoPatch; fit: FitReport; rules: Rule[] | null; short: number; config: CharacterConfig };
  let best: Round | null = null, tried = 0;
  const began = performance.now(), spent = () => (performance.now() - began) / 1000;
  while (tried < Math.max(1, Math.min(MAX_ROUNDS, rounds))) {
    const after = store().config, step = tried ? `Round ${tried + 1}: ` : '';
    const { patch: fitted, shape, report, fittedHair } = await fitCharacter(goal, best?.patch ?? patch, models, { preserveHair: useReference, seconds: seconds ?? Math.min(fitSeconds(goal) * (rounds > 1 ? PATIENCE : 1), within - spent()), progress: (text) => progress?.(step + text) });
    // An edit made meanwhile belongs to the user and stays.
    if (store().config !== after) return { applied, unavailable, fit: best?.fit ?? report, patch: best?.patch ?? fitted, rules: null, rounds: tried };
    store().patchCharacter('photo:' + Date.now(), { appearance: {...connectAppearance(after.appearance, fitted, fields).appearance,...(fittedHair?{universalHairDesign:fittedHair}:{})}, slots: {}, ...(shape ? { body: shape } : {}) });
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
