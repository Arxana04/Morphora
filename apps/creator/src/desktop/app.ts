// Calls into the Mac app, apps/desktop/src/main.rs. On the website there is nothing to call.
interface Internals { invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> }
const internals = () => (globalThis as { __TAURI_INTERNALS__?: Internals }).__TAURI_INTERNALS__;

export const inMacApp = () => internals() !== undefined;

/** Runs `next`, which replaces the character. In the Mac app or browser, the user is first asked about unsaved changes. */
export const leaving = (next: () => void) => {
  if (inMacApp()) {
    void import('./desktop').then((desktop) => desktop.leave(next));
    return;
  }
  void import('./browserDrafts').then((browser) => browser.requestBrowserLeave(next));
};

export interface OpenedFile { file: number; name: string; text: string }

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const inside = internals();
  if (!inside) throw new Error('This needs the Mac app.');
  return inside.invoke<T>(command, args);
}

export const app = {
  live: async (mode:'status'|'draw'|'formats', payload:string) => new TextDecoder().decode(await call<ArrayBuffer>('live_request',{mode,payload})),
  liveExport: (payload:string) => call<ArrayBuffer>('live_request',{mode:'export',payload}),
  stopLive: () => call<void>('stop_live'),
  start: () => call<{ opened: OpenedFile | null; recovered: string | null }>('start'),
  /** The file Finder asked for. */
  opened: () => call<OpenedFile | null>('opened'),
  open: () => call<OpenedFile | null>('open_file'),
  save: (file: number | null, name: string, text: string) => call<{ file: number; name: string } | null>('save_file', { file, name, text }),
  keep: (name: string, text: string | null) => call<void>('keep', { name, text }),
  /** 0 save, 1 don't save, 2 cancel. */
  askUnsaved: (name: string) => call<number>('ask_unsaved', { name }),
  quit: () => call<void>('quit'),
};
