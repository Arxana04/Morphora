import { rule, issue } from '../shared-types/index.ts'

const profiles = [
  'rigidShort',
  'short',
  'medium',
  'long',
  'ponytail',
  'twins',
  'braid',
  'bun',
  'decorative',
]
const builtIn: Record<string, string> = {
  mat_hair_alex: 'short',
  mat_hair_anya: 'medium',
  mat_hair_violet_twins: 'twins',
}
const review = {
  hairline: "Compare exposed forehead and temple contours with observed skin contact. Reject rounded substitutions, floating roots, gaps and unwanted bangs.",
  croppedVolume: "Inspect regional growth and density in clay and wireframe. Reject needle locks, helmet coverage, broken normals and noisy highlights.",
  rootStability: 'Track scalp, hairline and tie positions relative to the animated head.',
  restShapePreservation: 'Compare the settled mesh with its authored rest shape.',
  segmentLength: 'Measure maximum length error along each constrained chain.',
  angularLimits: 'Measure the largest segment angle under a strong gust.',
  windResponse: 'Capture stillness, build-up, sustained breeze, decay and recovery.',
  windDirection: 'Reverse world wind and compare signed tip displacement.',
  inertia: 'Capture acceleration, stopping, turning, jumping and landing.',
  damping: 'Measure the decreasing amplitude after a gust.',
  settling: 'Record residual tip velocity after recovery.',
  frameRateIndependence: 'Compare seeded motion at 30, 60 and 120 FPS and after a tab pause.',
  faceCollision: 'Inspect face, ear and eye clearance through the head-turn range.',
  clothingCollision: 'Record supported collar and hood proxies and unsupported combinations.',
  selfCollision: 'Inspect independent tails and adjacent locks during turns.',
  outlineSynchronization:
    'Compare silhouette and hull in front, three-quarter, side and rear views.',
  normalConsistency: 'Check cel bands and highlights under moving lights.',
  cameraOrbitStability: 'Orbit a still character in zero wind and compare local vertex positions.',
  performance: 'Record CPU time and draw cost with multiple avatars at near and far distances.',
  exportCompatibility:
    'Reimport the neutral GLB, inspect skin weights and reattach a compatible wind provider.',
}
export const hairAnimation = rule(
  'hair.animation',
  'Inspect hair motion inputs and request simulation evidence',
  (c) => {
    const nodes = c.doc.getRoot().listNodes()
    const evidence: unknown[] = []
    const errors: string[] = []
    for (const mesh of c.doc.getRoot().listMeshes()) {
      const node = nodes.find((n) => n.getMesh() === mesh)
      const config = (node?.getExtras().hairAnimation ?? mesh.getExtras().hairAnimation) as
        { profile?: string; enabled?: boolean } | undefined
      for (const prim of mesh.listPrimitives()) {
        const material = prim.getMaterial()?.getName() ?? ''
        if (!config && !/hair/i.test(material) && c.category !== 'hair') continue
        const profile = config?.profile ?? builtIn[material]
        const pos = prim.getAttribute('POSITION')
        const mask = prim.getAttribute('_HAIRFLEX')
        const count = pos?.getCount() ?? 0
        let roots = 0,
          tips = 0
        if (mask) {
          for (let i = 0; i < mask.getCount(); i++) {
            const value = mask.getScalar(i)
            if (value === 0) roots++
            if (value >= 0.95) tips++
            if (!Number.isFinite(value) || value < 0 || value > 1) {
              errors.push('Invalid flexibility value')
              break
            }
          }
          if (!roots || !tips || mask.getCount() !== count || mask.getType() !== 'SCALAR')
            errors.push('Incomplete root-to-tip mask')
        }
        let parent = node,
          attached = !!node
            ?.getSkin()
            ?.listJoints()
            .some((j) => j.getName() === 'Head')
        while (parent) {
          if (parent.getName() === 'Head') attached = true
          parent = parent.getParentNode() ?? undefined
        }
        evidence.push({
          mesh: mesh.getName(),
          profile,
          count,
          roots,
          tips,
          attached,
          indexed: !!prim.getIndices(),
          normals: prim.getAttribute('NORMAL')?.getCount(),
        })
        if (!profile || !profiles.includes(profile) || config?.enabled === false)
          errors.push('Missing or disabled motion profile')
        if (!attached) errors.push('Missing head attachment')
        if (!prim.getIndices() || !count || prim.getAttribute('NORMAL')?.getCount() !== count)
          errors.push('Missing indices or matching normals')
        if (!builtIn[material] && !mask)
          errors.push('Custom hairstyle needs authored root and tip weights')
      }
    }
    if (!evidence.length)
      return [issue('hair.animation.inputs', 'skipped', 'No hair surface in this asset.')]
    return [
      issue(
        'hair.animation.inputs',
        errors.length ? 'fail' : 'pass',
        'Hair attachment, profile, topology and flexibility streams',
        { evidence, errors },
        undefined,
        'Bind hair to Head, supply indexed normals and declare a supported profile with a scalar _HAIRFLEX stream.',
        'warning',
      ),
      ...Object.entries(review).map(([id, message]) =>
        issue('hair.animation.' + id, 'review_required', message),
      ),
    ]
  },
  ['hair', 'body', 'head'],
)
