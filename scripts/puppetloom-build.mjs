// Deliberately a file handoff to a separately installed CLI. No dependency on its source or services.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { addPerformance } from './puppetloom-cubism.mjs';
import { PNG } from 'pngjs';

const { values: args } = parseArgs({ options: {
  cli: { type: 'string' }, input: { type: 'string' }, output: { type: 'string' },
  cubism: { type: 'boolean' }, help: { type: 'boolean' },
} });
if (args.help || !args.cli || !args.input || !args.output) {
  console.log('pnpm puppetloom:build --cli /path/to/PuppetLoom/apps/cli/dist/index.js --input ./extracted-kit --output ./new-folder [--cubism]');
  process.exit(args.help ? 0 : 1);
}
const cli = resolve(args.cli), root = resolve(args.input), output = resolve(args.output);
const project = join(output, 'Project'), portable = join(output, 'Portable'), supplements = join(output, 'Drawings');
const cubism = join(output, 'Cubism'), reports = join(output, 'Reports');
const status = (line) => console.log('[Morphora] ' + line);
function assertFile(path, maxSize) {
  const file = lstatSync(path);
  if (!file.isFile() || !file.size || file.size > maxSize) throw Error('Invalid or oversized file ' + path);
  return path;
}
const json = (path) => JSON.parse(readFileSync(assertFile(path, 4 * 1024 * 1024), 'utf8'));
const manifest = json(join(root, 'artwork.json'));
const { name, width, height } = manifest;
if (manifest.version !== 1 || typeof name !== 'string' || !name.trim() || name.length > 64 ||
    ![width, height].every((v) => Number.isInteger(v) && v > 0 && v <= 8192) || width * height > 16_777_216) {
  throw Error('Expected an extracted Morphora PuppetLoom kit.');
}
const psd = assertFile(join(root, 'source.psd'), 512 * 1024 * 1024);
const take = join(root, 'take.input.json'), terms = join(root, 'avatar-terms.json');
if (!existsSync(cli)) throw Error('Build PuppetLoom first and select its CLI index.js file.');
if (existsSync(output)) throw Error('Choose an output folder that does not exist. Existing projects are preserved.');
mkdirSync(output);
mkdirSync(reports);
function run(label, ...params) {
  status(label);
  const r = spawnSync(process.execPath, [cli, ...params, '--json'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw r.error;
  if (r.stderr) writeFileSync(join(reports, label + '.log'), r.stderr);
  if (r.stdout) writeFileSync(join(reports, label + '.json'), r.stdout);
  if (r.status !== 0) throw Error(label + ' failed. ' + String(r.stderr || r.stdout || r.signal).slice(-2000));
  return JSON.parse(r.stdout);
}
run('create', 'create', '--input', psd, '--output', project, '--name', name, '--seed', '42');
const drawings = join(root, 'expressions');
if (existsSync(drawings)) {
  if (!lstatSync(drawings).isDirectory()) throw Error('Expected a local expressions directory.');
  if (existsSync(join(drawings, 'mouth-viseme-a.png'))) run('tracking', 'tracking-assets', '--project', project);
  const { requests } = json(join(project, 'requests', 'asset-requests.json'));
  mkdirSync(supplements);
  const expected = [];
  for (const { id, crop } of requests) {
    if (!/^(closed-eye-(left|right)|mouth-open-small|mouth-viseme-[aiueo])$/.test(id)) continue;
    const path = join(drawings, id + '.png');
    if (!existsSync(path)) continue;
    const { x, y, width: w, height: h } = crop;
    if (![x, y, w, h].every(Number.isInteger) || x < 0 || y < 0 || w < 1 || h < 1 || x + w > width || y + h > height) {
      throw Error('Invalid PuppetLoom request for ' + id);
    }
    const data = readFileSync(assertFile(path, 64 * 1024 * 1024));
    if (data.length < 24 || data.readUInt32BE(16) !== width || data.readUInt32BE(20) !== height) throw Error('Canvas mismatch for ' + id);
    const original = PNG.sync.read(data), image = new PNG({ width: w, height: h });
    PNG.bitblt(original, image, x, y, w, h, 0, 0);
    writeFileSync(join(supplements, id + '.png'), PNG.sync.write(image));
    expected.push(id);
  }
  if (expected.length) {
    const result = run('enhance', 'enhance', '--project', project, '--assets', supplements);
    const rejected = (result.rejected ?? []).filter((issue) => expected.includes(issue.requestId));
    if (rejected.length) throw Error('PuppetLoom declined drawings. Inspect Reports/enhance.json. ' + JSON.stringify(rejected));
  }
}
if (existsSync(take)) run('motion', 'take', 'import', '--project', project, '--session', assertFile(take, 16 * 1024 * 1024), '--name', 'Morphora');
run('verify', 'verify', '--project', project);
run('export', 'export', '--project', project, '--output', portable);
if (existsSync(terms)) {
  const credit = readFileSync(assertFile(terms, 1024 * 1024));
  for (const dir of [output, project, portable]) writeFileSync(join(dir, 'avatar-terms.json'), credit, { flag: 'wx' });
}
if (args.cubism) {
  // Keep all authored vowels and dynamic depth switches in the main project. Use continuous bindings
  // for Cubism, whose interpolation verifier rejects winner-takes-all sprite and depth changes.
  const simple = join(output, 'Cubism-Source'), stacked = join(root, 'cubism.psd');
  run('cubism-create', 'create', '--input', existsSync(stacked) ? assertFile(stacked, 512 * 1024 * 1024) : psd, '--output', simple, '--name', name, '--seed', '42');
  if (existsSync(supplements)) run('cubism-drawings', 'enhance', '--project', simple, '--assets', supplements);
  run('cubism-source-check', 'verify', '--project', simple);
  run('cubism', 'cubism', 'export', '--project', simple, '--output', cubism);
  addPerformance(cubism, existsSync(take) ? JSON.parse(readFileSync(take, 'utf8')) : undefined);
  run('cubism-check', 'cubism', 'verify', '--model', join(cubism, 'model.model3.json'));
  if (existsSync(terms)) for (const dir of [simple, cubism]) writeFileSync(join(dir, 'avatar-terms.json'), readFileSync(terms), { flag: 'wx' });
}
status('Ready for visual inspection in ' + output);
