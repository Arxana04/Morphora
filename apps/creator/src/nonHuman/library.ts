/**
 * The Non-human library: creatures, mecha, demi-humans and other bases that do
 * not use the humanoid_v1 rig. Add a model by putting its files under
 * `apps/creator/public/non-human/` and adding an entry below (see README.md).
 */
export type NonHumanKind = 'creature' | 'mecha' | 'demi-human' | 'robot' | 'other';

export interface NonHumanModel {
  /** Unique, URL-safe id, e.g. "moth-sentinel". */
  id: string;
  name: string;
  kind: NonHumanKind;
  /** Self-contained .glb, relative to public/, e.g. "non-human/moth-sentinel.glb". */
  model: string;
  /** Optional preview image relative to public/ (about 3:4, JPEG or WebP). */
  thumbnail?: string;
  description?: string;
  /** Who made it, and the licence you may use it under. Both are shown in the library. */
  credit: string;
  license: string;
}

export const NON_HUMAN_KINDS: ReadonlyArray<{ id: NonHumanKind; label: string }> = [
  { id: 'creature', label: 'Creature' },
  { id: 'mecha', label: 'Mecha' },
  { id: 'demi-human', label: 'Demi-human' },
  { id: 'robot', label: 'Robot' },
  { id: 'other', label: 'Other' },
];

export const NON_HUMAN_MODELS: NonHumanModel[] = [{
  id: 'orbit', name: 'Orbit', kind: 'robot', model: 'non-human/orbit.glb',
  thumbnail: 'site/studio/orbit.webp', credit: 'Morphora', license: 'MIT',
  description: 'A little exploration robot with a segmented tail and a waving paw. Drag to rotate or zoom in to see the details.',
}, {
  id: 'annie-female-titan', name: 'Annie Leonhart · Female Titan', kind: 'creature',
  model: 'non-human/annie-female-titan.glb',
  credit: 'Anime World · Attack on Titan fan model', license: 'MIT (model code only)',
  description: 'Annie’s Titan form from the Hidden Leaf rescue. Standalone posed mesh.',
}];

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const ASSET = /^[\w./-]+\.(glb|jpe?g|png|webp)$/i;

/** Returns readable problems with the registry; empty when every entry is usable. */
export function validateNonHumanModels(models: readonly NonHumanModel[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const m of models) {
    const at = `"${m.id || m.name || '?'}"`;
    if (!ID.test(m.id)) problems.push(`${at}: id must be lowercase letters, digits and dashes.`);
    if (seen.has(m.id)) problems.push(`${at}: duplicate id.`);
    seen.add(m.id);
    if (!m.name.trim()) problems.push(`${at}: name is empty.`);
    if (!NON_HUMAN_KINDS.some((k) => k.id === m.kind)) problems.push(`${at}: unknown kind "${m.kind}".`);
    if (!ASSET.test(m.model) || !m.model.toLowerCase().endsWith('.glb') || m.model.includes('..') || m.model.startsWith('/')) {
      problems.push(`${at}: model must be a relative path to a .glb file.`);
    }
    if (m.thumbnail !== undefined && (!ASSET.test(m.thumbnail) || m.thumbnail.includes('..') || m.thumbnail.startsWith('/'))) {
      problems.push(`${at}: thumbnail must be a relative path to an image.`);
    }
    if (!m.credit.trim() || !m.license.trim()) problems.push(`${at}: credit and license are required.`);
  }
  return problems;
}
