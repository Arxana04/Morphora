import fs from 'node:fs';
import path from 'node:path';

/** The adult V3 bodies join the studio through a signed release. Until their files are here, tests that open them are skipped. */
export const hasAdultBodies = (['female', 'male'] as const).every((sex) => fs.existsSync(path.resolve(import.meta.dirname, `../../assets/bodies/${sex}/${sex}_adult_v3.glb`)));
