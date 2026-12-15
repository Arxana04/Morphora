// Extract only canonical motion channels. Never distribute the source character here.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { WebIO } from '@gltf-transform/core'
const root = process.env.CHARACTER_LIBRARY_DIR
if (!root) throw Error('Set CHARACTER_LIBRARY_DIR to the licensed character-library checkout')
const { hierarchy } = JSON.parse(
  fs.readFileSync(new URL('../../standards/rig.standard.json', import.meta.url)),
)
const out = {}
for (const [gender, key] of [
  ['male', 'Alex'],
  ['female', 'anya'],
]) {
  const bytes = fs.readFileSync(path.join(root, key, 'exports/InPlace.glb'))
  const doc = await new WebIO().readBinary(bytes)
  const clips = []
  for (const name of ['Idle', 'Walk_Forward', 'Run_Forward', 'Sprint_Forward', 'Jump']) {
    const a = doc
      .getRoot()
      .listAnimations()
      .find((a) => a.getName() === name)
    const rotations = {}
    let hips, frames, fps
    for (const c of a.listChannels()) {
      const n = c.getTargetNode(),
        canonical = n
          .getName()
          .replace(
            /^([LR])(UpperArm|LowerArm|Shoulder|Hand|UpperLeg|LowerLeg|Foot|Toes)$/,
            (m, l, b) => (l === 'L' ? 'Left' : 'Right') + b,
          )
      if (!Object.hasOwn(hierarchy, canonical)) continue
      const s = c.getSampler(),
        times = s.getInput().getArray()
      fps ??= Math.round(1 / times[1])
      if (
        s.getInterpolation() !== 'LINEAR' ||
        times.some((t, i) => Math.abs(t - i / fps) > 1e-5) ||
        (frames && frames !== times.length)
      )
        throw Error([name, canonical, ...times.slice(0, 10), ...times.slice(-3)].join(' '))
      frames = times.length
      const data = s.getOutput().getArray()
      const round = (x) => Math.round(x * 1e7) / 1e7
      if (c.getTargetPath() === 'translation' && canonical === 'Hips')
        hips = Array.from(data, (x, i) => round(x - n.getTranslation()[i % 3]))
      else if (c.getTargetPath() === 'rotation') rotations[canonical] = Array.from(data, round)
      else throw Error('Unexpected channel')
    }
    if (!hips) throw Error('Missing hip track')
    clips.push({ name, frames, fps, hips, rotations })
  }
  out[gender] = {
    source: key + '/exports/InPlace.glb',
    sha256: createHash('sha256').update(bytes).digest('hex'),
    clips,
  }
}
fs.writeFileSync(new URL('locomotion.json', import.meta.url), JSON.stringify(out) + '\n')
