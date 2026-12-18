import { beforeEach, describe, expect, it } from 'vitest';
import { createDefaultCharacterConfig } from '@character-studio/shared-types';
import {
  deleteCharacterRecord,
  duplicateCharacterRecord,
  listSavedCharacters,
  loadCharacterRecord,
  renameCharacterRecord,
  sanitizeSavedRecords,
  saveCharacterRecord,
} from '../../apps/creator/src/storage/characterDb';

const FALLBACK_KEY = 'character_studio_saved_characters_v1';

describe('creator character storage (localStorage fallback)', () => {
  beforeEach(() => localStorage.clear());

  it('saves, lists newest first, renames, duplicates and deletes', async () => {
    const first = await saveCharacterRecord(createDefaultCharacterConfig('male', 'male_lean'));
    await new Promise((r) => setTimeout(r, 5));
    const second = await saveCharacterRecord(createDefaultCharacterConfig('female', 'female_slim'));

    const listed = await listSavedCharacters();
    expect(listed.map((r) => r.id)).toEqual([second.id, first.id]);

    const renamed = await renameCharacterRecord(first.id, '  <b>Kai</b>  ');
    expect(renamed?.config.name).toBe('bKai/b');
    await expect(renameCharacterRecord(first.id, '<>')).rejects.toThrow(/empty/);

    const copy = await duplicateCharacterRecord(second.id);
    expect(copy?.id).not.toBe(second.id);
    expect(copy?.config.name).toMatch(/\(Copy\)$/);
    expect(await listSavedCharacters()).toHaveLength(3);

    await deleteCharacterRecord(second.id);
    expect(await loadCharacterRecord(second.id)).toBeNull();
    expect(await listSavedCharacters()).toHaveLength(2);
  });

  it('skips corrupt rows instead of crashing the library view', async () => {
    const good = await saveCharacterRecord(createDefaultCharacterConfig('male', 'male_lean'));
    const stored = JSON.parse(localStorage.getItem(FALLBACK_KEY)!);
    stored.push(null, 42, { id: 'x' }, { id: 'y', updatedAt: '2026-01-01', config: { schemaVersion: 99 } });
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(stored));

    const listed = await listSavedCharacters();
    expect(listed.map((r) => r.id)).toEqual([good.id]);
  });

  it('treats unparseable storage as an empty library', async () => {
    localStorage.setItem(FALLBACK_KEY, '{oops');
    expect(await listSavedCharacters()).toEqual([]);
    expect(sanitizeSavedRecords('nope')).toEqual([]);
  });

  it('keeps an applied Mesh Sculpt only with the body it was made on', () => {
    const config = createDefaultCharacterConfig('female', 'female_slim');
    const sculpt = { sourceAssetId: config.body.assetId, sourceAssetVersion: config.body.assetVersion };
    const other = { sourceAssetId: 'some_other_body', sourceAssetVersion: '1.0.0' };
    const rows = [
      { id: 'a', updatedAt: '2026-01-02', config, appliedSculpt: sculpt },
      { id: 'b', updatedAt: '2026-01-01', config, appliedSculpt: other },
    ];
    const [kept, dropped] = sanitizeSavedRecords(rows) as Array<{ appliedSculpt?: unknown }>;
    expect(kept!.appliedSculpt).toEqual(sculpt);
    expect(dropped!.appliedSculpt).toBeUndefined();
  });
});
