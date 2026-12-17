import { characters, type CastName } from './catalog';
import type { Edit } from './edits';

export type CastProject = {
  id: string;
  title: string;
  character: CastName;
  revision: '6022936';
  edits: Edit[];
  savedAt: string;
};

// Separate versioned records keep previews out of the humanoid_v1 migration path.
const prefix = 'morphora:cast:project:';

export function saveProject(character: CastName, title: string, edits: Edit[]) {
  const project: CastProject = {
    id: crypto.randomUUID(), title: title.trim() || characters[character],
    character, revision: '6022936', edits, savedAt: new Date().toISOString(),
  };
  localStorage.setItem(prefix + project.id, JSON.stringify(project));
}

export function listProjects(): CastProject[] {
  const records: CastProject[] = [];
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      try {
        const item = JSON.parse(localStorage.getItem(key) ?? 'null');
        if (item?.revision === '6022936' && Object.hasOwn(characters, item.character)
          && typeof item.title === 'string' && typeof item.savedAt === 'string'
          && key === prefix + item.id && Array.isArray(item.edits)) records.push(item);
      } catch { /* A damaged record must not hide other projects. */ }
    }
  } catch { /* Browser storage may be disabled. */ }
  return records.sort((a,b) => b.savedAt.localeCompare(a.savedAt));
}
