import React from 'react';
import { Check, Copy, Square, Trash2 } from 'lucide-react';
import { allowAntigravity, ANGLES, approveSheet, clearSheets, loadSheets, MAX_TRIES, plan, promptOf, removeSheet, runningJob, setBrief, stopJob, submitSheet, useApproved as handOver, useSheets, type PlanItem, type SheetState } from '../../sheets/sheetStore';
import type { SheetAge, SheetBrief } from '../../sheets/recipes';
import { anglesReady, buildFromSheets, canDraw, drawAngles, drawSheet, startFromPicture } from '../../sheets/draw';
import { usePictureModel } from '../../pictureModel/session';
import { DropZone, Folding, useCopy } from './ui';

const field = 'w-full rounded border border-[var(--line)] bg-[var(--paper)] px-2 py-1.5 text-[11px] text-[var(--ink)] focus:border-[#7C5CFF] focus:outline-none';
const button = 'cursor-pointer rounded border border-[var(--line)] bg-[var(--panel)] px-2 py-1 text-[10.5px] text-[var(--ink)] hover:border-[#7C5CFF] disabled:cursor-not-allowed disabled:opacity-50';
const words: Record<SheetState, string> = { missing: 'To draw', waiting: 'Waiting', failed: 'Missed a check', ready: 'Needs your approval', approved: 'Approved' };
const tones: Record<SheetState, string> = { missing: 'text-[#A19CB5]', waiting: 'text-[#7E7994]', failed: 'text-[#FFB4A8]', ready: 'text-[#FFD59A]', approved: 'text-[#A5E3B8]' };

