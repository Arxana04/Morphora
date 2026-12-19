import fs from 'node:fs';
import { validateBytes } from '../../styleguard/node_modules/gltf-validator/module.mjs';
import { createHash } from 'node:crypto';
const dir = 'review/alex-v2/articulation-r1/';
const results = {};
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.glb'))) {
  const bytes = fs.readFileSync(dir + file);
  const { issues } = await validateBytes(bytes, { maxIssues: 0 });
  results[file] = {
    sha256: createHash('sha256').update(bytes).digest('hex'),
    errors: issues.numErrors,
    warnings: issues.numWarnings,
    codes: [...new Set(issues.messages.filter((m) => m.severity < 2).map((m) => m.code))],
  };
  if (issues.numErrors) process.exitCode = 1;
}
fs.writeFileSync(dir + 'validation.json', JSON.stringify(results, null, 2));
