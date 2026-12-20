import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { validateExportedGlb } from '../../packages/character-exporter/dist/index.js';

globalThis.self = globalThis;
const results = {};
for (const name of ['Sakura', 'Naruto', 'Itachi', 'Kakashi', 'Hinata', 'Neji', 'Luffy']) {
  const bytes = await readFile(new URL(name + '.glb', import.meta.url));
  const report = await validateExportedGlb(Uint8Array.from(bytes).buffer);
  if (!report.valid || !report.skinnedMeshCount || !report.boneCount) {
    throw Error(name + ': ' + JSON.stringify(report.errors));
  }
  const { meshCount, skinnedMeshCount, boneCount, morphTargetNames, animationCount } = report;
  results[name] = {
    sha256: createHash('sha256').update(bytes).digest('hex'),
    meshCount, skinnedMeshCount, boneCount, morphTargetNames, animationCount,
  };
}
console.log(JSON.stringify(results, null, 2));
