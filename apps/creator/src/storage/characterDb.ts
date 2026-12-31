import {
  CharacterConfig,
  createCharacterId,
  migrateCharacterConfig,
  SavedCharacterRecord,
  sanitizeDisplayText,
  SECURITY_LIMITS,
} from '@character-studio/shared-types';

import { sectionsOf, toDocument, withinRules, CharacterDocumentV2Schema, type CharacterDocument, type DocumentSections } from '@character-studio/character-document';
import { sectionsFor } from '../document/documentStore';
import type { SculptAppliedSnapshot } from '../mesh-sculpt/SculptSession';

/**
 * `config` is the version 1 save and `document` is version 2 of the same character, written together. Keeping both
 * means an older copy of the studio still opens every save after a rollback.
 */
export type StudioRecord = SavedCharacterRecord & { document?: CharacterDocument; thumbnail?: string };
type LocalRecord = StudioRecord & { appliedSculpt?: SculptAppliedSnapshot };
const MAX_THUMBNAIL_BYTES = 65_536;

function validThumbnail(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (!value.startsWith('data:image/') || value.length > MAX_THUMBNAIL_BYTES) return undefined;
  return value;
}
const DB_NAME = 'character_studio_db';
const DB_VERSION = 2;
const STORE_NAME = 'characters';
const DRAFT_STORE_NAME = 'drafts';
const FALLBACK_KEY = 'character_studio_saved_characters_v1';
const TAB_ID_KEY = 'morphora.draft.tabId';
let memoryTabId: string | null = null;

export interface DraftRecord {
  tabId: string;
  updatedAt: string;
  config: CharacterConfig;
  document?: CharacterDocument;
}

