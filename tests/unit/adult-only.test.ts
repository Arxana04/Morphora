import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  characterFileJson, emptySections, isAdultOnlyMeasurement, isBuiltInName, readCharacter, sectionsOf, tissueAccess, toDocument, withinRules, type DocumentSections, type Identity,
} from '@character-studio/character-document';
import { createDefaultCharacterConfig } from '@character-studio/shared-types';
import { hasAdultBodies } from '../fixtures/adult-bodies';

// An invented body keeps these checks apart from the bodies Morphora ships.
vi.mock('../../packages/character-document/src/adultBodies', () => ({ ADULT_BODIES: { 'body_test_adult@1.0.0': 'Invented for tests' } }));

const ROOT = path.resolve(__dirname, '../..');
const confirmation = { by: 'user' as const, source: 'My own character, 27 years old', at: '2026-12-26T10:00:00.000Z', gender: 'female' as const };
const adult: Identity = { name: 'Mira', ageGroup: 'adult', adultConfirmation: confirmation, source: 'original', realPerson: false };
const settings = { amount: 0.5, firmness: 0.5, weight: 0.5, settle: 0.5, contactSoftness: 0.5 };
const body = { gender: 'female', template: 'body_test_adult', version: '1.0.0' };
const config = () => { const c = createDefaultCharacterConfig('female'); return { ...c, name: 'Mira', body: { ...c.body, assetId: body.template, assetVersion: body.version } }; };
const sections = (identity: Partial<Identity> = {}): DocumentSections => {
  const { name: _name, ...rest } = { ...adult, ...identity };
  return { ...emptySections(), identity: rest, tissue: { enabled: true, regions: { chest: settings } } };
};

/** Everything that must never be allowed, as raw values a file could contain. */
const refused: [string, unknown, string][] = [
  ['a minor', { ...adult, ageGroup: 'minor' }, 'minor'],
  ['an unknown age', { ...adult, ageGroup: 'unknown' }, 'unknown-age'],
  ['a missing age', { name: 'Mira', adultConfirmation: confirmation, realPerson: false }, 'unknown-age'],
  ['an invented age group', { ...adult, ageGroup: 'mature' }, 'unknown-age'],
  ['no identity', undefined, 'unknown-age'],
  ['an adult nobody confirmed', { ...adult, adultConfirmation: undefined }, 'not-confirmed'],
  ['a confirmation by an agent', { ...adult, adultConfirmation: { ...confirmation, by: 'agent' } }, 'unknown-age'],
  ['a confirmation with no source', { ...adult, adultConfirmation: { ...confirmation, source: '  ' } }, 'unknown-age'],
  ['a confirmation for another body', { ...adult, adultConfirmation: { ...confirmation, gender: 'male' } }, 'body-changed'],
  ['a picture of a real person', { ...adult, realPerson: true }, 'real-person'],
  ['an unanswered real-person question', { ...adult, realPerson: null }, 'real-person'],
  ['a built-in character', { ...adult, source: 'library', libraryId: 'custom-maren-voss' }, 'library'],
  ['a built-in character by id only', { ...adult, libraryId: 'custom-maren-voss' }, 'library'],
  ['a built-in character by name', { ...adult, name: 'Naruto  uzumaki (Copy)' }, 'library'],
];

