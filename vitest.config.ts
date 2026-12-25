import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const packages = [
  'shared-types',
  'character-document',
  'mo-engine',
  'rigging',
  'cloth-engine',
  'hair-design',
  'outfit-design',
  'motion-retarget',
  'asset-registry',
  'asset-loader',
  'material-system',
  'character-assembler',
  'character-exporter',
  'character-runtime',
];

export default defineConfig({
  resolve: {
    alias: Object.fromEntries(
      packages.map((pkg) => [
        `@character-studio/${pkg}`,
        path.resolve(__dirname, `packages/${pkg}/src/index.ts`),
      ]),
    ),
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
  },
});
