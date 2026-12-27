import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpenedFile } from '../../apps/creator/src/desktop/app';

type Answers = { start: { opened: OpenedFile | null; recovered: string | null }; opened: OpenedFile | null; open_file: OpenedFile | null; save_file: { file: number; name: string } | null; ask_unsaved: number };

/** The page's side of the Mac app, against a stand-in for apps/desktop/src/main.rs. */
async function launch(given: Partial<Answers> = {}) {
  vi.resetModules();
  const answers: Answers = { start: { opened: null, recovered: null }, opened: null, open_file: null, save_file: { file: 0, name: 'Mira.json' }, ask_unsaved: 2, ...given };
  const calls: { command: string; args: Record<string, unknown> }[] = [];
  Object.assign(globalThis, { __TAURI_INTERNALS__: { invoke: async (command: string, args: Record<string, unknown> = {}) => { calls.push({ command, args }); return answers[command as keyof Answers]; } } });
  const { useCreatorStore } = await import('../../apps/creator/src/store/useCreatorStore');
  const desktop = await import('../../apps/creator/src/desktop/desktop');
  await desktop.startDesktop();
  const of = (command: string) => calls.filter((c) => c.command === command);
  return { store: useCreatorStore, desktop, answers, of };
}
type App = Awaited<ReturnType<typeof launch>>;
const enter = ({ store }: App, name = 'Mira') => { store.getState().enterStudioWithGender('female'); store.getState().setName(name); };
const saved = (app: App) => String(app.of('save_file').at(-1)!.args.text);

describe('the studio inside the Mac app', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); delete (globalThis as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__; });

  it('asks for a place once, then saves to the same file', async () => {
    const app = await launch();
    enter(app);
    await app.desktop.run('save');
    expect(app.of('save_file')[0]!.args).toMatchObject({ file: null, name: 'Mira.json' });
    expect(app.desktop.unsaved()).toBe(false);
    app.store.getState().setName('Mira Two');
    expect(app.desktop.unsaved()).toBe(true);
    await app.desktop.run('save');
    expect(app.of('save_file')[1]!.args.file).toBe(0);
    expect(JSON.parse(saved(app)).name).toBe('Mira Two');
    await app.desktop.run('save-as');
    expect(app.of('save_file')[2]!.args.file).toBeNull();
  });

  it('opens what it saved, and says so when a file is something else', async () => {
    const app = await launch();
    enter(app);
    await app.desktop.run('save');
    const text = saved(app), next = await launch({ open_file: { file: 4, name: 'Mira.json', text } });
    await next.desktop.run('open');
    expect(next.store.getState()).toMatchObject({ hasEnteredStudio: true, hasUnsavedChanges: false, config: { name: 'Mira' } });
    next.store.getState().setName('Changed');
    await next.desktop.run('save');
    expect(next.of('save_file')[0]!.args.file).toBe(4);
    next.answers.open_file = { file: 5, name: 'notes.json', text: '{"a":1}' };
    await next.desktop.run('open');
    expect(next.store.getState().errorMessage).toMatch(/^notes\.json is not a Morphora character/);
    expect(next.store.getState().config.name).toBe('Changed');
  });

  it('keeps unsaved work until the user decides', async () => {
    const app = await launch({ open_file: null });
    enter(app);
    await app.desktop.run('new'); // Cancel
    expect(app.store.getState().hasEnteredStudio).toBe(true);
    await app.desktop.run('open');
    expect(app.of('open_file')).toHaveLength(0);
    app.answers.ask_unsaved = 0; app.answers.save_file = null; // Save, then cancel the place
    await app.desktop.run('new');
    expect(app.store.getState().hasEnteredStudio).toBe(true);
    await app.desktop.run('save-and-quit');
    expect(app.of('quit')).toHaveLength(0);
    app.answers.ask_unsaved = 1; // Don't save
    await app.desktop.run('new');
    expect(app.store.getState().hasEnteredStudio).toBe(false);
  });

  it('gives the app a copy of unsaved work and takes it back', async () => {
    const app = await launch();
    enter(app);
    await vi.advanceTimersByTimeAsync(500);
    const copy = app.of('keep').at(-1)!.args;
    expect(copy.name).toBe('Mira');
    await app.desktop.run('save');
    expect(app.of('keep').at(-1)!.args.text).toBeNull();
    const next = await launch({ start: { opened: null, recovered: String(copy.text) } });
    expect(next.store.getState().config.name).toBe('Mira');
    expect(next.desktop.unsaved()).toBe(true);
  });

  it('still counts changes made while the save window is open', async () => {
    const app = await launch();
    enter(app);
    const inside = (globalThis as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a?: Record<string, unknown>) => Promise<unknown> } }).__TAURI_INTERNALS__, invoke = inside.invoke;
    inside.invoke = async (command, args) => { if (command === 'save_file') app.store.getState().setName('Later'); return invoke(command, args); };
    await app.desktop.run('save');
    expect(app.desktop.unsaved()).toBe(true);
  });

  it('opens a file from Finder that arrives during another command', async () => {
    const app = await launch();
    enter(app, 'First');
    await app.desktop.run('save');
    const text = saved(app).replace('First', 'Second');
    app.answers.opened = { file: 7, name: 'Second.json', text };
    const saving = app.desktop.run('save');
    await app.desktop.run('opened');
    expect(app.store.getState().config.name).toBe('First');
    await saving;
    expect(app.store.getState().config.name).toBe('Second');
  });

  it('asks before a button of the studio puts another character in place', async () => {
    const app = await launch(), next = vi.fn();
    enter(app);
    await app.desktop.leave(next); // Cancel
    expect(next).not.toHaveBeenCalled();
    app.answers.ask_unsaved = 0; // Save
    await app.desktop.leave(next);
    expect(next).toHaveBeenCalledOnce();
    expect(app.store.getState().savedCharacters.map((c) => c.config.name)).toContain('Mira');
    await app.desktop.leave(next); // Nothing unsaved, nothing to ask
    expect(app.of('ask_unsaved')).toHaveLength(2);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('undoes in the studio but not behind a dialog', async () => {
    const app = await launch();
    enter(app, 'One');
    const changed = app.store.getState().config;
    const dialog = document.body.appendChild(Object.assign(document.createElement('div'), { role: 'dialog' }));
    dialog.setAttribute('role', 'dialog');
    await app.desktop.run('undo');
    expect(app.store.getState().config).toBe(changed);
    dialog.remove();
    await app.desktop.run('undo');
    expect(app.store.getState().config).not.toEqual(changed);
  });
});
