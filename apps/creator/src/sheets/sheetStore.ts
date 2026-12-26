import { create } from 'zustand';
import { useCreatorStore } from '../store/useCreatorStore';
import type { Pixels } from '../photo/color';
import { checkSheet, passed, type CheckResult } from './checks';
import { promptFor, recipe, recipes, type SheetBrief, type SheetRecipe } from './recipes';

export type SheetState = 'missing' | 'waiting' | 'failed' | 'ready' | 'approved';
export interface Sheet { id: string; recipeVersion: number; blob: Blob; url: string; hash: string; checks: CheckResult[]; approved: boolean; tries: number; source: string; prompt: string }
export interface SheetSet {
  brief: SheetBrief; sheets: Record<string, Sheet>;
  /** The user lets agents on this computer run Antigravity for this set. */
  antigravity: boolean;
  loaded: boolean; error: string;
  /** The picture Antigravity is drawing now. `seen` is the last time its helper asked whether to go on. */
  job: { sheet: string; since: number; seen: number; stop: boolean } | null;
}
/** A failed picture gets two more tries, then a person decides. */
export const MAX_TRIES = 3;
const EMPTY: SheetSet = { brief: { description: '', style: 'semi-realistic', age: 'unknown' }, sheets: {}, antigravity: false, loaded: false, error: '', job: null };
export const useSheets = create<SheetSet>(() => EMPTY);

// ---- Storage ----------------------------------------------------------------
const db = () => new Promise<IDBDatabase>((done, fail) => {
  if (typeof indexedDB === 'undefined') return fail(new Error('This browser cannot store pictures.'));
  const open = indexedDB.open('morphora_sheets', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('sets');
  open.onsuccess = () => done(open.result); open.onerror = () => fail(open.error ?? new Error('The pictures could not be stored.'));
});
async function storage<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const base = await db();
  try { return await new Promise<T>((done, fail) => { const t = base.transaction('sets', mode), q = run(t.objectStore('sets')); t.oncomplete = () => done(q.result); t.onerror = t.onabort = () => fail(t.error ?? new Error('The pictures could not be stored.')); }); } finally { base.close(); }
}
let writes: Promise<unknown> = Promise.resolve();
function keep() {
  const { brief, sheets, antigravity } = useSheets.getState();
  const record = { brief, antigravity, sheets: Object.values(sheets).map(({ url: _url, ...s }) => s) };
  writes = writes.then(() => storage('readwrite', (s) => s.put(record, 'current'))).catch((e: unknown) => useSheets.setState({ error: e instanceof Error ? e.message : String(e) }));
  return writes;
}
let loading: Promise<void> | null = null;
export const loadSheets = () => (loading ??= (async () => {
  try {
    const saved = await storage<{ brief: SheetBrief; antigravity: boolean; sheets: Omit<Sheet, 'url'>[] } | undefined>('readonly', (s) => s.get('current'));
    if (saved) useSheets.setState({ brief: saved.brief, antigravity: saved.antigravity, sheets: Object.fromEntries(saved.sheets.filter((s) => recipe(s.id)).map((s) => [s.id, { ...s, url: URL.createObjectURL(s.blob) }])) });
  } catch { /* Private windows have no storage. The set then lasts as long as the page. */ }
  useSheets.setState({ loaded: true });
})());

// ---- One picture at a time ---------------------------------------------------
/** The helper asks every few seconds. After this long without a word it is gone. */
export const JOB_SILENCE = 15_000;
export const runningJob = (now = Date.now()) => { const { job } = useSheets.getState(); return job && now - job.seen < JOB_SILENCE ? job : null; };
export function startJob(sheet: string) {
  const other = runningJob();
  if (other) throw new Error('Another picture is being drawn. One runs at a time.');
  useSheets.setState({ job: { sheet, since: Date.now(), seen: Date.now(), stop: false } });
}
/** The helper reports in, and learns whether the user pressed Stop. */
export function reportJob(sheet: string, done: boolean): { stop: boolean } {
  const { job } = useSheets.getState();
  if (job?.sheet !== sheet) return { stop: true };
  useSheets.setState({ job: done ? null : { ...job, seen: Date.now() } });
  return { stop: job.stop };
}
export function stopJob() { useSheets.setState(({ job }) => ({ job: job && { ...job, stop: true } })); }

// ---- Plan -------------------------------------------------------------------
export interface PlanItem { id: string; label: string; group: SheetRecipe['group']; state: SheetState; /** Why it cannot be drawn yet. */ blocked?: string; references: string[]; shape: SheetRecipe['shape']; tries: number; checks: CheckResult[]; /** Not needed to build a character. */ extra?: boolean }
export function plan({ brief, sheets }: Pick<SheetSet, 'brief' | 'sheets'> = useSheets.getState()): PlanItem[] {
  return recipes.filter((r) => !r.adultsOnly || brief.age === 'adult').map((r) => {
    const s = sheets[r.id], open = r.references.filter((id) => !sheets[id]?.approved);
    const blocked = !brief.description.trim() ? 'Describe the character first.' : open.length ? `Waits for your approval of ${open.map((id) => recipe(id)!.label.toLowerCase()).join(' and ')}.` : undefined;
    return { id: r.id, label: r.label, group: r.group, state: !s ? (blocked ? 'waiting' : 'missing') : s.approved ? 'approved' : passed(s.checks) ? 'ready' : 'failed', ...(blocked && { blocked }), references: r.references, shape: r.shape, tries: s?.tries ?? 0, checks: s?.checks ?? [], ...(r.extra && { extra: true }) };
  });
}
export function promptOf(id: string, wish = ''): string {
  const r = recipe(id), { brief, sheets } = useSheets.getState();
  if (!r) throw new Error(`There is no sheet called "${id}".`);
  return promptFor(r, brief, [...(sheets[id]?.checks.filter((c) => !c.ok).map((c) => c.detail) ?? []), ...(wish.trim() ? [`The owner asks: """${wish.replace(/"{3,}/g, '"').trim().slice(0, 400)}"""`] : [])]);
}

