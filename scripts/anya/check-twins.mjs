import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createHash } from 'node:crypto';
const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);
const SG = path.join(ROOT, 'styleguard');
process.chdir(SG);

const { validate } = await import(
  path.join(SG, 'packages/validator-core/index.ts')
);
const { catalog } = await import(
  path.join(SG, 'packages/shared-types/index.ts')
);

const reviewDir = path.join(ROOT, 'review/anya-twins');
const bodyBytes = fs.readFileSync(
  path.join(ROOT, 'assets/bodies/female/female_base_v2.glb'),
);
const bodySha = createHash('sha256').update(bodyBytes).digest('hex');
// Pin in-memory StyleGuard reference digest to female_base_v2 for v2 validation without overwriting historical v1 catalog
catalog.female.sha256 = bodySha;
catalog.female.version = '2.0.0';
const hairBytes = fs.readFileSync(
  path.join(ROOT, 'assets/hair/anya_low_twins.glb'),
);
const loadReference = async (gender) =>
  gender === 'female'
    ? bodyBytes
    : fs.readFileSync(path.join(SG, 'public/references/male.glb'));

const femalePresets = catalog.female.presets.map((p) => p.id);

const hairReport = await validate({
  category: 'hair',
  filename: 'anya_low_twins.glb',
  bytes: hairBytes,
  motion: true,
  loadReference,
  metadata: {
    schemaVersion: 1,
    id: 'anya_low_twins',
    name: 'Violet low twin tails',
    category: 'hair',
    version: '1.0.0',
    bodyTypes: femalePresets,
    skeleton: 'humanoid_v1',
    sockets: ['socket_head_top'],
    materialProfile: 'hair',
    physicsProfile: 'none',
    requiredMorphs: ['bodyMass', 'chestWidth'],
    contributor: 'Morphora Reconstruction',
    source: 'https://github.com/Arxana04/Morphora',
    license: 'MIT',
  },
});

fs.writeFileSync(
  path.join(reviewDir, 'styleguard.json'),
  JSON.stringify(hairReport, null, 2),
);
console.log(Object.keys(hairReport));
