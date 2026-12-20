import fs from 'node:fs'
import { createHash } from 'node:crypto'
const catalog = JSON.parse(fs.readFileSync('reference-assets/base-bodies/catalog.json'))
fs.mkdirSync('public/references', { recursive: true })
// Each gender's default reference installs as <gender>.glb; other pinned body revisions as <gender>-<version>.glb.
const pinned = Object.entries(catalog).flatMap(([gender, ref]) => [
  { name: gender, ref },
  ...Object.entries(ref.revisions ?? {})
    .filter(([version, r]) => version !== ref.version && r.body && r.sha256)
    .map(([version, r]) => ({ name: gender + '-' + version, ref: r })),
])
const inventory = JSON.parse(fs.readFileSync('standards/canonical-inheritance.standard.json'))
const alex = inventory.foundations.find(f => f.id === 'body_male_alex_v2')
pinned.push({ name: 'male-' + alex.version, ref: alex })
for (const { name, ref } of pinned) {
  const dest = 'public/references/' + name + '.glb'
  fs.rmSync(dest, { force: true })
  const file = ['reference-assets/base-bodies/' + name + '.glb', ref.path ? '../' + ref.path : '../assets/' + ref.body].find((f) =>
    fs.existsSync(f),
  )
  if (file && createHash('sha256').update(fs.readFileSync(file)).digest('hex') === ref.sha256)
    fs.copyFileSync(file, dest)
  else console.warn('Unavailable or unpinned reference', name)
}
for (const ext of ['glb', 'json']) fs.copyFileSync('fixtures/valid/crew.' + ext, 'public/crew.' + ext)
