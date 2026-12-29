const jointRegion = (name: string) => /shoulder|elbow|wrist|jaw|knee|hip|ankle/i.test(name)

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
  positions: Float32Array | Float64Array
  indices: Uint32Array
  regions?: readonly string[]
  time?: number
  animation?: string
  reference?: string
  bodyType?: string
  headAsset?: string
  // Optional independently transported reference normals for rigid rotation.
  transportedNormals?: Float32Array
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
  const distance = (p: SurfaceFrame['positions'], a: number, b: number) =>
    Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!)
  let peak = 0,
    drift = 0,
    minRatio = Infinity,
    maxRatio = 0,
    edges = 0
  const compatible =
    base.length % 3 === 0 &&
    neutral.indices.length % 3 === 0 &&
    base.every(Number.isFinite) &&
    neutral.indices.every((i) => i < base.length / 3) &&
    (!neutral.regions || neutral.regions.length === base.length / 3) &&
    [...frames, restored].every(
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
  const failures = new Map<string, ReturnType<typeof measure>>()
  const strains: number[] = []
  let minArea = Infinity,
    maxArea = 0
  const cross = (p: SurfaceFrame['positions'], a: number, b: number, c: number) => {
    const x = p[b]! - p[a]!,
      y = p[b + 1]! - p[a + 1]!,
      z = p[b + 2]! - p[a + 2]!
    const u = p[c]! - p[a]!,
      v = p[c + 1]! - p[a + 1]!,
      w = p[c + 2]! - p[a + 2]!
    return [y * w - z * v, z * u - x * w, x * v - y * u] as const
  }
  const joints = neutral.regions?.map(jointRegion)
  for (const [frame, f] of frames.entries()) {
    const fail = (kind: string, i: number, region: string, value: number, limits: number[]) => {
      const key = kind + region
      if (!failures.has(key))
        failures.set(
          key,
          measure('presence.' + kind, 'fail', 'Outside regional limits', {
            id,
            frame,
            region,
            time: f.time,
            animation: f.animation,
            reference: f.reference,
            bodyType: neutral.bodyType,
            headAsset: neutral.headAsset,
            vertices: Array.from(f.indices.slice(i - (i % 3), i - (i % 3) + 3)),
            value,
            limits,
          }),
        )
    }
    for (let i = 0; i < f.indices.length; i++) {
      const a = f.indices[i]! * 3,
        b = f.indices[i % 3 === 2 ? i - 2 : i + 1]! * 3
      const region = neutral.regions?.[a / 3] ?? 'surface'
      const end = neutral.regions?.[b / 3] ?? 'surface'
      const joint = joints?.[a / 3] && joints[b / 3]
      const lo = joint ? 0.6 : 0.8,
        hi = joint ? 1.5 : 1.25
      if (i % 3 === 0) {
        const c = f.indices[i + 2]! * 3
        const area = Math.hypot(...cross(base, a, b, c))
        if (area > 1e-11) {
          const n = cross(f.positions, a, b, c)
          const ratio = Math.hypot(...n) / area
          minArea = Math.min(minArea, ratio)
          maxArea = Math.max(maxArea, ratio)
          // A triangle crossing a boundary must satisfy all three regions,
          // regardless of which corner the exporter listed first.
          const strict = !joint || !joints?.[c / 3]
          const min = strict ? 0.8 ** 2 : 0.6 ** 2
          const max = strict ? 1.25 ** 2 : 1.5 ** 2
          if (ratio < min || ratio > max) {
            const regions = [region, end, neutral.regions?.[c / 3] ?? 'surface'].sort()
            fail('area', i, regions.join('/'), ratio, [min, max])
          }
          if (f.transportedNormals) {
            const dot = n.reduce((s, v, k) => s + v * f.transportedNormals![i + k]!, 0)
            if (!(dot > 0)) fail('inversion', i, region, dot, [0])
          }
        }
      }
      const before = distance(base, a, b)
      if (before < 1e-7) continue
      const ratio = distance(f.positions, a, b) / before
      if (ratio < lo || ratio > hi) fail('strain', i, [region, end].sort().join('/'), ratio, [lo, hi])
      minRatio = Math.min(minRatio, ratio)
      maxRatio = Math.max(maxRatio, ratio)
      strains.push(Math.abs(ratio - 1))
      edges++
    }
  }
  strains.sort((a, b) => a - b)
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
      edges && Number.isFinite(minArea) && !failures.size ? 'pass' : 'fail',
      'Regional edge and triangle area limits.',
      { id, minRatio, maxRatio, edges, minArea, maxArea, p99: strains[Math.floor(edges * 0.99)] },
    ),
    ...failures.values(),
  ]
}

export interface FacialSample {
  time: number
  // Landmark distances use metres in head space. Coverage is normalized.
  eyelidLeak?: number
  lashSeparation?: number
  browSeparation?: number
  lipGap?: number
  lipInversion?: boolean
  teethPenetration?: number
  eyePenetration?: number
  cornerSeparation?: number
  closureRequested: boolean
  sealRequested: boolean
}

export function facialContact(id: string, frames: FacialSample[]) {
  const issues: ReturnType<typeof measure>[] = []
  if (!frames.length) return [measure('presence.face.samples', 'fail', 'Missing facial samples', id)]
  for (const f of frames) {
    const check = (key: keyof FacialSample, limit: number) => {
      const value = f[key]
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > limit)
        issues.push(
          measure(
            'presence.face.' + key,
            'fail',
            'Missing or invalid facial contact measurement',
            { id, time: f.time, value },
            limit,
          ),
        )
    }
    if (f.closureRequested) check('eyelidLeak', 0)
    if (f.sealRequested) check('lipGap', 0.0001)
    for (const key of [
      'lashSeparation',
      'browSeparation',
      'cornerSeparation',
      'teethPenetration',
      'eyePenetration',
    ] as const)
      check(key, 0)
    if (f.lipInversion !== false)
      issues.push(
        measure('presence.face.lips', 'fail', 'Lip orientation missing or inverted', { id, time: f.time }),
      )
  }
  return issues.length ? issues : [measure('presence.face.contact', 'pass', 'Measured facial contact', id)]
}
