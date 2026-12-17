import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';

for (const app of ['creator', 'playground']) {
  const dir = new URL('../apps/' + app + '/dist/', import.meta.url);
  const bundles = readdirSync(dir, { recursive: true }).filter(name => /\.(html|js|css)$/.test(name));
  assert(bundles.some(name => name.endsWith('.js')), 'Missing production build for ' + app);
  for (const file of bundles) {
    assert.doesNotMatch(readFileSync(new URL(file, dir), 'utf8'),
      /btn-dev-view|toggle-anatomy-view|morphora-anatomy-report|__AnatomyOverlaysRoot|__AnatomyDebugMaterialsGroup|AnatomyInspector|AnatomyController|ClothEngine → Body Analysis|cloth-summary|sculpt-analysis|sculpt-profile|mesh-sculpt-workspace|__SculptOverlaysRoot|Dev View/,
      'Developer inspection code in ' + app + '/' + file);
  }
  console.log(app, bundles.length, 'production bundles checked');
}
