import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  characterFileJson, emptySections, isAdultOnlyMeasurement, isBuiltInName, readCharacter, sectionsOf, tissueAccess, toDocument, withinRules, type DocumentSections, type Identity,
} from '@character-studio/character-document';
import { createDefaultCharacterConfig } from '@character-studio/shared-types';

const ROOT = path.resolve(__dirname, '../..');
const confirmation = { by: 'user' as const, source: 'My own character, 27 years old', at: '2026-12-26T10:00:00.000Z', gender: 'female' as const };
const adult: Identity = { name: 'Mira', ageGroup: 'adult', adultConfirmation: confirmation, source: 'original', realPerson: false };
const settings = { amount: 0.5, firmness: 0.5, weight: 0.5, settle: 0.5, contactSoftness: 0.5 };
const config = () => ({ ...createDefaultCharacterConfig('female'), name: 'Mira' });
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
    expect(tissueAccess(adult, 'female')).toEqual({ allowed: true });
  });

  it.each(refused)('refuses %s', (_label, identity, refusal) => {
    const access = tissueAccess(identity, 'female');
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

  it('knows every character in the rosters by name', () => {
    const rosters = (fs.readdirSync(path.join(ROOT, 'review/anime'), { recursive: true }) as string[]).filter((f) => f.endsWith('roster.json'));
    expect(rosters.length).toBeGreaterThanOrEqual(6);
    for (const file of rosters) for (const name of JSON.parse(fs.readFileSync(path.join(ROOT, 'review/anime', file), 'utf8'))) expect(isBuiltInName(name), name).toBe(true);
    const custom = path.join(ROOT, 'apps/creator/src/animeModels/custom');
    for (const file of fs.readdirSync(custom)) expect(isBuiltInName(JSON.parse(fs.readFileSync(path.join(custom, file), 'utf8')).name), file).toBe(true);
    expect(isBuiltInName('Mira')).toBe(false);
  });
});
