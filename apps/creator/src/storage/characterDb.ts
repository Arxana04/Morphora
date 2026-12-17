import {
  CharacterConfig,
  migrateCharacterConfig,
  SavedCharacterRecord,
  sanitizeDisplayText,
} from '@character-studio/shared-types';

import type { SculptAppliedSnapshot } from '../mesh-sculpt/SculptSession';

type History = {undoStack: CharacterConfig[]; redoStack: CharacterConfig[]};
type LocalRecord = SavedCharacterRecord & { history?:History;
 appliedSculpt?: SculptAppliedSnapshot };
const DB_NAME = 'character_studio_db';
const DB_VERSION = 1;
const STORE_NAME = 'characters';
const FALLBACK_KEY = 'character_studio_saved_characters_v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function readFallback(): SavedCharacterRecord[] {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedCharacterRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeFallback(records: SavedCharacterRecord[]): void {
  localStorage.setItem(FALLBACK_KEY, JSON.stringify(records));
}

export async function listSavedCharacters(): Promise<SavedCharacterRecord[]> {
  try {
    const db = await openDb();
    return await new Promise<SavedCharacterRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as SavedCharacterRecord[]) ?? [];
        rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return readFallback().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
}

export async function saveCharacterRecord(config: CharacterConfig, appliedSculpt?: SculptAppliedSnapshot, history?:History): Promise<SavedCharacterRecord> {
  const validated = migrateCharacterConfig(config);
  const record: LocalRecord = {
    ...(history ? {history: readHistory({history}, validated)} : {}),
    ...(appliedSculpt ? {appliedSculpt: structuredClone(appliedSculpt)} : {}),
    id: validated.characterId,
    updatedAt: new Date().toISOString(),
    config: validated,
  };

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return record;
  } catch {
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
  return {
    ...found,
    config: migrateCharacterConfig(found.config),
  };
}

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
  }, (existing as LocalRecord).appliedSculpt, (existing as LocalRecord).history);
}

export async function duplicateCharacterRecord(id: string): Promise<SavedCharacterRecord | null> {
  const existing = await loadCharacterRecord(id);
  if (!existing) return null;
  const copyId = `char_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return saveCharacterRecord({
    ...structuredClone(existing.config),
    characterId: copyId,
    name: `${existing.config.name} (Copy)`,
  }, (existing as LocalRecord).appliedSculpt, (existing as LocalRecord).history);
}

export async function deleteCharacterRecord(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const remaining = readFallback().filter((r) => r.id !== id);
    writeFallback(remaining);
  }
}

export function readHistory(record: {history?: History}, current: CharacterConfig):History {
  const read=(values?:CharacterConfig[])=>Array.isArray(values)?values.slice(-50).flatMap(value=>{
    try {
      const config=migrateCharacterConfig(value);
      if(config.body.assetId!==current.body.assetId)return [];
      return [{...config,characterId:current.characterId,name:current.name}];
    }catch{return []}
  }):[];
  return {undoStack:read(record.history?.undoStack),redoStack:read(record.history?.redoStack)};
}
