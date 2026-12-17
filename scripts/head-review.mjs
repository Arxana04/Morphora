// Run from the workspace root. Outputs are local, unsigned review evidence.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
const { values } = parseArgs({
  options: { out: { type: 'string' }, character: { type: 'string' }, force: { type: 'boolean' } },
});
if (!values.out) throw Error('Provide --out with a dedicated review directory');
const dir = path.resolve(values.out);
const names = [
  'Alex',
  'Anya',
  'Naruto',
  'Sasuke',
  'Kakashi',
  'Sakura',
  'Itachi',
  'Hinata',
  'Tsunade',
  'Annie',
];
const selected = values.character
  ? names.filter((n) => n.toLowerCase() === values.character.toLowerCase())
  : names;
if (!selected.length) throw Error('Unknown character');
fs.mkdirSync(dir, { recursive: true });
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const files = [
  'packages/character-assembler/src',
  'packages/character-runtime/src',
  'packages/asset-loader/src',
  'packages/character-exporter/src',
  'packages/rigging/src',
  'packages/shared-types/src',
  'apps/creator/src/animeModels',
  'apps/creator/src/runtime/runtimeBridge.ts',
  'tests/unit/head.test.ts',
  'tests/unit/headEvidence.ts',
  'assets/registry.json',
  'assets/bodies/female/female_base_v2.glb',
  'review/alex-v2/creator-dev/male_base_v2.glb',
  'assets/bodies/male/alex_body.glb',
  'assets/bodies/female/anya_body.glb',
  'pnpm-lock.yaml',
  'scripts/head-review.mjs',
];
const hash = createHash('sha256').update('head_v1');
function scan(file) {
  if (fs.statSync(file).isDirectory()) {
    for (const child of fs.readdirSync(file).sort()) scan(path.join(file, child));
  } else hash.update(file).update(fs.readFileSync(file));
}
files.forEach(scan);
const key = hash.digest('hex');
const manifest = path.join(dir, 'head-review.json');
const old = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : {};
const artifacts = (name) => [
  name + '.json',
  name + '.png',
  name + '.glb',
  ...(['Alex', 'Anya'].includes(name) ? [] : ['reference/' + name + '.glb']),
];
const pending = selected.filter(
  (n) =>
    values.force ||
    old.key !== key ||
    !artifacts(n).every((file) => {
      const target = path.join(dir, file);
      return fs.existsSync(target) && old.hashes?.[file] === digest(fs.readFileSync(target));
    }),
);
if (pending.length) {
  const result = spawnSync(
    'pnpm',
    [
      'exec',
      'vitest',
      'run',
      'tests/unit/head.test.ts',
      '--reporter',
      'verbose',
      '-t',
      'head_v1 (' + pending.join('|') + ')$',
    ],
    { stdio: 'inherit', env: { ...process.env, HEAD_DIR: dir } },
  );
  if (result.status !== 0) throw Error('Head tests failed');
} else console.log('All requested files match the cached review.');
const hashes = old.key === key ? old.hashes : {};
const exceptions = {};
for (const name of selected) {
  for (const file of artifacts(name)) hashes[file] = digest(fs.readFileSync(path.join(dir, file)));
  const data = JSON.parse(fs.readFileSync(path.join(dir, name + '.json'), 'utf8'));
  exceptions[name] = {
    lowConfidence: Object.keys(data.guide).filter((id) => data.guide[id].confidence === 'low'),
    limited: data.states.filter((s) => s.applied < 1),
  };
}
fs.writeFileSync(manifest, JSON.stringify({ version: 'head_v1', key, hashes, exceptions }, null, 2));
