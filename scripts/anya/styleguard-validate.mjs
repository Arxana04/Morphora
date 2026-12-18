import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createHash } from 'node:crypto';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SG = path.join(ROOT, 'styleguard');
process.chdir(SG);

const { validate } = await import(path.join(SG, 'packages/validator-core/index.ts'));
const { decode, measure } = await import(path.join(SG, 'packages/gltf-inspector/index.ts'));
const { surfaces, reference } = await import(path.join(SG, 'packages/anatomy-validator/spatial.ts'));
const { fit } = await import(path.join(SG, 'packages/anatomy-validator/fit.ts'));
const { catalog, rig } = await import(path.join(SG, 'packages/shared-types/index.ts'));

const reviewDir = path.join(ROOT, 'review/anya-v2');
const bodyBytes = fs.readFileSync(path.join(reviewDir, 'female_base_v2.glb'));
const bodySha = createHash('sha256').update(bodyBytes).digest('hex');
// Pin in-memory StyleGuard reference digest to female_base_v2 for v2 validation without overwriting historical v1 catalog
catalog.female.sha256 = bodySha;
catalog.female.version = '2.0.0';
const teeBytes = fs.readFileSync(path.join(reviewDir, 'crew_tee.glb'));
const shortsBytes = fs.readFileSync(path.join(reviewDir, 'shorts.glb'));
const hairBytes = fs.readFileSync(
  '/Users/mahipatni/.gemini/antigravity/brain/11fc5118-4308-4e3c-af33-8cf5e79b80bc/scratch/character-library/anya/character/hair/Hair0.glb',
);

const loadReference = async (gender) => (gender === 'female' ? bodyBytes : fs.readFileSync(path.join(SG, 'public/references/male.glb')));

// 1. Coverage & landmark audit on all 5 female presets for female_base_v2
const doc = await decode(bodyBytes);
const meshes = doc
  .getRoot()
  .listMeshes()
  .map((m) => ({ extras: m.getExtras() }));
const named = new Set(meshes.flatMap((m) => (m.extras.targetNames) ?? []));
const coverageResults = [];
for (const preset of catalog.female.presets) {
  const body = measure(doc, { meshes }, preset);
  const invalidJoints = Object.keys(rig.hierarchy).filter((k) => !body.bones[k]?.every(Number.isFinite));
  if (invalidJoints.length) throw new Error('Invalid joints: ' + invalidJoints.join(','));
  const skin = surfaces(body.surfaces.filter((s) => s.material === 'mat_body_skin'));
  const { available, measurements } = reference(body, skin);
  coverageResults.push({
    id: preset.id,
    missingNamedMorphs: Object.keys(preset.morphs).filter((m) => !named.has(m)),
    hasNeckThickness: named.has('neckThickness'),
    checkedJoints: Object.keys(rig.hierarchy).length,
    available,
    measurements,
  });
}

const femalePresets = catalog.female.presets.map((p) => p.id);

// 2. StyleGuard validate() on body, crew_tee, shorts, hair
const bodyReport = await validate({
  category: 'body',
  filename: 'female_base_v2.glb',
  bytes: bodyBytes,
  loadReference,
  metadata: {
    schemaVersion: 1,
    id: 'female_base_v2',
    name: 'Anya — Canonical Female Body v2',
    category: 'body',
    version: '2.0.0',
    bodyTypes: femalePresets,
    skeleton: 'humanoid_v1',
    sockets: [],
    materialProfile: 'mixed',
    materialProfiles: {
      mat_body_skin: 'skin',
      mat_hair_anya: 'hair',
    },
    physicsProfile: 'none',
    requiredMorphs: ['bodyMass', 'muscularity', 'shoulderWidth', 'chestWidth', 'waistWidth', 'hipWidth', 'neckThickness'],
    contributor: 'Morphora Reconstruction',
    source: 'https://github.com/Arxana04/character-library (anya)',
    license: 'MIT',
  },
});

const teeReport = await validate({
  category: 'upper-clothing',
  filename: 'crew_tee.glb',
  bytes: teeBytes,
  motion: true,
  loadReference,
  metadata: {
    schemaVersion: 1,
    id: 'anya_crew_tee_v2',
    name: 'Anya White Crew-Neck T-Shirt',
    category: 'upper-clothing',
    version: '2.0.0',
    bodyTypes: femalePresets,
    skeleton: 'humanoid_v1',
    sockets: [],
    materialProfile: 'fabric',
    physicsProfile: 'none',
    requiredMorphs: ['bodyMass', 'muscularity', 'shoulderWidth', 'chestWidth', 'waistWidth', 'hipWidth'],
    fit: { cut: 'regular', fabric: 'cotton', shoulders: 'natural', sleeves: 'straight', layer: 'primary' },
    contributor: 'Morphora Reconstruction',
    source: 'https://github.com/Arxana04/Morphora',
    license: 'MIT',
  },
});