// ---- Changes ----------------------------------------------------------------
export function setBrief(change: Partial<SheetBrief>) { useSheets.setState((s) => ({ brief: { ...s.brief, ...change } })); void keep(); }
export function allowAntigravity(on: boolean) { useSheets.setState({ antigravity: on }); void keep(); }
export function removeSheet(id: string) {
  const { [id]: gone, ...sheets } = useSheets.getState().sheets;
  if (!gone) return;
  URL.revokeObjectURL(gone.url);
  // Whatever was drawn from it needs a new look by a person.
  useSheets.setState({ sheets: Object.fromEntries(Object.entries(sheets).map(([k, s]) => [k, recipe(k)!.references.includes(id) ? { ...s, approved: false } : s])) }); void keep();
}
export function clearSheets() { for (const s of Object.values(useSheets.getState().sheets)) URL.revokeObjectURL(s.url); useSheets.setState({ ...EMPTY, loaded: true }); void keep(); }

export async function readPixels(blob: Blob, edge = 1000): Promise<Pixels> {
  const picture = await createImageBitmap(blob), scale = Math.min(1, edge / Math.max(picture.width, picture.height)), width = Math.max(1, Math.round(picture.width * scale)), height = Math.max(1, Math.round(picture.height * scale));
  const g = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true })!;
  // A cut-out is measured on the same grey the prompts ask for.
  g.fillStyle = '#d9d9d9'; g.fillRect(0, 0, width, height); g.drawImage(picture, 0, 0, width, height); picture.close();
  return { data: g.getImageData(0, 0, width, height).data, width, height };
}

/** Measures a picture and keeps it. It never approves one: that is a separate step only the page's buttons take. */
export async function submitSheet(id: string, blob: Blob, source: string): Promise<Sheet> {
  await loadSheets();
  const r = recipe(id), item = plan().find((p) => p.id === id);
  if (!r || !item) throw new Error(r ? 'This sheet is only for characters the user has marked as adult in the studio.' : `There is no sheet called "${id}".`);
  if (item.blocked) throw new Error(item.blocked);
  if (item.state === 'approved') throw new Error('The user has approved this picture already. Only they can remove it.');
  if (blob.size > 15 * 1024 * 1024) throw new Error('The picture is larger than 15 MB.');
  const prompt = promptOf(id), { sheets } = useSheets.getState(), pixels = (key: string) => (sheets[key] ? readPixels(sheets[key].blob) : undefined);
  let image: Pixels;
  try { image = await readPixels(blob); } catch { throw new Error('This file could not be read as a picture.'); }
  const checks = checkSheet(r, image, { master: id === 'master' ? undefined : await pixels('master'), opposite: r.pair ? await pixels(r.pair) : undefined, head: r.checks.includes('same-head') ? await pixels('head.front') : undefined });
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())), (b) => b.toString(16).padStart(2, '0')).join('');
  const old = useSheets.getState().sheets[id];
  if (old?.approved) throw new Error('The user has approved this picture already. Only they can remove it.');
  if (old) URL.revokeObjectURL(old.url);
  const sheet: Sheet = { id, recipeVersion: r.version, blob, url: URL.createObjectURL(blob), hash, checks, approved: false, tries: (old?.tries ?? 0) + 1, source: source.slice(0, 80), prompt };
  useSheets.setState((s) => ({ sheets: { ...s.sheets, [id]: sheet }, error: '' }));
  await keep();
  return sheet;
}

/** Called by the approve button and nothing else. No agent command reaches it. A missed check needs the person to say so. */
export function approveSheet(id: string, despiteMisses = false) {
  const s = useSheets.getState().sheets[id];
  if (!s || (!passed(s.checks) && !despiteMisses)) return;
  useSheets.setState((state) => ({ sheets: { ...state.sheets, [id]: { ...s, approved: true } } })); void keep();
}

const views = { master: 'body', 'head.front': 'face', 'head.back': 'headBack', 'turnaround.back': 'bodyBack', 'turnaround.left': 'side', 'turnaround.right': 'side' } as const;
/** The other angles the 3D builder reads, in the order they are drawn. */
export const ANGLES = Object.keys(views).filter((id) => id !== 'master');
/** Hands the approved pictures to the character builder. */
export function useApproved(): number {
  const { sheets } = useSheets.getState(), studio = useCreatorStore.getState(), ready = Object.entries(views).filter(([id]) => sheets[id]?.approved);
  if (!sheets.master?.approved) return 0;
  for (const p of [...studio.pictures]) if (p.name.startsWith('Sheet: ')) studio.removePicture(p.id);
  studio.addPictures(ready.map(([id, view]) => ({ blob: sheets[id]!.blob, name: `Sheet: ${recipe(id)!.label}`, view })));
  return ready.length;
}
