import fitting from '../../standards/fitting.standard.json'
import profile from '../../standards/profile.standard.json'
import anatomy from '../../standards/anatomy.standard.json'
import motion from '../../standards/motion.standard.json'
import visual from '../../standards/visual.standard.json'
import tracks from '../../reference-assets/animations/locomotion.json'
import { catalog, materials, rig, sha, type Standard, type Category } from './index.ts'
import { standards } from './standards.ts'

export { profile }
export function instruction(category: Category, rule: string) {
  const group = rule.split('.')[0]
  const page =
    group === 'material'
      ? 'materials'
      : group === 'physics'
        ? 'physics'
        : group === 'rig'
          ? 'animation'
          : profile.instructions[category]
  return 'instructions/' + page + '.md'
}
const hash = (obj: unknown) => sha(new TextEncoder().encode(JSON.stringify(obj)))
let shared: Promise<string> | undefined
export async function policy(spec: Standard, custom = false) {
  shared ??= hash({ profile, fitting, anatomy, motion, visual, tracks, catalog, materials, rig })
  return {
    id: custom ? 'custom' : profile.id,
    version: profile.version,
    sha256: await hash({ shared: await shared, standard: spec }),
  }
}
export const officialPolicy = (category: Category) => policy(standards[category])
