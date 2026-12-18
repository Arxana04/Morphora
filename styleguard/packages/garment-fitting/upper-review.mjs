// Run from the repository root after upper-check.mjs and upper-render.mjs.
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const base = 'review/alex-v2/creator-dev/',
  revision = 'review/alex-v2/upper-r1/'
const read = (path) => JSON.parse(fs.readFileSync(path, 'utf8'))
const sha = (path) => createHash('sha256').update(fs.readFileSync(path)).digest('hex')
const budget = read('styleguard/standards/clothing.standard.json').maxTriangles
const source = read('assets/registry.json').assets
const { body, garments } = read(revision + 'measurements.json')
const before = read(revision + 'before.json'),
  after = read(revision + 'after.json')
const layers = ['skin', 'shorts', 'trousers']
const report = { approval: 'review_required', body, hashes: {}, garments: {} }
for (const name of ['male_base_v2', 'shorts', 'Alex-motion', 'trousers'])
  report.hashes[name] = sha(base + name + '.glb')
report.hashes.fittedTrousers = sha(revision + 'models/trousers.glb')
assert.equal(
  report.hashes.male_base_v2,
  'a433c7d4cc1d44f71d264cf131f8cecba9540049bfbb067839ab0ca76808481a',
)
const counts = (frames) => Object.fromEntries(layers.map((k) => [k, frames.filter((f) => f[k]).length]))
for (const name of ['crew_tee', 'charcoal', 'gakuran', 'hoodie']) {
  const spec = garments[name],
    m = spec.after,
    prior = spec.before
  const old = before[name],
    current = after[name]
  assert.equal(spec.bodyHash, report.hashes.male_base_v2)
  assert.equal(spec.sourceHash, sha(base + name + '.glb'))
  assert.equal(spec.sha256, sha(revision + 'models/' + name + '.glb'))
  assert.equal(current.hash, spec.sha256, 'Stale motion evidence for ' + name)
  const result = (report.garments[name] = { ...spec, presets: {}, findings: [] })
  result.budget = { maxTriangles: budget, excess: Math.max(0, m.triangles - budget) }
  if (m.triangles > budget)
    result.budget.feedback = 'Retopologize before publishing and repeat the fitting checks.'
  const check = (pass, rule, feedback) => {
    if (!pass) {
      result.findings.push({ rule: 'clothing.upper.' + rule, feedback })
      process.exitCode = 1
    }
  }
  check(!current.errors, 'format', 'Resolve validator diagnostics in after.json.')
  check(
    m.crownEase > 0 && m.sideEase > 0 && m.crownEase <= prior.crownEase && m.sideEase <= prior.sideEase,
    'shoulder.ease',
    'Inspect the acromion and deltoid sections for contact or excess padding.',
  )
  check(
    m.shoulderWidth <= prior.shoulderWidth,
    'shoulder.expansion',
    'Inspect outer sleeve width against the previous cut.',
  )
  check(
    ['upper-hip', 'mid-hip', 'lower-hip'].includes(spec.length) &&
      Math.abs(m.hem - spec.targetHemMm) < 3 &&
      m.belowBand > 0,
    'hem.landmark',
    'Check the lowest torso edge against the cut target and waistband.',
  )
  check(
    spec.maxCollisionShift <= 19.01,
    'fit.cumulativeDisplacement',
    'Inspect projection and smoothing fields before increasing clearance.',
  )
  const presets = source.find((a) => a.id === 'alex_' + name).compatibleBodyPresets
  for (const preset of presets) {
    const frames = current.frames.filter((f) => f.preset === preset),
      original = old.frames.filter((f) => f.preset === preset)
    const keys = (rows) => rows.map((f) => [f.label, f.time])
    assert.deepEqual(keys(frames), keys(original))
    assert(frames.length >= 101 && frames[0].label === 'rest')
    const contacts = frames.filter((f) => layers.some((k) => f[k]))
    const hems = frames.map((f) => f.hem)
    result.presets[preset] = {
      frames: frames.length,
      before: counts(original),
      after: counts(frames),
      worldHemRangeMm: [Math.min(...hems), Math.max(...hems)],
      contactFrames: contacts.map((f) => [f.label, f.time]),
    }
    for (const k of layers)
      check(
        !contacts.some((f) => f[k]),
        k === 'skin' ? 'motion.skin' : 'layer.' + k,
        'Inspect ' +
          preset +
          ' contacts by triangle and pose in after.json. Adjust local weights or ease.',
      )
  }
  console.log(
    name,
    result.findings.length,
    'flags',
    Object.values(result.presets).reduce((s, p) => s + p.contactFrames.length, 0),
    'contact frames',
  )
}
fs.writeFileSync(revision + 'review.json', JSON.stringify(report, null, 2) + '\n')
