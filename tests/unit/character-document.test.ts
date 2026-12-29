import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  characterFileJson, CharacterDocumentV2Schema, emptySections, readCharacter, readCharacterJson, sectionsOf, toConfig, toDocument, type DocumentSections,
} from '@character-studio/character-document';
import { importCharacterConfigJson } from '@character-studio/character-exporter';
import {
  BODY_PRESETS, bodyPose, CharacterConfigV1Schema, createDefaultCharacterConfig, hairPreset, headCuts, migrateCharacterConfig, neutralFace, outfitPresets,
  poseClipSchema, type CharacterConfig,
} from '@character-studio/shared-types';
import { listSavedCharacters, renameCharacterRecord, sanitizeSavedRecords, saveCharacterRecord } from '../../apps/creator/src/storage/characterDb';
import { adoptSections, useDocument } from '../../apps/creator/src/document/documentStore';
import { useCreatorStore } from '../../apps/creator/src/store/useCreatorStore';

const ROOT = path.resolve(__dirname, '../..');
/** Every version 1 character kept in the repository. */
const savedFiles = ['presets', 'review/studio-cast', 'review/anime', 'apps/creator/src/animeModels/custom']
  .flatMap((dir) => (fs.readdirSync(path.join(ROOT, dir), { recursive: true }) as string[]).filter((f) => f.endsWith('.json')).map((f) => path.join(dir, f)))
  .filter((file) => { const v = JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8')); return v?.schemaVersion === 1 && v.characterId && v.appearance; });

function everything(): CharacterConfig {
  const config = createDefaultCharacterConfig('female', 'female_athletic');
  return CharacterConfigV1Schema.parse({
    ...config,
    appearance: { ...config.appearance, look: 'realistic', hairDesign: hairPreset('wolf'), faceDesign: { ...neutralFace(), jawWidth: 0.3 }, outfitDesign: { version: 1, top: outfitPresets.top.jacket, bottom: Object.values(outfitPresets.bottom)[0] } },
    slots: { ...config.slots, head: { assetId: headCuts[1], assetVersion: '1.0.0', sculpt: { jawWidth: 0.2 } }, accessories: [{ assetId: 'anya_gloves', assetVersion: '1.0.0', socket: 'hand', transform: { position: [0, 0.1, 0.2], rotation: [1, 2, 3], scale: [1, 1, 1] } }] },
    physics: { profile: 'legacy' }, animation: { profile: 'idle' },
    pose: bodyPose('hero'),
    poseClip: poseClipSchema.parse({ version: 1, duration: 1, loop: true, keys: [{ time: 0, pose: bodyPose('hero') }, { time: 1, pose: bodyPose('wave') }] }),
  });
}

/** Version 1 → version 2 → text → version 2 → version 1. */
const around = (config: CharacterConfig) => toConfig(CharacterDocumentV2Schema.parse(JSON.parse(JSON.stringify(toDocument(config)))));

describe('character document version 2', () => {
  it('finds the saved characters it is meant to check', () => {
    expect(savedFiles.length).toBeGreaterThanOrEqual(12);
  });

  // The assembler and exporters read nothing but this config, so an equal config is an equal picture.
  it.each(savedFiles)('keeps %s exactly as it was', (file) => {
    const before = migrateCharacterConfig(JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8')));
    expect(around(before)).toEqual(before);
  });

  it('keeps every body preset and a save that uses every version 1 section', () => {
    for (const { id, gender } of BODY_PRESETS) {
      const config = createDefaultCharacterConfig(gender, id);
      expect(around(config)).toEqual(config);
    }
    const full = everything();
    expect(Object.keys(full).sort()).toEqual(Object.keys(CharacterConfigV1Schema.shape).sort());
    expect(around(full)).toEqual(full);
  });

  it('keeps every slider height exactly and any other height within a billionth of a millimetre', () => {
    const config = createDefaultCharacterConfig('male');
    for (let mm = 1300; mm <= 2200; mm++) {
      config.body.height = mm / 1000;
      expect(around(config).body.height).toBe(mm / 1000);
    }
    for (let i = 1; i < 500; i++) {
      const height = 1.3 + 0.9 * ((i * 0.6180339887498949) % 1);
      config.body.height = height;
      const once = around(config);
      expect(Math.abs(once.body.height - height)).toBeLessThan(1e-12);
      expect(around(once)).toEqual(once);
    }
  });

  it('starts a migrated save with nothing recorded and physics off', () => {
    const document = toDocument(createDefaultCharacterConfig('male'));
    expect(document).toMatchObject({ schemaVersion: 2, identity: { ageGroup: 'unknown' }, body: { height: { cm: 170, from: 'default' } }, physics: { tissue: { enabled: false, regions: {} } }, puppet: null, evidence: [] });
  });

  it('carries measurements, evidence and reserved sections', () => {
    const config = createDefaultCharacterConfig('male');
    const sections: DocumentSections = {
      ...emptySections(), heightFrom: 'user',
      measurements: { 'arm.length': { cm: 58, from: 'picture', confidence: 0.8, range: [56, 60] } },
      evidence: [{ picture: `artifact:sha256-${'a'.repeat(64)}`, view: 'front', camera: { distance: 3 } }],
      hair: { chains: 12 },
    };
    const document = toDocument(config, sections);
    expect(sectionsOf(document)).toEqual(sections);
    expect(toConfig(document)).toEqual(config);
  });

  it('reads both versions, and refuses others and unknown fields', () => {
    const config = createDefaultCharacterConfig('male');
    expect(readCharacter(config)).toEqual({ config, sections: emptySections() });
    expect(readCharacter(toDocument(config)).config).toEqual(config);
    expect(importCharacterConfigJson(JSON.stringify(toDocument(config)))).toEqual(config);
    expect(() => readCharacter({ ...config, schemaVersion: 3 })).toThrow(/Expected version 1 or 2/);
    expect(() => readCharacter({ ...toDocument(config), extra: true })).toThrow(/Invalid character document/);
    expect(() => readCharacter({ ...toDocument(config), body: { ...toDocument(config).body, height: { cm: 20, from: 'user' } } })).toThrow(/height/);
  });

  it('writes version 1 while that holds everything and version 2 when it does not', () => {
    const config = createDefaultCharacterConfig('male');
    expect(JSON.parse(characterFileJson(config, emptySections()))).toEqual(config);
    const file = characterFileJson(config, { ...emptySections(), heightFrom: 'user' });
    expect(JSON.parse(file).schemaVersion).toBe(2);
    expect(readCharacterJson(file)).toEqual({ config, sections: { ...emptySections(), heightFrom: 'user' } });
  });
});

describe('saving version 2 in the studio', () => {
  const initial = useCreatorStore.getState();
  beforeEach(() => { localStorage.clear(); useDocument.setState({ byCharacter: {} }); useCreatorStore.setState(initial, true); useCreatorStore.getState().createNewCharacter('male'); });
  const minor = (): DocumentSections => ({ ...emptySections(), identity: { ...emptySections().identity, ageGroup: 'minor' }, heightFrom: 'user' });

  it('writes both versions, so an older studio still opens the save', async () => {
    const { config } = useCreatorStore.getState();
    adoptSections(config.characterId, minor());
    const record = await saveCharacterRecord(config);
    expect(migrateCharacterConfig(record.config)).toEqual(config);
    expect(record.document).toMatchObject({ schemaVersion: 2, identity: { ageGroup: 'minor' } });
  });

  it('brings the extra sections back on open, and keeps them on rename', async () => {
    const { config } = useCreatorStore.getState();
    adoptSections(config.characterId, minor());
    await useCreatorStore.getState().saveCurrentCharacter();
    await renameCharacterRecord(config.characterId, 'Ren');
    useDocument.setState({ byCharacter: {} });
    useCreatorStore.getState().openSavedCharacter((await listSavedCharacters())[0]!);
    expect(useCreatorStore.getState().config.name).toBe('Ren');
    expect(useDocument.getState().byCharacter[config.characterId]).toEqual(minor());
  });

  it('opens records from before version 2, and keeps a character whose document is damaged', () => {
    const config = createDefaultCharacterConfig('male');
    const rows = sanitizeSavedRecords([
      { id: 'old', updatedAt: '2026-01-02', config },
      { id: 'damaged', updatedAt: '2026-01-01', config, document: { schemaVersion: 2, nonsense: 1 } },
    ]);
    expect(rows).toEqual([{ id: 'old', updatedAt: '2026-01-02', config }, { id: 'damaged', updatedAt: '2026-01-01', config }]);
  });
});
