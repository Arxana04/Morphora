import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { verifyApproval, reviewPayload } from '../packages/report-generator/approval.ts'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import type { Report } from '../packages/report-generator/index.ts'
test('same decision and geometry in dashboard and CLI, 12 distinct renders, invalid upload', async ({
  page,
}, info) => {
  const dir = info.outputPath('renders')
  const cli: Report = JSON.parse(
    execFileSync(
      process.execPath,
      ['bin.mjs', 'render', 'fixtures/valid/crew.glb', '--report', dir, '--json'],
      { encoding: 'utf8', timeout: 95000 },
    ),
  )
  expect(cli.renders).toHaveLength(12)
  expect(new Set(cli.renders.map((f) => f.sha256)).size).toBe(12)
  for (const f of cli.renders) {
    expect(f.assetHash).toBe(cli.assetHash)
    const png = fs.readFileSync(dir + '/' + fs.readdirSync(dir)[0] + '/' + f.file)
    expect(createHash('sha256').update(png).digest('hex')).toBe(f.sha256)
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([512, 512])
  }
  const { publicKey, privateKey } = generateKeyPairSync('ed25519'),
    keys = new Map([['test-reviewer', publicKey]])
  const sig = sign(null, reviewPayload(cli), privateKey)
  expect(() => verifyApproval(cli, 'test-reviewer', sig, keys)).toThrow()
  expect(() => verifyApproval({ ...cli, assetVersion: '2.0.0' }, 'test-reviewer', sig, keys)).toThrow()
  await page.goto('/')
  await expect(page.locator('.gallery img')).toHaveCount(6)
  await page.getByRole('button', { name: 'Geometry', exact: true }).click()
  await page.getByAltText('Back', { exact: true }).click()
  await page.getByRole('button', { name: 'Wireframe' }).click()
  await page.getByTitle('Show skeleton').click()
  await page.getByLabel('Show base body').uncheck()
  const dl = page.waitForEvent('download')
  await page.getByText('Export JSON').click()
  const browser: Report = JSON.parse(fs.readFileSync(await (await dl).path(), 'utf8'))
  for (const k of [
    'outcome',
    'technicalOutcome',
    'assetHash',
    'ruleVersions',
    'profile',
    'standardVersion',
    'references',
    'checks',
  ] as const)
    expect(browser[k]).toEqual(cli[k])
  expect(browser.renders.map((f) => f.assetHash)).toEqual(cli.renders.map((f) => f.assetHash))
  const toggle = page.getByRole('button', { name: /Fit inspection/ })
  await toggle.click()
  await expect(page.locator('.fit-summary')).toContainText('Chest section')
  await expect(page.locator('.fit-summary')).toContainText('Closed · modeled')
  await expect(page.locator('.fit-summary')).toContainText('Modeled crossings')
  await expect(page.locator('.fit-summary')).toContainText('Crease edges')
  await expect(page.locator('.fit-summary')).toContainText('Missing torso skin')
  const preset = page.getByLabel('Reference preset')
  await expect(preset.locator('option')).toHaveCount(5)
  await preset.selectOption('male_muscular')
  await expect(page.locator('.gallery img')).toHaveCount(6)
  await expect(page.locator('.fit-summary')).toContainText('4.3 mm')
  const second = page.waitForEvent('download')
  await page.getByText('Export JSON').click()
  const switched: Report = JSON.parse(fs.readFileSync(await (await second).path(), 'utf8'))
  expect(switched.renders).toHaveLength(12)
  expect(switched.renders.every((f) => f.reference === 'male_muscular')).toBe(true)
  expect(switched.renders[0].sha256).not.toBe(browser.renders[0].sha256)
  await toggle.click()
  await page.screenshot({ path: info.outputPath('preset.png') })
  await page
    .getByLabel('Upload asset')
    .setInputFiles(['fixtures/fit/intersecting.glb', 'fixtures/fit/intersecting.json'])
  await expect(toggle).toContainText('252 pairs')
  await toggle.click()
  await expect(page.locator('.fit-key')).toBeVisible()
  await expect(page.locator('.fit-summary')).toContainText('Skin contacts33')
  await page.screenshot({ path: info.outputPath('contacts.png') })
  await page
    .getByLabel('Upload asset')
    .setInputFiles(['fixtures/invalid/corrupt.glb', 'fixtures/valid/crew.json'])
  await expect(page.getByTestId('decision')).toHaveAttribute('data-technical', 'CHANGES_REQUIRED')
  await page.getByRole('button', { name: /^Errors / }).click()
  await expect(page.getByText('file.container')).toBeVisible()
})

