import { Document } from '@gltf-transform/core'
import { expect, it } from 'vitest'
import { shoulderChecks } from '../packages/anatomy-validator/shoulders.ts'

it('checks shoulder slope and arm spread on both sides, including intermediate keys', () => {
  const doc = new Document()
  const root = doc.getRoot()
  const chest = doc.createNode('UpperChest')
  const clip = doc.createAnimation('Shinobi_Idle_Relaxed')
  const times = doc
    .createAccessor()
    .setType('SCALAR')
    .setArray(new Float32Array([0, 0.5, 1]))
  const rotation = (sign: number, angle: number) => {
    const r = (sign * angle * Math.PI) / 360
    return [0, 0, Math.sin(r), Math.cos(r)]
  }
  const tracks = new Map<string, Float32Array>()
  for (const [side, sign] of [
    ['Left', 1],
    ['Right', -1],
  ] as const) {
    const shoulder = doc.createNode(side + 'Shoulder')
    const arm = doc.createNode(side + 'UpperArm').setTranslation([sign * 0.121, -0.038, 0])
    const elbow = doc.createNode(side + 'LowerArm').setTranslation([sign * 0.039, -0.281, 0])
    chest.addChild(shoulder)
    shoulder.addChild(arm)
    arm.addChild(elbow)
    for (const node of [shoulder, arm]) {
      const key = rotation(sign, node === shoulder ? -8 : 7)
      const data = new Float32Array([...key, ...key, ...key])
      tracks.set(node.getName(), data)
      const output = doc.createAccessor().setType('VEC4').setArray(data)
      const sampler = doc.createAnimationSampler().setInput(times).setOutput(output)
      clip
        .addSampler(sampler)
        .addChannel(
          doc.createAnimationChannel().setTargetPath('rotation').setTargetNode(node).setSampler(sampler),
        )
    }
  }
  const check = () => shoulderChecks(root.listNodes(), root.listAnimations())[0].status
  expect(check()).toBe('pass')
  tracks.get('RightShoulder')!.set(rotation(-1, -1.8), 4)
  expect(check()).toBe('fail')
  tracks.get('RightShoulder')!.set(rotation(-1, -8), 4)
  tracks.get('LeftUpperArm')!.set(rotation(1, 24), 4)
  expect(check()).toBe('fail')
  clip.setName('Ninja_Jump_Landing')
  expect(shoulderChecks(root.listNodes(), root.listAnimations())).toHaveLength(0)
})
