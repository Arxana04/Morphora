import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'

const file = (path) => new URL('./evidence/' + path, import.meta.url)
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(file('index.html').href)
  for (let i = 0; i < 6; i++) {
    await page.selectOption('select', { index: i })
    await page.waitForFunction(() => views.every(([, img]) => img.naturalWidth && img.naturalHeight))
  }
  assert.deepEqual(errors, [])
  for (const gender of ['male', 'female']) {
    const frames = ['before', 'after'].map((v) =>
      'data:image/png;base64,' + readFileSync(file(v + '/' + gender + '-front.png')).toString('base64'))
    const changed = await page.evaluate(async (urls) => {
      const [a, b] = await Promise.all(urls.map(async (src) => {
        const img = new Image()
        img.src = src
        await img.decode()
        if (img.naturalWidth !== 1024 || img.naturalHeight !== 1024) throw Error('Unexpected sheet dimensions')
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 256
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0)
        return ctx.getImageData(0, 0, 256, 256).data
      }))
      return a.filter((v, i) => v !== b[i]).length
    }, frames)
    console.log(gender, 'neutral RGBA values changed', changed)
    assert.equal(changed, 0)
  }
} finally {
  await browser.close()
}