/** One character, one fixed set of reference pictures: drawn by any tool, measured here, approved by the user. */
export const SheetsPanel: React.FC<{ editable: boolean }> = ({ editable }) => {
  const set = useSheets(), [open, setOpen] = React.useState('master'), [busy, setBusy] = React.useState(''), [error, setError] = React.useState(''), [copied, copy] = useCopy(), [sent, setSent] = React.useState(0);
  React.useEffect(() => { void loadSheets(); }, []);
  const items = plan(set), main = items.filter((i) => !i.extra), done = main.filter((i) => i.state === 'approved').length;
  const groups = [...new Set(items.filter((i) => i.extra).map((i) => i.group))];
  // The clock only runs while something is drawn, so a helper that went away disappears from here too.
  const [, tick] = React.useState(0), job = runningJob();
  React.useEffect(() => { if (!set.job) return; const t = window.setInterval(() => tick((n) => n + 1), 1000); return () => window.clearInterval(t); }, [set.job]);
  const take = async (id: string, file: File) => { setBusy(id); setError(''); try { await submitSheet(id, file, 'Added by hand'); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(''); } };
  const [local, setLocal] = React.useState(false), [wish, setWish] = React.useState(''), [working, setWorking] = React.useState(false), building = usePictureModel((s) => s.busy), modelError = usePictureModel((s) => s.error);
  React.useEffect(() => { void canDraw().then(setLocal); }, []);
  const doing = async (run: () => Promise<unknown>) => { setWorking(true); setError(''); try { await run(); setWish(''); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setWorking(false); } };
  const master = set.sheets.master, angles = anglesReady(), blocked = working || !!job || !!building, primary = 'w-full cursor-pointer rounded-md bg-[#6433b7] px-3 py-2 text-[11px] font-semibold text-white hover:bg-[#7440cc] disabled:cursor-not-allowed disabled:opacity-50';
  const row = (item: PlanItem) => {
      const sheet = set.sheets[item.id], shown = open === item.id;
      return (
        <li key={item.id} data-testid={`sheet-${item.id}`} data-state={item.state} className="rounded-md border border-[var(--line)] bg-[var(--paper)]">
          <button type="button" aria-expanded={shown} onClick={() => setOpen(shown ? '' : item.id)} className="flex w-full cursor-pointer items-center justify-between gap-2 px-2 py-1.5 text-left"><span>{item.label}</span><span className={`text-[10px] ${tones[item.state]}`}>{busy === item.id ? 'Measuring…' : words[item.state]}</span></button>
          {shown && (
            <div className="space-y-2 border-t border-[var(--line)] p-2">
              {sheet && <img src={sheet.url} alt={`${item.label} of the character`} className="max-h-64 w-full object-contain" />}
              {sheet && <ul className="space-y-1">{sheet.checks.map((c) => <li key={c.id} className="flex gap-1.5"><span className={c.skipped ? 'text-[#7E7994]' : c.ok ? 'text-[#A5E3B8]' : 'text-[#FFB4A8]'}>{c.skipped ? 'Not measured' : c.ok ? 'Pass' : 'Miss'}</span><span className="text-[var(--muted)]">{c.label}. {c.detail}</span></li>)}</ul>}
              {item.blocked && <p className="text-[var(--muted)]">{item.blocked}</p>}
              {item.state === 'failed' && item.tries >= MAX_TRIES && <p className="text-[#FFD59A]">{item.tries} tries missed a check. Look at the picture and decide.</p>}
              {!item.blocked && item.state !== 'approved' && (
                <>
                  <button type="button" data-testid={`sheet-copy-${item.id}`} className={button} onClick={() => copy(item.id, promptOf(item.id))}><Copy className="mr-1 inline size-3" />{copied === item.id ? 'Copied' : 'Copy the prompt'}</button>
                  <DropZone compact testId={`sheet-drop-${item.id}`} accept="image/png,image/jpeg,image/webp" title={sheet ? 'Replace the picture' : 'Drop the finished picture'} hint="PNG, JPEG or WebP" onFile={(f) => void take(item.id, f)} />
                </>
              )}
              {sheet && <div className="flex gap-1.5">
                {!sheet.approved && <button type="button" data-testid={`sheet-approve-${item.id}`} className={button} onClick={() => approveSheet(item.id, true)}><Check className="mr-1 inline size-3" />{item.state === 'failed' ? 'Use it anyway' : 'Approve'}</button>}
                <button type="button" data-testid={`sheet-remove-${item.id}`} className={button} onClick={() => removeSheet(item.id)}><Trash2 className="mr-1 inline size-3" />Remove</button>
              </div>}
            </div>
          )}
        </li>
      );
  };
  return (
    <Folding testId="sheets-open" title={`No pictures yet? Character sheets${done ? ` (${done} of ${main.length})` : ''}`} open={Object.keys(set.sheets).length > 0}>
      <div data-testid="sheets-panel" className="space-y-2.5 text-[11px] text-[var(--ink)]">
        <p className="leading-relaxed text-[var(--muted)]">Describe a character, have each picture drawn, and check that every view shows the same person before anything is built.</p>
        <label className="block space-y-1">Your character
          <textarea data-testid="sheets-description" rows={4} maxLength={1200} value={set.brief.description} placeholder="An original character: age, build, hair, eyes, clothes, shoes, anything one-sided" onChange={(e) => setBrief({ description: e.target.value })} className={field} />
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="space-y-1">Style<select data-testid="sheets-style" value={set.brief.style} onChange={(e) => setBrief({ style: e.target.value as SheetBrief['style'] })} className={field}><option value="anime">Anime</option><option value="semi-realistic">Semi-realistic</option><option value="realistic">Realistic</option></select></label>
          <label className="space-y-1">Age group<select data-testid="sheets-age" value={set.brief.age} onChange={(e) => setBrief({ age: e.target.value as SheetAge })} className={field}><option value="unknown">Not stated</option><option value="adult">Adult, 18 or over</option><option value="minor">Under 18</option></select></label>
        </div>
        <label className="flex items-start gap-2 leading-relaxed"><input type="checkbox" data-testid="sheets-antigravity" checked={set.antigravity} onChange={(e) => allowAntigravity(e.target.checked)} className="mt-0.5" />
          <span>Draw with Antigravity on this computer. You, or an assistant you connected, can then start a picture. The description and approved pictures then go to Google through your own account, and use its limits. Google may use them to improve its products unless you turn that off in Antigravity.</span></label>
        {(error || set.error) && <p role="alert" data-testid="sheets-error" className="text-[#FFB4A8]">{error || set.error}</p>}
        {job && <div role="status" data-testid="sheets-job" className="flex items-center justify-between gap-2 rounded-md border border-[#7C5CFF] p-2">
          <span>{job.stop ? 'Stopping…' : `Antigravity is drawing “${items.find((i) => i.id === job.sheet)?.label ?? job.sheet}”, ${Math.round((Date.now() - job.since) / 1000)} s`}</span>
          <button type="button" data-testid="sheets-stop" className={button} disabled={job.stop} onClick={stopJob}><Square className="mr-1 inline size-3" />Stop</button>
        </div>}
        <div data-testid="sheets-steps" className="space-y-2 rounded-md border border-[var(--line)] p-2">
          {!master && <>
            {local && <button type="button" data-testid="sheets-draw" disabled={blocked || !set.antigravity || !set.brief.description.trim()} className={primary} onClick={() => void doing(() => drawSheet('master'))}>1. Draw my character</button>}
            {!local && <p className="text-[var(--muted)]">Drawing needs the studio running on your computer with Antigravity installed. You can still add a picture.</p>}
            <DropZone compact testId="sheets-own" accept="image/png,image/jpeg,image/webp" title="Or start from your own picture" hint="The whole character from the front" onFile={(f) => void doing(() => startFromPicture(f))} />
          </>}
          {master && !master.approved && <>
            <img data-testid="sheets-first" src={master.url} alt="First picture of the character" className="max-h-80 w-full object-contain" />
            <button type="button" data-testid="sheets-like" disabled={blocked} className={primary} onClick={() => approveSheet('master', true)}>2. I like it, use this one</button>
            {local && <><input data-testid="sheets-wish" value={wish} maxLength={400} placeholder="What should change? For example: longer hair" onChange={(e) => setWish(e.target.value)} className={field} />
              <button type="button" data-testid="sheets-again" disabled={blocked || !set.antigravity} className={button} onClick={() => void doing(() => drawSheet('master', wish))}>Draw it again</button></>}
          </>}
          {master?.approved && <>
            <div className="grid grid-cols-3 gap-1.5">{['master', ...ANGLES].map((id) => set.sheets[id] && <figure key={id} className="space-y-0.5"><img src={set.sheets[id].url} alt={items.find((i) => i.id === id)?.label} className="h-28 w-full object-contain" /><figcaption className="text-center text-[10px] text-[var(--muted)]">{items.find((i) => i.id === id)?.label}</figcaption></figure>)}</div>
            {local && angles < ANGLES.length && <button type="button" data-testid="sheets-angles" disabled={blocked || !set.antigravity} className={angles ? button : primary} onClick={() => void doing(drawAngles)}>{angles ? 'Draw the missing angles' : '3. Draw the other angles'}</button>}
            {!editable && <button type="button" data-testid="sheets-build" disabled={blocked} className={angles ? primary : button} onClick={() => void doing(buildFromSheets)}>{building ? `${building}…` : angles ? '4. These look right, build the 3D model' : 'Build from this picture only'}</button>}
            {!editable && modelError && <p role="alert" className="text-[#FFB4A8]">{modelError}</p>}
          </>}
        </div>
        <ul className="space-y-1">{main.map(row)}</ul>
        <p className="leading-relaxed text-[var(--muted)]">More pictures, if you want them. The builder uses the ones above. These are kept as references for work by hand.</p>
        {groups.map((g) => {
          const own = items.filter((i) => i.extra && i.group === g), kept = own.filter((i) => i.state === 'approved').length;
          return <details key={g} data-testid={`sheets-group-${g.toLowerCase().replaceAll(' ', '-')}`} className="rounded-md border border-[var(--line)] p-2"><summary className="cursor-pointer">{g} <span className="text-[var(--muted)]">{kept} of {own.length}</span></summary><ul className="mt-2 space-y-1">{own.map(row)}</ul></details>;
        })}
        <div className="flex flex-wrap gap-1.5">
          <button type="button" data-testid="sheets-use" disabled={!set.sheets.master?.approved} className={button} onClick={() => setSent(handOver())}>Use the approved pictures</button>
          <button type="button" data-testid="sheets-clear" className={button} disabled={!Object.keys(set.sheets).length && !set.brief.description} onClick={() => { if (window.confirm('Remove this description and all its pictures?')) clearSheets(); }}>Start over</button>
        </div>
        {sent > 0 && <p role="status" data-testid="sheets-sent" className="text-[#A5E3B8]">{sent} {sent === 1 ? 'picture is' : 'pictures are'} now under Reference pictures. Build the character from there.</p>}
      </div>
    </Folding>
  );
};