export function getTabDraftId(): string {
  if (memoryTabId) return memoryTabId;
  const generated =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `tab_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  // A duplicated tab inherits sessionStorage. Never use inherited data as
  // proof of ownership. Each page gets its own key, including on reload.
  memoryTabId = generated;
  try { sessionStorage.setItem(TAB_ID_KEY, generated); } catch { /* private browsing */ }
  return generated;
}

const lease = (id: string) => 'morphora.draft.' + id;
export function ownDraft(): () => void {
  const id = getTabDraftId();
  if (navigator.locks) {
    let release!: () => void;
    const lifetime = new Promise<void>((resolve) => { release = resolve; });
    void navigator.locks.request(lease(id), () => lifetime).catch(() => {});
    return release;
  }
  // Insecure origins may lack Web Locks. Answer direct liveness probes
  // instead of trusting a timestamp from a throttled background tab.
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const channel = new BroadcastChannel(lease(id));
  channel.onmessage = e => { if (e.data === 'ping') channel.postMessage('active'); };
  return () => channel.close();
}

async function available(id: string): Promise<boolean> {
  if (id === getTabDraftId()) return false;
  if (navigator.locks) {
    return navigator.locks.request(lease(id), { ifAvailable: true }, lock => !!lock).catch(() => false);
  }
  if (typeof BroadcastChannel === 'undefined') return false;
  const channel = new BroadcastChannel(lease(id));
  try {
    return await new Promise<boolean>(resolve => {
      const timer = setTimeout(() => resolve(true), 350);
      channel.onmessage = event => {
        if (event.data === 'active') { clearTimeout(timer); resolve(false); }
      };
      channel.postMessage('ping');
    });
  } finally { channel.close(); }
}

class IndexedDbUnavailableError extends Error {}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new IndexedDbUnavailableError('IndexedDB is unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(DRAFT_STORE_NAME)) {
        db.createObjectStore(DRAFT_STORE_NAME, { keyPath: 'tabId' });
      }
    };
    let blocked = false;
    req.onblocked = () => {
      blocked = true;
      reject(new IndexedDbUnavailableError('Close older studio tabs to upgrade the library.'));
    };
    req.onsuccess = () => {
      const db = req.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(new IndexedDbUnavailableError(req.error?.message ?? 'Failed to open IndexedDB'));
  });
}

/** Drops malformed rows (e.g. hand-edited storage) instead of crashing the library view. */
export function sanitizeSavedRecords(rows: unknown): SavedCharacterRecord[] {
  if (!Array.isArray(rows)) return [];
  const valid: SavedCharacterRecord[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const candidate = row as Partial<SavedCharacterRecord>;
    if (typeof candidate.id !== 'string' || typeof candidate.updatedAt !== 'string') continue;
    try {
      const config = migrateCharacterConfig(candidate.config);
      // An applied Mesh Sculpt travels with its project; it is re-validated against
      // the exact body asset, version and reference when it is applied.
      const sculpt = (row as LocalRecord).appliedSculpt;
      const keep = sculpt && typeof sculpt === 'object' && sculpt.sourceAssetId === config.body.assetId;
      // A damaged or refused document costs its extra sections, never the character.
      const document = CharacterDocumentV2Schema.safeParse((row as LocalRecord).document);
      const thumbnail = validThumbnail((row as LocalRecord).thumbnail);
      const record: LocalRecord = {
        id: candidate.id,
        updatedAt: candidate.updatedAt,
        config,
        ...(document.success ? { document: document.data } : {}),
        ...(keep ? { appliedSculpt: sculpt } : {}),
        ...(thumbnail ? { thumbnail } : {}),
      };
      valid.push(record);
    } catch {
      // Skip records that no longer satisfy the schema.
    }
  }
  return valid.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Runs one transaction and always closes the connection afterwards. */
async function withObjectStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, resolve: (value: T) => void, reject: (reason: unknown) => void) => void,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
      run(tx.objectStore(storeName), resolve, reject);
    });
  } finally {
    db.close();
  }
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, resolve: (value: T) => void, reject: (reason: unknown) => void) => void,
): Promise<T> {
  return withObjectStore(STORE_NAME, mode, run);
}

function readFallback(): SavedCharacterRecord[] {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (!raw) return [];
    return sanitizeSavedRecords(JSON.parse(raw));
  } catch {
    return [];
  }
}

function writeFallback(records: SavedCharacterRecord[]): void {
  localStorage.setItem(FALLBACK_KEY, JSON.stringify(records));
}

function mergeByNewest(primary: SavedCharacterRecord[], fallback: SavedCharacterRecord[]): SavedCharacterRecord[] {
  if (fallback.length === 0) return primary;
  const byId = new Map<string, SavedCharacterRecord>();
  for (const record of fallback) {
    byId.set(record.id, record);
  }
  for (const record of primary) {
    const existing = byId.get(record.id);
    if (!existing || record.updatedAt.localeCompare(existing.updatedAt) >= 0) {
      byId.set(record.id, record);
    }
  }
  return Array.from(byId.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function listSavedCharacters(): Promise<SavedCharacterRecord[]> {
  try {
    const dbRecords = await withStore<SavedCharacterRecord[]>('readonly', (store, resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(sanitizeSavedRecords(req.result));
      req.onerror = () => reject(req.error);
    });
    return mergeByNewest(dbRecords, readFallback());
  } catch (err) {
    if (err instanceof IndexedDbUnavailableError) {
      const fallback = readFallback();
      // A database that exists but will not open may still hold characters, so it must not look like an empty library.
      if (fallback.length > 0 || typeof indexedDB === 'undefined') return fallback;
    }
    throw err;
  }
}

export async function saveCharacterRecord(
  config: CharacterConfig,
  appliedSculpt?: SculptAppliedSnapshot,
  sections: DocumentSections = sectionsFor(config),
  thumbnail?: string,
): Promise<StudioRecord> {
  const validated = migrateCharacterConfig(config);
  const validThumb = validThumbnail(thumbnail);
  const record: LocalRecord = {
    ...(appliedSculpt ? {appliedSculpt: structuredClone(appliedSculpt)} : {}),
    ...(validThumb ? { thumbnail: validThumb } : {}),
    id: validated.characterId,
    updatedAt: new Date().toISOString(),
    config: validated,
    document: toDocument(validated, withinRules(validated, sections)),
  };

  try {
    await withStore<void>('readwrite', (store, resolve, reject) => {
      const req = store.put(record);
      req.onerror = () => reject(req.error ?? new Error('Failed to write character record'));
      store.transaction.oncomplete = () => resolve();
      store.transaction.onerror = () => reject(store.transaction.error ?? new Error('IndexedDB transaction failed'));
    });
    return record;
  } catch (err) {
    if (!(err instanceof IndexedDbUnavailableError)) {
      throw err;
    }
    if (appliedSculpt) throw Error('Sculpt project requires IndexedDB. The previous save is unchanged.');
    const existing = readFallback().filter((r) => r.id !== record.id);
    existing.unshift(record);
    writeFallback(existing);
    return record;
  }
}

export async function loadCharacterRecord(id: string): Promise<SavedCharacterRecord | null> {
  const all = await listSavedCharacters();
  const found = all.find((r) => r.id === id);
  if (!found) return null;
  return found;
}

export const savedSections = (record: StudioRecord | DraftRecord): DocumentSections | undefined => record.document && sectionsOf(record.document);

export async function renameCharacterRecord(
  id: string,
  newName: string,
): Promise<SavedCharacterRecord | null> {
  const existing = await loadCharacterRecord(id);
  if (!existing) return null;
  const cleanName = sanitizeDisplayText(newName);
  if (!cleanName) throw new Error('Character name cannot be empty.');
  return saveCharacterRecord({
    ...existing.config,
    name: cleanName,
  }, (existing as LocalRecord).appliedSculpt, savedSections(existing), (existing as StudioRecord).thumbnail);
}

const COPY_SUFFIX = ' (Copy)';

/** Shortens the original name when needed, so the copy still fits the name limit. */
function copyName(name: string): string {
  const room = SECURITY_LIMITS.maxCharacterNameLength - COPY_SUFFIX.length;
  // Never cut an emoji in half.
  const base = name.slice(0, room).replace(/[\uD800-\uDBFF]$/, '').trimEnd();
  return base + COPY_SUFFIX;
}

export async function duplicateCharacterRecord(id: string): Promise<SavedCharacterRecord | null> {
  const existing = await loadCharacterRecord(id);
  if (!existing) return null;
  const copyId = createCharacterId();
  return saveCharacterRecord({
    ...structuredClone(existing.config),
    characterId: copyId,
    name: copyName(existing.config.name),
  }, (existing as LocalRecord).appliedSculpt, savedSections(existing), (existing as StudioRecord).thumbnail);
}

export async function deleteCharacterRecord(id: string): Promise<void> {
  const fallback = readFallback();
  const remaining = fallback.filter((r) => r.id !== id);
  const removedFromFallback = remaining.length !== fallback.length;
  if (removedFromFallback) {
    writeFallback(remaining);
  }
  try {
    await withStore<void>('readwrite', (store, resolve, reject) => {
      const req = store.delete(id);
      req.onerror = () => reject(req.error ?? new Error('Failed to delete character record'));
      store.transaction.oncomplete = () => resolve();
      store.transaction.onerror = () => reject(store.transaction.error ?? new Error('IndexedDB delete transaction failed'));
    });
  } catch (err) {
    // Without the database, the delete only worked if the character was in the fallback.
    if (!(err instanceof IndexedDbUnavailableError) || !removedFromFallback) {
      throw err;
    }
  }
}

export function sanitizeDraftRecords(rows: unknown): DraftRecord[] {
  if (!Array.isArray(rows)) return [];
  const valid: DraftRecord[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const candidate = row as Partial<DraftRecord>;
    if (typeof candidate.tabId !== 'string' || typeof candidate.updatedAt !== 'string') continue;
    try {
      const config = migrateCharacterConfig(candidate.config);
      const document = CharacterDocumentV2Schema.safeParse(candidate.document);
      valid.push({
        tabId: candidate.tabId,
        updatedAt: candidate.updatedAt,
        config,
        ...(document.success ? { document: document.data } : {}),
      });
    } catch {
      // Drop malformed drafts instead of breaking the home screen.
    }
  }
  return valid.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function listDraftRecords(): Promise<DraftRecord[]> {
  try {
    return await withObjectStore<DraftRecord[]>(DRAFT_STORE_NAME, 'readonly', (store, resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(sanitizeDraftRecords(req.result));
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function loadLatestDraftForHome(): Promise<DraftRecord | null> {
  for (const draft of await listDraftRecords()) {
    if (await available(draft.tabId)) return draft;
  }
  return null;
}

// Recheck the exact record in a single write transaction. Concurrent home
// screens cannot both consume it, and a restore never leaves a gap in recovery.
export async function consumeDraft(draft: DraftRecord, restore: boolean): Promise<boolean> {
  if (!await available(draft.tabId)) return false;
  try {
    return await withObjectStore<boolean>(DRAFT_STORE_NAME, 'readwrite', (store, resolve) => {
      let consumed = false;
      const read = store.get(draft.tabId);
      read.onsuccess = () => {
        if (read.result?.updatedAt !== draft.updatedAt) return;
        if (restore) store.add({ ...read.result, tabId: getTabDraftId() });
        store.delete(draft.tabId);
        consumed = true;
      };
      store.transaction.oncomplete = () => resolve(consumed);
    });
  } catch { return false; }
}

export async function saveDraftRecord(
  config: CharacterConfig,
  sections: DocumentSections = sectionsFor(config),
  tabId: string = getTabDraftId(),
): Promise<boolean> {
  try {
    const validated = migrateCharacterConfig(config);
    const draft: DraftRecord = {
      tabId,
      updatedAt: new Date().toISOString(),
      config: validated,
      document: toDocument(validated, withinRules(validated, sections)),
    };
    await withObjectStore<void>(DRAFT_STORE_NAME, 'readwrite', (store, resolve, reject) => {
      store.put(draft);
      store.transaction.oncomplete = () => resolve();
      store.transaction.onerror = () => reject(store.transaction.error);
    });
    return true;
  } catch {
    // Full or blocked storage must never stop the studio from working.
    return false;
  }
}

export async function deleteDraftRecord(tabId: string = getTabDraftId()): Promise<void> {
  try {
    await withObjectStore<void>(DRAFT_STORE_NAME, 'readwrite', (store, resolve, reject) => {
      store.delete(tabId);
      store.transaction.oncomplete = () => resolve();
      store.transaction.onerror = () => reject(store.transaction.error);
    });
  } catch {
    // Ignore blocked/unavailable storage when clearing drafts.
  }
}
