import { create } from 'zustand';
import { checkPuppet, gestures, readPuppet, type ExpressionId, type GestureId, type Puppet, type PuppetFinding, type Values } from '@character-studio/puppet';
import { getActiveCharacterInstance } from '../runtime/runtimeBridge';
import { useCreatorStore } from '../store/useCreatorStore';
import type { Picture } from '../photo/pictures';
import { bakePuppet } from './bake';

export type PuppetFrame = 'face' | 'bust' | 'body';
/** What moves the puppet: only the sliders, quiet idling, or the pointer on top of idling. */
export type PuppetDrive = 'sliders' | 'idle' | 'pointer';

interface PuppetState {
  puppet: Puppet | null;
  /** Counts up when layers or settings change, so the stage opens the puppet again. */
  edition: number;
  /** The character it was made from, to say when it is out of date. */
  source: string;
  busy: string; error: string;
  values: Values; expression: ExpressionId;
  drive: PuppetDrive; frame: PuppetFrame; physics: boolean; seed: number; microphone: boolean;
  findings: PuppetFinding[];
  /** What a picture did not show well enough. */
  notes: string[];
  /** The movement that plays now. `count` lets the same one start again. */
  gesture: { id: GestureId; count: number } | null;
}
export const usePuppet = create<PuppetState>(() => ({
  puppet: null, edition: 0, source: '', busy: '', error: '', values: {}, expression: 'neutral', drive: 'pointer', frame: 'bust', physics: true, seed: 1, microphone: false, findings: [], notes: [], gesture: null,
}));

export const characterKey = () => JSON.stringify(useCreatorStore.getState().config);

function show(puppet: Puppet, source: string, notes: string[] = []) {
  usePuppet.setState((s) => ({ puppet, source, edition: s.edition + 1, findings: checkPuppet(puppet), values: {}, expression: 'neutral', busy: '', error: '', notes, gesture: null }));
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
export async function openPuppet(file: Blob): Promise<void> {
  try { show(readPuppet(await file.arrayBuffer()), ''); } catch (e) { usePuppet.setState({ error: said(e) }); }
}
export const closePuppet = () => usePuppet.setState((s) => ({ puppet: null, edition: s.edition + 1, findings: [], microphone: false, error: '' }));

/** Changes layers or settings. The puppet itself is replaced, never edited in place. */
export function editPuppet(change: (header: Puppet['header']) => Puppet['header']): void {
  const { puppet, edition } = usePuppet.getState();
  if (!puppet) return;
  const header = change(puppet.header);
  usePuppet.setState({ puppet: { ...puppet, header, layers: puppet.layers.map((l, i) => ({ ...l, part: header.parts[i]! })) }, edition: edition + 1 });
}

/** The part of the canvas a framing shows. */
export function viewOf({ header }: Puppet, frame: PuppetFrame) {
  const [x, y] = header.joints[2], { left, right, bottom, top } = header.canvas;
  if (frame === 'face') return { x, y: y + 0.07, height: 0.42 };
  if (frame === 'bust') return { x, y: y - 0.08, height: 0.78 };
  return { x: (left + right) / 2, y: (bottom + top) / 2, height: top - bottom };
}
