// A 2D Live request exposes exactly one brief. There is no bridge session,
// editor access, arbitrary path parameter or ability to start another job.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { readLiveFile } from './read-live-file.mjs';
import os from 'node:os';
import path from 'node:path';

const key = /^[0-9a-f]{48}$/;
const root = () => path.join(os.homedir(), '.morphora', 'live');
export const briefTool = {
  name: 'morphora_live_brief',
  description: 'Read the active 2D Live drawing brief and its optional reference path using the job ID from Morphora. Creates a receipt once per job.',
  inputSchema: { type: 'object', properties: { job: { type: 'string', description: '48-character job ID from Morphora' } },
    required: ['job'], additionalProperties: false },
  annotations: { readOnlyHint: false, idempotentHint: true, destructiveHint: false, openWorldHint: false },
};

function checkRoot(create = false) {
  for (const dir of [path.dirname(root()), root()]) {
    if (create) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!fs.lstatSync(dir).isDirectory()) throw Error('Invalid Live job directory.');
  }
}

export function createLiveJob() {
  const job = randomBytes(24).toString('hex'), folder = path.join(root(), job);
  checkRoot(true);
  fs.mkdirSync(folder, { mode: 0o700 });
  return {
    job, folder,
    publish(brief) {
      fs.writeFileSync(path.join(folder, 'brief.json'), JSON.stringify(brief), { flag: 'wx', mode: 0o600 });
    },
    read: () => fs.existsSync(path.join(folder, 'received')),
    dispose: () => fs.rmSync(folder, { recursive: true, force: true }),
  };
}

export async function readLiveBrief({ job }) {
  const invalid = new Error('This 2D Live drawing request is invalid or has expired.');
  if (typeof job !== 'string' || !key.test(job)) throw invalid;
  const dir = path.join(root(), job), file = path.join(dir, 'brief.json');
  try {
    checkRoot();
    const folder = fs.lstatSync(dir);
    if (!folder.isDirectory()) throw invalid;
    const text = readLiveFile(file, 36_000, info => {
      if (Date.now() - info.mtimeMs > 300_000 ||
          (process.getuid && [folder, info].some(s => s.uid !== process.getuid() || (s.mode & 0o077)))) throw invalid;
    }).toString('utf8');
    try { fs.writeFileSync(path.join(dir, 'received'), '', { mode: 0o600, flag: 'wx' }); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    return [{ type: 'text', text }];
  } catch { throw invalid; }
}
