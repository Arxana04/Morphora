import { portablePuppet } from './apps/creator/portablePuppet';
import path from 'node:path';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const packages = [
  'shared-types',
  'character-document',
  'mo-engine',
  'puppet',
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
  plugins: [portablePuppet()],
  resolve: {
    alias: [
      // First, because a package name also matches everything below it.
      { find: /^@character-studio\/mo-engine\/(mo-engine\.wasm)/, replacement: path.resolve(__dirname, 'packages/mo-engine/wasm') + '/$1' },
      ...packages.map((pkg) => ({ find: `@character-studio/${pkg}`, replacement: path.resolve(__dirname, `packages/${pkg}/src/index.ts`) })),
    ],
  },
  test: {
    // Leave CPU capacity for builds and other local work during the unit suite.
    maxWorkers: Math.max(1, Math.min(4, availableParallelism() - 1)),
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
  },
});
