import { BufferGeometry, Float32BufferAttribute, Matrix4, Vector3, type Object3D } from 'three'
import { surfaces, cast, sides, type Indexed } from '../anatomy-validator/spatial.ts'
import type { Model, Ref } from '../shared-types/index.ts'
import standard from '../../standards/fitting.standard.json'

// Millimetres in the morphed rig's rest frame. Rings run clockwise viewed from
// above. Shared chords split a single shell at both axillae and the crotch.
type Weights = Record<string, number>
const mix = (a: number, b: number, t: number) => a + (b - a) * t
function blend(a: string, b: string, t: number): Weights {
  t = Math.max(0, Math.min(1, t))
  return { [a]: 1 - t, [b]: t }
}
export function fittingBody(body: Pick<Model, 'bones'>, ref: Ref, skin: Indexed) {
  const pos: number[] = [],
    index: number[] = [],
    weights: Weights[] = []
  const at = (k: string) =>
    new Vector3().setFromMatrixPosition(new Matrix4().fromArray(body.bones[k])).multiplyScalar(1000)
  const female = ref.id.startsWith('female'),
    scale = female ? 0.942 : 1
  const {
    bodyMass: m,
    muscularity: u,
    chestWidth: c,
    waistWidth: w,
    hipWidth: h,
    shoulderWidth: s,
  } = ref.morphs
  const head = at('Head').y,
    neck = at('Neck').y,
    hip = at('Hips').y,
    chest = at('Chest').y,
    waist = at('Spine').y
  const arm = at('LeftUpperArm'),
    elbow = at('LeftLowerArm'),
    wrist = at('LeftHand')
  const knee = at('LeftLowerLeg'),
    foot = at('LeftFoot')
  const add = (x: number, y: number, z: number, weight: Weights) => {
    pos.push(x / 1000, y / 1000, z / 1000)
    return weights.push(weight) - 1
  }
  function ring(
    n: number,
    y: number,
    x: number,
    z: number,
    r: number,
    d: number,
    weight: Weights,
    offset = 0,
  ) {
    return Array.from({ length: n }, (_, i) => {
      const theta = (2 * Math.PI * i) / n + offset
      return add(x + r * Math.cos(theta), y, z + d * Math.sin(theta), weight)
    })
  }
  function join(a: number[], b: number[]) {
    if (a.length !== b.length) throw Error('Mismatched body loops')
    a.forEach((v, i) => {
      const j = (i + 1) % a.length
      index.push(v, a[j], b[i], b[i], a[j], b[j])
    })
    return b
  }
  function cap(row: number[], center: number, top = false) {
    row.forEach((v, i) => {
      const next = row[(i + 1) % row.length]
      index.push(center, top ? next : v, top ? v : next)
    })
  }
  function chord(a: number, b: number, n: number, y: number, weight: Weights) {
    return Array.from({ length: n - 1 }, (_, i) => {
      const t = (i + 1) / n
      return add(
        mix(pos[3 * a], pos[3 * b], t) * 1000,
        y,
        mix(pos[3 * a + 2], pos[3 * b + 2], t) * 1000,
        weight,
      )
    })
  }
  // Probe only labelled skin. The visible arm center can be over 70 mm
  // lateral to the bone. Where covered, extrapolate from the nearest section.
  function section(y: number, guess: number) {
    const hits = [-1, 1].map((sign) =>
      cast(skin, new Vector3(guess / 1000, y / 1000, 0), new Vector3(sign, 0, 0)),
    )
    if (!hits[0] || !hits[1]) return
    const r = (hits[1].x - hits[0].x) * 500
    if (r < 12 || r > 56) return
    const x = (hits[1].x + hits[0].x) * 500
    const front = cast(skin, new Vector3(x / 1000, y / 1000, 0), new Vector3(0, 0, 1))
    return { x, r, d: front ? Math.min(1.35 * r, front.z * 1000) : r }
  }
  const shift = (female ? 48 : 58) * s + 34 * m + 9 * u
  const upper = section(arm.y - 110, arm.x + shift) ?? section(elbow.y - 40, elbow.x + shift)
  const ax = upper?.x ?? arm.x + shift
  const ar = (female ? 28 : 31) + 5 * m + 4 * u
  const rx = (female ? 112 : 128) + 25 * c + 19 * m + 8 * u
  const wr = (female ? 91 : 108) + 29 * w + 23 * m
  const hr = (female ? 134 : 139) + 32 * h + 17 * m
  const pit = arm.y - 92 * scale,
    split = Math.min(ax - ar - 3, rx + 13)
  const skull = { Head: 1 }
  let row: number[] = []
  for (const [dy, r, d, z] of [
    [210, 22, 27, 1],
    [197, 58, 71, 2],
    [166, 83, 95, 3],
    [120, 92, 103, 4],
    [78, 86, 98, 7],
    [42, 74, 87, 12],
    [15, 54, 67, 16],
    [0, 45, 48, 3],
  ]) {
    const loop = ring(48, head + dy, 0, z, r, d, skull)
    if (row.length) join(row, loop)
    else cap(loop, add(0, head + 214, 1, skull), true)
    row = loop
  }
  const neckRadius = female ? 41 : 48
  for (const [y, r, d] of [
    [neck, neckRadius, neckRadius],
    [neck - 24 * scale, neckRadius + 6, neckRadius + 4],
    [arm.y + 29 * scale, 0.49 * ax, 59 * scale],
    [arm.y + 17 * scale, 0.81 * ax, 68 * scale + 8 * m],
    [arm.y - 3, ax + 15, 76 * scale + 12 * m],
    [arm.y - 42, ax + ar, 82 * scale + 18 * m],
    [pit, ax + ar, 83 * scale + 19 * m],
  ]) {
    const loop = ring(48, y, 0, -3, r, d, { UpperChest: 1 })
    for (const i of loop) {
      const x = pos[i * 3] * 1000,
        side = x > 0 ? 'Left' : 'Right',
        lateral = Math.abs(x) / r
      const a = Math.max(0, Math.min(1, (Math.abs(x) - 55) / (ax - 55)))
      if (y <= arm.y - 3) {
        const outer = mix(split, r, (lateral - Math.SQRT1_2) / (1 - Math.SQRT1_2))
        pos[i * 3] =
          (Math.sign(x) * (lateral < Math.SQRT1_2 ? (split * lateral) / Math.SQRT1_2 : outer)) / 1000
        pos[i * 3 + 2] *= 1 - 0.28 * lateral ** 4
      }
      const t = Math.min(1, Math.max(0, (a - 0.44) * 1.8))
      weights[i] =
        y > neck - 30 * scale
          ? blend('UpperChest', 'Neck', (y - neck + 34) / 34)
          : { UpperChest: 1 - a, [side + 'Shoulder']: a * (1 - t), [side + 'UpperArm']: a * t }
    }
    row = join(row, loop)
  }
  const left = chord(row[42], row[6], 8, pit, { UpperChest: 0.55, LeftUpperArm: 0.45 })
  const right = chord(row[18], row[30], 8, pit, { UpperChest: 0.55, RightUpperArm: 0.45 })
  for (const side of sides) {
    const sign = side === 'Left' ? 1 : -1
    let loop =
      sign === 1
        ? [...row.slice(42), ...row.slice(0, 7), ...left.reverse()]
        : [...row.slice(18, 31), ...right.reverse()]
    const offset = ((sign === 1 ? -6 : 4) * Math.PI) / 10
    for (const [y, r, d] of [
      [pit - 20, ar, ar + 3],
      [pit - 46, ar, ar + 2],
      [elbow.y + 54, ar - 2, ar],
      [elbow.y, ar - 4, ar - 2],
      [elbow.y - 49, ar, ar + 2],
      [wrist.y + 80, 24, 27],
      [wrist.y, 19, 24],
      [wrist.y - 42, 20, 32],
      [wrist.y - 90, 15, 27],
      [wrist.y - 136, 9, 19],
    ]) {
      const t = Math.max(0, (y - wrist.y) / (pit - wrist.y))
      const guess = mix(wrist.x, ax, Math.min(1, t * 1.7))
      const a = y >= wrist.y ? section(y, guess) : undefined
      const x = Math.max(
        a?.x ?? guess,
        (y > hip - 240 ? mix(hr, wr, Math.max(0, Math.min(1, (y - hip) / (waist - hip)))) : 100) +
          (a?.r ?? r) +
          6,
      )
      const wt =
        y > elbow.y - 55
          ? blend(side + 'UpperArm', side + 'LowerArm', (elbow.y + 58 - y) / 108)
          : blend(side + 'LowerArm', side + 'Hand', (wrist.y + 40 - y) / 65)
      loop = join(loop, ring(20, y, sign * x, 0, a?.r ?? r, a?.d ?? d, wt, offset))
    }
    cap(loop, add(sign * Math.max(wrist.x, hr + 16), wrist.y - 145, 0, { [side + 'Hand']: 1 }))
  }
  row = [...row.slice(6, 19), ...right.reverse(), ...row.slice(30, 43), ...left.reverse()]
  const hd = (female ? 87 : 81) + 17 * h + 13 * m
  for (const [y, r, d, z] of [
    [pit - 20, rx, 83 * scale + 20 * m, 0],
    [chest, rx, (female ? 87 : 80) + 16 * m + 9 * c, 3],
    [mix(chest, waist, 0.5), mix(rx, wr, 0.55), 74 * scale + 21 * m, 1],
    [waist, wr, 71 * scale + 19 * m + 9 * w, 3],
    [mix(waist, hip, 0.58), mix(wr, hr, 0.66), mix(75 + 18 * m, hd, 0.65), 0],
    [hip, hr, hd, -4],
    [hip - 42, hr, hd, -5],
    [hip - 78, hr - 2, hd - 7, -3],
  ]) {
    const wt =
      y > chest
        ? blend('Chest', 'UpperChest', (y - chest) / 76)
        : y > waist
          ? blend('Spine', 'Chest', (y - waist) / (chest - waist))
          : blend('Hips', 'Spine', (y - hip) / (waist - hip))
    row = join(row, ring(40, y, 0, z, r, d, wt, Math.PI * 0.3))
  }
  // First ring vertex is at 54 degrees. Split front to back at 90 and 270.
  const bridge = chord(row[4], row[24], 6, hip - 80, { Hips: 1 })
  for (const side of sides) {
    const sign = side === 'Left' ? 1 : -1
    let loop =
      sign === 1
        ? [...row.slice(24), ...row.slice(0, 5), ...bridge]
        : [...row.slice(4, 25), ...bridge.slice().reverse()]
    const offset = ((sign === 1 ? -10 : 3) * Math.PI) / 13
    const thigh = hr * 0.46
    for (const [y, x, r, d, z] of [
      [hip - 103, hr / 2, thigh, hd - 10, 0],
      [hip - 180, hr / 2, thigh * 0.94, hd - 14, 1],
      [knee.y + 103, knee.x + 6 * h, 52 + 8 * m, 58 + 9 * m, 2],
      [knee.y, knee.x, 42 + 4 * m, 47 + 4 * m, 2],
      [knee.y - 63, knee.x, 46 + 4 * m, 51 + 5 * m, -4],
      [knee.y - 139, knee.x, 47, 52, -5],
      [foot.y + 91, foot.x, 34, 39, -2],
      [foot.y, foot.x, 30, 33, 0],
      [foot.y * 0.7, foot.x, 35, 62, 25],
      [foot.y * 0.43, foot.x, 39, 95, 56],
      [foot.y * 0.16, foot.x, 37, 93, 56],
      [5, foot.x, 32, 84, 55],
    ]) {
      const wt =
        y > knee.y + 70
          ? blend('Hips', side + 'UpperLeg', (hip - 35 - y) / 104)
          : y > foot.y + 90
            ? blend(side + 'UpperLeg', side + 'LowerLeg', (knee.y + 68 - y) / 130)
            : blend(side + 'LowerLeg', side + 'Foot', (foot.y + 85 - y) / 94)
      loop = join(
        loop,
        ring(
          26,
          y,
          sign * x,
          y <= foot.y ? z * ref.proportions.footSize : z,
          r * scale,
          d * scale * (y <= foot.y ? ref.proportions.footSize : 1),
          wt,
          offset,
        ),
      )
    }
    cap(loop, add(sign * foot.x, 2, 50, { [side + 'Foot']: 1 }))
  }
  const geometry = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(pos, 3))
    .setIndex(index)
  const items = surfaces([
    { geometry, name: standard.source, material: 'modeled-anatomy', skinned: true },
  ])
  return { items, weights, centres: { arm: ax, hip: hr / 2 }, positions: pos }
}
export type FittingBody = ReturnType<typeof fittingBody>
export function poseBody(fit: FittingBody, root: Object3D) {
  const bones = [...new Set(fit.weights.flatMap((w) => Object.keys(w)))].map((name) => {
    const node = root.getObjectByName(name)!
    return { node, inverse: node.matrixWorld.clone().invert(), matrix: new Matrix4() }
  })
  const influences = fit.weights.map((w) =>
    Object.entries(w).map(([name, t]) => ({
      matrix: bones.find((b) => b.node.name === name)!.matrix,
      t,
    })),
  )
  const p = new Vector3(),
    v = new Vector3(),
    buf = fit.items[0].geometry.attributes.position
  return () => {
    for (const b of bones) b.matrix.multiplyMatrices(b.node.matrixWorld, b.inverse)
    influences.forEach((list, i) => {
      p.set(0, 0, 0)
      for (const { matrix, t } of list)
        p.addScaledVector(v.fromArray(fit.positions, 3 * i).applyMatrix4(matrix), t)
      buf.setXYZ(i, p.x, p.y, p.z)
    })
    fit.items[0].tree.refit()
  }
}
