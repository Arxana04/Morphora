import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('keeps prohibited decorative glyphs out of the web interfaces', () => {
  const offending = [];
  for (const root of ['apps/creator/src','apps/playground/src']) {
    for (const file of readdirSync(root,{recursive:true,encoding:'utf8'})) {
      if (!/\.(tsx?|jsx?|css|svg)$/.test(file)) continue;
      const path = join(root,file);
      if (/\b(?:Sparkles?|Wand2|WandSparkles|Stars)\b|[\u2728\u2726\u2727\u2734\u{1f31f}\u{1f4ab}]/iu.test(readFileSync(path,'utf8'))) offending.push(path);
    }
  }
  expect(offending).toEqual([]);
});
