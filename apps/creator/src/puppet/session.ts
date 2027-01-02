import { create } from 'zustand';
import { checkPuppet, gestures, readPuppet, emptyPerformance, durationOf, clampValues, expressions, samplePerformance, type Performance2D, type ExpressionId, type GestureId, type Puppet, type PuppetFinding, type Values } from '@character-studio/puppet';
import { getActiveCharacterInstance } from '../runtime/runtimeBridge';
import { useCreatorStore } from '../store/useCreatorStore';
import type { Picture } from '../photo/pictures';
import { bakePuppet } from './bake';

export const puppetFace: { current: Values | null } = { current: null };

export type PuppetFrame = 'face' | 'bust' | 'body' | 'hands';
/** What moves the puppet: only the sliders, quiet idling, or the pointer on top of idling. */
export type PuppetDrive = 'sliders' | 'idle' | 'pointer';

interface PuppetState {
  puppet: Puppet | null;
  sourceArt?:Blob;
  /** Counts up when layers or settings change, so the stage opens the puppet again. */
  edition: number;
  generation: number;
  /** The character it was made from, to say when it is out of date. */
  source: string;
  busy: string; error: string; importing: boolean;
  past: Puppet[]; future: Puppet[];
  saved: Puppet | null;
  savedValues: Values;
  take: Performance2D; savedTake: Performance2D;
  playhead: { offset: number; started: number | null; rate?:number } | null;
  takeNotes: string[];
  values: Values; expression: ExpressionId;
  drive: PuppetDrive; frame: PuppetFrame; physics: boolean; seed: number; microphone: boolean;
  findings: PuppetFinding[];
  /** What a picture did not show well enough. */
  notes: string[];
  /** The movement that plays now. `count` lets the same one start again. */
  gesture: { id: GestureId; count: number } | null;
}
export const usePuppet = create<PuppetState>(() => ({
  puppet: null, saved: null, savedValues: {}, take: emptyPerformance(), savedTake: emptyPerformance(), playhead: null, takeNotes: [], edition: 0, generation: 0, importing: false, past: [], future: [], source: '', busy: '', error: '', values: {}, expression: 'neutral', drive: 'pointer', frame: 'bust', physics: true, seed: 1, microphone: false, findings: [], notes: [], gesture: null,
}));

export const characterKey = () => JSON.stringify(useCreatorStore.getState().config);

function show(puppet: Puppet, source: string, notes: string[] = []) {
  const take = emptyPerformance();
  usePuppet.setState((s) => ({ puppet, sourceArt:undefined, saved: puppet, savedValues: {}, generation: s.generation + 1, source, take, savedTake: take, playhead: null, takeNotes: [], past: [], future: [], microphone: false, edition: s.edition + 1, findings: checkPuppet(puppet), values: {}, expression: 'neutral', busy: '', error: '', notes, gesture: null }));
}
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function makePuppet(): Promise<void> {
  if (usePuppet.getState().busy) return;
  const instance = getActiveCharacterInstance();
  if (!instance) return void usePuppet.setState({ error: 'Wait until the character has loaded.' });
  usePuppet.setState({ busy: 'Starting', error: '' });
  try {
    const source = characterKey(), file = await bakePuppet(instance, { name: useCreatorStore.getState().config.name, progress: (busy) => usePuppet.setState({ busy }) });
    show(readPuppet(file), source);
  } catch (e) { usePuppet.setState({ busy: '', error: said(e) }); }
}
/** Cuts the front picture into layers and gives them the same movements. Everything runs in this browser. */
export async function makePuppetFromPictures(pictures: Picture[]): Promise<void> {
  if (usePuppet.getState().busy) return;
  usePuppet.setState({ busy: 'Starting', error: '' });
  try {
    const progress = (busy: string) => usePuppet.setState({ busy }), [{ pictureOf, sharpFront }, { puppetFromPicture }] = await Promise.all([import('../pictureModel/fromPictures'), import('./picture/fromPicture')]);
    const { front, plain } = await sharpFront(pictures, progress), { file, notes } = await puppetFromPicture(await pictureOf(front), 'Character from pictures', progress, front.width / plain);
    show(readPuppet(file), '', notes); usePuppet.setState({ frame: 'body' });
  } catch (e) { usePuppet.setState({ busy: '', error: said(e) }); }
}
export const hasArms = (puppet: Puppet) => !!puppet.header.arms?.some(Boolean);
export const gesturesOf = (puppet: Puppet) => (Object.keys(gestures) as GestureId[]).filter((id) => hasArms(puppet) || id === 'nod' || id === 'shake');
let worker: Worker | undefined;

