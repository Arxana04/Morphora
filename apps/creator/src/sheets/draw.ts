// Drawing from the studio itself: one picture first, and the other angles only after the user approved it.
import { useCreatorStore } from '../store/useCreatorStore';
import { makePictureModel } from '../pictureModel/session';
import { passed } from './checks';
import { ANGLES, approveSheet, loadSheets, MAX_TRIES, plan, promptOf, reportJob, setBrief, startJob, submitSheet, useApproved, useSheets, type Sheet } from './sheetStore';

const BASE = '/__morphora/agent';
/** Whether the studio runs on this computer next to an installed Antigravity. The website never does. */
export async function canDraw(): Promise<boolean> {
  try { const r = await fetch(`${BASE}/info`); return r.ok && (r.headers.get('content-type') ?? '').includes('json') && (await r.json()).antigravity === true; } catch { return false; }
}
const dataUrl = (blob: Blob) => new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.onerror = () => fail(new Error('A reference picture could not be read.')); r.readAsDataURL(blob); });

const PAUSES = [30_000, 60_000, 120_000];
const rest = (ms: number, signal: AbortSignal) => new Promise<void>((done, fail) => { const end = () => { clearTimeout(t); fail(new Error('Stopped.')); }, t = setTimeout(() => { signal.removeEventListener('abort', end); done(); }, ms); signal.addEventListener('abort', end, { once: true }); });

/** Draws one sheet and measures it. `wish` is what the user wants changed. */
export async function drawSheet(id: string, wish = ''): Promise<Sheet> {
  await loadSheets();
  const item = plan().find((p) => p.id === id), { antigravity, sheets } = useSheets.getState();
  if (!antigravity) throw new Error('Tick “Draw with Antigravity” first.');
  if (!item) throw new Error('This picture is only for characters marked as adult.');
  if (item.blocked) throw new Error(item.blocked);
  if (item.state === 'approved') throw new Error('You approved this picture. Remove it first to draw a new one.');
  const halt = new AbortController(), references = await Promise.all(item.references.map((r) => dataUrl(sheets[r]!.blob)));
  startJob(id);
  const watch = setInterval(() => { if (reportJob(id, false).stop) halt.abort(); }, 1000);
  try {
    for (let turn = 0; ; turn++) {
      const answer = await fetch(`${BASE}/draw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: promptOf(id, wish), references }), signal: halt.signal });
      if (answer.ok) return await submitSheet(id, await answer.blob(), 'Drawn with Antigravity');
      const why = ((await answer.json().catch(() => null)) as { error?: string } | null)?.error ?? 'The picture could not be drawn.';
      // A busy service is asked again after a while. Every other reason goes to the user at once.
      if (!/too busy/.test(why) || turn >= PAUSES.length) throw new Error(why);
      await rest(PAUSES[turn]!, halt.signal);
    }
  } catch (e) { throw halt.signal.aborted ? new Error('Stopped. The pictures that were finished are kept.') : e; } finally { clearInterval(watch); reportJob(id, true); }
}

/** Every other angle from the approved picture. A picture that misses a check is corrected, then left for the user. */
export async function drawAngles(): Promise<void> {
  for (const id of ANGLES) for (;;) {
    const item = plan().find((p) => p.id === id)!;
    if (item.state === 'approved' || item.state === 'ready' || item.tries >= MAX_TRIES) break;
    if (passed((await drawSheet(id)).checks)) break;
  }
}

/** The user's own picture takes the place of the first drawing. */
export async function startFromPicture(blob: Blob): Promise<void> {
  await loadSheets();
  if (!useSheets.getState().brief.description.trim()) setBrief({ description: 'The character exactly as in the reference picture.' });
  await submitSheet('master', blob, 'Added by hand');
}

export const anglesReady = () => plan().filter((p) => ANGLES.includes(p.id) && useSheets.getState().sheets[p.id]).length;
/** The user looked at the pictures and pressed Build, which approves the ones on show. */
export async function buildFromSheets(): Promise<void> {
  const { sheets } = useSheets.getState();
  for (const id of ANGLES) if (sheets[id] && !sheets[id].approved) approveSheet(id, true);
  if (!useApproved()) throw new Error('Approve the first picture before building.');
  await makePictureModel(useCreatorStore.getState().pictures.filter((p) => p.name.startsWith('Sheet: ')));
}
