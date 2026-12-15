import { Euler, Quaternion, Vector3, type Object3D } from 'three'
import library from '../../reference-assets/animations/locomotion.json'
import limits from '../../standards/motion.standard.json'
import { rig } from '../shared-types/index.ts'
export { limits }
export type Clip = {
  name: string
  frames: number
  fps: number
  hips: number[]
  rotations: Record<string, number[]>
}
type Angles = Record<string, [number, number, number]>
function stress(name: string, targets: Angles, mirror = false, drop = 0): Clip {
  const rotations: Clip['rotations'] = {}
  for (const [bone, angles] of Object.entries(targets)) {
    const q = new Quaternion().setFromEuler(new Euler(...angles))
    rotations[bone] = [0, 0, 0, 1, ...q.toArray(), 0, 0, 0, 1]
    if (mirror) {
      const other =
        targets[
          bone
            .replace(/^Left/, 'Temp')
            .replace(/^Right/, 'Left')
            .replace(/^Temp/, 'Right')
        ]
      const reverse = new Quaternion().setFromEuler(new Euler(other[0], -other[1], -other[2]))
      rotations[bone].push(...reverse.toArray(), 0, 0, 0, 1)
    }
  }
  return {
    name,
    frames: mirror ? 5 : 3,
    fps: 2,
    hips: [0, 0, 0, 0, -drop, 0, 0, 0, 0, ...(mirror ? [0, 0, 0, 0, 0, 0] : [])],
    rotations,
  }
}
const poses = [
  stress('Head turn', { Head: [0.1, 0.95, 0], Neck: [0, 0.25, 0] }, true),
  stress(
    'Crouch',
    {
      Spine: [0.35, 0, 0],
      Chest: [0.22, 0, 0],
      LeftUpperLeg: [-1.1, 0, 0],
      RightUpperLeg: [-1.1, 0, 0],
      LeftLowerLeg: [1.5, 0, 0],
      RightLowerLeg: [1.5, 0, 0],
    },
    false,
    0.25,
  ),
  stress('Arm raise', { LeftUpperArm: [0, 0, 2.25], RightUpperArm: [0, 0, -2.25] }),
  stress('Torso twist', { Spine: [0, 0.4, 0], Chest: [0, 0.4, 0] }, true),
  stress(
    'Combat stance',
    {
      LeftUpperArm: [-1.45, 0.3, 0.2],
      RightUpperArm: [-0.6, -0.6, -0.45],
      LeftLowerArm: [0, 0, 0],
      RightLowerArm: [-1.2, 0, 0],
    },
    true,
  ),
]
export function suite(id: string) {
  const source = library[id.startsWith('male_') ? 'male' : 'female']
  return [...source.clips, ...poses].map((clip, i) => ({
    clip: clip as Clip,
    source: i < 5 ? source.source : 'scripted',
    samples: i < 5 ? limits.clipSamples : limits.poseSamples,
    sha256: i < 5 ? source.sha256 : undefined,
  }))
}
export const duration = (c: Clip) => (c.frames - 1) / c.fps
export function animator(group: Object3D) {
  const joints = Object.keys(rig.hierarchy).flatMap((name) => {
    const node = group.getObjectByName(name)
    return node ? [{ node, rest: node.quaternion.clone(), position: node.position.clone() }] : []
  })
  const q = new Quaternion(),
    v = new Vector3()
  return (clip?: Clip, t = 0) => {
    const f = clip ? Math.max(0, Math.min(clip.frames - 1, t * clip.fps)) : 0
    const a = Math.floor(f),
      b = Math.ceil(f),
      s = f - a
    for (const { node, rest, position } of joints) {
      const track = clip?.rotations[node.name]
      if (track)
        node.quaternion
          .fromArray(track, 4 * a)
          .slerp(q.fromArray(track, 4 * b), s)
          .normalize()
      else node.quaternion.copy(rest)
      if (node.name === 'Hips') {
        node.position.copy(position)
        if (clip)
          node.position.add(
            v.fromArray(clip.hips, 3 * a).lerp(new Vector3().fromArray(clip.hips, 3 * b), s),
          )
      }
    }
  }
}
