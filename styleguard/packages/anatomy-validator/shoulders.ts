import type { Animation, Node } from '@gltf-transform/core'
import { Quaternion, Vector3 } from 'three'
import { issue } from '../shared-types/index.ts'

// Alex-family Shinobi idle art limits in the UpperChest frame. These
// describe the rig's sloping shoulder-to-arm offset, not the angle of
// a human clavicle. Never apply them to overhead or combat actions.
const limits = { slope: [21, 32], maxSideDifference: 6, maxSpeed: 50 }
const spread: Record<string, [number, number]> = {
  Relaxed: [2, 12],
  Alert: [8, 18],
  Combat: [14, 28],
  Casual: [2, 26],
}
function rotation(clip: Animation, node: Node) {
  const sampler = clip
    .listChannels()
    .find((c) => c.getTargetNode() === node && c.getTargetPath() === 'rotation')
    ?.getSampler()
  const time = sampler?.getInput(),
    value = sampler?.getOutput()
  if (
    !time ||
    !value ||
    time.getCount() < 2 ||
    time.getCount() !== value.getCount() ||
    (sampler?.getInterpolation() ?? 'LINEAR') !== 'LINEAR'
  )
    return
  const times = Array.from({ length: time.getCount() }, (_, i) => time.getScalar(i))
  if (times.some((t, i) => !Number.isFinite(t) || (i > 0 && t <= times[i - 1]))) return
  const keys = times.map((_, i) => new Quaternion().fromArray(value.getElement(i, [])))
  if (keys.some((q) => !(Math.abs(q.length() - 1) < 0.002))) return
  for (const key of keys) key.normalize()
  let i = 0
  return {
    times,
    at(t: number) {
      while (i + 1 < times.length && times[i + 1] <= t) i++
      if (t <= times[i] || i === times.length - 1) return keys[i].clone()
      return keys[i].clone().slerp(keys[i + 1], (t - times[i]) / (times[i + 1] - times[i]))
    },
  }
}

export function shoulderChecks(nodes: Node[], animations: Animation[]) {
  return animations
    .filter((c) => c.getName().startsWith('Shinobi_Idle_'))
    .map((clip) => {
      const name = clip.getName()
      const range = spread[name.slice('Shinobi_Idle_'.length)] ?? [2, 28]
      const faults = new Map<string, number>()
      const fail = (reason: string, t: number) => {
        if (!faults.has(reason)) faults.set(reason, t)
      }
      const times = new Set<number>()
      const chains = ['Left', 'Right'].flatMap((side, i) => {
        const get = (part: string) => nodes.find((n) => n.getName() === side + part)
        const shoulder = get('Shoulder'),
          arm = get('UpperArm'),
          elbow = get('LowerArm')
        if (
          !shoulder ||
          !arm ||
          !elbow ||
          shoulder.getParentNode()?.getName() !== 'UpperChest' ||
          arm.getParentNode() !== shoulder ||
          elbow.getParentNode() !== arm
        ) {
          fail(side + ' chain', 0)
          return []
        }
        const s = rotation(clip, shoulder),
          a = rotation(clip, arm)
        if (!s || !a) {
          fail(side + ' rotation keys', 0)
          return []
        }
        for (const t of [...s.times, ...a.times]) times.add(t)
        const offset = (n: Node, parent: Node) =>
          new Vector3().fromArray(n.getTranslation()).multiply(new Vector3().fromArray(parent.getScale()))
        const span = offset(arm, shoulder),
          limb = offset(elbow, arm)
        if (!span.lengthSq() || !limb.lengthSq()) fail(side + ' zero length', 0)
        let last: Quaternion | undefined,
          prev = 0
        return [
          (t: number) => {
            const rot = s.at(t),
              dir = span.clone().applyQuaternion(rot)
            const humerus = limb.clone().applyQuaternion(a.at(t)).applyQuaternion(rot)
            const sign = i ? -1 : 1
            const slope = (Math.atan2(-dir.y, sign * dir.x) * 180) / Math.PI
            const angle = (Math.atan2(sign * humerus.x, -humerus.y) * 180) / Math.PI
            if (!(slope >= limits.slope[0] && slope <= limits.slope[1])) fail(side + ' shoulder slope', t)
            if (!(angle >= range[0] && angle <= range[1])) fail(side + ' upper arm spread', t)
            if (last && (rot.angleTo(last) * 180) / Math.PI > limits.maxSpeed * (t - prev) + 0.001)
              fail(side + ' abrupt shoulder rotation', t)
            last = rot
            prev = t
            return slope
          },
        ]
      })
      const sorted = [...times].sort((a, b) => a - b)
      for (const [i, t] of sorted.entries()) {
        for (const sample of i ? [(sorted[i - 1] + t) / 2, t] : [t]) {
          const [left, right] = chains.map((sampleAt) => sampleAt(sample))
          if (Math.abs(left - right) > limits.maxSideDifference) fail('uneven shoulder heights', sample)
        }
      }
      return issue(
        'anatomy.shinobiShoulders',
        faults.size ? 'fail' : 'pass',
        'Shinobi shoulder alignment and arm clearance angles',
        { clip: name, firstFailureSeconds: Object.fromEntries(faults) },
        { ...limits, spread: range },
        'Solve clavicle slope and elbow direction together in the upper chest frame.',
      )
    })
}
