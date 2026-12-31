import { create } from 'zustand';
import type { Picture } from '../photo/pictures';

/** Face moves the model can hold, with the words shown for them. */
export const FACE_MOVES = { blinkLeft: 'Close left eye', blinkRight: 'Close right eye', browUp: 'Raise brows', browDown: 'Lower brows', mouthOpen: 'Open mouth', mouthSmile: 'Smile', mouthFrown: 'Frown', mouthO: 'Round mouth', mouthPress: 'Press lips' } as const;
export type FaceMove = keyof typeof FACE_MOVES;

interface PictureModelState {
  /** The finished file. The stage shows exactly this, so what is seen is what is saved. */
  bytes: ArrayBuffer | null;
  name: string;
  notes: string[];
  mode: 'model' | 'editable';
  open: boolean;
  busy: string; error: string;
  motions: string[]; motion: string;
  face: Partial<Record<FaceMove, number>>;
  /** Turn of the camera in degrees: 0 is the front. It counts up so the same side can be chosen again. */
  view: { turn: number; count: number };
}
export const usePictureModel = create<PictureModelState>(() => ({ mode: 'model', bytes: null, name: '', notes: [], open: false, busy: '', error: '', motions: [], motion: '', face: {}, view: { turn: 0, count: 0 } }));

interface Kept { bytes: ArrayBuffer; name: string; notes: string[] }
const DB = 'morphora_picture_models', STORE = 'models', LATEST = 'latest';
function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((done, fail) => {
    const ask = indexedDB.open(DB, 1);
    ask.onupgradeneeded = () => { ask.result.createObjectStore(STORE); };
    ask.onerror = () => fail(ask.error ?? new Error('The browser storage could not be opened.'));
    ask.onsuccess = () => {
      const db = ask.result, tx = db.transaction(STORE, mode), request = run(tx.objectStore(STORE));
      tx.oncomplete = () => { db.close(); done(request.result); };
      tx.onabort = () => { db.close(); fail(tx.error ?? new Error('The model could not be stored.')); };
    };
  });
}

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
const show = ({ bytes, name, notes }: Kept) => usePictureModel.setState((s) => ({ bytes, name, notes, open: true, busy: '', error: '', motion: '', face: {}, view: { turn: 0, count: s.view.count + 1 } }));

/** Builds the model in this browser and keeps the latest one in the browser's storage. */
export async function makePictureModel(pictures: Picture[]): Promise<void> {
  if (usePictureModel.getState().busy) return;
  usePictureModel.setState({ busy: 'Starting', error: '' });
  try {
    const { modelFromPictures } = await import('./fromPictures');
    const { bytes, notes } = await modelFromPictures(pictures, (busy) => usePictureModel.setState({ busy }));
    const made: Kept = { bytes, notes, name: 'Character from pictures' };
    show(made);
    // A full disk must not cost the finished model.
    await store('readwrite', (s) => s.put(made, LATEST)).catch(() => usePictureModel.setState({ error: 'The model is ready, but this browser could not keep a copy. Download it before leaving.' }));
  } catch (e) { usePictureModel.setState({ busy: '', error: said(e) }); }
}

let looked = false;
/** The model from an earlier visit. It stays closed until it is asked for. */
export async function findKeptModel(): Promise<void> {
  if (looked || usePictureModel.getState().bytes) return;
  looked = true;
  try {
    const kept = (await store('readonly', (s) => s.get(LATEST))) as Kept | undefined;
    if (kept?.bytes instanceof ArrayBuffer && !usePictureModel.getState().bytes) usePictureModel.setState({ bytes: kept.bytes, name: kept.name, notes: kept.notes });
  } catch { /* No storage: there is nothing to bring back. */ }
}
export const openPictureModel = () => usePictureModel.setState((s) => ({ open: !!s.bytes }));
export const closePictureModel = () => usePictureModel.setState({ open: false });

export function savePictureModel(): void {
  const { bytes } = usePictureModel.getState();
  if (!bytes) return;
  const url = URL.createObjectURL(new Blob([bytes], { type: 'model/gltf-binary' })), a = document.createElement('a');
  a.href = url; a.download = 'character-from-pictures.glb'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
