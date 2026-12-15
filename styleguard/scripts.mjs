import fs from 'node:fs'
import { createHash } from 'node:crypto'
const catalog = JSON.parse(fs.readFileSync('reference-assets/base-bodies/catalog.json'))
fs.mkdirSync('public/references', { recursive: true })
for (const [gender, ref] of Object.entries(catalog)) {
  const dest = 'public/references/' + gender + '.glb'
  fs.rmSync(dest, { force: true })
  const file = ['reference-assets/base-bodies/' + gender + '.glb', '../assets/' + ref.body].find((f) =>
    fs.existsSync(f),
  )
  if (file && createHash('sha256').update(fs.readFileSync(file)).digest('hex') === ref.sha256)
    fs.copyFileSync(file, dest)
  else console.warn('Unavailable or unpinned reference', gender)
}
for (const ext of ['glb', 'json']) fs.copyFileSync('fixtures/valid/crew.' + ext, 'public/crew.' + ext)
