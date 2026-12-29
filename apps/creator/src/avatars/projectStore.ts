import type { MotionKey } from '@character-studio/character-exporter';
import type { Values, Performance2D } from '@character-studio/puppet';
import type { AvatarEdits } from './vrm';

export interface Session3D { edits: AvatarEdits; keys: MotionKey[] }
export type Project =
  | ({ kind: 'vrm'; buffer: ArrayBuffer } & Session3D)
  | { kind: 'puppet'; buffer: ArrayBuffer; values: Values; notes: string[]; sourceArt?:Blob; take?: Performance2D; takeNotes?: string[] };
export interface Entry { id: string; name: string; kind: Project['kind']; date: number; size: number }

// Keep the binary and its index separate so listing recent projects never reads large models.
// This database is independent of character_studio_db and never upgrades or replaces existing saves.
async function transaction<T>(mode: IDBTransactionMode, work: (tx: IDBTransaction) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('morphora.avatar.workshop', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('models');
      request.result.createObjectStore('index', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error('The avatar library is open in another tab.'));
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(['models', 'index'], mode);
      tx.onabort = () => reject(tx.error ?? Error('Could not access the local avatar library.'));
      try {
        const request = work(tx);
        tx.oncomplete = () => resolve(request.result);
      } catch (e) { tx.abort(); reject(e); }
    });
  } finally { db.close(); }
}

export async function saveProject(name: string, project: Project) {
  const entry: Entry = { name: name.trim().slice(0, 120) || 'Untitled', id: crypto.randomUUID(), date: Date.now(), size: project.buffer.byteLength, kind: project.kind };
  await transaction('readwrite', (tx) => {
    tx.objectStore('models').add(project, entry.id);
    return tx.objectStore('index').add(entry);
  });
  return entry;
}

export async function listProjects() {
  const rows: Entry[] = await transaction('readonly', (tx) => tx.objectStore('index').getAll());
  return rows.sort((a, b) => b.date - a.date);
}

export async function openProject(entry: Entry): Promise<Project> {
  const saved: Project = await transaction('readonly', (tx) => tx.objectStore('models').get(entry.id));
  if (!saved || saved.kind !== entry.kind || !(saved.buffer instanceof ArrayBuffer) || saved.buffer.byteLength !== entry.size) {
    throw Error('The saved model is missing or damaged.');
  }
  return saved;
}

export function deleteProject(id: string) {
  return transaction('readwrite', (tx) => {
    tx.objectStore('models').delete(id);
    return tx.objectStore('index').delete(id);
  });
}
