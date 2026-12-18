// Node 24. Write a candidate snapshot only on explicit request. Never derive
// reference digests from the checkout or import the creator into StyleGuard.
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import {
  BODY_PRESETS,
  BODY_REVISIONS,
  BODY_PROPORTION_DEFINITIONS,
  bodyMorphDefinitions,
} from '../packages/shared-types/src/index.ts';

const catalog = new URL(
  '../styleguard/reference-assets/base-bodies/catalog.json',
  import.meta.url,
);
const registry = JSON.parse(
  readFileSync(new URL('../assets/registry.json', import.meta.url)),
).assets;
const pins = {
  male: {
    body: 'bodies/male/alex_body.glb',
    sha256: '5ef142680d4a3085b182e2996fb19767035a79c9ce681cf0ecd4f1eedd882266',
  },
  female: {
    body: 'bodies/female/anya_body.glb',
    sha256: '175dcc7c4ca74b3f7b8cfc74283a2d880eeac5d16a47c4c6cd553606919c79cf',
  },
};
// Reference bodies for body revisions other than each gender's default, so StyleGuard checks
// assets built for that revision against the right body.
const revisionPins = {
  female: {
    '2.0.0': {
      body: 'bodies/female/female_base_v2.glb',
      sha256: 'da2d5ab4daade64050cfbf88f75c537f417a267c7304b818e850d1e637ccb1e9',
    },
  },
};
function snapshot(gender) {
  const presets = BODY_PRESETS.filter((p) => p.gender === gender).map(
    ({ id, morphs, proportions, defaultHeight }) => ({
      id,
      morphs,
      proportions,
      defaultHeight,
    }),
  );
  assert.equal(new Set(presets.map((p) => p.id)).size, presets.length);
  const revisions = {};
  for (const [id, revision] of Object.entries(BODY_REVISIONS)) {
    if (revision.gender !== gender) continue;
    const { keys, slots, version, shoulders } = revision;
    const parameters = bodyMorphDefinitions(id)
      .filter((d) => keys.includes(d.key))
      .map(({ key, min, max, defaultValue }) => ({
        key,
        target: key,
        min,
        max,
        neutral: 0,
        defaultValue,
      }));
    assert.equal(new Set(parameters.map((p) => p.key)).size, keys.length);
    for (const targets of Object.values(slots)) {
      assert.equal(new Set(targets).size, targets.length);
      assert(targets.every((key) => keys.includes(key)));
    }
    const slotPresets = {};
    for (const slot of Object.keys(slots)) {
      // Alex preview variants inherit the production item's fit restrictions.
      const base =
        slot === 'anya_low_twins'
          ? slot
          : gender === 'male'
            ? 'alex_' + (slot === 'shorts' ? 'crew_tee' : slot)
            : 'anya_' + slot + '_v2';
      const meta = registry.find((item) => item.id === base);
      assert(
        meta &&
          meta.compatibleBodyPresets.every((k) =>
            presets.some((p) => p.id === k),
          ),
        base,
      );
      slotPresets[slot] = meta.compatibleBodyPresets;
    }
    revisions[version] = { ...revisionPins[gender]?.[version], id, parameters, slots, slotPresets, shoulders };
  }
  const proportions = BODY_PROPORTION_DEFINITIONS.map(
    ({ key, min, max, defaultValue }) => ({
      key,
      min,
      max,
      defaultValue,
      neutral: 1,
    }),
  );
  for (const preset of presets) {
    // Alex's optional neck control is neutral when absent in a saved preset.
    const expected = revisions['2.0.0'].parameters.filter(
      (p) => gender !== 'male' || p.key !== 'neckThickness',
    );
    for (const [values, fields] of [
      [preset.morphs, expected],
      [preset.proportions, proportions],
    ]) {
      assert.deepEqual(
        Object.keys(values).sort(),
        fields.map((p) => p.key).sort(),
      );
      for (const { key, min, max } of fields)
        assert(
          Number.isFinite(values[key]) &&
            values[key] >= min &&
            values[key] <= max,
          preset.id + '/' + key,
        );
    }
  }
  return {
    ...pins[gender],
    version: '1.0.0',
    schemaVersion: 2,
    presets,
    proportions,
    revisions,
  };
}
const data =
  JSON.stringify(
    { male: snapshot('male'), female: snapshot('female') },
    null,
    2,
  ) + '\n';
if (process.argv[2] === '--print') process.stdout.write(data);
else if (process.argv[2] === '--write') {
  writeFileSync(catalog, data);
  console.log(
    'Generated candidate catalog. Review the diff independently before publication.',
  );
} else {
  assert(
    readFileSync(catalog, 'utf8') === data,
    'Preset catalog drift. Inspect runtime and pinned definitions.',
  );
  console.log('Preset catalog matches all runtime definitions.');
}
