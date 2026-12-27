// The studio inside the Mac app: its menus, character files and unsaved changes. See apps/desktop.
// Loaded only there. File names and places stay in the app, the page only holds a number for each file.
import { characterFileJson, readCharacterJson } from '@character-studio/character-document';
import type { CharacterConfig } from '@character-studio/shared-types';
import { adoptSections, sectionsFor, useDocument } from '../document/documentStore';
import { downloadGlb } from '../runtime/exporting';
import { navigate } from '../site/router';
import { useCreatorStore } from '../store/useCreatorStore';
import { app, type OpenedFile } from './app';

/** The file the character came from or went to, and what it holds. */
let file: { id: number; characterId: string; text: string } | null = null;
let kept = '';

const studio = () => useCreatorStore.getState();
const textOf = (config: CharacterConfig) => characterFileJson(config, sectionsFor(config));
const fileOf = (config: CharacterConfig) => (file?.characterId === config.characterId ? file : null);

/** Neither the library nor the open file has the latest changes. A file that fell behind counts, even if the library is up to date. */
export function unsaved(): boolean {
  const { config, hasEnteredStudio, hasUnsavedChanges } = studio();
  if (!hasEnteredStudio) return false;
  const open = fileOf(config);
  return open ? open.text !== textOf(config) : hasUnsavedChanges;
}

function adopt(text: string): CharacterConfig {
  const { config, sections } = readCharacterJson(text);
  adoptSections(config.characterId, sections);
  studio().loadNewConfig(config, { clearHistory: true, markSaved: true });
  navigate('studio');
  return studio().config;
}

function show(opened: OpenedFile | null) {
  if (!opened) return;
  let config: CharacterConfig;
  try { config = adopt(opened.text); } catch (error) { throw new Error(`${opened.name} is not a Morphora character. ${error instanceof Error ? error.message : ''}`.trim()); }
  file = { id: opened.file, characterId: config.characterId, text: textOf(config) };
}

/** False when the user cancels. */
export async function save(as = false): Promise<boolean> {
  const { config } = studio(), text = textOf(config);
  const name = `${config.name.replace(/[/:\\\0]/g, '-').trim() || 'Character'}.json`;
  const saved = await app.save(as ? null : (fileOf(config)?.id ?? null), name, text);
  if (!saved) return false;
  file = { id: saved.file, characterId: config.characterId, text };
  // The library keeps a copy, so the character also shows under recent projects.
  await studio().saveCurrentCharacter().catch(fail);
  await report();
  return true;
}

/** Asks before a character with unsaved changes makes way. False when it should stay. */
async function mayLeave(): Promise<boolean> {
  if (!unsaved()) return true;
  const answer = await app.askUnsaved(studio().config.name);
  if (answer === 0) return save();
  return answer === 1;
}


/** Text fields undo their own typing. An open dialog hides the character, so nothing there may change it. */
function step(which: 'undo' | 'redo') {
  const at = document.activeElement;
  if (at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement) document.execCommand(which);
  else if (studio().hasEnteredStudio && !document.querySelector('dialog[open],[role="dialog"]')) studio()[which]();
}

const inStudio = (run: () => unknown) => () => (studio().hasEnteredStudio ? run() : undefined);
const commands: Record<string, () => unknown> = {
  new: async () => {
    if (!(await mayLeave())) return;
    file = null;
    useCreatorStore.setState({ hasUnsavedChanges: false });
    navigate('studio');
    studio().returnToStartScreen();
  },
  open: async () => { if (await mayLeave()) show(await app.open()); },
  // Taken first, so that a cancelled one does not come back later.
  opened: async () => { const next = await app.opened(); if (next && (await mayLeave())) show(next); },
  save: inStudio(() => save()),
  'save-as': inStudio(() => save(true)),
  'save-and-quit': async () => { if (await save()) await app.quit(); },
  export: inStudio(downloadGlb),
  undo: () => step('undo'),
  redo: () => step('redo'),
  'view-front': inStudio(() => studio().triggerCameraPreset('front')),
  'view-side': inStudio(() => studio().triggerCameraPreset('left')),
  'view-back': inStudio(() => studio().triggerCameraPreset('back')),
  'view-fit': inStudio(() => studio().triggerCameraPreset('fit')),
};

/** For the studio's own buttons that put another character in place of this one. */
export const leave = (next: () => void) => alone(async () => { if (await mayLeave()) next(); });

/** One command at a time: a second Save must not start while the first still asks where. A file from Finder waits. */
let busy = false, waiting = false;
export async function run(command: string) {
  if (busy && command === 'opened') waiting = true;
  if (commands[command]) await alone(commands[command]);
}

async function alone(job: () => unknown) {
  if (busy) return;
  busy = true;
  try { await job(); } catch (error) { fail(error); } finally { busy = false; }
  if (waiting) { waiting = false; await run('opened'); }
}

const fail = (error: unknown) => studio().setErrorMessage(error instanceof Error ? error.message : String(error));

/** Tells the app what the window title says and gives it a copy of unsaved work, in case it stops suddenly. */
async function report() {
  const { config, hasEnteredStudio } = studio(), name = hasEnteredStudio ? config.name : '';
  const text = unsaved() ? textOf(config) : null;
  const now = name + '\n' + (text ?? '');
  if (now === kept) return;
  kept = now;
  await app.keep(name, text);
}

export async function start() {
  addEventListener('morphora:menu', (event) => void run((event as CustomEvent<string>).detail));
  const { opened, recovered } = await app.start();
  if (recovered) { adopt(recovered); useCreatorStore.setState({ hasUnsavedChanges: true }); } else show(opened);
  let timer: ReturnType<typeof setTimeout> | undefined;
  // A slider changes the character many times a second. Waits for a short rest, but never longer than this.
  const soon = () => { timer ??= setTimeout(() => { timer = undefined; void report().catch(fail); }, 400); };
  useCreatorStore.subscribe((s, before) => {
    if (s.config !== before.config || s.hasUnsavedChanges !== before.hasUnsavedChanges || s.hasEnteredStudio !== before.hasEnteredStudio) soon();
  });
  useDocument.subscribe(soon);
  await report();
}

export const startDesktop = () => start().catch(fail);
