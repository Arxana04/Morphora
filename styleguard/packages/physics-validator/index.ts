import { layerCoverage } from './clearance.ts'
import { rule, issue, type ValidationIssue } from '../shared-types/index.ts'
import { limits } from './clips.ts'
import { motion, flags, type Run } from './motion.ts'

export const physics = rule(
  'physics',
  'Spring references, animated contacts and deformation',
  async (c) => {
    const g = c.json,
      e = g.extensions?.VRMC_springBone,
      legacy = g.extensions?.VRM?.secondaryAnimation
    const springs = e?.springs ?? legacy?.boneGroups ?? [],
      colliders = e?.colliders ?? legacy?.colliderGroups ?? [],
      groups = e?.colliderGroups ?? legacy?.colliderGroups ?? []
    const valid = (i: number, a: any[]) => Number.isInteger(i) && i >= 0 && i < a.length
    const finite = (x: any) => typeof x === 'number' && Number.isFinite(x)
    const vector = (v: any) => Array.isArray(v) && v.length === 3 && v.every(finite)
    const positive = (x: any) => finite(x) && x >= 0
    const has = springs.length > 0
    const badShape = (s: any) =>
      !s || !positive(s.radius) || (s.offset !== undefined && !vector(s.offset))
    const assigned = new Set<number>()
    const invalid =
      has !== (c.meta?.physicsProfile === 'spring-bone') ||
      !!(e && legacy?.boneGroups?.length) ||
      (e &&
        has &&
        (!g.extensionsUsed?.includes('VRMC_springBone') ||
          !['1.0', '1.0-beta'].includes(e.specVersion))) ||
      colliders.some((x: any) => {
        if (!valid(x.node, g.nodes)) return true
        if (!e)
          return x.colliders?.some(
            (s: any) => !positive(s.radius) || !['x', 'y', 'z'].every((k) => finite(s.offset?.[k])),
          )
        const shape = x.shape
        return (
          !shape ||
          !!shape.sphere === !!shape.capsule ||
          badShape(shape.sphere ?? shape.capsule) ||
          (shape.capsule && !vector(shape.capsule.tail))
        )
      }) ||
      groups.some(
        (x: any) =>
          e && (!Array.isArray(x.colliders) || x.colliders.some((i: number) => !valid(i, colliders))),
      ) ||
      springs.some((s: any) => {
        const joints = e ? s.joints : s.bones?.map((node: number) => ({ ...s, node }))
        if (
          !joints?.length ||
          (e && joints.length < 2) ||
          s.colliderGroups?.some((i: number) => !valid(i, groups)) ||
          (s.center != null && !(!e && s.center === -1) && !valid(s.center, g.nodes))
        )
          return true
        return joints.some((j: any, k: number) => {
          if (!valid(j.node, g.nodes) || assigned.has(j.node)) return true
          if (e && k > 0 && !g.nodes[joints[k - 1].node].children?.includes(j.node)) return true
          if (!e || k < joints.length - 1) assigned.add(j.node)
          const gravity = j.gravityDir
          return (
            !positive(j.dragForce ?? 0) ||
            j.dragForce > 1 ||
            !positive(j.stiffness ?? j.stiffiness ?? 0) ||
            !positive(j.hitRadius ?? 0) ||
            !positive(j.gravityPower ?? 0) ||
            (gravity !== undefined &&
              !(e ? vector(gravity) : ['x', 'y', 'z'].every((k) => finite(gravity[k]))))
          )
        })
      })
    const out: ValidationIssue[] = [
      ...(c.motion && c.meta?.category === 'body' ? layerCoverage(g.nodes ?? []) : []),
      issue(
        'physics.metadata',
        !c.meta ? 'skipped' : invalid ? 'fail' : 'pass',
        'Spring profile, chains, colliders and parameter ranges',
        { springs: springs.length, colliders: colliders.length },
        c.meta?.physicsProfile,
        'Check profile, spring hierarchy, references, collider shapes and numeric ranges.',
      ),
    ]
    const triangles = c.surfaces.reduce(
      (n, s) => n + (s.geometry.index?.count ?? s.geometry.attributes.position.count) / 3,
      0,
    )
    const skip = !c.motion
      ? 'Motion tests were not requested.'
      : invalid || !c.meta || c.blocked
        ? 'Resolve technical errors before motion testing.'
        : triangles > limits.maxTriangles || assigned.size > limits.maxSpringJoints
          ? 'Motion safety budget exceeded.'
          : undefined
    if (skip) {
      out.push(issue('physics.motion', 'skipped', skip, undefined, undefined, undefined, 'info'))
      if (c.motion && !invalid && !c.blocked)
        out.push(
          issue(
            'physics.coverage',
            'review_required',
            skip,
            { triangles, joints: assigned.size },
            limits,
            'Split the submission into smaller modules.',
            'warning',
          ),
        )
      return out
    }
    const checks = await motion(c)
    const runs = checks.map((x) => x.measuredValue as Run)
    const frames = runs.flatMap((x) => x.frames)
    const flagged = checks.filter((x) => x.status !== 'pass').length
    const summary = {
      presets: c.meta!.bodyTypes.length,
      clips: runs.length,
      frames: frames.length,
      flaggedClips: flagged,
      flaggedFrames: frames.filter((f) => flags(f).length).length,
      modeledFrames: frames.filter((f) => f.modeled).length,
      skinFrames: frames.filter((f) => f.skin).length,
      shortsFrames: frames.filter((f) => f.layer).length,
      selfFrames: frames.filter((f) => f.self).length,
      stretchFrames: frames.filter((f) => f.stretched).length,
      collapseFrames: frames.filter((f) => f.collapsed).length,
      maxEdgeRatio: Math.max(...frames.map((f) => f.maxStretch)),
      maxDriftMm: Math.max(...frames.map((f) => f.driftMm)),
      incompleteFrames: frames.filter((f) => !f.complete).length,
      steps: runs.reduce((n, r) => n + r.steps, 0),
      springJoints: runs[0]?.springJoints,
    }
    out.push(
      issue(
        'physics.motion',
        flagged ? 'review_required' : 'pass',
        frames.length + ' animated samples · ' + flagged + ' flagged clip runs',
        summary,
        undefined,
        'Inspect the motion timeline for flagged frames.',
        'info',
      ),
      ...checks,
    )
    out.push(
      issue(
        'physics.simulation',
        has
          ? frames.some((f) => (f.springDegrees ?? 0) > limits.maxSpringAngleDeg)
            ? 'fail'
            : 'pass'
          : 'skipped',
        has ? 'VRM spring integration and angular stability' : 'No spring chains declared.',
        has ? summary : undefined,
        limits.maxSpringAngleDeg,
        'Inspect large joint steps, spring damping and collider placement.',
        has ? 'warning' : 'info',
      ),
    )
    return out
  },
)
physics.version = limits.version
