// Character sheets for agents. An agent can plan, draw and submit. Only the user approves, and only in the studio.
import fs from 'node:fs';
import path from 'node:path';
import { drawWithAntigravity } from './antigravity.mjs';

const sheet = { type: 'string', maxLength: 40, description: 'Sheet id from morphora_sheet_plan, for example "master" or "turnaround.back".' };
const object = (properties, required = []) => ({ type: 'object', additionalProperties: false, properties, ...(required.length && { required }) });
export const SHEET_COMMANDS = ['sheet_plan', 'sheet_submit', 'sheet_task', 'sheet_job'];
export const SHEET_TOOLS = [
  {
    name: 'morphora_sheet_plan', title: 'Plan the character sheets',
    description: 'List the reference pictures one character needs, with the exact prompt for each one that can be drawn now, and what blocks the rest. Pass a description to start a set when the user has none yet. The first picture, the master, needs the user’s approval in the studio before any other is drawn. The user states the age group there. You cannot. Sheets marked extra are not needed to build: draw them only when the user asks, and skip details the character does not have.',
    inputSchema: object({ description: { type: 'string', maxLength: 1200, description: 'An original character in plain words: build, hair, eyes, clothes, shoes, one-sided details. Refused when a set has pictures already.' }, style: { type: 'string', enum: ['anime', 'semi-realistic', 'realistic'] } }),
  },
  {
    name: 'morphora_sheet_submit', title: 'Submit a character sheet',
    description: 'Hand in a finished picture for one sheet. It is measured and either passes or comes back with the exact reason. Correct only what it names and submit again, at most twice, then ask the user. A pass is not approval: the user approves in the studio.',
    inputSchema: object({ sheet, path: { type: 'string', description: 'Absolute path to a png, jpg or webp, 15 MB or less.' } }, ['sheet', 'path']),
  },
  {
    name: 'morphora_generate_sheet', title: 'Draw a character sheet with Antigravity',
    description: 'For agents without an image tool. Draws one planned sheet with the user’s own signed-in Antigravity command on this computer, sends along the approved references, then measures the result. Takes about a minute and uses the user’s Antigravity limits. The user must have allowed it in the studio. It draws sheets only and takes no prompt of yours.',
    inputSchema: object({ sheet }, ['sheet']),
  },
  {
    name: 'morphora_sheet_status', title: 'Character sheet status',
    description: 'Show which sheets are approved, waiting for the user, missing or refused, with every measurement.', inputSchema: object({}), annotations: { readOnlyHint: true },
  },
];

export function sheetHandlers({ client, uploadImage, text, tmpDir, draw = drawWithAntigravity, every = 2000 }) {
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
      const watch = setInterval(() => void report(false), every);
      const folder = fs.realpathSync(fs.mkdtempSync(path.join(tmpDir, 'morphora-sheet-')));
      try {
        const references = task.references.map(({ dataUrl }, i) => {
          const [, type, data] = /^data:image\/(png|jpeg|webp);base64,(.*)$/s.exec(dataUrl) ?? [];
          if (!type) throw new Error('The studio returned an invalid picture.');
          const file = path.join(folder, `reference-${i + 1}.${type === 'jpeg' ? 'jpg' : type}`);
          fs.writeFileSync(file, Buffer.from(data, 'base64'), { mode: 0o600, flag: 'wx' });
          return file;
        });
        const { file, seconds } = await draw({ prompt: task.prompt, references, folder, signal: halt.signal });
        await report(false);
        if (halt.signal.aborted) throw new Error('The user stopped this picture in the studio. Do not start it again unless they ask.');
        const result = await submit({ sheet: id, ...(await uploadImage(file)), source: 'Drawn with Antigravity' });
        const picture = fs.readFileSync(file), type = /png$/i.test(file) ? 'image/png' : /webp$/i.test(file) ? 'image/webp' : 'image/jpeg';
        return [{ type: 'image', data: picture.toString('base64'), mimeType: type }, text({ ...result, seconds })];
      } finally { clearInterval(watch); await report(true); fs.rmSync(folder, { recursive: true, force: true }); }
    },
  };
}
