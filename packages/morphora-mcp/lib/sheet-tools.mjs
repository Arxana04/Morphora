// Character sheets for agents. An agent can plan, draw and submit. Only the user approves, and only in the studio.
import { decodeImage } from './boundaries.mjs';
import { readLiveFile } from './read-live-file.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { drawWithAntigravity } from './antigravity.mjs';

const sheet = { type: 'string', minLength: 1, maxLength: 40, description: 'Sheet id from morphora_sheet_plan, for example "master" or "turnaround.back".' };
const object = (properties, required = []) => ({ type: 'object', additionalProperties: false, properties, ...(required.length && { required }) });
export const SHEET_COMMANDS = ['sheet_plan', 'sheet_submit', 'sheet_task', 'sheet_job'];
export const SHEET_TOOLS = [
  {
    name: 'morphora_sheet_plan',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false, idempotentHint: false },
    title: 'Plan the character sheets',
    description: 'List the reference pictures one character needs, with the exact prompt for each one that can be drawn now, and what blocks the rest. Pass a description to start a set when the user has none yet. The first picture, the master, needs the user’s approval in the studio before any other is drawn. The user states the age group there. You cannot. Sheets marked extra are not needed to build: draw them only when the user asks, and skip details the character does not have. A new description (10–1200 characters) replaces the brief description and resets age. Optional style updates the brief.',
    inputSchema: object({ description: { type: 'string', minLength: 10, maxLength: 1200, description: 'An original character in plain words: build, hair, eyes, clothes, shoes, one-sided details. Refused when a set has pictures already.' }, style: { type: 'string', enum: ['anime', 'semi-realistic', 'realistic'] } }),
  },
  {
    name: 'morphora_sheet_submit',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false, idempotentHint: false },
    title: 'Submit a character sheet',
    description: "Upload a workspace image at path for sheet ID. Stores the attempt and may replace a failed sheet. Returns checks, tries and next steps. Only the user can approve in the studio.",
    inputSchema: object({ sheet, path: { type: 'string', description: 'Absolute path to a png, jpg or webp, 15 MB or less.' } }, ['sheet', 'path']),
  },
  {
    name: 'morphora_generate_sheet',
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true, idempotentHint: false },
    title: 'Draw a character sheet with Antigravity',
    description: "Pass sheet ID to draw and submit a replacement or new sheet using signed-in Antigravity after studio permission. Sends prompt and approved references to the external provider, consumes quota and may resume the same conversation once. Returns image, time and checks.",
    inputSchema: object({ sheet }, ['sheet']),
  },
  {
    name: 'morphora_sheet_status',
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true },
    title: 'Character sheet status',
    description: "With no inputs, return the current brief, approval states, blockers and checks without prompts or edits.", inputSchema: object({}),
  },
];

export function sheetHandlers({ client, uploadImage, text, tmpDir, signal, draw = drawWithAntigravity, every = 2000 }) {
  const submit = async (args) => client.command('sheet_submit', args);
  return {
    async morphora_sheet_plan(args) { return [text(await client.command('sheet_plan', args))]; },
    async morphora_sheet_status() { return [text(await client.command('sheet_plan', { brief: true }))]; },
    async morphora_sheet_submit({ sheet: id, path: file }) { return [text(await submit({ sheet: id, ...(await uploadImage(file)), source: 'Submitted by an assistant' }))]; },
    async morphora_generate_sheet({ sheet: id }) {
      // The studio checks the user's permission and what may be drawn, and hands back the prompt and approved pictures.
      const task = await client.command('sheet_task', { sheet: id });
      // The real path: Antigravity only opens files inside the folder it was started in.
      const halt = new AbortController();
      // The studio shows the running picture. This asks it whether the user pressed Stop.
      const report = (done) => client.command('sheet_job', { sheet: id, ...(done && { done }) }).then((r) => { if (r?.stop) halt.abort(); }, () => undefined);
      const stop = () => halt.abort();
      signal?.addEventListener('abort', stop, { once: true });
      const watch = setInterval(() => void report(false), every);
      let folder;
      try {
        signal?.throwIfAborted();
        folder = fs.realpathSync(fs.mkdtempSync(path.join(tmpDir, 'morphora-sheet-')));
        const references = task.references.map(({ dataUrl }, i) => {
          const { mimeType, bytes } = decodeImage(dataUrl);
          const type = mimeType.slice(6);
          const file = path.join(folder, `reference-${i + 1}.${type === 'jpeg' ? 'jpg' : type}`);
          fs.writeFileSync(file, bytes, { mode: 0o600, flag: 'wx' });
          return file;
        });
        const { file, seconds } = await draw({ prompt: task.prompt, references, folder, signal: halt.signal });
        await report(false);
        if (halt.signal.aborted) throw new Error('The user stopped this picture in the studio. Do not start it again unless they ask.');
        const uploaded = await uploadImage(file, true);
        halt.signal.throwIfAborted();
        const result = await submit({ sheet: id, ...uploaded, source: 'Drawn with Antigravity' });
        const picture = readLiveFile(file, 15 * 1024 * 1024), type = /png$/i.test(file) ? 'image/png' : /webp$/i.test(file) ? 'image/webp' : 'image/jpeg';
        return [{ type: 'image', data: picture.toString('base64'), mimeType: type }, text({ ...result, seconds })];
      } finally {
        signal?.removeEventListener('abort', stop);
        clearInterval(watch);
        try { if (folder) fs.rmSync(folder, { recursive: true, force: true }); }
        finally { await report(true); }
      }
    },
  };
}
