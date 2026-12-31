import * as T from 'three'
import { getCreatorAssembler } from '../../apps/creator/src/runtime/runtimeBridge'
import { pickerBodies, selectedStudioConfig } from '../../apps/creator/src/store/newStudioConfig'
import cases from './face-cases.json'
import { articulate } from '../../packages/rigging/dist/index.js'
import { expressions, neutralFace, blendFace } from '../../packages/shared-types/dist/index.js'
export async function render(gender, baseline) {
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

  const views = [0, -0.78, 0.78, -1.57, 1.57, 0]
  const capture = (face, angle, scale) => {
    instance.pose({ version: 1, joints: {}, face })
    const camera = new T.OrthographicCamera(-scale / 2, scale / 2, scale / 2, -scale / 2, 0.01, 10)
    const y = config.body.height - 0.14 - (scale < 0.3 ? (gender === 'male' ? 0.048 : 0.023) : 0)
    camera.position.set(Math.sin(angle) * 3, y, Math.cos(angle) * 3)
    camera.lookAt(0, y, 0)
    renderer.render(scene, camera)
    return renderer.domElement
  }
  const close = 0.224
  const grid = (columns, rows, edge = 128) => {
    const canvas = document.createElement('canvas')
    canvas.width = columns * edge
    canvas.height = rows * (edge + 20)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.fillStyle = '#191724'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = 'white'
    ctx.font = '12px sans-serif'
    return {
      canvas,
      draw: (image, col, row, label) => {
        const y = row * (edge + 20)
        ctx.drawImage(image, col * edge, y, edge, edge)
        ctx.fillText(label, col * edge + 5, y + edge + 14)
      },
    }
  }
  const ids = Object.keys(expressions)
  const entries = Object.entries(cases)
  const labels = ['Front', 'Left ¾', 'Right ¾', 'Left', 'Right', 'Detail']
  const angles = grid(6, entries.length)
  const sheet = grid(ids.length, entries.length, 100)
  const pixels = () => {
    const c = document.createElement('canvas')
    c.width = c.height = size
    const ctx = c.getContext('2d')
    ctx.drawImage(renderer.domElement, 0, 0)
    return ctx.getImageData(0, 0, size, size).data
  }
  const changes = (a, b) => a.reduce((n, v, i) => n + Number(Math.abs(v - b[i]) > 8), 0)
  for (const [row, [name, patch]] of entries.entries()) {
    if (row) assembler.setFaceDesign({ ...neutralFace(), ...patch }, { refit: false })
    instance.object3D.updateMatrixWorld(true)
    const angleId = ['happy', 'angry', 'sad', 'surprised', 'blinkLeft', 'disgusted', 'fearful'][row % 7]
    views.forEach((angle, j) =>
      angles.draw(
        capture(expressions[angleId].face, angle, j === 5 ? close : 0.35),
        j,
        row,
        j === 0 ? name : j === 5 ? angleId : labels[j],
      ),
    )
    capture({}, 0, close)
    const base = pixels()
    ids.forEach((id, j) => {
      sheet.draw(capture(expressions[id].face, 0, close), j, row, j === 0 ? name : expressions[id].label)
      if (id !== 'neutral' && changes(base, pixels()) < 20) throw Error(gender + ' ' + name + ' inactive ' + id)
    })
    capture({}, 0, close)
    if (changes(base, pixels()) !== 0) throw Error(gender + ' ' + name + ' neutral drift')
    if (name === 'standard' || name === 'sculpt') {
      const strip = ['neutral', 'happy', 'angry', 'sad', 'surprised', 'blinkLeft', 'aa', 'shout']
      const comparison = grid(6, strip.length, 212)
      strip.forEach((id, i) =>
        views.forEach((angle, j) =>
          comparison.draw(
            capture(expressions[id].face, angle, j === 5 ? close : 0.35),
            j,
            i,
            j === 0 ? id : labels[j],
          ),
        ),
      )
      const before = new Image()
      before.src = baseline[name]
      await before.decode()
      const both = grid(2, strip.length, 212)
      const ctx = both.canvas.getContext('2d')
      const neutral = grid(6, 1, 212)
      const ref = neutral.canvas.getContext('2d')
      ref.drawImage(before, 0, 0, before.width, 256, 0, 0, 6 * 212, 212)
      const image = (c) => c.getImageData(0, 0, 6 * 212, 212).data
      const diff = changes(image(ref), image(comparison.canvas.getContext('2d')))
      if (diff > 6 * 212 * 212 * 0.04) throw Error(gender + ' ' + name + ' changed neutral portrait: ' + diff)
      strip.forEach((id, i) => {
        ctx.drawImage(before, 5 * 256, i * 256, 256, 256, 0, i * 232, 212, 212)
        ctx.drawImage(comparison.canvas, 5 * 212, i * 232, 212, 212, 212, i * 232, 212, 212)
        ctx.fillText(id + ' · Before', 5, i * 232 + 226)
        ctx.fillText(id + ' · After', 217, i * 232 + 226)
      })
      sheets[name + '-comparison'] = both.canvas.toDataURL('image/webp', 0.94)
      sheets[name] = comparison.canvas.toDataURL('image/webp', 0.94)
    }
  }
  sheets.angles = angles.canvas.toDataURL('image/webp', 0.92)
  sheets.matrix = sheet.canvas.toDataURL('image/webp', 0.92)
  assembler.setFaceDesign(undefined, { refit: false })
  if (window.frame) {
    renderer.setSize(384, 384)
    const targets = ['blink', 'happy', 'angry', 'sad', 'surprised', 'talking', 'happy', 'neutral']
    let last = {}
    for (const id of targets) {
      for (let i = 1; i <= 24; i++) {
        const t = i / 24,
          u = Math.min(1, 2 * t),
          progress = u * u * (3 - 2 * u)
        const face = blendFace(last, expressions[id].face, progress)
        if (id === 'blink') face.eyeCloseLeft = face.eyeCloseRight = Math.sin(Math.PI * Math.min(1, t * 3)) ** 2
        if (id === 'talking')
          articulate(
            face,
            { sound: 'A', next: 'MBP', mix: Math.sin(t * 2 * Math.PI) ** 2 },
            config.body.assetId,
          )
        if (id === 'happy' && last === expressions.talking.face) {
          capture(face, 0, close)
          assembler.setFaceDesign(
            {
              ...neutralFace(),
              ...Object.fromEntries(Object.entries(cases.sculpt).map(([k, v]) => [k, v * t])),
            },
            { refit: false },
          )
        }
        await window.frame(capture(face, 0, close).toDataURL('image/png'))
      }
      last = id === 'blink' ? {} : expressions[id].face
    }
  }
  instance.dispose()
  renderer.dispose()
  return sheets
}
