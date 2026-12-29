// What an agent may do with character sheets: read the plan, start a set, hand in a picture. Approval is not here.
import { passed } from './checks';
import { recipe } from './recipes';
import { loadSheets, MAX_TRIES, plan, promptOf, reportJob, setBrief, startJob, submitSheet, useSheets } from './sheetStore';

type Args = Record<string, unknown>;
const only = (args: Args, ...keys: string[]) => {
  const unknown = Object.keys(args).filter((k) => !keys.includes(k));
  if (unknown.length) throw new Error(`Unknown field(s): ${unknown.join(', ')}.${unknown.some((k) => /age|adult|approve/i.test(k)) ? ' Only the user can state an age or approve a picture, in the studio.' : ''}`);
};
const NEXT = 'Only the user approves pictures, in the studio under From pictures, Character sheets.';

export const sheetCommands = (fetchBlob: (id: unknown) => Promise<Blob>, toDataUrl: (blob: Blob) => Promise<string>): Record<string, (args: Args) => Promise<unknown>> => ({
  async sheet_plan(args) {
    only(args, 'description', 'style', 'brief');
    await loadSheets();
    const { description, style } = args;
    if (description !== undefined || style !== undefined) {
      if (description !== undefined && (typeof description !== 'string' || description.trim().length < 10 || description.length > 1200)) throw new Error('"description" must be 10 to 1200 characters.');
      if (style !== undefined && !['anime', 'semi-realistic', 'realistic'].includes(style as string)) throw new Error('"style" must be anime, semi-realistic or realistic.');
      if (Object.keys(useSheets.getState().sheets).length) throw new Error('This set has pictures already. Ask the user to choose Start over in the studio before describing another character.');
      // A new description is a new character, so an age stated for the last one does not carry over.
      setBrief({ ...(description !== undefined && { description: description as string, age: 'unknown' as const }), ...(style !== undefined && { style: style as 'anime' }) });
    }
    const { brief, antigravity } = useSheets.getState(), items = plan();
    return {
      description: brief.description, style: brief.style, ageGroup: brief.age, antigravityAllowed: antigravity,
      sheets: items.map(({ checks, ...item }) => ({ ...item, checks: checks.map(({ label, ok, skipped, detail }) => ({ label, result: skipped ? 'not measured' : ok ? 'pass' : 'miss', detail })), ...(!args.brief && !item.blocked && (item.state === 'missing' || item.state === 'failed') && { prompt: promptOf(item.id) }) })),
      next: NEXT,
    };
  },
  async sheet_submit(args) {
    only(args, 'sheet', 'blobId', 'name', 'source');
    const s = await submitSheet(String(args.sheet), await fetchBlob(args.blobId), typeof args.source === 'string' ? args.source : 'Submitted by an assistant'), ok = passed(s.checks);
    return { sheet: s.id, passed: ok, tries: s.tries, checks: s.checks.map(({ label, ok: good, skipped, detail }) => ({ label, result: skipped ? 'not measured' : good ? 'pass' : 'miss', detail })), next: ok ? NEXT : s.tries >= MAX_TRIES ? 'Stop here and ask the user to look at it in the studio.' : 'Correct only what missed and submit again.' };
  },
  async sheet_task(args) {
    only(args, 'sheet');
    await loadSheets();
    const id = String(args.sheet), item = plan().find((p) => p.id === id), { antigravity, sheets } = useSheets.getState();
    if (!antigravity) throw new Error('The user has not allowed Antigravity to draw for this character. Ask them to tick it in the studio under From pictures, Character sheets.');
    if (!item) throw new Error(recipe(id) ? 'This sheet is only for characters the user has marked as adult in the studio.' : `There is no sheet called "${id}".`);
    if (item.blocked) throw new Error(item.blocked);
    if (item.state === 'approved' || item.state === 'ready') throw new Error('This sheet has a picture that passed. Ask the user to look at it.');
    if (item.tries >= MAX_TRIES) throw new Error(`${item.tries} tries missed a check. Ask the user to look at it in the studio.`);
    startJob(id);
    return { prompt: promptOf(id), references: await Promise.all(item.references.map(async (r) => ({ sheet: r, dataUrl: await toDataUrl(sheets[r]!.blob) }))) };
  },
  /** The drawing helper reports in every few seconds and learns whether the user pressed Stop. */
  async sheet_job(args) {
    only(args, 'sheet', 'done');
    return reportJob(String(args.sheet), args.done === true);
  },
});
