// What a character document holds beyond the live version 1 config: age, tissue settings, measurements, evidence.
// Keyed by character, so undoing past an import or opening another save brings back the right one.
import { emptySections, withinRules, type DocumentSections } from '@character-studio/character-document';
import type { CharacterConfig } from '@character-studio/shared-types';
import { create } from 'zustand';

export const useDocument = create<{ byCharacter: Record<string, DocumentSections> }>(() => ({ byCharacter: {} }));

type Who = Pick<CharacterConfig, 'characterId' | 'name' | 'gender' | 'body'>;

/** The sections in force now. Adult-only parts are gone whenever the character does not qualify. */
export const sectionsFor = (config: Who): DocumentSections => withinRules(config, useDocument.getState().byCharacter[config.characterId] ?? emptySections());

/** Takes over the sections of an opened save or file. Without any, the character starts with nothing recorded. */
export const adoptSections = (characterId: string, sections: DocumentSections = emptySections()) =>
  useDocument.setState(({ byCharacter }) => ({ byCharacter: { ...byCharacter, [characterId]: structuredClone(sections) } }));
