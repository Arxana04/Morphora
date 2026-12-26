// pnpm bench:body. Kept apart from the unit tests because it measures and does not judge.
import { mergeConfig } from 'vitest/config';
import base from './vitest.config.ts';

const config = mergeConfig(base, {});
config.test!.include = ['tests/bench/**/*.bench.test.ts'];
export default config;
