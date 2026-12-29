function measure(
  ruleId: string,
  status: 'pass' | 'fail',
  message: string,
  measuredValue: unknown,
  expectedValue?: number,
) {
  return { ruleId, status, message, measuredValue, expectedValue }
}

export interface SurfaceFrame {
  positions: Float32Array
  indices: Uint32Array
}

/** Compare the same exported vertices after skinning. Masks may differ between
 * outfits, so callers need a new neutral capture after every assembly change. */
export function animatedSurface(
  id: string,
  neutral: SurfaceFrame,
  frames: SurfaceFrame[],
  restored: SurfaceFrame,
) {
  const base = neutral.positions
  const distance = (p: Float32Array, a: number, b: number) =>
    Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!)
  let peak = 0,
    drift = 0,
    minRatio = Infinity,
    maxRatio = 0,
    edges = 0
  const compatible = [...frames, restored].every(
    (f) =>
      f.positions.length === base.length &&
      f.positions.every(Number.isFinite) &&
      f.indices.length === neutral.indices.length &&
      f.indices.every((v, i) => v === neutral.indices[i]),
  )
  if (!compatible || !base.length || !frames.length)
    return [measure('presence.retarget', 'fail', 'Missing or incompatible animated samples', id)]
  for (let i = 0; i < base.length; i++) {
    drift = Math.max(drift, Math.abs(base[i]! - restored.positions[i]!))
    for (const f of frames) peak = Math.max(peak, Math.abs(f.positions[i]! - base[i]!))
  }
  for (const f of frames) {
    for (let i = 0; i < f.indices.length; i++) {
      const a = f.indices[i]! * 3,
        b = f.indices[i % 3 === 2 ? i - 2 : i + 1]! * 3
      const before = distance(base, a, b)
      if (before < 1e-5) continue
      const ratio = distance(f.positions, a, b) / before
      minRatio = Math.min(minRatio, ratio)
      maxRatio = Math.max(maxRatio, ratio)
      edges++
    }
  }
  return [
    measure(
      'presence.identity',
      drift <= 1e-6 ? 'pass' : 'fail',
      'Maximum residual after releasing the pose in metres',
      { id, drift },
      1e-6,
    ),
    measure(
      'presence.motion',
      peak > 1e-5 ? 'pass' : 'fail',
      'Maximum displacement component across posed samples',
      { id, peak },
    ),
    measure(
      'presence.edges',
      edges && Number.isFinite(maxRatio) && minRatio > 0 ? 'pass' : 'fail',
      'Noncollapsed skinned edges. Inspect extrema for stretch and pinching.',
      { id, minRatio, maxRatio, edges },
    ),
  ]
}