const shortsReport = await validate({
  category: 'lower-clothing',
  filename: 'shorts.glb',
  bytes: shortsBytes,
  motion: true,
  loadReference,
  metadata: {
    schemaVersion: 1,
    id: 'anya_shorts_v2',
    name: 'Anya Neutral Black Shorts',
    category: 'lower-clothing',
    version: '2.0.0',
    bodyTypes: femalePresets,
    skeleton: 'humanoid_v1',
    sockets: [],
    materialProfile: 'fabric',
    physicsProfile: 'none',
    requiredMorphs: ['bodyMass', 'muscularity', 'shoulderWidth', 'chestWidth', 'waistWidth', 'hipWidth'],
    fit: { cut: 'regular', fabric: 'cotton', layer: 'primary' },
    contributor: 'Morphora Reconstruction',
    source: 'https://github.com/Arxana04/Morphora',
    license: 'MIT',
  },
});

const hairReport = await validate({
  category: 'hair',
  filename: 'Hair0.glb',
  bytes: hairBytes,
  loadReference,
  metadata: {
    schemaVersion: 1,
    id: 'anya_hair_bob',
    name: 'Anya Layered Bob Hair',
    category: 'hair',
    version: '2.0.0',
    bodyTypes: ['female_slim'],
    skeleton: 'humanoid_v1',
    sockets: ['socket_head_top'],
    materialProfile: 'hair',
    physicsProfile: 'none',
    requiredMorphs: [],
    contributor: 'Arxana04/character-library',
    source: 'https://github.com/Arxana04/character-library (anya/Hair0.glb)',
    license: 'MIT',
  },
});

const summarizeChecks = (r) => ({
  assetId: r.assetId,
  technicalOutcome: r.technicalOutcome,
  outcome: r.outcome,
  khronosErrors: r.khronos?.issues?.numErrors,
  khronosWarnings: r.khronos?.issues?.numWarnings,
  failedChecks: r.checks.filter((c) => c.status === 'fail').map((c) => ({ id: c.ruleId, sev: c.severity, msg: c.message, val: c.measuredValue })),
  skippedChecks: r.checks.filter((c) => c.status === 'skipped').map((c) => c.ruleId),
  reviewChecks: r.checks.filter((c) => c.status === 'review_required').map((c) => ({ id: c.ruleId, val: c.measuredValue })),
});

const slimBody = measure(doc, { meshes }, catalog.female.presets[1]);
const slimSkin = surfaces(slimBody.surfaces.filter((s) => s.material === 'mat_body_skin'));
const slimRef = reference(slimBody, slimSkin);
const embeddedHair = surfaces(slimBody.surfaces.filter((s) => s.material === 'mat_hair_anya'));
const hairProbeChecks = fit('hair', 'female_slim', slimBody, slimBody, slimRef, embeddedHair, slimSkin);
const bodyProbeChecks = fit('body', 'female_slim', slimBody, slimBody, slimRef, slimSkin, slimSkin);

const output = {
  referenceVersion: 'female_base_v2',
  referenceSha256: bodySha,
  coverage: coverageResults,
  embeddedHairProbes: hairProbeChecks.map((c) => ({ id: c.ruleId, status: c.status, val: c.measuredValue })),
  bodyProportionProbes: bodyProbeChecks.map((c) => ({ id: c.ruleId, status: c.status, val: c.measuredValue })),
  reports: {
    body: summarizeChecks(bodyReport),
    crew_tee: summarizeChecks(teeReport),
    shorts: summarizeChecks(shortsReport),
  },
};

fs.writeFileSync(path.join(reviewDir, 'styleguard_v2_report.json'), JSON.stringify(output, null, 2));
console.log('Coverage:', coverageResults.map((c) => ({ id: c.id, available: c.available, hasNeckThickness: c.hasNeckThickness })));
console.log('EmbeddedHairProbes:', output.embeddedHairProbes.map((c) => `${c.id}=${c.status}`));
console.log('BodyProportionProbes:', output.bodyProportionProbes.map((c) => `${c.id}=${c.status}`));
console.log('Body:', output.reports.body);
console.log('CrewTee:', output.reports.crew_tee);
console.log('Shorts:', output.reports.shorts);
