import { chromium } from '@playwright/test'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
const dir = 'review/lucci-hybrid/'
const browser = await chromium.launch({
  args: ['--use-angle=metal', '--enable-gpu'],
})
try {
  const page = await browser.newPage()
  await page.route('http://localhost:5199/**', async (route) => {
    const file = new URL(route.request().url()).pathname
    if (file === '/')
      return route.fulfill({
        contentType: 'text/html',
        body:
          '<script type="importmap">' +
          JSON.stringify({
            imports: {
              three: '/build/three.module.js',
              'three/addons/': '/examples/jsm/',
            },
          }) +
          '</script>',
      })
    const glb = file.endsWith('glb')
    await route.fulfill({
      contentType: glb ? 'model/gltf-binary' : 'text/javascript',
      body: readFileSync(
        glb
          ? dir + 'rob_lucci_hybrid_v2.glb'
          : resolve('node_modules/three', '.' + file),
      ),
    })
  })
  await page.goto('http://localhost:5199/')
  await page.evaluate(async () => {
    const T = await import('three')
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
    const { scene: root, animations } = await new GLTFLoader().loadAsync(
      'model.glb',
    )
    const renderer = new T.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
    })
    const scene = new T.Scene()
    scene.background = new T.Color(0x39383e)
    const light = new T.DirectionalLight(0xfff0d7, 2.6)
    light.position.set(4, 6, 5)
    const rim = new T.DirectionalLight(0xe5e4ff, 2.1)
    rim.position.set(-4, 4, -4)
    scene.add(root, light, rim, new T.HemisphereLight(0xfffaff, 0xb2a1aa, 1.55))
    const rig = new T.SkeletonHelper(root)
    rig.material.depthTest = false
    rig.renderOrder = 9
    scene.add(rig)
    const mixer = new T.AnimationMixer(root)
    const parts = root.children.filter((o) => o.isMesh)
    for (const o of parts) {
      o.frustumCulled = false
      o.orig = o.material
      o.clay = new T.MeshStandardMaterial({
        color: 0xbdb6b0,
        side: T.DoubleSide,
      })
      o.wire = new T.MeshBasicMaterial({ color: 0xdbcaba, wireframe: true })
      const w = o.geometry.attributes.skinWeight
      const col = new Float32Array(w.count * 3)
      for (let i = 0; i < w.count; i++) {
        const n = Math.max(w.getX(i), w.getY(i), w.getZ(i), w.getW(i))
        col.set([n, 0.1, 1 - n], i * 3)
      }
      o.pigment = o.geometry.attributes.color
      o.weights = new T.Float32BufferAttribute(col, 3)
    }
    window.render = (angle, view, clip, time, width, height) => {
      mixer.stopAllAction()
      if (clip) {
        mixer.clipAction(animations.find((a) => a.name === clip)).play()
        mixer.setTime(time)
      }
      rig.visible = view === 'rig'
      for (const o of parts) {
        const suit = [
          'jacket',
          'lapels',
          'trousers',
          'tie',
          'shirt',
          'buttons',
          'cuffs',
          'pocket',
          'tailSeam',
        ].includes(o.name)
        o.visible =
          view === 'suit'
            ? suit
            : view === 'skin'
              ? !suit
              : o.name !== 'inner_skin'
        o.material =
          view === 'clay' ? o.clay : view === 'wire' ? o.wire : o.orig
        o.geometry.setAttribute(
          'color',
          view === 'weights' ? o.weights : o.pigment,
        )
      }
      const face = view === 'face'
      const span = face ? 0.8 : clip ? 3.15 : 2.62
      const w = ((span / 2) * width) / height
      const camera = new T.OrthographicCamera(
        -w,
        w,
        span / 2,
        -span / 2,
        0.01,
        12,
      )
      const y = face ? 2.065 : clip ? 1.43 : 1.22
      const a = (angle * Math.PI) / 180
      camera.position.set(5 * Math.sin(a), y, 5 * Math.cos(a))
      camera.lookAt(0, y, 0)
      renderer.setSize(width, height)
      renderer.render(scene, camera)
      return renderer.domElement.toDataURL().split(',')[1]
    }
  })
  const render = async (...args) =>
    Buffer.from(
      await page.evaluate((args) => window.render(...args), args),
      'base64',
    )
  const ff = spawnSync('python3', [
    '-c',
    'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())',
  ])
    .stdout.toString()
    .trim()
  function save(args, frames) {
    const result = spawnSync(
      ff,
      [
        '-loglevel',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        '24',
        '-i',
        '-',
        ...args,
      ],
      { input: Buffer.concat(frames) },
    )
    if (result.status) throw Error(result.stderr)
  }
  for (const view of ['full', 'face']) {
    const frames = []
    for (const a of [0, -45, -90, 180, 90, 45])
      frames.push(
        await render(
          a,
          view,
          '',
          0,
          view === 'face' ? 510 : 490,
          view === 'face' ? 510 : 770,
        ),
      )
    save(['-vf', 'tile=6x1', '-frames:v', '1', dir + view + '.png'], frames)
  }
  if (!process.argv.includes('--quick')) {
    const frames = []
    for (const mode of ['skin', 'suit', 'clay', 'wire', 'weights', 'rig'])
      frames.push(await render(-15, mode, '', 0, 500, 780))
    save(
      ['-vf', 'tile=3x2', '-frames:v', '1', dir + 'construction.png'],
      frames,
    )
    const video = []
    for (let i = 0; i < 96; i++)
      video.push(await render(i * 3.75, 'full', '', 0, 600, 800))
    save(['-pix_fmt', 'yuv420p', dir + 'turntable.mp4'], video)
    const motion = []
    for (const clip of [
      'Idle',
      'Walk_Forward',
      'Run_Forward',
      'Sprint',
      'Grip',
      'Crouch',
      'Jump',
      'Land',
    ])
      for (let i = 0; i < 24; i++)
        motion.push(
          await render(
            -40,
            'full',
            clip,
            ((clip === 'Grip' ? 3 : 1) * i) / 24,
            600,
            800,
          ),
        )
    save(['-pix_fmt', 'yuv420p', dir + 'motion.mp4'], motion)
  }
} finally {
  await browser.close()
}
