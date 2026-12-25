// The only place in the studio that reads or changes soft-tissue settings. Panels, agents and the simulation all come
// through here, so none of them can go around the adult-only rule.
import {
  accessFor, AdultConfirmationSchema, tissueRegions, TissueSettingsSchema, type AgeGroup, type Tissue, type TissueAccess, type TissueRegion, type TissueSettings,
} from '@character-studio/character-document';
import { useCreatorStore } from '../store/useCreatorStore';
import { adoptSections, sectionsFor, useDocument } from './documentStore';

const current = () => useCreatorStore.getState().config;

/** Off until the physics package is finished. `?physics=1` or this key turns it on for one browser. */
export const PHYSICS_SETTING = 'morphora_soft_tissue';
export function physicsAvailable(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('physics') === '1' || localStorage.getItem(PHYSICS_SETTING) === '1';
  } catch { return false; }
}

/** Reads the stored age, not the filtered sections: the panel has to say why something is off. */
export const tissueAccessNow = (): TissueAccess => accessFor(current(), sectionsFor(current()));
/** Settings in force. Always off for a character that does not qualify. */
export const tissueNow = (): Tissue => sectionsFor(current()).tissue;

function write(change: (sections: ReturnType<typeof sectionsFor>) => ReturnType<typeof sectionsFor>) {
  const config = current();
  adoptSections(config.characterId, change(sectionsFor(config)));
  useCreatorStore.setState({ hasUnsavedChanges: true });
}

export function setAgeGroup(ageGroup: AgeGroup) {
  write((s) => {
    const { adultConfirmation: _removed, ...identity } = s.identity;
    return { ...s, identity: { ...identity, ageGroup }, tissue: { enabled: false, regions: {} } };
  });
}

/** A person's own answer in the studio. No agent command calls this. */
export function confirmAdult({ source, realPerson }: { source: string; realPerson: boolean }): TissueAccess {
  const { gender } = current();
  const adultConfirmation = AdultConfirmationSchema.parse({ by: 'user', source, at: new Date().toISOString(), gender });
  write((s) => ({ ...s, identity: { ...s.identity, ageGroup: 'adult', adultConfirmation, realPerson } }));
  return tissueAccessNow();
}

export interface TissuePatch { enabled?: boolean; preset?: string; regions?: Partial<Record<TissueRegion, TissueSettings | null>> }

/** Throws with the reason when the character does not qualify. Turning it off always works. */
export function setTissue(patch: TissuePatch): Tissue {
  if (patch.enabled === false && !patch.regions && !patch.preset) {
    write((s) => ({ ...s, tissue: { ...s.tissue, enabled: false } }));
    return tissueNow();
  }
  const access = tissueAccessNow();
  if (!access.allowed) throw new Error(access.reason);
  if (!physicsAvailable()) throw new Error('Soft-tissue motion is not finished, so it is switched off in this studio.');
  const regions: Tissue['regions'] = { ...tissueNow().regions };
  for (const [name, settings] of Object.entries(patch.regions ?? {})) {
    if (!tissueRegions.includes(name as TissueRegion)) throw new Error(`Unknown region "${name}". Use ${tissueRegions.join(', ')}.`);
    if (settings === null) delete regions[name as TissueRegion];
    else regions[name as TissueRegion] = TissueSettingsSchema.parse(settings);
  }
  write((s) => ({ ...s, tissue: { ...s.tissue, ...(patch.preset && { preset: patch.preset }), enabled: patch.enabled ?? s.tissue.enabled, regions } }));
  return tissueNow();
}

// A new picture may show a real person, so the question is open again and motion stops until it is answered.
useCreatorStore.subscribe((state, before) => {
  if (state.pictures === before.pictures || state.pictures.length <= before.pictures.length) return;
  const { characterId } = state.config, sections = useDocument.getState().byCharacter[characterId];
  if (sections && sections.identity.realPerson === false) adoptSections(characterId, { ...sections, identity: { ...sections.identity, realPerson: null } });
});
