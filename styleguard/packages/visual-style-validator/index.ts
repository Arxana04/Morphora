import { version, pendingStyle } from './analysis.ts'
import { rule, issue, type Category } from '../shared-types/index.ts'
export interface VisualReviewer {
  category: Category
  calibrationVersion: string
  review(views: Uint8Array[], approved: Uint8Array[], counterexamples: Uint8Array[]): Promise<string[]>
}
export const visual = rule('visual', 'Human review', (c) => [
  issue(
    'visual.anime-style',
    'review_required',
    'Maintainer review of production and neutral views required.',
    undefined,
    [
      'Readable silhouette and coherent anatomy',
      'Simplified surfaces and controlled detail',
      'Consistent toon shading without unintended shine',
      {
        hair: 'Layered tapered clusters and natural roots',
        eyes: 'Illustrated expression and alignment',
        body: 'Stylized proportions and smooth skin',
        head: 'Anime proportions and clean planes',
        face: 'Coherent facial landmarks',
        'upper-clothing': 'Shoulder fit and restrained folds',
        'lower-clothing': 'Hip fit and controlled folds',
        footwear: 'Ground contact and ankle fit',
        eyebrows: 'Clean expressive contours',
        accessory: 'Socket fit and consistent detail',
        weapon: 'Consistent silhouette and material style',
      }[c.category],
    ],
    'Compare only with reviewed examples in the same category.',
    'info',
  ),
  ...pendingStyle(),
])
visual.version = version
