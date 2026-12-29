// Builds the Rust engine for the browser, or checks that the stored build belongs to the sources.
//   node scripts/engine.mjs build   needs Rust, see crates/rust-toolchain.toml
//   node scripts/engine.mjs check   needs only Node. Run by CI
// The built file is stored because the website build has no Rust.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), crates = path.join(root, 'crates'), folder = path.join(root, 'packages/mo-engine/wasm');
const wasm = path.join(folder, 'mo-engine.wasm'), record = path.join(folder, 'mo-engine.json');
const sha = (data) => createHash('sha256').update(data).digest('hex');
const LIMIT = 1.5 * 1024 * 1024;

/** Everything that decides the build. Tests do not. */
function sources() {
  const list = (dir) => readdirSync(dir, { withFileTypes: true }).filter((e) => !['target', 'tests'].includes(e.name)).flatMap((e) => (e.isDirectory() ? list(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const files = list(crates).filter((f) => /\.(rs|toml|lock)$/.test(f) && !f.endsWith('rustfmt.toml')).map((f) => path.relative(crates, f).split(path.sep).join('/')).sort();
  const all = createHash('sha256');
  for (const f of files) all.update(f + '\n' + sha(readFileSync(path.join(crates, f), 'utf8').replaceAll('\r\n', '\n')) + '\n');
  return all.digest('hex');
}

if (process.argv[2] === 'build') {
  const target = process.env.CARGO_TARGET_DIR ?? path.join(crates, 'target');
  // Paths of this computer must not end up in the file.
  const flags = ['-C target-feature=+simd128', `--remap-path-prefix=${root}=/`, `--remap-path-prefix=${process.env.CARGO_HOME ?? path.join(homedir(), '.cargo')}=/cargo`];
  execFileSync('cargo', ['build', '--release', '--locked', '--target', 'wasm32-unknown-unknown', '-p', 'mo-wasm'], { cwd: crates, stdio: 'inherit', env: { ...process.env, CARGO_ENCODED_RUSTFLAGS: flags.map((f) => f.replace('-C ', '-C')).join('\x1f') } });
  copyFileSync(path.join(target, 'wasm32-unknown-unknown/release/mo_wasm.wasm'), wasm);
  writeFileSync(record, JSON.stringify({ rust: /channel = "([^"]+)"/.exec(readFileSync(path.join(crates, 'rust-toolchain.toml'), 'utf8'))[1], sources: sources(), wasm: sha(readFileSync(wasm)) }, null, 2) + '\n');
}
// Read once, so the size and the fingerprint belong to the same file.
const kept = JSON.parse(readFileSync(record, 'utf8')), stored = readFileSync(wasm), size = stored.length;
const wrong = [
  kept.sources !== sources() && 'The Rust sources changed after the engine was built. Run: node scripts/engine.mjs build',
  kept.wasm !== sha(stored) && 'packages/mo-engine/wasm/mo-engine.wasm is not the file that was recorded.',
  size > LIMIT && `The engine is ${size} bytes. The limit is ${LIMIT}.`,
].filter(Boolean);
if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
console.log(`engine matches its sources, ${(size / 1024).toFixed(0)} KB`);
