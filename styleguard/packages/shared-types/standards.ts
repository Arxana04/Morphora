import s0 from '../../standards/accessory.standard.json'
import s1 from '../../standards/body.standard.json'
import s2 from '../../standards/clothing.standard.json'
import s3 from '../../standards/eyebrows.standard.json'
import s4 from '../../standards/eyes.standard.json'
import s5 from '../../standards/face.standard.json'
import s6 from '../../standards/footwear.standard.json'
import s7 from '../../standards/hair.standard.json'
import s8 from '../../standards/head.standard.json'
import s9 from '../../standards/lower-clothing.standard.json'
import s10 from '../../standards/weapon.standard.json'
import { standard, type Standard, type Category } from './index.ts'
export const standards = Object.fromEntries(
  [s0, s1, s2, s3, s4, s5, s6, s7, s8, s9, s10].map((s) => [s.category, standard.parse(s)]),
) as Record<Category, Standard>
