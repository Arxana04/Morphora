import { CharacterConfigV1Schema, migrateCharacterConfig, sanitizeDisplayText, SECURITY_LIMITS, type CharacterConfig } from '@character-studio/shared-types';
import { isAdultOnlyMeasurement, tissueAccess } from './adult.js';
import { CharacterDocumentV2Schema, DOCUMENT_VERSION, type CharacterDocument, type ValueOrigin } from './schema.js';

export * from './adult.js';
export { ADULT_BODIES } from './adultBodies.js';
export * from './schema.js';

/** Fifteen digits: an exact round trip for every height a slider or preset can produce, under 1e-12 m otherwise. */
const digits = (value: number) => Number(value.toPrecision(15));
const toCm = (meters: number) => digits(meters * 100);
const toMeters = (value: number) => digits(value / 100);

/** What version 2 holds that version 1 has no place for. The studio keeps this beside the live config. */
export interface DocumentSections {
  identity: Omit<CharacterDocument['identity'], 'name'>;
  tissue: CharacterDocument['physics']['tissue'];
  hair: CharacterDocument['physics']['hair'];
  cloth: CharacterDocument['physics']['cloth'];
  heightFrom: ValueOrigin;
  measurements: CharacterDocument['body']['measurements'];
  detail?: CharacterDocument['body']['detail'];
  looks: Omit<CharacterDocument['looks'], 'active'>;
  puppet: CharacterDocument['puppet'];
  evidence: CharacterDocument['evidence'];
}

/** A version 1 save says nothing about age, so nothing adult-only can be on. */
export const emptySections = (): DocumentSections => ({
  identity: { ageGroup: 'unknown', source: 'unknown', realPerson: null },
  tissue: { enabled: false, regions: {} },
  hair: {}, cloth: {}, heightFrom: 'default', measurements: {},
  looks: { anime: {}, realistic: {} }, puppet: null, evidence: [],
});

type WithBody = Pick<CharacterConfig, 'name' | 'gender' | 'body'>;

/** Whether this character may use soft-tissue motion right now. */
export const accessFor = (config: WithBody, sections: DocumentSections) =>
  tissueAccess({ ...sections.identity, name: config.name }, { gender: config.gender, template: config.body.assetId, version: config.body.assetVersion });

/**
 * Takes adult-only parts out when the character no longer qualifies, for example after a rename or a change of body.
 * The studio runs this before it saves or simulates. A file is different: one that breaks the rule is refused.
 */
export function withinRules(config: WithBody, sections: DocumentSections): DocumentSections {
  if (accessFor(config, sections).allowed) return sections;
  return {
    ...sections,
    tissue: { enabled: false, regions: {} },
    measurements: Object.fromEntries(Object.entries(sections.measurements).filter(([key]) => !isAdultOnlyMeasurement(key))),
  };
}

function explain(error: { issues: { path: (string | number)[]; message: string }[] }): string {
  return error.issues.map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`).join('; ');
}

function parseDocument(raw: unknown): CharacterDocument {
  const parsed = CharacterDocumentV2Schema.safeParse(raw);
  if (!parsed.success) throw new Error(`Invalid character document: ${explain(parsed.error)}`);
  const name = sanitizeDisplayText(parsed.data.identity.name) || 'Unnamed Character';
  return { ...parsed.data, identity: { ...parsed.data.identity, name } };
}

/** Refuses, rather than repairs, sections that break the adult-only rule. */
export function toDocument(config: CharacterConfig, sections: DocumentSections = emptySections()): CharacterDocument {
  const { name, gender, body, appearance, physics, schemaVersion: _version, ...rest } = structuredClone(config);
  const { assetId, assetVersion, height, ...shape } = body;
  const { look, ...looks } = appearance;
  const own = structuredClone(sections);
  return parseDocument({
    ...rest,
    schemaVersion: DOCUMENT_VERSION,
    identity: { ...own.identity, name },
    body: {
      ...shape, gender, template: assetId, templateVersion: assetVersion,
      height: { cm: toCm(height), from: own.heightFrom },
      measurements: own.measurements, ...(own.detail && { detail: own.detail }),
    },
    appearance: looks,
    physics: { profile: physics.profile, tissue: own.tissue, hair: own.hair, cloth: own.cloth },
    looks: { ...own.looks, ...(look && { active: look }) },
    puppet: own.puppet,
    evidence: own.evidence,
  });
}

/** The version 1 view that the assembler, exporters and game runtime read. */
export function toConfig(document: CharacterDocument): CharacterConfig {
  const { identity, body, appearance, physics, looks, puppet: _puppet, evidence: _evidence, schemaVersion: _version, ...rest } = structuredClone(document);
  const { gender, template, templateVersion, height, measurements: _m, detail: _d, ...shape } = body;
  return CharacterConfigV1Schema.parse({
    ...rest,
    schemaVersion: 1,
    name: identity.name,
    gender,
    body: { ...shape, assetId: template, assetVersion: templateVersion, height: toMeters(height.cm) },
    appearance: { ...appearance, ...(looks.active && { look: looks.active }) },
    physics: { profile: physics.profile },
  });
}

export function sectionsOf(document: CharacterDocument): DocumentSections {
  const { identity: { name: _name, ...identity }, body, physics, looks: { active: _active, ...looks }, puppet, evidence } = structuredClone(document);
  return {
    identity, tissue: physics.tissue, hair: physics.hair, cloth: physics.cloth, heightFrom: body.height.from,
    measurements: body.measurements, ...(body.detail && { detail: body.detail }), looks, puppet, evidence,
  };
}

/** Reads version 1 or 2. Version 1 stays readable forever, and its values are passed on untouched. */
export function readCharacter(raw: unknown): { config: CharacterConfig; sections: DocumentSections } {
  const version = raw && typeof raw === 'object' ? (raw as { schemaVersion?: unknown }).schemaVersion : 1;
  if (version === DOCUMENT_VERSION) {
    const document = parseDocument(raw);
    return { config: toConfig(document), sections: sectionsOf(document) };
  }
  if (version !== 1) throw new Error(`Unsupported character schemaVersion: ${String(version)}. Expected version 1 or 2.`);
  return { config: migrateCharacterConfig(raw), sections: emptySections() };
}

export function readCharacterJson(text: string) {
  if (typeof text !== 'string') throw new Error('Configuration JSON must be a string.');
  if (text.length > SECURITY_LIMITS.maxJsonBytes) throw new Error(`Configuration JSON exceeds maximum size of ${SECURITY_LIMITS.maxJsonBytes} bytes.`);
  if (text.trim().length === 0) throw new Error('Configuration JSON is empty.');
  let raw: unknown;
  try { raw = JSON.parse(text); } catch (error) { throw new Error(`Malformed JSON: ${error instanceof Error ? error.message : 'Unable to parse JSON.'}`); }
  return readCharacter(raw);
}

/** Version 1 while it can hold everything, so older tools keep opening the file. Version 2 as soon as it cannot. */
export function characterFileJson(config: CharacterConfig, sections: DocumentSections): string {
  const kept = withinRules(config, sections);
  const plain = JSON.stringify(kept) === JSON.stringify(emptySections());
  return JSON.stringify(plain ? CharacterConfigV1Schema.parse(config) : toDocument(config, kept), null, 2);
}
