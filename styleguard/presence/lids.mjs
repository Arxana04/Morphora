import { blinkRecording } from './blink-recording.mjs'
import { build } from '../../apps/creator/node_modules/vite/dist/node/index.js'
import { chromium } from '../../node_modules/@playwright/test/index.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const out = process.argv[2] ?? 'docs/eyelids'
mkdirSync(out, { recursive: true })
const detail = process.argv.includes('--library') ? 'library' : process.argv.includes('--movie')
  ? 'movie'
  : process.argv.includes('--original')
    ? 'original'
    : process.argv.includes('--audit')
      ? 'audit'
      : process.argv.includes('--detail')
const diagnostic = process.argv.includes('--contours')
const bundle = await build({
  configFile: false,
  plugins: diagnostic
    ? [
        {
          name: 'inspect-lids',
          transform(code, id) {
            if (!id.endsWith('/character-assembler/dist/blink.js')) return
            const marker = 'lid=mix(lid,ink,max(lash,.78*rim));'
            if (!code.includes(marker)) throw new Error('Missing lid shader')
            return code.replace(
              marker,
              marker +
                `
        if(abs(y-margins.w)<1.5 && arch>0.) lid=vec3(.7,.3,1.);
        lid=mix(lid,vec3(0.,.8,1.),lash);
        if(abs(y-lower)<2.) lid=vec3(1.,.2,.05);
        if(abs(y-seam)<1.5 && arch>0.) lid=vec3(.2,1.,.2);
        if(arch<.08 && abs(y-corner)<5. && u>0. && u<1.) lid=vec3(1.);
      `,
            )
          },
        },
      ]
    : [],
  // Match Creator, even when the standalone validator installs another three revision.
  resolve: { alias: [{ find: /^three$/, replacement: resolve('node_modules/three/build/three.module.js') }] },
  logLevel: 'error',
  build: {
    write: false,
    minify: false,
    lib: { entry: resolve('styleguard/presence/lids.js'), name: 'review', formats: ['iife'] },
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
  await page.route('**/presence-review', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<body></body>' }),
  )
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
  for (const gender of process.argv.includes('--anya')
    ? ['female']
    : detail && detail !== 'library'
      ? ['male']
      : ['male', 'female']) {
    const sheets = await page.evaluate(([g, d, h]) => review.render(g, d, h), [gender, diagnostic, detail])
    if (errors.length) throw new Error(errors.join('\n'))
    if (detail === 'audit') {
      console.log(JSON.stringify(sheets.samples))
      const [open, , closed, restored] = sheets.samples
      for (const [i, anatomy] of sheets.contours.entries()) {
        for (const [side, eye] of anatomy.eyes.entries()) {
          const rest = sheets.contours[0].eyes[side]
          if (JSON.stringify([eye.inner, eye.outer]) !== JSON.stringify([rest.inner, rest.outer]))
            throw Error('Blink moved a corner')
          for (const { upper, lower, closed } of eye.lids) {
            if (!(upper[1] <= closed[1] && closed[1] <= lower[1])) throw Error('Inverted contours')
            if (i === 2 && upper[1] !== lower[1]) throw Error('Open seam')
          }
        }
      }
      for (const eye of open.eyes) {
        if (eye.light < 3 || eye.light > 85 || eye.pupil < 80)
          throw new Error('Check Alex pupil and catchlight')
      }
      if (closed.eyes.some((eye) => eye.light > 0)) throw new Error('Highlight visible through closed lids')
      if (JSON.stringify(open) !== JSON.stringify(restored))
        throw new Error('Blink changed expression or render resources')
      continue
    }
    const frames = []
    for (const [name, data] of Object.entries(sheets)) {
      const bytes = Buffer.from(data.split(',')[1], 'base64')
      if (name.includes('-frame-')) frames.push(bytes)
      else writeFileSync(resolve(out, name + '.jpg'), bytes)
    }
    if (frames.length) writeFileSync(resolve(out, gender + '.webp'), blinkRecording(frames))
  }
} finally {
  await browser.close()
}