export function cancelLayerImport() {
  if (!worker) return;
  worker.terminate(); worker = undefined;
  usePuppet.setState({ importing: false, busy: '' });
}

export function openLayers(files: File[], cover = true) {
  if (usePuppet.getState().busy) return;
  const fail = (error: string) => { cancelLayerImport(); usePuppet.setState({ error }); };
  try {
    const job = new Worker(new URL('./layered.worker.ts', import.meta.url), { type: 'module' });
    worker = job;
    usePuppet.setState({ importing: true, busy: 'Opening artwork', error: '' });
    job.onerror = () => { if (worker === job) fail('Could not start the layer reader. Reopen the studio and try again.'); };
    job.onmessage = ({ data }) => {
      if (job !== worker) return;
      if (data.busy) return usePuppet.setState({ busy: data.busy });
      if (data.error) return fail(data.error);
      try {
        const puppet = readPuppet(data.file);
        cancelLayerImport();
        show(puppet, '', data.notes);
        usePuppet.setState({ frame: 'body', drive: 'sliders' });
      } catch (e) { fail(said(e)); }
    };
    job.postMessage({ files, cover });
  } catch (e) { fail(said(e)); }
}

export async function openPuppet(file: Blob): Promise<void> {
  if (usePuppet.getState().busy) return;
  usePuppet.setState({ busy: 'Opening puppet', error: '' });
  try {
    if (file.size > 128 * 1024 * 1024) throw Error('Choose a puppet up to 128 MB.');
    const puppet = readPuppet(await file.arrayBuffer());
    show(puppet, '');
    if (puppet.header.drawing === 'painted') usePuppet.setState({ frame: 'body' });
  } catch (e) { usePuppet.setState({ busy: '', error: said(e) }); }
}
export function restorePuppet(buffer: ArrayBuffer, values: Values, notes: string[], take = emptyPerformance(), takeNotes: string[] = [],sourceArt?:Blob) {
  if (usePuppet.getState().busy) throw Error('Finish opening the artwork first.');
  show(readPuppet(buffer), '', notes);
  const restored = { ...values };
  usePuppet.setState({ values: restored, savedValues: { ...restored }, take, savedTake: take, takeNotes, sourceArt, frame: 'body', drive: 'sliders' });
}

/** The effective pose values saved with the puppet (expression merged with slider overrides). */
export const poseValues = (state: Pick<PuppetState, 'expression' | 'values'>): Values => ({
  ...expressions[state.expression].values,
  ...state.values,
});

function samePose(a: Values, b: Values): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    const id = key as keyof Values;
    if ((a[id] ?? 0) !== (b[id] ?? 0)) return false;
  }
  return true;
}

export function isPuppetModified(state = usePuppet.getState()) {
  return !!state.puppet && (
    state.puppet !== state.saved
    || state.take !== state.savedTake
    || !samePose(poseValues(state), state.savedValues)
  );
}

export function playTime({ take, playhead }: PuppetState, now = performance.now()) {
  if (!playhead) return 0;
  if (playhead.started === null) return playhead.offset;
  return (playhead.offset + Math.max(0, now - playhead.started) * (playhead.rate??1) / 1000) % (durationOf(take) || 1);
}

