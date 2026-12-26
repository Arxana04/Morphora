import { beforeEach, describe, expect, it } from 'vitest';
import { sheetCommands } from '../../apps/creator/src/sheets/commands';
import { allowAntigravity, approveSheet, plan, JOB_SILENCE, removeSheet, runningJob, setBrief, stopJob, submitSheet, useSheets, type Sheet } from '../../apps/creator/src/sheets/sheetStore';

const sheet = (id: string, change: Partial<Sheet> = {}): Sheet => ({ id, recipeVersion: 1, blob: new Blob(['x']), url: 'blob:x', hash: '0', checks: [{ id: 'one-figure', label: 'One whole figure', ok: true, detail: '' }], approved: false, tries: 1, source: 'test', prompt: '', ...change });
const put = (...sheets: Sheet[]) => useSheets.setState({ sheets: Object.fromEntries(sheets.map((s) => [s.id, s])) });
const missed = [{ id: 'one-figure' as const, label: 'One whole figure', ok: false, detail: 'It touches the edge.' }];
const commands = sheetCommands(async () => new Blob(['x']), async () => 'data:image/png;base64,eA==');
const at = (id: string) => plan().find((p) => p.id === id);

beforeEach(() => {
  URL.revokeObjectURL ??= () => undefined;
  useSheets.setState({ brief: { description: 'An original adult woman', style: 'realistic', age: 'unknown' }, sheets: {}, antigravity: false, error: '', job: null });
});

describe('character sheet plan', () => {
  it('waits for the user before drawing from the master', () => {
    expect(at('master')!.state).toBe('missing');
    expect(at('turnaround.back')!.blocked).toContain('approval');
    put(sheet('master'));
    expect(at('turnaround.back')!.state).toBe('waiting');
    approveSheet('master');
    expect(at('turnaround.back')!.state).toBe('missing');
    expect(at('face.smile')!.blocked).toContain('face, front');
  });
  it('shows body sheets only for a stated adult', async () => {
    for (const age of ['unknown', 'minor'] as const) { setBrief({ age }); expect(plan().some((p) => p.group === 'Body')).toBe(false); await expect(submitSheet('body.front', new Blob(['x']), '')).rejects.toThrow('adult'); }
    setBrief({ age: 'adult' });
    expect(plan().filter((p) => p.group === 'Body')).toHaveLength(3);
  });
  it('approves a missed check only when the person says so, and asks again when the master goes', () => {
    put(sheet('master', { checks: missed }));
    approveSheet('master'); expect(at('master')!.state).toBe('failed');
    approveSheet('master', true); expect(at('master')!.state).toBe('approved');
    put(sheet('master', { approved: true }), sheet('turnaround.back', { approved: true }));
    removeSheet('master');
    expect(useSheets.getState().sheets['turnaround.back']!.approved).toBe(false);
  });
});

describe('what an agent may do', () => {
  it('has no way to approve, or to state an age', async () => {
    expect(Object.keys(commands).sort()).toEqual(['sheet_job', 'sheet_plan', 'sheet_submit', 'sheet_task']);
    await expect(commands.sheet_plan!({ age: 'adult' })).rejects.toThrow('Only the user');
    await expect(commands.sheet_submit!({ sheet: 'master', approved: true })).rejects.toThrow('Only the user');
    setBrief({ age: 'adult' });
    await commands.sheet_plan!({ description: 'Another original character' });
    expect(useSheets.getState().brief.age).toBe('unknown');
  });
  it('cannot replace a set or an approved picture', async () => {
    put(sheet('master', { approved: true }));
    await expect(commands.sheet_plan!({ description: 'Another original character' })).rejects.toThrow('Start over');
    await expect(commands.sheet_submit!({ sheet: 'master', blobId: 'x' })).rejects.toThrow('approved');
  });
  it('draws with Antigravity only when allowed, unblocked and within three tries', async () => {
    await expect(commands.sheet_task!({ sheet: 'master' })).rejects.toThrow('not allowed');
    allowAntigravity(true);
    await expect(commands.sheet_task!({ sheet: 'master' })).resolves.toMatchObject({ references: [] });
    await commands.sheet_job!({ sheet: 'master', done: true });
    await expect(commands.sheet_task!({ sheet: 'turnaround.back' })).rejects.toThrow('approval');
    await expect(commands.sheet_task!({ sheet: 'body.front' })).rejects.toThrow('adult');
    await expect(commands.sheet_task!({ sheet: 'master', prompt: 'anything' })).rejects.toThrow('Unknown field');
    put(sheet('master', { checks: missed, tries: 2 }));
    expect(((await commands.sheet_task!({ sheet: 'master' })) as { prompt: string }).prompt).toContain('It touches the edge.');
    await commands.sheet_job!({ sheet: 'master', done: true });
    put(sheet('master', { checks: missed, tries: 3 }));
    await expect(commands.sheet_task!({ sheet: 'master' })).rejects.toThrow('3 tries');
    put(sheet('master', { approved: true }));
    expect(((await commands.sheet_task!({ sheet: 'turnaround.back' })) as { references: unknown[] }).references).toHaveLength(1);
  });
  it('draws one picture at a time, and tells the helper when the user stops it', async () => {
    allowAntigravity(true);
    await commands.sheet_task!({ sheet: 'master' });
    await expect(commands.sheet_task!({ sheet: 'master' })).rejects.toThrow('One runs at a time');
    expect(await commands.sheet_job!({ sheet: 'master' })).toEqual({ stop: false });
    stopJob();
    expect(await commands.sheet_job!({ sheet: 'master' })).toEqual({ stop: true });
    expect(await commands.sheet_job!({ sheet: 'master', done: true })).toEqual({ stop: true });
    expect(runningJob()).toBeNull();
    await commands.sheet_task!({ sheet: 'master' });
    expect(runningJob(Date.now() + JOB_SILENCE + 1)).toBeNull();
  });
  it('marks what a character can be built without', () => {
    const needed = plan().filter((p) => !p.extra).map((p) => p.id);
    expect(needed).toContain('turnaround.back');
    expect(needed.some((id) => /^(hand|foot|clothing|detail|turn)\./.test(id))).toBe(false);
  });
});
