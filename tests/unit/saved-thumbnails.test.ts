import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultCharacterConfig } from '@character-studio/shared-types';
import {
  duplicateCharacterRecord,
  renameCharacterRecord,
  sanitizeSavedRecords,
  saveCharacterRecord,
  type StudioRecord,
} from '../../apps/creator/src/storage/characterDb';
import { captureThumbnail } from '../../apps/creator/src/runtime/capture';

describe('saved character thumbnails', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('keeps valid thumbnails, drops invalid ones, and loads old saves without a picture', () => {
    const config = createDefaultCharacterConfig('male', 'male_average');
    const validThumb = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const oversizedThumb = `data:image/webp;base64,${'A'.repeat(70_000)}`;
    const rows = [
      { id: 'with-thumb', updatedAt: '2026-01-03', config, thumbnail: validThumb },
      { id: 'old-save', updatedAt: '2026-01-02', config },
      { id: 'bad-thumb', updatedAt: '2026-01-01', config, thumbnail: 'https://example.com/evil.png' },
      { id: 'huge-thumb', updatedAt: '2026-01-01', config, thumbnail: oversizedThumb },
    ];

    const sanitized = sanitizeSavedRecords(rows) as StudioRecord[];
    expect(sanitized).toHaveLength(4);
    expect(sanitized[0]!.thumbnail).toBe(validThumb);
    expect(sanitized[1]!.thumbnail).toBeUndefined();
    expect(sanitized[2]!.thumbnail).toBeUndefined();
    expect(sanitized[3]!.thumbnail).toBeUndefined();
  });

  it('preserves thumbnail across save, rename, and duplicate', async () => {
    const config = createDefaultCharacterConfig('female', 'female_slim');
    const thumb = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

    const saved = await saveCharacterRecord(config, undefined, undefined, thumb);
    expect(saved.thumbnail).toBe(thumb);

    const renamed = (await renameCharacterRecord(saved.id, 'Renamed Hero')) as StudioRecord | null;
    expect(renamed?.config.name).toBe('Renamed Hero');
    expect(renamed?.thumbnail).toBe(thumb);

    const duplicated = (await duplicateCharacterRecord(saved.id)) as StudioRecord | null;
    expect(duplicated?.id).not.toBe(saved.id);
    expect(duplicated?.config.name).toBe('Renamed Hero (Copy)');
    expect(duplicated?.thumbnail).toBe(thumb);
  });

  it('returns undefined from captureThumbnail when viewport is unavailable', async () => {
    await expect(captureThumbnail()).resolves.toBeUndefined();
  });
});
