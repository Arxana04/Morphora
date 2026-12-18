import { issue, rule } from '../shared-types/index.ts'

// This is a technical check. Only the existing publication process can approve an asset.
export const portableExport = rule('export.integrity', 'Check portable GLB declarations', ({ doc }) => {
  const root = doc.getRoot(),
    nodes = root.listNodes()
  const records = nodes.map((n) => n.getExtras().morphora).filter((m) => m !== undefined)
  if (!records.length) return [issue('export.integrity', 'skipped', 'No portable descriptor')]
  const meta = records[0]
  if (records.length !== 1 || !meta || typeof meta !== 'object' || Array.isArray(meta))
    return [issue('export.integrity', 'fail', 'Ambiguous export metadata')]
  const data = meta as Record<string, unknown>
  const slots = new Set(nodes.map((n) => n.getExtras().morphoraSlot))
  const joints = new Set(root.listSkins().flatMap((s) => s.listJoints().map((n) => n.getName())))
  const clips = root.listAnimations().map((a) => a.getName())
  const rig = data.rig as { bones?: Record<string, unknown> } | undefined
  const assets = data.assets
  const valid =
    Array.isArray(assets) &&
    assets.length > 0 &&
    assets.every(
      (a) =>
        a &&
        typeof a.sha256 === 'string' &&
        /^[a-f0-9]{64}$/.test(a.sha256) &&
        (a.slot === 'motion' || slots.has(a.slot)) &&
        (data.mode === 'review' || a.approval === 'approved'),
    )
  return [
    issue(
      'export.integrity',
      data.version === '1.0.0' && valid && slots.has('body') ? 'pass' : 'fail',
      'Exact source hashes and component slots',
    ),
    issue(
      'export.rig',
      rig?.bones &&
        joints.size &&
        Object.values(rig.bones).every((n) => typeof n === 'string' && joints.has(n))
        ? 'pass'
        : 'fail',
      'Declared joints must be bound',
    ),
    issue(
      'export.animation',
      JSON.stringify(data.animations) === JSON.stringify(clips) ? 'pass' : 'fail',
      'Declared clip list',
      clips,
      data.animations,
    ),
    issue(
      'export.visual',
      'review_required',
      'Review the original and imported appearance under matched rendering profiles.',
    ),
  ]
})
