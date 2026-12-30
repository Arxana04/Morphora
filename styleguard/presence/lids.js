import { illustrateWithoutBakedInk } from '../../packages/material-system/dist/index.js'
import { blinkWeight, portraitAnatomy } from '../../packages/character-assembler/dist/index.js'
import * as T from 'three'
import { getCreatorAssembler } from '../../apps/creator/src/runtime/runtimeBridge'
import { pickerBodies, selectedStudioConfig } from '../../apps/creator/src/store/newStudioConfig'

import { expressions, neutralFace } from '../../packages/shared-types/dist/index.js'
export async function render(gender, diagnostic, detail) {
  const config = selectedStudioConfig(gender, pickerBodies[gender], '2.0.0')
  if (detail === 'original') delete config.appearance.alexEyes
  const assembler = await getCreatorAssembler()
  const instance = await assembler.loadCharacter(config)
  const scene = new T.Scene(),
    light = new T.DirectionalLight(0xfff4ee, 2)
  light.position.set(-2, 4, 4)
  scene.add(instance.object3D, light, new T.HemisphereLight(0xffffff, 0xdad5ff, 1.7))
  const fx = illustrateWithoutBakedInk(instance.object3D, scene)
  scene.background = new T.Color(0x252330)
  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  const size = detail === 'library' ? 280 : detail && detail !== 'original' && detail !== 'movie' ? 800 : 400
  renderer.setSize(size, size)
  const sheets = {}

  const views = [0, -0.78, 0.78, -1.57, 1.57, 0]
  const capture = (face, angle, scale, offset) => {
    instance.pose({ version: 1, joints: {}, face })
    const camera = new T.OrthographicCamera(-scale / 2, scale / 2, scale / 2, -scale / 2, 0.01, 10)
    const y = config.body.height - 0.163 - (offset ?? (scale < 0.3 ? (gender === 'male' ? 0.048 : 0.023) : 0))
    camera.position.set(Math.sin(angle) * 3, y, Math.cos(angle) * 3)
    camera.lookAt(0, y, 0)
    scene.updateMatrixWorld(true)
    fx.update(size, size, 0)
    scene.updateMatrixWorld(true)
    renderer.render(scene, camera)
    return renderer.domElement
  }
  if (detail === 'library') {
    const canvas = document.createElement('canvas')
    const entries = Object.values(expressions)
    canvas.width = 5 * 200
    canvas.height = Math.ceil(entries.length / 5) * 224
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#191725'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.fillStyle = '#fff'
    ctx.font = '14px sans-serif'
    ctx.textAlign = 'center'
    entries.forEach(({label, face}, i) => {
      const x = (i%5)*200, y = Math.floor(i/5)*224
      ctx.drawImage(capture(face,0,.34),x,y,200,200)
      ctx.fillText(label,x+100,y+217)
    })
    sheets[gender+'-library'] = canvas.toDataURL('image/jpeg',.96)
    return sheets
  }
  const relaxed = expressions.relaxed.face
  const close = (weight) => ({ ...relaxed, eyeCloseLeft: weight, eyeCloseRight: weight })
  function sheet(name, rows, angles = [0], columns = angles.length) {
    const canvas = document.createElement('canvas')
    const cell = 240
    canvas.width = cell * columns
    canvas.height = Math.ceil((rows.length * angles.length) / columns) * cell
    const ctx = canvas.getContext('2d')
    let i = 0
    for (const face of rows)
      for (const angle of angles) {
        ctx.drawImage(
          capture(face, angle, 0.342),
          (i % columns) * cell,
          Math.floor(i / columns) * cell,
          cell,
          cell,
        )
        i++
      }
    sheets[name] = canvas.toDataURL('image/jpeg', 0.94)
  }
  if (detail === 'original') {
    sheet('original-views', expressionRows(), [0, -0.78, 1.57])
    return sheets
  }
  if (detail && detail !== 'movie') {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1440
    const ctx = canvas.getContext('2d')
    if (detail === 'audit') {
      // Alex V2 only. Measure the pupil interior separately from the white sclera.
      const contours = [relaxed, close(0.5), close(1), relaxed].map((face) =>
        portraitAnatomy(
          config.body.assetId,
          'original',
          config.appearance.faceDesign,
          config.appearance.alexEyes === 'composed',
          face,
        ),
      )
      const samples = [relaxed, close(0.5), close(1), relaxed].map((face) => {
        ctx.drawImage(capture(face, 0, 0.355), 0, 0)
        const eyes = [316, 483].map((x) => {
          const { data } = ctx.getImageData(x - 17, 483, 34, 20)
          let light = 0,
            pupil = 0
          for (let i = 0; i < data.length; i += 4) {
            if (data[i] > 220 && data[i + 1] > 210 && data[i + 2] > 200) light++
            if (data[i] < 90 && data[i + 1] < 80) pupil++
          }
          return { light, pupil }
        })
        const { calls, triangles } = renderer.info.render
        return { eyes, calls, triangles, textures: renderer.info.memory.textures }
      })
      if (gender === 'male') {
        const eyes = (eyeWideRight) => {
          ctx.drawImage(capture({ eyeRelax: 0.08, eyeWideRight }, 0, 0.355), 0, 0)
          return [316, 483].map(x => ctx.getImageData(x - 50, 445, 100, 84).data)
        }
        for (const eyeStyle of ['male_ash_half_lidded_v1', 'male_ocean_blue_half_lidded_v1']) {
          assembler.setFaceDesign({ ...neutralFace(), eyeStyle })
          const before = eyes(0)
          const [right, left] = eyes(1).map((pixels, side) => {
            let changed = 0
            for (let i = 0; i < pixels.length; i += 4)
              if (Math.abs(pixels[i] - before[side][i]) > 20) changed++
            return changed
          })
          if (right < 12 || left >= right / 2)
            throw new Error(eyeStyle + ' eyeWideRight changed pixels: right=' + right + ', left=' + left)
        }
      }
      return { samples, contours }
    }
    const shots = [
      [0],
      [-0.78],
      [0.78],
      [1.57],
      [0, 0.135, 0.042],
      [0, 0.09, 0.101],
      [0, 0.232, 0.046, close(0.5)],
      [0, 0.232, 0.046, close(1)],
      [0],
    ]
    shots.forEach(([angle, scale = 0.355, offset = 0, face = relaxed], i) => {
      const frame = capture(face, angle, scale, offset)
      if (!i) sheets.front = frame.toDataURL('image/jpeg', 0.98)
      ctx.drawImage(frame, (i % 3) * 480, Math.floor(i / 3) * 480, 480, 480)
    })
    sheets.views = canvas.toDataURL('image/jpeg', 0.96)
    return sheets
  }
  if (diagnostic) {
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = 5 * 128
    const ctx = canvas.getContext('2d')
    for (let i = 0; i <= 4; i++) {
      ctx.drawImage(capture(close(i / 4), 0, 0.19), 0, 136, size, 128, 0, i * 128, size, 128)
    }
    sheets[gender + '-contours'] = canvas.toDataURL('image/jpeg', 0.97)
    return sheets
  }
  function expressionRows() {
    return [
      {},
      relaxed,
      expressions.happy.face,
      expressions.angry.face,
      expressions.sad.face,
      expressions.surprised.face,
      close(0.62),
      expressions.smirk.face,
      { ...relaxed, ...expressions.aa.face },
      close(0.5),
      close(1),
      { ...relaxed, eyeCloseLeft: 1 },
      { ...relaxed, eyeCloseRight: 1 },
    ]
  }
  const rows = expressionRows()
  const survey = (name) => sheet(name + '-views', rows, [0, -0.78, 1.57])
  if (detail !== 'movie') survey(gender)
  for (let i = 0; i <= 10; i++) {
    sheets[gender + '-frame-' + i] = capture(close(blinkWeight(i / 10)), 0, 0.355).toDataURL(
      'image/webp',
      0.95,
    )
  }
  if (detail === 'movie') return sheets
  if (gender === 'male') {
    sheet('blink', [0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25, 0].map(close), [0], 3)
    sheet(
      'transition',
      [0, 0.25, 0.5, 0.75, 1].map((t) =>
        Object.fromEntries(Object.entries(relaxed).map(([k, v]) => [k, t * v])),
      ),
      [0],
      5,
    )
    sheet(
      'expressions',
      [
        {},
        relaxed,
        { mouthSmileLeft: 0.48, mouthSmileRight: 0.42, cheekLift: 0.31 },
        expressions.happy.face,
        { browRaiseRight: 0.48, browInnerUp: 0.14, mouthSmileLeft: 0.21, mouthSmileRight: 0.33 },
        expressions.angry.face,
        expressions.sad.face,
        expressions.surprised.face,
        { ...relaxed, ...expressions.aa.face },
        close(1),
        { ...relaxed, eyeCloseLeft: 1 },
        { ...relaxed, eyeCloseRight: 1 },
      ],
      views.slice(0, 5),
    )
  }
  const sample = [
    relaxed,
    { ...relaxed, lookX: -0.65 },
    { ...relaxed, ...expressions.ih.face },
    close(0.5),
    close(1),
  ]
  sheet(gender, sample, [0], 5)
  assembler.setFaceDesign({ ...neutralFace(), eyeSize: 0.36, eyeSpacing: 0.16, eyeTilt: -0.32 })
  sheet(gender + '-edited', sample, [0], 5)
  if (gender === 'female')
    for (const eyeStyle of ['female_ruby_doll_v1', 'female_pink_doll_v1']) {
      assembler.setFaceDesign({ ...neutralFace(), eyeStyle })
      survey(eyeStyle)
      sheet(eyeStyle, sample, [0], 5)
    }
  return sheets
}
