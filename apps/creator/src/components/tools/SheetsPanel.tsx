import React from 'react';
import { Check, Copy, Trash2 } from 'lucide-react';
import { allowAntigravity, approveSheet, clearSheets, loadSheets, MAX_TRIES, plan, promptOf, removeSheet, setBrief, submitSheet, useApproved as handOver, useSheets, type SheetState } from '../../sheets/sheetStore';
import type { SheetAge, SheetBrief } from '../../sheets/recipes';
import { DropZone, Folding, useCopy } from './ui';

const field = 'w-full rounded border border-[var(--line)] bg-[var(--paper)] px-2 py-1.5 text-[11px] text-[var(--ink)] focus:border-[#7C5CFF] focus:outline-none';
const button = 'cursor-pointer rounded border border-[var(--line)] bg-[var(--panel)] px-2 py-1 text-[10.5px] text-[var(--ink)] hover:border-[#7C5CFF] disabled:cursor-not-allowed disabled:opacity-50';
const words: Record<SheetState, string> = { missing: 'To draw', waiting: 'Waiting', failed: 'Missed a check', ready: 'Needs your approval', approved: 'Approved' };
const tones: Record<SheetState, string> = { missing: 'text-[#A19CB5]', waiting: 'text-[#7E7994]', failed: 'text-[#FFB4A8]', ready: 'text-[#FFD59A]', approved: 'text-[#A5E3B8]' };

/** One character, one fixed set of reference pictures: drawn by any tool, measured here, approved by the user. */
export const SheetsPanel: React.FC = () => {
  const set = useSheets(), [open, setOpen] = React.useState('master'), [busy, setBusy] = React.useState(''), [error, setError] = React.useState(''), [copied, copy] = useCopy(), [sent, setSent] = React.useState(0);
  React.useEffect(() => { void loadSheets(); }, []);
  const items = plan(set), done = items.filter((i) => i.state === 'approved').length;
  const take = async (id: string, file: File) => { setBusy(id); setError(''); try { await submitSheet(id, file, 'Added by hand'); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(''); } };
  return (
    <Folding testId="sheets-open" title={`No pictures yet? Character sheets${done ? ` (${done} of ${items.length})` : ''}`} open={Object.keys(set.sheets).length > 0}>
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
          <span>Let a connected assistant draw with Antigravity on this computer. The description and approved pictures then go to Google through your own account, and use its limits. Google may use them to improve its products unless you turn that off in Antigravity.</span></label>
        {(error || set.error) && <p role="alert" data-testid="sheets-error" className="text-[#FFB4A8]">{error || set.error}</p>}
        <ul className="space-y-1">{items.map((item) => {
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
        })}</ul>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" data-testid="sheets-use" disabled={!set.sheets.master?.approved} className={button} onClick={() => setSent(handOver())}>Use the approved pictures</button>
          <button type="button" data-testid="sheets-clear" className={button} disabled={!Object.keys(set.sheets).length && !set.brief.description} onClick={() => { if (window.confirm('Remove this description and all its pictures?')) clearSheets(); }}>Start over</button>
        </div>
        {sent > 0 && <p role="status" data-testid="sheets-sent" className="text-[#A5E3B8]">{sent} {sent === 1 ? 'picture is' : 'pictures are'} now under Reference pictures. Build the character from there.</p>}
      </div>
    </Folding>
  );
};
