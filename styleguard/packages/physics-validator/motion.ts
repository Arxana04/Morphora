import { fittingBody, poseBody } from '../garment-fitting/body.ts'
import { zone } from '../anatomy-validator/fabric.ts'
import { Vector3, Matrix4 } from 'three'
import {
  issue,
  preset,
  sha,
  type ValidationContext,
  type ValidationIssue,
} from '../shared-types/index.ts'
import { contacts, type ContactEvidence } from '../compatibility-validator/contacts.ts'
import {
  cast,
  coords,
  vertices,
  nearest,
  limits as anatomy,
  type Point,
} from '../anatomy-validator/spatial.ts'
import { limits, duration } from './clips.ts'
import { jointSuite, articulationPoses } from './jointPoses.ts'
import { deform, mount, scene } from './scene.ts'
import { metrics } from './metrics.ts'

export interface Sample extends ReturnType<ReturnType<typeof metrics>> {
  time: number
  modeled?: number
  skin: number | null
  layer: number | null
  self: number
  complete: boolean
  hits: {
    kind: string
    point: Point
    triangle: number
    otherTriangle: number
    draw: number
    otherDraw: number
    region: string
  }[]
  regions: Record<string, number>
  deepHair?: { sampled: number; deep: number; depthMm: number; point?: Point }
  springDegrees?: number
  springPose?: number[][]
}
export type Run = {
  preset: string
  name: string
  source: string
  sha256?: string
  frames: Sample[]
  springJoints: number
  steps: number
}
export const flags = (f: Sample) => [
  ...(f.skin ? ['skin'] : []),
  ...(f.layer ? ['shorts'] : []),
  ...(f.self ? ['self'] : []),
  ...(f.deepHair?.deep ? ['embedded hair'] : []),
  ...(f.stretched ? ['stretch'] : []),
  ...(f.collapsed ? ['collapse'] : []),
  ...(f.shoulderVolumeEstimate?.some((v) => v.ratio < 0.85) ? ['shoulder volume estimate'] : []),
  ...(Object.values(f.strain).some((r) => r.minimum < limits.collapseRatio)
    ? ['edge compression']
    : []),
  ...(f.driftMm > limits.anchorDriftMm ? ['anchor'] : []),
  ...((f.hairDisplacementMm ?? 0) > limits.hairDisplacementMm ? ['displacement'] : []),
  ...((f.springDegrees ?? 0) > limits.maxSpringAngleDeg ? ['spring'] : []),
  ...(!f.complete ? ['incomplete'] : []),
]
export async function runPreset(c: ValidationContext, id: string, data: Uint8Array) {
  const ref = preset(id)!,
    meta = c.meta!,
    rigid = !c.surfaces.some((s) => s.skinned),
    replacement = c.category === 'body'
  const base = await scene(data, ref),
    asset = await scene(c.bytes!, ref, meta.physicsProfile === 'spring-bone')
  const skin = deform(base.group, (n) => n === 'mat_body_skin')
  const bones: Record<string, number[]> = {}
  base.group.traverse((o) => {
    bones[o.name] = o.matrixWorld.toArray()
  })
  const proxy = ['upper-clothing', 'lower-clothing', 'footwear'].includes(c.category)
    ? fittingBody({ bones }, ref, skin.items)
    : undefined
  const updateProxy = proxy && poseBody(proxy, base.group)
  const regionAtRest = zone({ bones })
  const shorts = deform(
    base.group,
    (n) => c.category === 'upper-clothing' && n === 'mat_outfit_shorts',
  )
  const socket = rigid ? mount(base.group, asset.group, meta.sockets[0]) : undefined
  base.group.updateMatrixWorld(true)
  const manager = asset.manager
  const joints = Array.from(manager?.joints ?? [])
  if (
    meta.physicsProfile === 'spring-bone' &&
    (!joints.length || joints.length > limits.maxSpringJoints)
  )
    throw Error('Spring runtime could not initialize a bounded joint chain')
  const springNodes = joints.map((j) => asset.parser.associations.get(j.bone)?.nodes)
  if (springNodes.some((i) => i === undefined))
    throw Error('Spring joint is outside the active scene')
  manager?.setInitState()
  const cloth = deform(asset.group, () => true)
  const probes = metrics(cloth.items, base.group, c.category, socket)
  const head = base.group.getObjectByName('Head')!,
    left = base.group.getObjectByName('LeftEye')!,
    right = base.group.getObjectByName('RightEye')!
  const restHead = head.matrixWorld.clone()
  const eyeY = left.getWorldPosition(new Vector3()).y
  const headY = head.getWorldPosition(new Vector3()).y
  const arms = base.group.getObjectByName('LeftUpperArm')!.getWorldPosition(new Vector3()).x
  const hips = base.group.getObjectByName('Hips')!.getWorldPosition(new Vector3()).y
  const foot = base.group.getObjectByName('LeftFoot')!.getWorldPosition(new Vector3()).y + 0.025
  // On open head meshes, four short opposing rays provide a conservative
  // indication of embedded hair. Long rays could hit a raised arm.
  const probesHair: { draw: number; index: number }[] = []
  if (c.category === 'hair')
    cloth.items.forEach(({ geometry }, draw) =>
      vertices(geometry, (_, index) => probesHair.push({ draw, index })),
    )
  function checkDepth() {
    const inv = new Matrix4().copy(head.matrixWorld).invert().premultiply(restHead)
    const directions = [
      new Vector3(1, 0, 0),
      new Vector3(-1, 0, 0),
      new Vector3(0, 0, 1),
      new Vector3(0, 0, -1),
    ].map((v) => v.transformDirection(head.matrixWorld))
    const stats: NonNullable<Sample['deepHair']> = { sampled: 0, deep: 0, depthMm: 0 }
    const stride = Math.max(1, Math.ceil(probesHair.length / limits.hairSamples))
    for (let i = 0; i < probesHair.length; i += stride) {
      const { index, draw } = probesHair[i]
      p.fromBufferAttribute(cloth.items[draw].geometry.attributes.position, index)
      tmp.copy(p).applyMatrix4(inv)
      if (
        tmp.y < headY - 0.08 ||
        tmp.y > headY + 0.25 ||
        Math.abs(tmp.x) > 0.12 ||
        Math.abs(tmp.z) > 0.14
      )
        continue
      stats.sampled++
      if (
        !directions.every((v) => {
          const q = cast(skin.items, p, v)
          return q && q.distanceTo(p) < 0.24
        })
      )
        continue
      const n = nearest(skin.items, p)
      if (!n || n.gap <= anatomy.deepIntrusion) continue
      stats.deep++
      if (n.gap > stats.depthMm) {
        stats.depthMm = n.gap
        stats.point = coords(p)
      }
    }
    return stats
  }
  const eyes = [left, right].map((o) => o.getWorldPosition(new Vector3()))
  // Classify by the original skin triangle so an arm crossing the chest stays an arm.
  const original = skin.items.map((s) => s.geometry.attributes.position.clone())
  const p = new Vector3(),
    tmp = new Vector3()
  function region(_: Vector3, draw: number, tri: number) {
    const idx = skin.items[draw].geometry.index
    p.set(0, 0, 0)
    for (let i = 0; i < 3; i++)
      p.add(tmp.fromBufferAttribute(original[draw], idx?.getX(tri * 3 + i) ?? tri * 3 + i))
    p.multiplyScalar(1 / 3)
    if (p.y >= headY) {
      if (p.z > 0.04 && eyes.some((e) => Math.hypot(e.x - p.x, e.y - p.y) < 0.021)) return 'eye'
      return p.y > eyeY + 0.032 || p.z < restHead.elements[14] ? 'scalp' : 'face'
    }
    const side = p.x > 0 ? 'left' : 'right'
    if (p.y < headY && p.y > headY - 0.11 && Math.abs(p.x) < arms * 0.55) return 'neck'
    if (p.y < foot) return side + ' foot'
    if (Math.abs(p.x) > arms * 0.73 && p.y > hips - 0.27)
      return side + (p.y > headY - 0.15 ? ' shoulder' : ' arm')
    return p.y < hips - 0.05 ? side + ' leg' : 'torso'
  }
  const results: ValidationIssue[] = []
  for (const { clip, source, sha256, samples } of jointSuite(
    id,
    ['body', 'upper-clothing', 'lower-clothing'].includes(c.category),
  )) {
    c.progress?.(id + ' · ' + clip.name)
    const run: Run = {
      preset: id,
      name: clip.name,
      source,
      sha256,
      frames: [],
      springJoints: joints.length,
      steps: 0,
    }
    const pose = (time: number) => {
      base.animate(clip, time)
      if (!rigid) asset.animate(clip, time)
      base.group.updateMatrixWorld(true)
      if (!rigid) asset.group.updateMatrixWorld(true)
    }
    pose(0)
    manager?.reset()
    const previous = joints.map((j) => j.bone.quaternion.clone())
    let elapsed = 0
    for (let i = 0; i < samples; i++) {
      const t = (duration(clip) * i) / (samples - 1)
      let peak = 0
      if (manager && i > 0) {
        const count = Math.ceil((t - elapsed) / limits.maxStepSeconds),
          dt = (t - elapsed) / count
        for (let k = 1; k <= count; k++) {
          pose(elapsed + k * dt)
          manager.update(dt)
          asset.group.updateMatrixWorld(true)
          run.steps++
          joints.forEach((j, n) => {
            const q = j.bone.quaternion
            if (
              !Number.isFinite(j.worldSpaceBoneLength) ||
              !Number.isFinite(q.lengthSq()) ||
              Math.abs(1 - q.lengthSq()) > 0.002 ||
              !(j.worldSpaceBoneLength > 0)
            )
              throw Error('Unstable spring transform at ' + clip.name + ' step ' + run.steps)
            peak = Math.max(peak, (previous[n].angleTo(q) * 180) / Math.PI)
            previous[n].copy(q)
          })
        }
      } else pose(t)
      elapsed = t
      cloth.refit()
      if (!replacement) skin.refit()
      shorts.refit()
      const f: Sample = {
        time: t,
        ...probes(),
        skin: null,
        layer: null,
        self: 0,
        complete: true,
        hits: [],
        regions: {},
        springDegrees: manager ? Math.round(peak * 10) / 10 : undefined,
      }
      if (probesHair.length) f.deepHair = checkDepth()
      if (manager)
        f.springPose = joints.map((j, i) => [springNodes[i]!, ...j.bone.quaternion.toArray()])
      function add(kind: 'skin' | 'layer' | 'self' | 'modeled', e: ContactEvidence) {
        f[kind] = e.pairs
        f.complete &&= e.complete
        Object.assign(f.regions, e.regions)
        for (const { positionMm, ...s } of e.samples.slice(0, 6))
          f.hits.push({ kind, point: positionMm, ...s })
      }
      if (!replacement) add('skin', contacts(cloth.items, skin.items, id, region))
      if (proxy && updateProxy) {
        updateProxy()
        const idx = proxy.items[0].geometry.index!
        add(
          'modeled',
          contacts(
            cloth.items,
            proxy.items,
            id,
            (_, draw, tri) =>
              'modeled ' + regionAtRest(tmp.fromArray(proxy.positions, 3 * idx.getX(tri * 3))),
          ),
        )
      }
      if (shorts.items.length)
        add(
          'layer',
          contacts(cloth.items, shorts.items, id, () => 'shorts'),
        )
      add(
        'self',
        contacts(cloth.items, cloth.items, id, () => 'self'),
      )
      run.frames.push(f)
    }
    const modeledFrames = run.frames.filter((f) => f.modeled).length
    const affected = run.frames.filter((f) => flags(f).length).length
    const problems = [...new Set(run.frames.flatMap(flags))]
    results.push(
      issue(
        articulationPoses.includes(clip) ? 'physics.articulation' : 'physics.clip',
        problems.includes('incomplete')
          ? 'review_required'
          : affected
            ? 'fail'
            : modeledFrames
              ? 'review_required'
              : 'pass',
        clip.name +
          ' · ' +
          affected +
          '/' +
          samples +
          ' flagged frames' +
          (affected ? ' · ' + problems.join(', ') : '') +
          (modeledFrames ? ' · ' + modeledFrames + ' modeled contact frames' : ''),
        run,
        limits,
        'Inspect the flagged pose. Review weights, joint attachment, garment clearance and intentional contact.',
        'warning',
        id,
      ),
    )
  }
  return results
}
export async function motion(c: ValidationContext) {
  const out: ValidationIssue[] = []
  const cache = new Map<string, Uint8Array>()
  for (const id of c.meta!.bodyTypes) {
    const gender = id.startsWith('male_') ? 'male' : 'female'
    const data = cache.get(gender) ?? (await c.loadReference?.(gender))
    if (!data || (await sha(data)) !== c.references[id]?.sha256)
      throw Error('Unavailable motion reference ' + id)
    cache.set(gender, data)
    out.push(...(await runPreset(c, id, data)))
  }
  return out
}
