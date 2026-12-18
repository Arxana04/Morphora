import { buildVisibilityMask } from './mask.ts'
import fs from 'node:fs'
import path from 'node:path'
import { maxBytes, preset, metadata } from '../shared-types/index.ts'
import { inspectStack, type Layer } from '../compatibility-validator/layers.ts'
import { surfaces } from '../anatomy-validator/spatial.ts'
import { zone } from '../anatomy-validator/fabric.ts'
import { mannequin, wearable, fitVariant } from './prepare.ts'
import { validate } from '../validator-core/index.ts'
import standard from '../../standards/fitting.standard.json'

function read(file: string, max = maxBytes) {
  // Check the opened handle, not the path, so the file can't be swapped in between.
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0))
  try {
    const stat = fs.fstatSync(fd)
    if (!stat.isFile() || stat.size > max) throw Error('Expected a bounded regular file')
    return fs.readFileSync(fd)
  } finally {
    fs.closeSync(fd)
  }
}
const [mode, id, ...args] = process.argv.slice(2)
const ref = preset(id)
if (!ref || !['fit', 'stack', 'mask'].includes(mode))
  throw Error('Expected fit PRESET input.glb new-directory [--transfer] or stack PRESET file.glb ...')
const base = read('public/references/' + id.split('_')[0] + '.glb')
const m = await mannequin(base, ref)
function load(file: string) {
  if (!file?.endsWith('.glb')) throw Error('Provide a GLB with matching JSON metadata')
  return {
    bytes: read(file),
    meta: metadata.parse(JSON.parse(read(file.slice(0, -4) + '.json', 65536).toString())),
  }
}
if (mode === 'mask') {
  const { bytes, meta } = load(args[0])
  console.log(JSON.stringify(await buildVisibilityMask(base, bytes, meta, ref)))
} else if (mode === 'stack') {
  if (args.length >= standard.maxLayers) throw Error('Layer budget exceeded')
  const layers: Layer[] = [{ name: 'modeled-body', kind: 'body', items: m.fit.items }]
  for (const file of args) {
    const { bytes, meta } = load(file)
    const asset = await wearable(bytes, meta, m)
    layers.push({
      name: meta.id,
      kind: meta.fit?.layer ?? (meta.category === 'accessory' ? 'accessory' : 'primary'),
      items: surfaces(asset.surfaces),
    })
  }
  console.log(JSON.stringify(inspectStack(layers, id, zone(m.body)), null, 2))
} else {
  const [file, destination, flag] = args
  if (!destination || args.length > 3 || (flag && !['--transfer', '--relax'].includes(flag)))
    throw Error('Expected an unused output directory and optional --transfer or --relax')
  const { bytes, meta } = load(file)
  const { output, variant, ...changes } = await fitVariant(
    bytes,
    meta,
    m,
    flag === '--transfer' ? 'transfer' : flag === '--relax' ? 'relax' : 'preserve',
  )
  const report = await validate({
    filename: 'variant.glb',
    bytes: output,
    category: variant.category,
    metadata: variant,
    loadReference: async () => base,
    motion: true,
  })
  fs.mkdirSync(destination)
  for (const [name, data] of Object.entries({
    'variant.glb': output,
    'variant.json': JSON.stringify(variant, null, 2),
    'inspection.json': JSON.stringify({ changes, report }, null, 2),
  }))
    fs.writeFileSync(path.join(destination, name), data, { flag: 'wx' })
  console.log(JSON.stringify({ ...changes, outcome: report.outcome, provisional: true, destination }))
}
