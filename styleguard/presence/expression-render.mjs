import { build } from '../../apps/creator/node_modules/vite/dist/node/index.js'
import { chromium } from '../../node_modules/@playwright/test/index.mjs'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
const out = process.argv[2] ?? 'styleguard/presence/evidence/expressions'
mkdirSync(out, { recursive: true })
const bundle = await build({
  configFile: false,
  // Match Creator, even when the standalone validator installs another three revision.
  resolve: {alias: [{find: /^three$/, replacement: resolve('node_modules/three/build/three.module.js')}] },
  logLevel: 'error',
  build: {
    write: false,
    minify: false,
    lib: { entry: resolve('styleguard/presence/expression-scene.js'), name: 'review', formats: ['iife'] },
  },
})
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.route('**/presence-review', (r) => r.fulfill({ contentType: 'text/html', body: '<body></body>' }))
  await page.route('**/assets/**', (r) => {
    const file = new URL(r.request().url()).pathname
      .replace('/assets/alex-preview/', '/review/alex-v2/creator-dev/')
      .replace('creator-dev/upper-r1/', 'upper-r1/models/')
      .slice(1)
    if (file.includes('..')) return r.abort()
    return r.fulfill({ path: resolve(file) })
  })
  await page.goto('http://localhost:4173/presence-review')
  await page.addScriptTag({ content: bundle[0].output[0].code })
  let encoder
  if (process.env.FFMPEG)
    await page.exposeFunction('frame', async (data) => {
      if (!encoder.stdin.write(Buffer.from(data.split(',')[1], 'base64'))) await once(encoder.stdin, 'drain')
    })
  for (const gender of ['male', 'female']) {
    if (process.env.FFMPEG)
      encoder = spawn(
        process.env.FFMPEG,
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
          '-pix_fmt',
          'yuv420p',
          '-crf',
          '17',
          '-movflags',
          '+faststart',
          resolve(out, gender + '.mp4'),
        ],
        { stdio: ['pipe', 'ignore', 'inherit'] },
      )
    try {
      const baseline = Object.fromEntries(
        ['standard', 'sculpt'].map((name) => [
          name,
          'data:image/webp;base64,' +
            readFileSync(
              new URL('./evidence/expressions/' + gender + '-' + name + '-before.webp', import.meta.url),
            ).toString('base64'),
        ]),
      )
      const sheets = await page.evaluate(([g, b]) => review.render(g, b), [gender, baseline])
      for (const [name, data] of Object.entries(sheets))
        writeFileSync(out + '/' + gender + '-' + name + '.webp', Buffer.from(data.split(',')[1], 'base64'))
      if (errors.length) throw Error(errors.join('\n'))
    } finally {
      if (encoder) {
        encoder.stdin.end()
        const [status] = await once(encoder, 'close')
        if (status) errors.push('Video encoding failed')
      }
    }
    if (errors.length) throw Error(errors.join('\n'))
  }
} finally {
  await browser.close()
}
