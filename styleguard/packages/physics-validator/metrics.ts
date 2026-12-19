import { shoulderVolumes } from './jointVolume.ts'
import { Vector3, type Object3D } from 'three'
import { coords, mm, vertices, type Indexed, type Point } from '../anatomy-validator/spatial.ts'
import type { Category } from '../shared-types/index.ts'
import { limits } from './clips.ts'

// Keep the same vertex IDs for the full run, including attachment probes.
export function metrics(items: Indexed, body: Object3D, category: Category, socket?: Object3D) {
  const volumes = category === 'body' ? shoulderVolumes(items, body) : undefined
  const names =
    category === 'upper-clothing'
      ? ['Chest', 'LeftUpperArm', 'RightUpperArm']
      : category === 'lower-clothing'
        ? ['Hips']
        : category === 'footwear'
          ? ['LeftFoot', 'RightFoot']
          : category === 'body'
            ? ['Hips', 'Head']
            : ['Head']
  const anchors = (socket ? [socket] : names.map((n) => body.getObjectByName(n)!)).map((bone) => {
    const target = bone.getWorldPosition(new Vector3())
    if (category === 'hair' && !socket) target.y += 0.19
    let best = Infinity,
      draw = 0,
      index = 0
    items.forEach(({ geometry }, k) =>
      vertices(geometry, (v, i) => {
        const d = target.distanceToSquared(v)
        if (d < best) {
          best = d
          draw = k
          index = i
        }
      }),
    )
    const p = new Vector3().fromBufferAttribute(items[draw].geometry.attributes.position, index)
    return { bone, draw, index, local: bone.worldToLocal(p) }
  })
  const shoulder = body.getObjectByName('LeftUpperArm')?.getWorldPosition(new Vector3())
  type Location = {
    region?: string
    draw: number
    triangle: number
    vertices: number[]
    positionMm: Point
  }
  const landmarks = ['Left', 'Right'].map((side) =>
    ['Head', 'Neck', 'UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot'].map(
      (name, k) => {
        const joint = body.getObjectByName(k < 2 ? name : side + name)
        return joint?.getWorldPosition(new Vector3())
      },
    ),
  )
  const rest = items.map(({ geometry: g }, draw) => {
    const positions = g.attributes.position
    const idx = g.index?.array
    const indices = idx ?? Uint32Array.from({ length: positions.count }, (_, i) => i)
    const edge = new Float64Array(indices.length),
      area = new Float64Array(indices.length / 3)
    const v = [new Vector3(), new Vector3(), new Vector3()],
      ab = new Vector3(),
      ac = new Vector3()
    const at = (i: number) => {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(positions, indices[i + k])
    }
    const size = () => ab.subVectors(v[1], v[0]).cross(ac.subVectors(v[2], v[0])).lengthSq()
    for (let i = 0; i < indices.length; i += 3) {
      at(i)
      area[i / 3] = size()
      for (let k = 0; k < 3; k++) edge[i + k] = v[k].distanceToSquared(v[(k + 1) % 3])
    }
    const regions: string[] = []
    if (shoulder && (category === 'upper-clothing' || category === 'body')) {
      for (let i = 0; i < indices.length; i += 3) {
        at(i)
        const center = ab
          .copy(v[0])
          .add(v[1])
          .add(v[2])
          .multiplyScalar(1 / 3)
        const x = Math.abs(center.x),
          d = shoulder.y - center.y
        const side = center.x > 0 ? 'left ' : 'right '
        if (category === 'body') {
          const joints = landmarks[center.x > 0 ? 0 : 1]
          const labels = ['head', 'neck', 'shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle']
          let nearest = 0.105,
            region = 'torso'
          for (const [k, joint] of joints.entries()) {
            if (!joint) continue
            const distance = joint.distanceTo(center)
            if (distance < nearest) {
              nearest = distance
              region = (k < 2 ? '' : side) + labels[k]
            }
          }
          regions.push(region)
          continue
        }
        regions.push(
          x < shoulder.x * 0.58
            ? 'torso'
            : d < 0.04
              ? side + 'shoulder'
              : d < 0.17 && x < shoulder.x * 1.16
                ? side + 'armpit'
                : side + 'sleeve',
        )
      }
    }
    const head = body.getObjectByName('Head')!
    const hair =
      category === 'hair'
        ? Array.from(new Set(indices)).map((index) => ({
            index,
            local: head.worldToLocal(new Vector3().fromBufferAttribute(positions, index)),
          }))
        : []
    return (stats: {
      strain: Record<
        string,
        { peak: number; minimum: number; triangle: number; draw: number; collapsed: number }
      >
      minArea: number
      maxArea: number
      ratio: number
      collapsed: number
      stretched: number
      displacement: number
      worst?: Point
      worstTriangle?: Location
      firstCollapse?: Location
    }) => {
      function location(i: number): Location {
        return {
          draw,
          region: regions[i / 3],
          triangle: i / 3,
          vertices: [indices[i], indices[i + 1], indices[i + 2]],
          positionMm: coords(v[0]),
        }
      }
      for (let i = 0; i < indices.length; i += 3) {
        at(i)
        let high = 0,
          low = Infinity
        for (let k = 0; k < 3; k++)
          if (edge[i + k] >= (limits.minEdgeMm / 1000) ** 2) {
            const ratio = v[k].distanceToSquared(v[(k + 1) % 3]) / edge[i + k]
            high = Math.max(high, ratio)
            low = Math.min(low, ratio)
          }
        if (high > stats.ratio) {
          stats.ratio = high
          stats.worstTriangle = location(i)
          stats.worst = stats.worstTriangle.positionMm
        }
        if (high > limits.stretchRatio ** 2) stats.stretched++
        const ratio = area[i / 3] > 1e-14 ? Math.sqrt(size() / area[i / 3]) : 1
        stats.minArea = Math.min(stats.minArea, ratio)
        stats.maxArea = Math.max(stats.maxArea, ratio)
        const collapse = ratio < limits.collapseRatio
        if (regions.length && Number.isFinite(low)) {
          const entry = (stats.strain[regions[i / 3]] ??= {
            peak: 0,
            minimum: Infinity,
            triangle: i / 3,
            draw,
            collapsed: 0,
          })
          if (high > entry.peak) {
            entry.peak = high
            entry.triangle = i / 3
            entry.draw = draw
          }
          entry.minimum = Math.min(entry.minimum, low)
          if (collapse) entry.collapsed++
        }
        if (collapse) {
          stats.collapsed++
          stats.firstCollapse ??= location(i)
        }
      }
      for (const { index, local } of hair)
        stats.displacement = Math.max(
          stats.displacement,
          v[0]
            .fromBufferAttribute(positions, index)
            .distanceTo(ab.copy(local).applyMatrix4(head.matrixWorld)),
        )
    }
  })
  return () => {
    const stats = {
      strain: {} as Record<
        string,
        { peak: number; minimum: number; triangle: number; draw: number; collapsed: number }
      >,
      minArea: 1,
      maxArea: 1,
      ratio: 0,
      collapsed: 0,
      stretched: 0,
      displacement: 0,
      worst: undefined as Point | undefined,
      worstTriangle: undefined as Location | undefined,
      firstCollapse: undefined as Location | undefined,
    }
    rest.forEach((f) => f(stats))
    const gaps = anchors.map(({ bone, draw, index, local }) => {
      const p = new Vector3().fromBufferAttribute(items[draw].geometry.attributes.position, index)
      return {
        joint: bone.name || 'socket',
        driftMm: mm(p.distanceTo(local.clone().applyMatrix4(bone.matrixWorld))),
      }
    })
    return {
      strain: Object.fromEntries(
        Object.entries(stats.strain).map(([k, s]) => [
          k,
          {
            ...s,
            peak: Math.round(Math.sqrt(s.peak) * 1000) / 1000,
            minimum: Math.round(Math.sqrt(s.minimum) * 1000) / 1000,
          },
        ]),
      ),
      areaRatio: [stats.minArea, stats.maxArea],
      shoulderVolumeEstimate: volumes?.(),
      maxStretch: Math.round(Math.sqrt(stats.ratio) * 1000) / 1000,
      collapsed: stats.collapsed,
      stretched: stats.stretched,
      worst: stats.worst,
      worstTriangle: stats.worstTriangle,
      firstCollapse: stats.firstCollapse,
      driftMm: Math.max(...gaps.map((g) => g.driftMm)),
      anchors: gaps,
      hairDisplacementMm: category === 'hair' ? mm(stats.displacement) : undefined,
    }
  }
}