test('animated mesh replay, evidence isolation and VRM springs', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const meta = JSON.parse(fs.readFileSync('fixtures/valid/crew.json', 'utf8'))
  await page.route('**/crew.json', (route) =>
    route.fulfill({ json: { ...meta, bodyTypes: ['male_lean'] } }),
  )
  await page.goto('/')
  await page.getByRole('button', { name: 'Run motion tests' }).click()
  const clips = page.getByLabel('Motion clip')
  await expect(clips.locator('option')).toHaveCount(11)
  await clips.selectOption('4')
  await page.getByRole('button', { name: 'Motion sample 5', exact: true }).click()
  await expect(page.locator('.motion')).toContainText('Shorts pairs30')
  await expect(page.locator('.motion')).toContainText('Skin pairs10')
  await expect(page.locator('.motion')).toContainText('Modeled pairs')
  await expect(page.locator('.motion')).toContainText('left armpit')
  await page.screenshot({ path: info.outputPath('jump.png') })
  const animated = await page.locator('canvas').screenshot()
  await clips.selectOption('-1')
  expect(await page.locator('canvas').screenshot()).not.toEqual(animated)
  const dl = page.waitForEvent('download')
  await page.getByText('Export JSON').click()
  const r: Report = JSON.parse(fs.readFileSync(await (await dl).path(), 'utf8'))
  expect(r.checks.filter((x) => x.ruleId === 'physics.clip')).toHaveLength(10)
  expect(r.renders).toHaveLength(12)
  expect(r.checks.find((x) => x.ruleId === 'render.views')?.message).toContain('neutral pose')
  await page
    .getByLabel('Upload asset')
    .setInputFiles(['fixtures/motion/strand.vrm', 'fixtures/motion/strand.json'])
  await page.getByRole('button', { name: 'Run motion tests' }).click()
  await clips.selectOption('5')
  await page.getByRole('button', { name: 'Motion sample 3', exact: true }).click()
  await expect(page.locator('.motion')).toContainText('Spring step')
  await page.screenshot({ path: info.outputPath('spring.png') })
  expect(errors).toEqual([])
})

test('local vision uses the isolated captures, exports a review and clears stale results on preset change', async ({
  page,
}, info) => {
  test.skip(
    !fs.existsSync('optional/vision/models/vision_model_quantized.onnx'),
    'Run npm run setup:vision to enable local models',
  )
  const dir = info.outputPath('style')
  const r: Report = JSON.parse(
    execFileSync(
      process.execPath,
      ['bin.mjs', 'validate', 'fixtures/valid/crew.glb', '--style', '--report', dir, '--json'],
      { encoding: 'utf8', timeout: 120000 },
    ),
  )
  const features = r.checks.find((x) => x.ruleId === 'visual.features')!
  expect(features.status).toBe('pass')
  expect(features.evidence).toHaveLength(12)
  const result =
    features.measuredValue as import('../packages/visual-style-validator/analysis.ts').Analysis
  expect(result.views).toHaveLength(6)
  expect(result.models).toHaveLength(2)
  for (const [i, file] of features.evidence!.entries()) {
    const png = fs.readFileSync(dir + '/' + fs.readdirSync(dir)[0] + '/' + file)
    expect(createHash('sha256').update(png).digest('hex')).toBe(result.hashes[i])
  }
  await page.goto('/')
  await page.getByRole('button', { name: 'Analyze style' }).click()
  await expect(page.locator('.style-review')).toBeVisible()
  await page.getByRole('button', { name: 'Inspect Left', exact: true }).click()
  await expect(page.locator('.style-review h4').last()).toContainText('Left')
  const dl = page.waitForEvent('download')
  await page.getByText('Export JSON').click()
  const browser: Report = JSON.parse(fs.readFileSync(await (await dl).path(), 'utf8'))
  expect(browser.outcome).toBe('REVIEW_REQUIRED')
  expect(browser.checks.find((x) => x.ruleId === 'visual.features')?.measuredValue).toEqual(result)
  await page.locator('.style-review summary').click()
  await page.getByLabel('Reviewer').fill('Automated test')
  await page.getByLabel('Design family').fill('Download exercise')
  await page.getByLabel('Style example').selectOption('rejected')
  await page.getByLabel(/Observations/).fill('Temporary test record only')
  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export review' }).click()
  const record = JSON.parse(fs.readFileSync(await (await saved).path(), 'utf8'))
  expect(record.frames).toHaveLength(12)
  expect(record.hashes).toEqual(result.hashes)
  expect(record.label).toBe('rejected')
  await page.getByLabel('Reference preset').selectOption('male_heavy')
  await expect(page.getByRole('button', { name: 'Analyze style' })).toBeEnabled()
  await expect(page.locator('.style-review')).toHaveCount(0)
})
