// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { drawWithAntigravity } from '../../packages/morphora-mcp/lib/antigravity.mjs';
import { sheetHandlers } from '../../packages/morphora-mcp/lib/sheet-tools.mjs';

const ID = '42c5f922-ed31-4549-ade7-8a563eb39432', PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
let made = 0, base: string, folder: string, brain: string;
beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'morphora-agy-')); folder = path.join(base, 'job'); brain = path.join(base, 'brain');
  fs.mkdirSync(folder); fs.mkdirSync(path.join(brain, ID), { recursive: true });
});
/** Stands in for the real command. */
function agy(script: string) {
  const file = path.join(base, `agy-${++made}`);
  fs.writeFileSync(file, `#!${process.execPath}\nconst fs = require('fs'), brain = ${JSON.stringify(path.join(brain, ID))}, png = Buffer.from('${PNG.toString('base64')}', 'base64');\n${script}`, { mode: 0o755 });
  return file;
}
const done = `console.log(JSON.stringify({ conversation_id: '${ID}', status: 'SUCCESS', response: 'ok' }));`;

describe('drawing with the Antigravity command', () => {
  it('returns the picture of its own run, and never skips permissions', async () => {
    const command = agy(`fs.writeFileSync(${JSON.stringify(path.join(base, 'args.json'))}, JSON.stringify(process.argv.slice(2))); fs.writeFileSync(brain + '/sheet_1.png', png); ${done}`);
    const { file } = await drawWithAntigravity({ prompt: 'A picture', folder, command, brain });
    expect(file).toBe(path.join(brain, ID, 'sheet_1.png'));
    const args = JSON.parse(fs.readFileSync(path.join(base, 'args.json'), 'utf8')) as string[];
    expect(args).toContain('--sandbox');
    expect(args.join(' ')).not.toContain('dangerously');
  });
  it('does not believe SUCCESS without a new, real picture', async () => {
    const old = path.join(brain, ID, 'old.png'); fs.writeFileSync(old, PNG); fs.utimesSync(old, 1, 1);
    await expect(drawWithAntigravity({ prompt: 'x', folder, command: agy(done), brain })).rejects.toThrow('without making a picture');
    await expect(drawWithAntigravity({ prompt: 'x', folder, command: agy(`fs.writeFileSync(brain + '/fake.png', 'text'); ${done}`), brain })).rejects.toThrow('without making a picture');
    await expect(drawWithAntigravity({ prompt: 'x', folder, command: agy(`fs.writeFileSync(brain + '/a.png', png); console.log(JSON.stringify({ conversation_id: '../${ID}' }))`), brain })).rejects.toThrow('without making a picture');
  });
  it('picks up its own conversation once when the turn ends early', async () => {
    const log = path.join(base, 'calls'), command = agy(`fs.appendFileSync(${JSON.stringify(log)}, 'x'); const at = process.argv.indexOf('--conversation'); if (at > 0 && process.argv[at + 1] === '${ID}') fs.writeFileSync(brain + '/late.png', png); ${done}`);
    expect((await drawWithAntigravity({ prompt: 'x', folder, command, brain })).file).toContain('late.png');
    expect(fs.readFileSync(log, 'utf8')).toBe('xx');
  });
  it('explains limits and sign-in, and runs one job at a time', async () => {
    await expect(drawWithAntigravity({ prompt: 'x', folder, command: agy(`console.error('Quota exceeded. Your quota will reset after 4h35m37s.'); process.exit(1)`), brain })).rejects.toThrow('return in 4h35m37s');
    await expect(drawWithAntigravity({ prompt: 'x', folder, command: agy(`console.error('You are not signed in'); process.exit(1)`), brain })).rejects.toThrow('signed out');
    const slow = drawWithAntigravity({ prompt: 'x', folder, command: agy(`setTimeout(() => { fs.writeFileSync(brain + '/b.png', png); ${done} }, 200)`), brain });
    await expect(drawWithAntigravity({ prompt: 'x', folder, command: agy(done), brain })).rejects.toThrow('One runs at a time');
    await slow;
  });
  it('ends the command when the user stops it, and can draw again', async () => {
    const pid = path.join(base, 'pid'), halt = new AbortController();
    const run = drawWithAntigravity({ prompt: 'x', folder, command: agy(`fs.writeFileSync(${JSON.stringify(pid)}, String(process.pid)); setInterval(() => {}, 1000)`), brain, signal: halt.signal });
    await vi.waitFor(() => expect(fs.readFileSync(pid, 'utf8')).not.toBe(''), 4000);
    halt.abort();
    await expect(run).rejects.toThrow('The user stopped');
    expect(() => process.kill(Number(fs.readFileSync(pid, 'utf8')), 0)).toThrow();
    await expect(drawWithAntigravity({ prompt: 'x', folder, command: agy(`fs.writeFileSync(brain + '/again.png', png); ${done}`), brain })).resolves.toBeDefined();
  });
  it('asks the studio while drawing, and hands nothing in after a stop', async () => {
    const command = vi.fn(async (name: string) => (name === 'sheet_task' ? { prompt: 'P', references: [] } : { stop: true }));
    const draw = ({ signal }: { signal: AbortSignal }) => new Promise((_, fail) => signal.addEventListener('abort', () => fail(new Error('The user stopped this picture'))));
    const tools = sheetHandlers({ client: { command }, uploadImage: async () => ({ blobId: 'b' }), text: (v: unknown) => v, tmpDir: folder, draw, every: 10 } as never);
    await expect(tools.morphora_generate_sheet({ sheet: 'master' })).rejects.toThrow('stopped');
    expect(command).toHaveBeenLastCalledWith('sheet_job', { sheet: 'master', done: true });
    expect(command.mock.calls.some(([name]) => name === 'sheet_submit')).toBe(false);
  });
  it('hands the result to the studio and clears the job folder', async () => {
    const made = path.join(base, 'made.png'); fs.writeFileSync(made, PNG);
    const command = vi.fn(async (name: string) => (name === 'sheet_task' ? { prompt: 'P', references: [{ dataUrl: `data:image/png;base64,${PNG.toString('base64')}` }] } : { passed: true }));
    const draw = vi.fn(async ({ references }: { references: string[] }) => { expect(fs.readFileSync(references[0]!)).toEqual(PNG); return { file: made, seconds: 1 }; });
    const tools = sheetHandlers({ client: { command }, uploadImage: async () => ({ blobId: 'b' }), text: (v: unknown) => ({ type: 'text', text: JSON.stringify(v) }), tmpDir: folder, draw } as never);
    const result = await tools.morphora_generate_sheet({ sheet: 'master' });
    expect(command).toHaveBeenCalledWith('sheet_submit', { sheet: 'master', blobId: 'b', source: 'Drawn with Antigravity' });
    expect(result[0]).toMatchObject({ type: 'image', mimeType: 'image/png' });
    expect(fs.readdirSync(folder)).toEqual([]);
  });
});
