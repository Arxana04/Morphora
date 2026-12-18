import illustrated from '../../standards/anime-v2.standard.json'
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
  if (rule.startsWith('hair.animation')) return 'instructions/hair.md'
  if (rule.startsWith('face.blink')) return 'instructions/blink.md'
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
export async function policy(spec: Standard, custom = false, animeV2 = false) {
  shared ??= hash({ profile, fitting, anatomy, motion, visual, tracks, catalog, materials, rig })
  const selected = animeV2 ? illustrated : profile
  const common = await shared
  return {
    id: custom ? 'custom' : selected.id,
    version: selected.version,
    sha256: await hash({ shared: common, standard: spec, hairAnimation: ['hair','body','head'].includes(spec.category) ? '1.0.0' : undefined, blink: ['body','face','head'].includes(spec.category) ? '1.0.0' : undefined, illustrated: animeV2 ? illustrated : undefined }),
  }
}
export const officialPolicy = (category: Category) => policy(standards[category])
