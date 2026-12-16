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
const { decode, measure } = await import(
  path.join(SG, 'packages/gltf-inspector/index.ts')
);
const { surfaces, reference } = await import(
  path.join(SG, 'packages/anatomy-validator/spatial.ts')
);
const { fit } = await import(
  path.join(SG, 'packages/anatomy-validator/fit.ts')
);
const { catalog, rig } = await import(
  path.join(SG, 'packages/shared-types/index.ts')
);

const reviewDir = path.join(ROOT, 'review/alex-v2');
const bodyBytes = fs.readFileSync(path.join(reviewDir, 'male_base_v2.glb'));
const bodySha = createHash('sha256').update(bodyBytes).digest('hex');
// Pin in-memory StyleGuard reference digest to male_base_v2 for v2 validation without overwriting historical v1 catalog
catalog.male.sha256 = bodySha;
catalog.male.version = '2.0.0';
catalog.male.body = 'male_base_v2.glb';
const teeBytes = fs.readFileSync(path.join(reviewDir, 'crew_tee.glb'));
const shortsBytes = fs.readFileSync(path.join(reviewDir, 'shorts.glb'));
const loadReference = async (gender) =>
  gender === 'male'
    ? bodyBytes
    : fs.readFileSync(path.join(SG, 'public/references/female.glb'));

// 1. Coverage & landmark audit on all 5 male presets for male_base_v2
const doc = await decode(bodyBytes);
const meshes = doc
  .getRoot()
  .listMeshes()
  .map((m) => ({ extras: m.getExtras() }));
