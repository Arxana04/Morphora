import { issue, rule, materials } from '../shared-types/index.ts'
export const material = rule('material', 'Profile, texture and shading checks', (c) => {
  const g = c.json,
    meta = c.meta,
    root = c.doc.getRoot()
  const out = [],
    sizes = root.listTextures().map((t) => t.getSize()),
    textures = g.textures?.length ?? 0
  out.push(
    issue(
      'material.resources',
      textures > materials.maxTextures ||
        root.listMaterials().length > c.standard.maxMaterials ||
        sizes.some((s) => s && Math.max(...s) > materials.recommendedSize)
        ? 'fail'
        : 'pass',
      'Material and texture budgets',
      { textures, sizes, count: root.listMaterials().length },
      {
        textures: materials.maxTextures,
        materials: c.standard.maxMaterials,
        maxSize: materials.recommendedSize,
      },
      'Atlas related maps and reduce texture resolution.',
      'warning',
    ),
  )
  if (!meta) return [...out, issue('material.profile', 'skipped', 'No validated profile.')]
  const roles = new Map<number, Set<string>>()
  for (const [i, m] of (g.materials ?? []).entries()) {
    const name = m.name || 'material-' + i,
      profile = meta.materialProfile === 'mixed' ? meta.materialProfiles?.[name] : meta.materialProfile
    const limit = materials.profiles[profile as keyof typeof materials.profiles]
    const p = m.pbrMetallicRoughness ?? {},
      metal = p.metallicFactor ?? 1,
      rough = p.roughnessFactor ?? 1,
      alpha = m.alphaMode ?? 'OPAQUE',
      emission = m.emissiveFactor ?? [0, 0, 0],
      extensions = Object.keys(m.extensions ?? {})
    const toon =
      extensions.includes('VRMC_materials_mtoon') ||
      extensions.includes('KHR_materials_unlit') ||
      g.extensions?.VRM?.materialProperties?.[i]?.shader === 'VRM/MToon'
    const problems = []
    if (!limit || typeof limit[0] !== 'number') problems.push('Assign a known profile to each material.')
    else if (!toon && (metal > limit[0] || rough < limit[1]))
      problems.push('Lower metallic or increase roughness to meet the profile.')
    if (alpha === 'BLEND' && !['transparent', 'emissive'].includes(profile ?? ''))
      problems.push('Use opaque or alpha mask where possible.')
    if (emission.some((x: number) => x > 0) && !['emissive', 'eyes'].includes(profile ?? ''))
      problems.push('Disable unintended emission.')
    if (m.normalTexture && ['skin', 'hair'].includes(profile ?? ''))
      problems.push('Review surface detail and remove noisy normals.')
    for (const [role, slots] of [
      ['sRGB', [p.baseColorTexture, m.emissiveTexture]],
      ['linear', [m.normalTexture, m.occlusionTexture, p.metallicRoughnessTexture]],
    ] as const)
      for (const t of slots)
        if (t) {
          const id = g.textures[t.index].source
          const seen = roles.get(id) ?? new Set()
          seen.add(role)
          roles.set(id, seen)
        }
    const exception = Object.hasOwn(meta.exceptions ?? {}, name) ? meta.exceptions![name] : undefined
    out.push(
      issue(
        'material.profile',
        problems.length ? (exception ? 'review_required' : 'fail') : 'pass',
        problems.join(' ') || 'Material within profile',
        {
          profile,
          metal,
          rough,
          alpha,
          emission,
          extensions,
          normal: !!m.normalTexture,
          toon,
          exception,
        },
        limit,
        problems.join(' ') || undefined,
        exception ? 'warning' : 'error',
        name,
      ),
    )
    if (profile === 'hair' && !toon)
      out.push(
        issue(
          'material.toon',
          'fail',
          'Hair uses ordinary PBR.',
          undefined,
          undefined,
          'Verify shading in the production preview or supply MToon.',
          'warning',
          name,
        ),
      )
  }
  if (
    !g.materials?.length ||
    g.meshes.some((m: any) => m.primitives.some((p: any) => p.material == null))
  )
    out.push(
      issue(
        'material.assignment',
        'fail',
        'Implicit default material.',
        undefined,
        undefined,
        'Assign explicit materials to all primitives.',
      ),
    )
  out.push(
    issue(
      'material.color-space',
      [...roles.values()].some((r) => r.size > 1) ? 'fail' : 'pass',
      'Texture usage by image index',
      Object.fromEntries([...roles].map(([k, v]) => [k, [...v]])),
      undefined,
      'Separate color textures from linear data maps.',
      'warning',
    ),
  )
  return out
})
