import { build } from '../../apps/creator/node_modules/vite/dist/node/index.js'
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const out = process.argv[2]
mkdirSync(out, { recursive: true })
const bundle = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    minify: false,
    lib: { entry: resolve('styleguard/presence/scene.js'), name: 'review', formats: ['iife'] },
  },
})
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  page.on('pageerror', console.error)
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text())
  })
  await page.route('**/presence-review', (r) => r.fulfill({ contentType: 'text/html', body: '<body></body>' }))
  await page.goto('http://localhost:4173/presence-review')
  await page.addScriptTag({ content: bundle[0].output[0].code })
  for (const gender of ['male', 'female']) {
    const sheets = await page.evaluate((g) => review.render(g), gender)
    for (const [name, data] of Object.entries(sheets))
      writeFileSync(out + '/' + gender + '-' + name + '.png', Buffer.from(data.split(',')[1], 'base64'))
  }
} finally {
  await browser.close()
}
