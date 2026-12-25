import { describe, expect, it } from 'vitest';
import { allowed, problems } from '../../scripts/check-crates.mjs';

describe('crate licences', () => {
  it.each(['MIT', 'MIT OR Apache-2.0', 'MIT/Apache-2.0', 'GPL-3.0-only OR MIT', '(MIT OR GPL-2.0) AND Zlib', 'Apache-2.0 WITH LLVM-exception'])('allows %s', (l) => expect(allowed(l)).toBe(true));
  it.each([null, '', 'GPL-3.0-only', 'AGPL-3.0', 'MIT AND GPL-3.0-only', 'MPL-2.0', '(MIT AND LGPL-3.0) OR GPL-2.0', 'CC-BY-NC-4.0'])('refuses %s', (l) => expect(allowed(l)).toBe(false));
  it('wants a known source and a notice', () => {
    const own = { name: 'mo-sim', version: '1', license: 'MIT', source: null }, crates = 'registry+https://github.com/rust-lang/crates.io-index';
    expect(problems([own], '')).toEqual([]);
    expect(problems([{ ...own, name: 'glam', source: crates }], 'glam')).toEqual([]);
    expect(problems([{ ...own, name: 'glam', source: crates }], '')).toHaveLength(1);
    expect(problems([{ ...own, name: 'glam', source: 'git+https://example.com/glam' }], 'glam')).toHaveLength(1);
  });
});
