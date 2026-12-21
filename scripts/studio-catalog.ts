import wardrobe from '../review/wardrobe-v2/catalog.json' with { type: 'json' }
import type { AssetMetadata } from '../packages/shared-types/dist/index'

// Retain the signed source inventory for validation and offline rollback only.
export function studioCatalog(records: readonly AssetMetadata[]): AssetMetadata[] {
  if (records.some(a => a.id === 'body_male_alex_v2')) return [...records]
  const variants = [
    ['body_male_alex', 'body_male_alex_v2', 'male_base_v2', 'Alex v2', 'body'],
    ['alex_crew_tee', 'alex_crew_tee_v2', 'crew_tee', 'White crew-neck T-shirt', 'upperClothing'],
    [
      'alex_academy_shirt',
      'alex_academy_shirt_v2',
      'academy_shirt',
      'Ivory vest & green tie',
      'upperClothing',
    ],
    ['alex_charcoal', 'alex_charcoal_v2', 'charcoal', 'Charcoal plaid overshirt', 'upperClothing'],
    ['alex_gakuran', 'alex_gakuran_v2', 'gakuran', 'Gakuran with white shirt', 'upperClothing'],
    ['alex_hoodie', 'alex_hoodie_v2', 'hoodie', 'Black pullover hoodie', 'upperClothing'],
    ['alex_trousers', 'alex_trousers_v2', 'trousers', 'Relaxed charcoal trousers', 'lowerClothing'],
    ['alex_crew_tee', 'alex_shorts_v2', 'shorts', 'Black shorts', 'lowerClothing'],
  ] as const;
  const assets = variants.map(([source, id, file, name, category]) => {
    const base = records.find(a => a.id === source && a.version === '1.0.0')!;
    // Keep the academy vest on its original v2 model and wardrobe thumbnail.
    const revisedTop = category === 'upperClothing' && file !== 'academy_shirt';
    const path = '/assets/alex-preview/' + (revisedTop || file === 'trousers' ? 'upper-r1/' : '') + file;
    return {
      ...base,
      id,
      name,
      category,
      version: '2.0.0',
      compatibleBodies: ['body_male_alex_v2@2.0.0'],
      modelUrl: path + '.glb',
      thumbnailUrl: revisedTop
        ? path + '-icon.png'
        : id === 'alex_shorts_v2'
          ? '/assets/clothing/male/baseShorts.png'
          : base.thumbnailUrl,
      supportedMorphs: ['academy_shirt', 'charcoal', 'trousers'].includes(file)
        ? base.supportedMorphs
        : [...base.supportedMorphs, 'neckThickness'],
      assetQuality: 'temporary_dev' as const,
      limitations: [
        'Preview, in review. The lean body and fitted outfit are not yet StyleGuard-approved.',
      ],
    };
  });
  const retired = new Set<string>(variants.map(([source]) => source))
  const current = records.filter(a => !retired.has(a.id)).map(asset => {
    if (asset.id === 'anya_low_twins' || (asset.version === '2.0.0' && asset.gender.includes('female')))
      return { ...asset, compatibleBodies: ['body_female_anya_v2@2.0.0'] }
    return asset
  })
  const catalog = new Map(current.map(item => [item.id + '@' + item.version, item]))
  for (const record of wardrobe) {
    const item = { ...record }
    delete item.previewSource
    catalog.set(item.id + '@' + item.version, item as AssetMetadata)
  }
  return [...assets, ...catalog.values()]
}