describe('adult-only rule', () => {
  it('allows a character a person confirmed, and only that', () => {
    expect(tissueAccess(adult, body)).toEqual({ allowed: true });
  });

  it.each(refused)('refuses %s', (_label, identity, refusal) => {
    const access = tissueAccess(identity, body);
    expect(access.allowed).toBe(false);
    expect(access.refusal).toBe(refusal);
    expect(access.reason).toMatch(/\.$/);
  });

  it.each(refused)('refuses a file that turns it on for %s', (_label, identity) => {
    const document = toDocument(config(), sections());
    const { identity: _identity, ...rest } = document;
    const file = { ...rest, identity };
    expect(() => readCharacter(file)).toThrow(/Invalid character document/);
    // Hidden settings are refused too, not only the switch.
    expect(() => readCharacter({ ...file, physics: { ...document.physics, tissue: { enabled: false, regions: { chest: settings } } } })).toThrow(/Invalid character document/);
  });

  it('refuses to write such a document, and takes the settings out for the studio', () => {
    expect(() => toDocument(config(), sections({ ageGroup: 'minor' }))).toThrow(/adult characters only/);
    const kept = withinRules(config(), { ...sections({ ageGroup: 'minor' }), measurements: { 'chest.projection': { cm: 8, from: 'user' }, 'chest.girth': { cm: 80, from: 'user' } } });
    expect(kept.tissue).toEqual({ enabled: false, regions: {} });
    expect(Object.keys(kept.measurements)).toEqual(['chest.girth']);
    expect(JSON.parse(characterFileJson(config(), sections({ ageGroup: 'minor' }))).physics.tissue).toEqual({ enabled: false, regions: {} });
  });

  it('stops when a confirmed character is renamed to a built-in one or changes body', () => {
    expect(withinRules(config(), sections()).tissue.enabled).toBe(true);
    expect(withinRules({ ...config(), name: 'Sakura' }, sections()).tissue.enabled).toBe(false);
    expect(withinRules({ ...config(), gender: 'male' }, sections()).tissue.enabled).toBe(false);
  });

  it('keeps detailed chest, hip and glute values for adults, and garment girths for everyone', () => {
    for (const key of ['chest.projection', 'chest.left.width', 'bust.girth', 'breast.volume', 'hip.depth', 'hips.width', 'glutes.projection', 'glute.girth', 'Buttocks.depth']) expect(isAdultOnlyMeasurement(key), key).toBe(true);
    for (const key of ['chest.girth', 'hip.girth', 'waist.girth', 'arm.length', 'hand.left.index.length', 'shoulder.width']) expect(isAdultOnlyMeasurement(key), key).toBe(false);
    const document = toDocument(config(), { ...sections(), measurements: { 'chest.projection': { cm: 8, from: 'user' } } });
    expect(sectionsOf(document).measurements).toHaveProperty(['chest.projection']);
    expect(() => readCharacter({ ...document, identity: { ...document.identity, ageGroup: 'unknown' }, physics: { ...document.physics, tissue: { enabled: false, regions: {} } } })).toThrow(/chest\.projection/);
  });

  it('refuses a body without a recorded adult age, whoever confirms the character', () => {
    for (const other of [{ ...body, template: 'body_female_anya_v2' }, { ...body, version: '2.0.0' }, { ...body, template: undefined }, { gender: 'female', template: 'toString', version: '1.0.0' }]) expect(tissueAccess(adult, other)).toMatchObject({ allowed: false, refusal: 'body' });
    const file = toDocument(config(), sections());
    expect(() => readCharacter({ ...file, body: { ...file.body, template: 'body_female_anya_v2', templateVersion: '2.0.0' } })).toThrow(/no recorded adult age/);
  });

  it('knows only the two V3 bodies as adults, each with its source', async () => {
    const { ADULT_BODIES } = await vi.importActual<typeof import('../../packages/character-document/src/adultBodies')>('../../packages/character-document/src/adultBodies');
    expect(Object.keys(ADULT_BODIES).sort()).toEqual(['body_female_adult_v3@3.0.0', 'body_male_adult_v3@3.0.0']);
    // The recorded age has to be what the body was built from.
    const { age } = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/body-v3/manifest.json'), 'utf8'));
    expect(age).toMatchObject({ years: 25, shape: 'young' });
    for (const source of Object.values(ADULT_BODIES)) expect(source).toContain('25 years');
  });

  it.skipIf(!hasAdultBodies)('finds the same adult age in the record of each V3 body', () => {
    for (const [sex, id] of [['female', 'body_female_adult_v3'], ['male', 'body_male_adult_v3']]) {
      const made = JSON.parse(fs.readFileSync(path.join(ROOT, `assets/bodies/${sex}/${sex}_adult_v3.json`), 'utf8'));
      expect(made).toMatchObject({ id, version: '3.0.0', design: { ageGroup: 'adult', years: 25 } });
    }
  });

  it('knows every character in the rosters by name', () => {
    const rosters = (fs.readdirSync(path.join(ROOT, 'review/anime'), { recursive: true }) as string[]).filter((f) => f.endsWith('roster.json'));
    expect(rosters.length).toBeGreaterThanOrEqual(6);
    for (const file of rosters) for (const name of JSON.parse(fs.readFileSync(path.join(ROOT, 'review/anime', file), 'utf8'))) expect(isBuiltInName(name), name).toBe(true);
    const custom = path.join(ROOT, 'apps/creator/src/animeModels/custom');
    for (const file of fs.readdirSync(custom)) expect(isBuiltInName(JSON.parse(fs.readFileSync(path.join(custom, file), 'utf8')).name), file).toBe(true);
    expect(isBuiltInName('Mira')).toBe(false);
    for (const name of ['Naruto (Copy)', 'naruto (copy) (2) ', 'Naruto(3)(copy)']) expect(isBuiltInName(name), name).toBe(true);
    for (const name of ['Mira (Copy)', 'Naruto (cousin)', '(copy)', ')', '']) expect(isBuiltInName(name), name).toBe(false);
  });

  it('reads a hostile name quickly', () => {
    const began = performance.now();
    for (const name of ['x' + ' '.repeat(50_000) + 'x', '(' + '9)(9'.repeat(20_000), 'Naruto' + '(9)'.repeat(5_000)]) isBuiltInName(name);
    expect(performance.now() - began).toBeLessThan(1000);
  });
});
