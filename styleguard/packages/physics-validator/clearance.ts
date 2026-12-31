import { issue } from '../shared-types/index.ts'

type Row = { slot: string; samples: number; penetrations: number; residualMm: number; singular: number }
type Frame = { f: number; result: Row[] }
export type DressedMotion = Record<string, Frame[]>

// The large-model physics budget still applies. A skipped simulation is
// never evidence that an assembled character has safe garment clearance.
export function layerCoverage(nodes: { extras?: { morphoraSlot?: string; layer?: string } }[]) {
  const slots = nodes.map((n) => n.extras?.morphoraSlot ?? n.extras?.layer)
  const layers = slots.filter((slot) => slot === 'upperClothing' || slot === 'lowerClothing')
  if (!layers.length) return []
  return [
    issue(
      'physics.dressedCoverage',
      'review_required',
      'Verify each equipped layer on the posed character. Static rig checks cannot certify clearance.',
      layers,
      undefined,
      'Run the dressed AniGuard sweep and inspect the visible skin and attachments.',
      'warning',
    ),
  ]
}

export function validateClearance(data: DressedMotion, motions: string[], slots: string[]) {
  const failures: string[] = []
  let count = 0
  if (!motions.length || !slots.length) failures.push('Missing coverage contract')
  for (const name of motions) {
    const frames = data[name] ?? []
    if (frames.length < 7 || frames[0]?.f !== 0 || frames.at(-1)!.f < 1)
      failures.push(name + ' incomplete')
    for (const [i, frame] of frames.entries()) {
      count++
      if (!Number.isFinite(frame.f) || (i && frame.f <= frames[i - 1].f))
        failures.push(name + ' invalid time')
      for (const slot of slots)
        if (!frame.result.some((r) => r.slot === slot)) failures.push(name + ' missing ' + slot)
      for (const row of frame.result) {
        if (
          !Number.isSafeInteger(row.samples) ||
          row.samples <= 0 ||
          row.singular !== 0 ||
          row.penetrations !== 0 ||
          !Number.isFinite(row.residualMm) ||
          row.residualMm < 0 ||
          row.residualMm > 1
        )
          failures.push(name + ' ' + frame.f + ' ' + row.slot)
      }
    }
  }
  return issue(
    'physics.dressedClearance',
    failures.length ? 'fail' : 'pass',
    'Sampled skin and registered attachment contacts in posed space.',
    { count, failures },
    'No penetrations over 1 mm',
    'Review affected frames and refit the garment.',
  )
}
