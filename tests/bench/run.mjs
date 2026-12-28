// pnpm bench:body [side|none|slanted]. Rebuilds 24 known characters in parallel and prints the error in
// millimetres. `none` leaves the side picture out, `slanted` gives a three-quarter view in its place.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), side = process.argv[2] ?? 'side';
if (!['side', 'none', 'slanted'].includes(side)) throw new Error('Use side, none or slanted.');
const out = path.join(root, 'test-results/bench', side), parts = Math.max(1, Math.min(6, os.availableParallelism() - 2));
fs.rmSync(out, { recursive: true, force: true });
const codes = await Promise.all(Array.from({ length: parts }, (_, i) => new Promise((done) => {
  let said = '';
  const child = spawn(process.execPath, [path.join(root, 'node_modules/vitest/vitest.mjs'), 'run', '-c', 'vitest.bench.config.ts', 'tests/bench/body.bench.test.ts', '--reporter=dot'], {
    cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NODE_NO_WARNINGS: '1', BENCH_OUT: out, BENCH_PARTS: String(parts), BENCH_PART: String(i), BENCH_SIDE: side },
  });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (text) => { said += text; });
  child.on('close', (code) => {
    if (code) console.error(said);
    done(code);
  });
})));
const all = fs.existsSync(out) ? fs.readdirSync(out).sort().map((f) => JSON.parse(fs.readFileSync(path.join(out, f), 'utf8'))) : [];
const columns = { median: 'median', p95: '95%', across: 'sideways 95%', deep: 'depth 95%', torso: 'torso depth' };
const row = (id, get) => ({ character: id, ...Object.fromEntries(Object.entries(columns).map(([k, name]) => [name, `${get('before', k).toFixed(1)} → ${get('after', k).toFixed(1)}`])) });
const mean = (list, when, k) => list.reduce((s, r) => s + r[when][k], 0) / list.length;
console.table(all.map((r) => ({ ...row(r.id, (when, k) => r[when][k]), 'side view': r.used ? 'used' : r.slanted ? 'at an angle' : '-' })));
if (all.length) console.table(['male', 'female', ''].map((body) => row(body || 'all', (when, k) => mean(all.filter((r) => r.id.startsWith(body)), when, k))));
console.log('Millimetres, before → after fitting.');
process.exit(codes.some(Boolean) || all.length !== 24 ? 1 : 0);