export function currentValues(state = usePuppet.getState(), now = performance.now()) {
  if (state.playhead) return samplePerformance(state.take, playTime(state, now));
  return { ...expressions[state.expression].values, ...state.values };
}

/** Return to the editable pose when the artist touches a control during a take. */
export function posePuppet(patch: Partial<Pick<PuppetState, 'values' | 'expression' | 'drive' | 'gesture' | 'microphone'>>) {
  usePuppet.setState({ playhead: null, ...patch });
}

export function inspectPose(values: Values) {
  const { puppet } = usePuppet.getState();
  if (puppet) posePuppet({ expression: 'neutral', values: clampValues(values, puppet.header.limits), drive: 'sliders', gesture: null, microphone: false });
}

export const closePuppet = () => {
  cancelLayerImport();
  usePuppet.setState((s) => ({ puppet: null, sourceArt:undefined, saved: null, savedValues: {}, take: emptyPerformance(), savedTake: emptyPerformance(), playhead: null, takeNotes: [], edition: s.edition + 1, findings: [], past: [], future: [], microphone: false, error: '', notes: [] }));
};

function commit(puppet: Puppet, past: Puppet[], future: Puppet[], geometry = false) {
  const { edition, findings } = usePuppet.getState();
  usePuppet.setState({ puppet, edition: edition + 1, past: past.slice(-32), future, findings: geometry ? checkPuppet(puppet) : findings });
}

export function stepPuppet(back: boolean) {
  const { puppet, past, future } = usePuppet.getState();
  const next = (back ? past : future).at(-1);
  if (!puppet || !next) return;
  commit(next, back ? past.slice(0, -1) : [...past, puppet], back ? [...future, puppet] : future.slice(0, -1), true);
}

export function editPuppet(change: (header: Puppet['header']) => Puppet['header']): void {
  const { puppet, past } = usePuppet.getState();
  if (!puppet) return;
  const header = change(puppet.header);
  commit({ ...puppet, header, layers: puppet.layers.map((l, i) => ({ ...l, part: header.parts[i]! })) }, [...past, puppet], []);
}

/** Only the edited layer's point array needs a copy. The texture atlas stays shared through undo. */
export function adjustLayer(index: number, dx: number, dy: number, scale: number, order: number) {
  const { puppet, past } = usePuppet.getState();
  if (!puppet || puppet.header.drawing !== 'painted' || !puppet.layers[index]) return;
  const layers = [...puppet.layers], layer = layers[index]!, points = layer.points.slice();
  let x = 0, y = 0;
  const count = points.length / 3;
  for (let i = 0; i < points.length; i += 3) { x += points[i]!; y += points[i+1]!; }
  x /= count; y /= count;
  for (let i = 0; i < points.length; i += 3) {
    points[i] = x + (points[i]! - x) * scale + dx;
    points[i+1] = y + (points[i+1]! - y) * scale + dy;
  }
  const shapes = scale === 1 ? layer.shapes : layer.shapes.map((s) => ({ ...s, offsets: s.offsets.map((v) => v * scale) }));
  layers.splice(index, 1);
  layers.splice(index + order, 0, { ...layer, points, shapes });
  commit({ ...puppet, header: { ...puppet.header, parts: layers.map((l) => l.part) }, layers }, [...past, puppet], [], true);
}

/** The part of the canvas a framing shows. */
export function viewOf({ header }: Puppet, frame: PuppetFrame) {
  const [x, y] = header.joints[2], { left, right, bottom, top } = header.canvas;
  if (frame === 'hands') {
    const scale=(top-bottom)/2;
    return { x:x+.10*scale, y:header.eyes[0][1]-.19*scale, height:1.086*scale };
  }
  if (frame === 'face') return { x, y: y + 0.07, height: 0.42 };
  if (frame === 'bust') return { x, y: y - 0.08, height: 0.78 };
  return { x: (left + right) / 2, y: (bottom + top) / 2, height: top - bottom };
}
