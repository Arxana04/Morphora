import * as T from 'three'
import { getCreatorAssembler } from '../../apps/creator/src/runtime/runtimeBridge'
import { pickerBodies, selectedStudioConfig } from '../../apps/creator/src/store/newStudioConfig'
import { perform } from '../../packages/rigging/dist/index.js'
export async function render(gender) {
  const config = selectedStudioConfig(gender, pickerBodies[gender], '2.0.0')
  const assembler = await getCreatorAssembler()
  const instance = await assembler.loadCharacter(config)
  const scene = new T.Scene(),
    light = new T.DirectionalLight(0xfff4ee, 2)
  light.position.set(-2, 4, 4)
  scene.add(instance.object3D, light, new T.HemisphereLight(0xffffff, 0xdad5ff, 1.7))
  scene.background = new T.Color(0x252330)
  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  const size = 256
  renderer.setSize(size, size)
  const sheets = {}
  const sample = (gesture, expression = 'neutral', voice = 'rest', t = 0.67, intensity = 1) =>
    perform({ gesture, expression, intensity }, t, t, voice, 1, 1, config.body.assetId, instance.rig)
  const face = (expr, voice) => ({ version: 1, joints: {}, face: sample('stretch', expr, voice).face })
  const poses = [
    undefined,
    face('softSmile'),
    face('cheerfulSmile'),
    face('closedEyeSmile'),
    face('neutral', 'MBP'),
    face('cheerfulSmile', 'A'),
    face('softSmile', 'O'),
    face('curious'),
  ]
  const joint = (joints) => ({ version: 1, joints, face: {} })
  const body = [
    undefined,
    sample('friendlyWave', 'cheerfulSmile'),
    joint({ rightUpperArm: { side: 165 } }),
    joint({ rightLowerArm: { flex: 135 } }),
    joint({ rightLowerArm: { twist: 75 }, rightHand: { side: 22 } }),
    joint({ head: { twist: 55 } }),
    sample('handToChest'),
    sample('handToChest', 'neutral', 'rest', 1.61),
  ]
  const gestures = ['friendlyWave', 'nod', 'tilt', 'handToChest'].flatMap((g, i) =>
    Array.from({ length: 16 }, (_, k) =>
      k === 0 || k === 15
        ? undefined
        : sample(g, ['cheerfulSmile', 'softSmile', 'curious', 'softSmile'][i], 'rest', k * 0.18),
    ),
  )
  const expressions = [
    'neutral',
    'softSmile',
    'cheerfulSmile',
    'closedEyeSmile',
    'curious',
    'speaking',
  ].flatMap((expr) =>
    [0, 0.25, 0.5, 0.75, 1, 0].map((level) => ({
      version: 1,
      joints: {},
      face: sample('stretch', expr, 'rest', 0, level).face,
    })),
  )
  for (const [name, frames, angles] of [
    ['gestures', gestures, [0]],
    ['expressions', expressions, [0, 0.72]],
    ['front', [...poses, ...body], [0]],
    ['face', poses, [0, 0.72, 1.57]],
    ['body', body, [0, -0.75, -1.57, Math.PI]],
    [
      'wave',
      Array.from({ length: 16 }, (_, i) => sample('friendlyWave', 'cheerfulSmile', 'rest', i * 0.14)),
      [0],
    ],
  ]) {
    const canvas = document.createElement('canvas')
    canvas.width = size * 4
    canvas.height = size * Math.ceil(frames.length / 4) * angles.length
    const ctx = canvas.getContext('2d')
    angles.forEach((angle, row) =>
      frames.forEach((pose, i) => {
        instance.pose(pose)
        const close = name === 'expressions' || name === 'face' || (name === 'front' && i < 8),
          scale = close ? 0.35 : 1.55
        const camera = new T.OrthographicCamera(-scale / 2, scale / 2, scale / 2, -scale / 2, 0.01, 10)
        scene.updateMatrixWorld(true)
        const y = config.body.height - (close ? 0.14 : 0.45)
        camera.position.set(Math.sin(angle) * 3, y, Math.cos(angle) * 3)
        camera.lookAt(0, y, 0)
        renderer.render(scene, camera)
        ctx.drawImage(
          renderer.domElement,
          (i % 4) * size,
          (row * Math.ceil(frames.length / 4) + Math.floor(i / 4)) * size,
        )
      }),
    )
    sheets[name] = canvas.toDataURL()
  }
  renderer.dispose()
  return sheets
}