const named = new Set(meshes.flatMap((m) => m.extras.targetNames ?? []));
const coverageResults = [];
for (const preset of catalog.male.presets) {
  const body = measure(doc, { meshes }, preset);
  const invalidJoints = Object.keys(rig.hierarchy).filter(
    (k) => !body.bones[k]?.every(Number.isFinite),
  );
  if (invalidJoints.length)
    throw new Error('Invalid joints: ' + invalidJoints.join(','));
  const skin = surfaces(
    body.surfaces.filter((s) => s.material === 'mat_body_skin'),
  );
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

const malePresets = catalog.male.presets.map((p) => p.id);

// 2. StyleGuard validate() on body, crew_tee and shorts
const bodyReport = await validate({
  category: 'body',
  filename: 'male_base_v2.glb',
  bytes: bodyBytes,
  loadReference,
  metadata: {
    schemaVersion: 1,
    id: 'male_base_v2',
    name: 'Alex — Canonical Male Body v2',
    category: 'body',
    version: '2.0.0',
    bodyTypes: malePresets,
    skeleton: 'humanoid_v1',
    sockets: [],
    materialProfile: 'mixed',
    materialProfiles: {
      mat_body_skin: 'skin',
      mat_hair_alex: 'hair',
    },
    physicsProfile: 'none',
    requiredMorphs: [
      'bodyMass',
      'muscularity',
      'shoulderWidth',
      'chestWidth',
      'waistWidth',
      'hipWidth',
    ],
    contributor: 'Morphora Reconstruction',
    source: 'https://github.com/Arxana04/character-library (alex)',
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
    id: 'alex_crew_tee_v2',
    name: 'Alex White Crew-Neck T-Shirt',
    category: 'upper-clothing',
    version: '2.0.0',
    bodyTypes: malePresets,
    skeleton: 'humanoid_v1',
    sockets: [],
    materialProfile: 'fabric',
    physicsProfile: 'none',
    requiredMorphs: [
      'bodyMass',
      'muscularity',
      'shoulderWidth',
      'chestWidth',
      'waistWidth',
      'hipWidth',
    ],
    fit: {
      cut: 'regular',
      fabric: 'cotton',
      shoulders: 'natural',
      sleeves: 'straight',
      layer: 'primary',
    },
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
    id: 'alex_shorts_v2',
    name: 'Alex Neutral Black Shorts',
    category: 'lower-clothing',
    version: '2.0.0',
    bodyTypes: malePresets,
    skeleton: 'humanoid_v1',
    sockets: [],
    materialProfile: 'fabric',
    physicsProfile: 'none',
    requiredMorphs: [
      'bodyMass',
      'muscularity',
      'shoulderWidth',
      'chestWidth',
      'waistWidth',
      'hipWidth',
    ],
    fit: { cut: 'regular', fabric: 'cotton', layer: 'primary' },
    contributor: 'Morphora Reconstruction',
    source: 'https://github.com/Arxana04/Morphora',
    license: 'MIT',
  },
});

const summarizeChecks = (r) => ({
  referenceVersion: 'male_base_v2',
  referenceSha256: bodySha,
  assetId: r.assetId,
  technicalOutcome: r.technicalOutcome,
  outcome: r.outcome,
  khronosErrors: r.khronos?.issues?.numErrors,
  khronosWarnings: r.khronos?.issues?.numWarnings,
  failedChecks: r.checks
    .filter((c) => c.status === 'fail')
    .map((c) => ({
      id: c.ruleId,
      sev: c.severity,
      msg: c.message,
      val: c.measuredValue,
    })),
  skippedChecks: r.checks
    .filter((c) => c.status === 'skipped')
    .map((c) => c.ruleId),
  reviewChecks: r.checks
    .filter((c) => c.status === 'review_required')
    .map((c) => ({ id: c.ruleId, val: c.measuredValue })),
});

const leanBody = measure(
  doc,
  { meshes },
  catalog.male.presets.find((p) => p.id === 'male_lean'),
);
const leanSkin = surfaces(
  leanBody.surfaces.filter((s) => s.material === 'mat_body_skin'),
);
const leanRef = reference(leanBody, leanSkin);
const embeddedHair = surfaces(
  leanBody.surfaces.filter((s) => s.material === 'mat_hair_alex'),
);
const hairProbeChecks = fit(
  'hair',
  'male_lean',
  leanBody,
  leanBody,
  leanRef,
  embeddedHair,
  leanSkin,
);
const bodyProbeChecks = fit(
  'body',
  'male_lean',
  leanBody,
  leanBody,
  leanRef,
  leanSkin,
  leanSkin,
);

const output = {
  referenceVersion: 'male_base_v2',
  referenceSha256: bodySha,
  coverage: coverageResults,
  embeddedHairProbes: hairProbeChecks.map((c) => ({
    id: c.ruleId,
    status: c.status,
    val: c.measuredValue,
  })),
  bodyProportionProbes: bodyProbeChecks.map((c) => ({
    id: c.ruleId,
    status: c.status,
    val: c.measuredValue,
  })),
  assetHashes: Object.fromEntries(
    ['male_base_v2', 'crew_tee', 'shorts'].map((key) => [
      key,
      createHash('sha256')
        .update(fs.readFileSync(path.join(reviewDir, key + '.glb')))
        .digest('hex'),
    ]),
  ),
  reports: {
    body: summarizeChecks(bodyReport),
    crew_tee: summarizeChecks(teeReport),
    shorts: summarizeChecks(shortsReport),
  },
};

fs.writeFileSync(
  path.join(reviewDir, 'styleguard_v2_report.json'),
  JSON.stringify(
    output,
    (k, v) =>
      Array.isArray(v) && v.length > 64 && typeof v[0] === 'number'
        ? { count: v.length, first: v.slice(0, 12) }
        : v,
    2,
  ),
);
console.log(
  'Coverage:',
  coverageResults.map((c) => ({
    id: c.id,
    available: c.available,
    hasNeckThickness: c.hasNeckThickness,
  })),
);
console.log(
  'EmbeddedHairProbes:',
  output.embeddedHairProbes.map((c) => `${c.id}=${c.status}`),
);
console.log(
  'BodyProportionProbes:',
  output.bodyProportionProbes.map((c) => `${c.id}=${c.status}`),
);
console.log('Body:', output.reports.body);
console.log('CrewTee:', output.reports.crew_tee);
console.log('Shorts:', output.reports.shorts);
