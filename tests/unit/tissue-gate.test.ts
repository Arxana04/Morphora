import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptySections, readCharacterJson, toDocument, type DocumentSections } from '@character-studio/character-document';
import { COMMANDS } from '../../apps/creator/src/agent/commands';
import { confirmAdult, PHYSICS_SETTING, physicsAvailable, setAgeGroup, setTissue, tissueAccessNow, tissueNow } from '../../apps/creator/src/document/tissueGate';
import { adoptSections, useDocument } from '../../apps/creator/src/document/documentStore';
import { listSavedCharacters } from '../../apps/creator/src/storage/characterDb';
import { useCreatorStore } from '../../apps/creator/src/store/useCreatorStore';
import { TOOLS } from '../../packages/morphora-mcp/lib/mcp-server.mjs';
import { STUDIO_COMMANDS } from '../../packages/morphora-mcp/lib/protocol.mjs';

// An invented body keeps most checks apart from the bodies Morphora ships.
vi.mock('../../packages/character-document/src/adultBodies', async (original) => ({ ADULT_BODIES: { ...(await original<typeof import('../../packages/character-document/src/adultBodies')>()).ADULT_BODIES, 'body_test_adult@1.0.0': 'Invented for tests' } }));

const initial = useCreatorStore.getState();
const studio = () => useCreatorStore.getState();
const regions = { chest: { amount: 0.5, firmness: 0.5, weight: 0.5, settle: 0.5, contactSoftness: 0.5 } };
const on = { enabled: true, regions };
const OFF = { enabled: false, regions: {} };
const adult = () => confirmAdult({ source: 'My own character, 27 years old', realPerson: false });

/** Puts the character on a body as its own undo step. */
const stand = (gender: 'female' | 'male', assetId: string, assetVersion: string) =>
  useCreatorStore.setState(({ config }) => ({ config: { ...config, gender, body: { ...config.body, assetId, assetVersion } }, lastActionKey: null }));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(PHYSICS_SETTING, '1');
  useDocument.setState({ byCharacter: {} });
  useCreatorStore.setState(initial, true);
  studio().createNewCharacter('female');
  studio().setName('Mira');
  stand('female', 'body_test_adult', '1.0.0');
});

