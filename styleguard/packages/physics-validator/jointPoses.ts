import { MathUtils, Euler, Quaternion, type Object3D } from 'three'
import { animator, limits, suite, type Clip } from './clips.ts'
type Angles = Record<string, [number, number, number]>
function stress(name: string, targets: Angles, mirror = false): Clip {
  const rotations: Clip['rotations'] = {}
  for (const [bone, angles] of Object.entries(targets)) {
    const q = new Quaternion().setFromEuler(new Euler(...angles))
    const track = [0, 0, 0, 1, ...q.toArray(), 0, 0, 0, 1]
    if (mirror) {
      const [x, y, z] =
        targets[bone.startsWith('Left') ? 'Right' + bone.slice(4) : 'Left' + bone.slice(5)]
      track.push(...new Quaternion().setFromEuler(new Euler(x, -y, -z)).toArray(), 0, 0, 0, 1)
    }
    rotations[bone] = track
  }
  const frames = mirror ? 5 : 3
  return { name, frames, fps: 2, hips: Array(frames * 3).fill(0), rotations }
}
const fingerNames = ['L', 'R'].flatMap((side) =>
  ['Thumb', 'Index', 'Middle', 'Ring', 'Little'].flatMap((digit) =>
    [0, 1, 2].map((i) => side + digit + i),
  ),
)
const fist: Angles = {}
for (const name of fingerNames)
  fist[name] = [0, 0, (name.startsWith('L') ? -1 : 1) * (name.includes('Thumb') ? 0.42 : 1.05)]
export const articulationPoses = [
  stress('Neutral / open hand', {}),
  ...[0, 45, 90, 135, 180].map((deg) => {
    const angle = Math.max(0, (deg * Math.PI) / 180 - 0.137)
    const shoulder = 0.53 * MathUtils.smoothstep(angle, 0.45, 2.9)
    return stress('Coordinated ' + deg + '°', {
      LeftShoulder: [0, 0, shoulder],
      RightShoulder: [0, 0, -shoulder],
      LeftUpperArm: [0, 0, angle - shoulder],
      RightUpperArm: [0, 0, -angle + shoulder],
    })
  }),
  stress('Forward reach', { LeftUpperArm: [-1.55, 0, 0], RightUpperArm: [-1.55, 0, 0] }),
  stress('Shrug', { LeftShoulder: [0, 0, 0.26], RightShoulder: [0, 0, -0.26] }),
  stress('Cross body', { LeftUpperArm: [-1.42, -0.45, -0.45], RightUpperArm: [0, 0, 0] }, true),
  stress('Shoulder twist', { LeftUpperArm: [0, 0.95, 0], RightUpperArm: [0, -0.95, 0] }),
  stress('Elbow flexion', { LeftLowerArm: [-2.3, 0, 0], RightLowerArm: [-2.3, 0, 0] }),
  stress('Forearm roll', { LeftLowerArm: [0, 1.35, 0], RightLowerArm: [0, -1.35, 0] }),
  stress('Wrist flexion', { LeftHand: [0.9, 0, 0], RightHand: [-0.9, 0, 0] }),
  stress('Fist', fist),
  stress('Finger articulation', { LIndex1: [0, 0, -1.1], RThumb1: [0, 0, 0.6] }),
  stress('Asymmetric lift', {
    LeftShoulder: [0, 0, 0.35],
    LeftUpperArm: [0, 0, 1.75],
    LeftLowerArm: [-1.3, 0, 0],
    RightUpperArm: [-0.55, 0, 0.2],
    UpperChest: [0.1, 0.22, 0],
  }),
]

export function jointSuite(id: string, extended: boolean) {
  const runs = suite(id)
  if (extended)
    for (const clip of articulationPoses)
      runs.push({ clip, source: 'scripted', samples: limits.poseSamples, sha256: undefined })
  return runs
}

// Fingers are optional on humanoid_v1. Restore authored local rotations for
// absent tracks and after each stress pose.
export function jointAnimator(group: Object3D) {
  const animate = animator(group)
  const fingers = fingerNames.flatMap((name) => {
    const node = group.getObjectByName(name)
    return node ? [{ name, node, rest: node.quaternion.clone() }] : []
  })
  const q = new Quaternion()
  return (clip?: Clip, t = 0) => {
    animate(clip, t)
    for (const { name, node, rest } of fingers) {
      const track = clip?.rotations[name]
      if (!clip || !track) {
        node.quaternion.copy(rest)
        continue
      }
      const frame = MathUtils.clamp(t * clip.fps, 0, clip.frames - 1)
      const i = Math.floor(frame)
      node.quaternion
        .fromArray(track, 4 * i)
        .slerp(q.fromArray(track, 4 * Math.ceil(frame)), frame - i)
    }
  }
}
