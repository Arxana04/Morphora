import { readMorphora, revision } from '@character-studio/cloth-engine';

export function sculptReference(instance: CharacterInstance) {
  return revision(readMorphora(instance, 'rest', true, true)).shape;
}
import type { CharacterInstance } from '@character-studio/character-assembler';
import type { SculptGeometry } from './SculptGeometry';
import type { SculptPresetRecord } from './types';

const SCULPT_DB_NAME = 'morphora_sculpt_db';
const SCULPT_DB_VERSION = 1;
const SCULPT_STORE_NAME = 'sculpt_presets';

// In-memory store fallback ONLY for non-browser unit tests where indexedDB is undefined.
// Never writes large vertex arrays into localStorage.
const memoryFallbackStore = new Map<string, SculptPresetRecord>();

function openSculptDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(SCULPT_DB_NAME, SCULPT_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SCULPT_STORE_NAME)) {
        db.createObjectStore(SCULPT_STORE_NAME, { keyPath: 'presetId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open Sculpt IndexedDB'));
  });
}

export async function saveSculptPreset(record: SculptPresetRecord): Promise<SculptPresetRecord> {
  const cloned = structuredClone(record);
  try {
    const db = await openSculptDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SCULPT_STORE_NAME, 'readwrite');
      tx.objectStore(SCULPT_STORE_NAME).put(cloned);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return cloned;
  } catch {
    memoryFallbackStore.set(cloned.presetId, cloned);
    return cloned;
  }
}

export async function listSculptPresets(filterAssetId?: string): Promise<SculptPresetRecord[]> {
  let rows: SculptPresetRecord[] = [];
  try {
    const db = await openSculptDb();
    rows = await new Promise<SculptPresetRecord[]>((resolve, reject) => {
      const tx = db.transaction(SCULPT_STORE_NAME, 'readonly');
      const req = tx.objectStore(SCULPT_STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as SculptPresetRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    rows = Array.from(memoryFallbackStore.values());
  }
  rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  if (filterAssetId) {
    return rows.filter((r) => r.sourceAssetId === filterAssetId);
  }
  return rows;
}

export async function getSculptPreset(presetId: string): Promise<SculptPresetRecord | null> {
  try {
    const db = await openSculptDb();
    const row = await new Promise<SculptPresetRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(SCULPT_STORE_NAME, 'readonly');
      const req = tx.objectStore(SCULPT_STORE_NAME).get(presetId);
      req.onsuccess = () => resolve(req.result as SculptPresetRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    return row ?? null;
  } catch {
    return memoryFallbackStore.get(presetId) ?? null;
  }
}

export async function deleteSculptPreset(presetId: string): Promise<void> {
  try {
    const db = await openSculptDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SCULPT_STORE_NAME, 'readwrite');
      tx.objectStore(SCULPT_STORE_NAME).delete(presetId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    memoryFallbackStore.delete(presetId);
  }
}

export interface PresetCompatibilityCheck {
  compatible: boolean;
  reasons: string[];
}

/**
 * Verifies strict compatibility before applying a saved sculpt preset to a character.
 * Rejects mismatched characters (e.g. Alex vs Anya), mismatched vertex counts, or changed topology.
 */
export function verifyPresetCompatibility(
  preset: SculptPresetRecord,
  geometry: SculptGeometry,
  instance: CharacterInstance,
): PresetCompatibilityCheck {
  const reasons: string[] = [];
  if (preset.sourceAssetVersion !== instance.config.body.assetVersion || preset.reference !== sculptReference(instance))
    reasons.push('Body revision, preset, morphs or bind reference changed.');
  if (preset.schemaVersion !== 1) {
    reasons.push(`Unsupported preset schemaVersion (${preset.schemaVersion}).`);
  }
  if (preset.sourceAssetId !== instance.config.body.assetId) {
    reasons.push(
      `Preset targets asset "${preset.sourceAssetId}" (${preset.gender}), but active character is "${instance.config.body.assetId}" (${instance.config.gender}).`,
    );
  }
  if (preset.vertexCount !== geometry.vertexCount || preset.triangleCount !== geometry.triangleCount) {
    reasons.push(
      `Topology mismatch: preset has ${preset.vertexCount} verts / ${preset.triangleCount} tris, active body has ${geometry.vertexCount} verts / ${geometry.triangleCount} tris.`,
    );
  }
  if (preset.topologyFingerprint !== geometry.topologyFingerprint) {
    reasons.push(
      `Topology fingerprint mismatch (${preset.topologyFingerprint} vs ${geometry.topologyFingerprint}).`,
    );
  }
  return {
    compatible: reasons.length === 0,
    reasons,
  };
}

/**
 * Exports a compact JSON/binary-safe file blob for a SculptPresetRecord.
 */
export function exportSculptPresetJson(preset: SculptPresetRecord): string {
  return JSON.stringify(preset, null, 2);
}

export function importSculptPresetJson(jsonText: string): SculptPresetRecord {
  const parsed = JSON.parse(jsonText) as Partial<SculptPresetRecord>;
  if (
    !parsed ||
    parsed.schemaVersion !== 1 ||
    typeof parsed.presetId !== 'string' ||
    typeof parsed.topologyFingerprint !== 'string' ||
    !Array.isArray(parsed.layers)
  ) {
    throw new Error('Invalid SculptPreset JSON structure.');
  }
  return parsed as SculptPresetRecord;
}