describe('soft tissue in the studio', () => {
  it('is switched off unless the setting is on, even for a confirmed adult', () => {
    localStorage.clear();
    expect(physicsAvailable()).toBe(false);
    adult();
    expect(() => setTissue(on)).toThrow(/not finished/);
    expect(tissueNow()).toEqual(OFF);
  });

  it('cannot be turned on for a new character, a minor or an unknown age', () => {
    expect(() => setTissue(on)).toThrow(/no age group/);
    for (const age of ['minor', 'unknown', 'adult'] as const) {
      setAgeGroup(age);
      expect(() => setTissue(on), age).toThrow();
      expect(tissueNow(), age).toEqual(OFF);
    }
  });

  it('turns on after a person confirms an adult, and off again when the age changes', () => {
    expect(() => confirmAdult({ source: ' ', realPerson: false })).toThrow(/where the age comes from/);
    expect(adult().allowed).toBe(true);
    expect(setTissue(on)).toEqual(on);
    setAgeGroup('minor');
    expect(tissueNow()).toEqual(OFF);
    expect(() => setTissue(on)).toThrow(/under 18/);
    expect(useDocument.getState().byCharacter[studio().config.characterId]!.identity.adultConfirmation).toBeUndefined();
  });

  it('stays off on Alex and Anya, even after a confirmation', () => {
    for (const [gender, id, version] of [['female', 'body_female_anya', '1.0.0'], ['female', 'body_female_anya_v2', '2.0.0'], ['male', 'body_male_alex', '1.0.0'], ['male', 'body_male_alex_v2', '2.0.0']] as const) {
      stand(gender, id, version);
      expect(adult(), id).toMatchObject({ allowed: false, refusal: 'body' });
      expect(() => setTissue(on), id).toThrow(/no recorded adult age/);
      expect(tissueNow(), id).toEqual(OFF);
    }
  });

  it('works on the V3 bodies, and only after a person confirms', () => {
    for (const gender of ['female', 'male'] as const) {
      stand(gender, `body_${gender}_adult_v3`, '3.0.0');
      setAgeGroup('unknown');
      expect(() => setTissue(on)).toThrow(/no age group/);
      expect(adult()).toEqual({ allowed: true });
      expect(setTissue(on)).toEqual(on);
      stand(gender, `body_${gender}_adult_v3`, '3.0.1');
      expect(tissueNow()).toEqual(OFF);
    }
  });

  it('stops when the name, body or pictures change', () => {
    adult(); setTissue(on);
    studio().setName('Sakura Haruno');
    expect(tissueNow()).toEqual(OFF);
    studio().undo();
    expect(tissueNow()).toEqual(on);
    studio().setGender('male', 'body_male_alex_v2', '2.0.0');
    expect(tissueNow()).toEqual(OFF);
    studio().undo();
    expect(tissueNow()).toEqual(on);
    URL.createObjectURL = vi.fn(() => 'blob:test');
    studio().addPictures([{ blob: new Blob(['x']), name: 'photo.png' }]);
    expect(tissueNow()).toEqual(OFF);
    expect(tissueAccessNow().reason).toMatch(/real person/);
  });

  it('does not follow to another character', () => {
    adult(); setTissue(on);
    studio().createNewCharacter('female');
    stand('female', 'body_test_adult', '1.0.0');
    expect(tissueNow()).toEqual(OFF);
  });

  it('ignores settings forced past the checks, in use and in a save', async () => {
    const forced: DocumentSections = { ...emptySections(), identity: { ...emptySections().identity, ageGroup: 'minor' }, tissue: on };
    adoptSections(studio().config.characterId, forced);
    expect(tissueNow()).toEqual(OFF);
    await studio().saveCurrentCharacter();
    expect((await listSavedCharacters())[0]).toMatchObject({ document: { identity: { ageGroup: 'minor' }, physics: { tissue: OFF } } });
  });

  it('refuses an edited file, and accepts one from a confirmed adult', () => {
    adult(); setTissue(on);
    const { config } = studio(), sections = useDocument.getState().byCharacter[config.characterId]!;
    const good = toDocument(config, sections);
    expect(readCharacterJson(JSON.stringify(good)).sections.tissue).toEqual(on);
    for (const identity of [{ ...good.identity, ageGroup: 'minor' }, { ...good.identity, ageGroup: 'unknown' }, { name: 'Mira' }])
      expect(() => readCharacterJson(JSON.stringify({ ...good, identity }))).toThrow(/adult characters only/);
  });
});

describe('soft tissue for agents', () => {
  it('is refused with the reason for a minor, an unknown age and an unconfirmed adult', async () => {
    for (const age of ['minor', 'unknown', 'adult'] as const) {
      setAgeGroup(age);
      await expect(COMMANDS.tissue_motion!(on), age).rejects.toThrow(/adult/);
      expect(await COMMANDS.tissue_motion!({}), age).toMatchObject({ ...OFF, allowed: false });
    }
  });

  it('has no way to state an age', async () => {
    await expect(COMMANDS.tissue_motion!({ ...on, ageGroup: 'adult' })).rejects.toThrow(/Only the user/);
    await expect(COMMANDS.update_character!({ ageGroup: 'adult' })).rejects.toThrow(/Unknown field/);
    await expect(COMMANDS.update_character!({ identity: {} })).rejects.toThrow(/Unknown field/);
    const tool = TOOLS.find(({ name }) => name === 'morphora_tissue_motion')!;
    expect(Object.keys(tool.inputSchema.properties as object)).toEqual(['enabled', 'regions']);
    expect(STUDIO_COMMANDS).toContain('tissue_motion');
  });

  it('works once the user has confirmed, and rejects bad values', async () => {
    adult();
    expect(await COMMANDS.tissue_motion!(on)).toEqual({ ...on, allowed: true });
    await expect(COMMANDS.tissue_motion!({ regions: { chest: { ...regions.chest, amount: 4 } } })).rejects.toThrow();
    await expect(COMMANDS.tissue_motion!({ regions: { tail: regions.chest } })).rejects.toThrow(/Unknown region/);
    expect(await COMMANDS.tissue_motion!({ enabled: false })).toMatchObject({ enabled: false });
  });
});
