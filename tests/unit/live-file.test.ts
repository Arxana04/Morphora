import { mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { readLiveFile } from '../../packages/morphora-mcp/lib/read-live-file.mjs';

it('reads only the verified file even when the path changes after validation', () => {
  const dir = mkdtempSync(join(tmpdir(), 'live-read-'));
  try {
    const file = join(dir, 'art');
    writeFileSync(file, 'original');
    expect(() => readLiveFile(file, 7)).toThrow(/oversized/);
    expect(() => readLiveFile(dir, 8)).toThrow();
    const bytes = readLiveFile(file, 8, () => {
      renameSync(file, file + '.old');
      writeFileSync(file, 'replaced');
    });
    expect(bytes.toString()).toBe('original');
    if (process.platform !== 'win32') {
      symlinkSync(file, file + '.link');
      expect(() => readLiveFile(file + '.link', 8)).toThrow();
    }
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});
