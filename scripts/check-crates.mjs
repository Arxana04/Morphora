// Every Rust library the engine uses must have a licence from this list and come from crates.io.
// Notices for them belong in THIRD_PARTY_NOTICES.md.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ALLOWED = new Set(['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'Zlib', '0BSD', 'Unicode-3.0', 'CC0-1.0', 'Unlicense', 'Apache-2.0 WITH LLVM-exception']);
const REGISTRY = 'registry+https://github.com/rust-lang/crates.io-index';

/** True when some choice the expression offers is made of allowed licences only. */
export function allowed(expression) {
  if (!expression) return false;
  const tokens = expression.replaceAll('/', ' OR ').match(/\(|\)|[^\s()]+/g);
  let i = 0;
  const either = () => { let ok = both(); while (tokens[i] === 'OR') { i++; ok = both() || ok; } return ok; };
  const both = () => { let ok = one(); while (tokens[i] === 'AND') { i++; ok = one() && ok; } return ok; };
  const one = () => {
    if (tokens[i] === '(') { i++; const ok = either(); i++; return ok; }
    let id = tokens[i++];
    if (tokens[i] === 'WITH') { id += ` WITH ${tokens[i + 1]}`; i += 2; }
    return ALLOWED.has(id);
  };
  return either() && i === tokens.length;
}

/** What is wrong with a list of packages from `cargo metadata`. */
export function problems(packages, notices) {
  return packages.flatMap(({ name, version, license, source }) => [
    !allowed(license) && `${name} ${version}: licence ${license ?? 'missing'} is not allowed`,
    source && source !== REGISTRY && `${name} ${version}: comes from ${source}, not crates.io`,
    source && !notices.includes(name) && `${name} ${version}: has no entry in THIRD_PARTY_NOTICES.md`,
  ].filter(Boolean));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { packages } = JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1', '--locked'], { cwd: fileURLToPath(new URL('../crates', import.meta.url)), encoding: 'utf8', maxBuffer: 1 << 28 }));
  const wrong = problems(packages, readFileSync(new URL('../THIRD_PARTY_NOTICES.md', import.meta.url), 'utf8'));
  if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
  console.log(`${packages.length} crates checked, ${packages.filter((p) => p.source).length} from other people`);
}
