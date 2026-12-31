import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

  it.each([
    ['64 letters', 'A'.repeat(64), `${'A'.repeat(57)} (Copy)`],
    ['58 letters', 'A'.repeat(58), `${'A'.repeat(57)} (Copy)`],
    ['57 letters, which still fits', 'A'.repeat(57), `${'A'.repeat(57)} (Copy)`],
    ['an emoji on the cut', `${'A'.repeat(56)}😀${'B'.repeat(6)}`, `${'A'.repeat(56)} (Copy)`],
    ['a space on the cut', `${'A'.repeat(56)} ${'B'.repeat(7)}`, `${'A'.repeat(56)} (Copy)`],
  ])('duplicates a character with a long name: %s', async (_case, name, expected) => {
    const saved = await saveCharacterRecord({ ...createDefaultCharacterConfig('male', 'male_lean'), name });
    const copy = await duplicateCharacterRecord(saved.id);
    expect(copy?.config.name).toBe(expected);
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

function installMockIndexedDb(initialRecords: Array<Record<string, unknown>> = [], options: { failWriteError?: Error } = {}) {
  const records = new Map<string, Record<string, unknown>>(
    initialRecords.map((r) => [String(r.id), structuredClone(r)]),
  );

  const mockIndexedDb = {
    open: () => {
      const openReq: Record<string, unknown> = {
        result: {
          objectStoreNames: { contains: () => true },
          createObjectStore: () => {},
          close: () => {},
          transaction: (_storeName: string, mode: IDBTransactionMode) => {
            const tx: Record<string, unknown> = {
              error: null,
              oncomplete: null,
              onerror: null,
              onabort: null,
              objectStore: () => ({
                transaction: tx,
                getAll: () => {
                  const req: Record<string, unknown> = { result: null, error: null, onsuccess: null, onerror: null };
                  queueMicrotask(() => {
                    req.result = Array.from(records.values()).map((r) => structuredClone(r));
                    if (typeof req.onsuccess === 'function') (req.onsuccess as () => void)();
                  });
                  return req;
                },
                put: (record: Record<string, unknown>) => {
                  const req: Record<string, unknown> = { error: null, onerror: null };
                  queueMicrotask(() => {
                    if (mode === 'readwrite' && options.failWriteError) {
                      req.error = options.failWriteError;
                      tx.error = options.failWriteError;
                      if (typeof req.onerror === 'function') (req.onerror as () => void)();
                      if (typeof tx.onerror === 'function') (tx.onerror as () => void)();
                      return;
                    }
                    records.set(String(record.id), structuredClone(record));
                    if (typeof tx.oncomplete === 'function') (tx.oncomplete as () => void)();
                  });
                  return req;
                },
                delete: (id: string) => {
                  const req: Record<string, unknown> = { error: null, onerror: null };
                  queueMicrotask(() => {
                    records.delete(id);
                    if (typeof tx.oncomplete === 'function') (tx.oncomplete as () => void)();
                  });
                  return req;
                },
              }),
            };
            return tx;
          },
        },
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
      };
      queueMicrotask(() => {
        if (typeof openReq.onsuccess === 'function') (openReq.onsuccess as () => void)();
      });
      return openReq;
    },
  };

  vi.stubGlobal('indexedDB', mockIndexedDb);
  return records;
}

describe('creator character storage (IndexedDB quota & recovery)', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('rejects on IndexedDB write failure instead of silently writing to localStorage', async () => {
    const quotaError = new DOMException('Quota exceeded', 'QuotaExceededError');
    const idb = installMockIndexedDb([], { failWriteError: quotaError });
    const config = createDefaultCharacterConfig('female', 'female_slim');

    await expect(saveCharacterRecord(config)).rejects.toThrow('Quota exceeded');
    expect(idb.size).toBe(0);
    expect(localStorage.getItem(FALLBACK_KEY)).toBeNull();
    expect(await listSavedCharacters()).toEqual([]);
  });

  it('reports a database that will not open instead of an empty library', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        const req: { error: Error; onerror: (() => void) | null } = { error: new Error('Database is damaged'), onerror: null };
        queueMicrotask(() => req.onerror?.());
        return req;
      },
    });
    await expect(listSavedCharacters()).rejects.toThrow('Database is damaged');
    await expect(deleteCharacterRecord('mira')).rejects.toThrow('Database is damaged');

    // Characters saved to the fallback stay available.
    const saved = await saveCharacterRecord(createDefaultCharacterConfig('female', 'female_slim'));
    expect((await listSavedCharacters()).map((r) => r.id)).toEqual([saved.id]);
    await expect(deleteCharacterRecord(saved.id)).resolves.toBeUndefined();
  });

  it('recovers stranded localStorage records, keeps the newer copy, and deletes from both stores', async () => {
    const miraOld = {
      id: 'mira',
      updatedAt: '2026-01-01T10:00:00.000Z',
      config: { ...createDefaultCharacterConfig('female', 'female_slim'), characterId: 'mira', name: 'Mira Old' },
    };
    const miraNew = {
      id: 'mira',
      updatedAt: '2026-01-02T10:00:00.000Z',
      config: { ...createDefaultCharacterConfig('female', 'female_slim'), characterId: 'mira', name: 'Mira New' },
    };
    const kaiStranded = {
      id: 'kai',
      updatedAt: '2026-01-03T10:00:00.000Z',
      config: { ...createDefaultCharacterConfig('male', 'male_lean'), characterId: 'kai', name: 'Kai' },
    };

    const idb = installMockIndexedDb([miraOld]);
    localStorage.setItem(FALLBACK_KEY, JSON.stringify([miraNew, kaiStranded]));

    const listed = await listSavedCharacters();
    expect(listed.map((r) => ({ id: r.id, name: r.config.name }))).toEqual([
      { id: 'kai', name: 'Kai' },
      { id: 'mira', name: 'Mira New' },
    ]);

    await deleteCharacterRecord('kai');
    expect(idb.has('kai')).toBe(false);
    expect((await listSavedCharacters()).map((r) => r.id)).toEqual(['mira']);
    expect(JSON.parse(localStorage.getItem(FALLBACK_KEY)!).map((r: { id: string }) => r.id)).toEqual(['mira']);

    await deleteCharacterRecord('mira');
    expect(idb.has('mira')).toBe(false);
    expect(JSON.parse(localStorage.getItem(FALLBACK_KEY)!)).toEqual([]);
  });
});
