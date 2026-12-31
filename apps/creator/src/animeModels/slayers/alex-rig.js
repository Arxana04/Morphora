import * as T from 'three'
import joints from './alex-joints.json' with { type: 'json' }
import fit from './alex-fit.json' with { type: 'json' }

const V = (...a) => new T.Vector3(...a)
const smooth = T.MathUtils.smoothstep
const profiles = {
  tanjiro: [0.26, 0.54, 0.49, 0.47, 0.22, 0.21],
  nezuko: [0.11, 0.08, 0.09, 0.18, 0.08, 0.23],
  zenitsu: [0.14, 0.23, 0.27, 0.24, 0.14, 0.15],
  inosuke: [0.39, 0.84, 0.77, 0.75, 0.26, 0.28],
  flame: [0.36, 0.72, 0.67, 0.66, 0.37, 0.29],
  mist: [0.09, 0.17, 0.15, 0.16, 0.09, 0.11],
  sound: [0.54, 0.92, 0.88, 0.85, 0.47, 0.42],
  butterfly: [0.12, 0.16, 0.13, 0.15, 0.08, 0.2],
  love: [0.23, 0.31, 0.25, 0.33, 0.15, 0.35],
  serpent: [0.16, 0.32, 0.28, 0.23, 0.12, 0.14],
  stone: [0.67, 0.99, 0.94, 0.92, 0.71, 0.55],
  water: [0.29, 0.57, 0.52, 0.45, 0.25, 0.21],
  wind: [0.33, 0.76, 0.71, 0.67, 0.29, 0.26],
}
export function appearance(id) {
  return Object.fromEntries(fit.channels.map((key, i) => [key, profiles[id][i]]))
}

// The local rest axes and uniform scales come from the pinned Alex V1.
// Keep the skin inverse matrices in actor coordinates for reuse at any world pose.
export function alexRig(root, id) {
  const bones = joints.map(([name, , x, y, z, scale]) => {
    const b = new T.Bone()
    b.name = name
    b.position.set(x, y, z)
    b.scale.setScalar(scale)
    return b
  })
  const byName = Object.fromEntries(bones.map((b) => [b.name, b]))
  const number = Object.fromEntries(bones.map((b, i) => [b.name, i]))
  for (const [i, [, parent]] of joints.entries()) if (parent >= 0) bones[parent].add(bones[i])
  const rig = bones[0]
  rig.updateMatrixWorld(true)
  const skeleton = new T.Skeleton(bones)
  root.add(rig)
  root.userData.alex = { hash: fit.hash, morphs: appearance(id) }
  const scale = rig.scale.x
  // Weight generated fabrics in their flat, unposed rest frame.
  function bind(mesh, region, s = 0) {
    const g = mesh.geometry,
      p = g.attributes.position
    const ids = [],
      weights = []
    const bone = (a, b, f) => {
      ids.push(f === 1 ? 0 : number[a], f === 0 ? 0 : number[b], 0, 0)
      weights.push(1 - f, f, 0, 0)
    }
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        side = (s || x) > 0 ? 'Left' : 'Right'
      if (region === 'arm') {
        if (y < 0.951) bone(side + 'Hand', side + 'LowerArm', smooth(y, 0.789, 0.882))
        else bone(side + 'LowerArm', side + 'UpperArm', smooth(y, 0.982, 1.113))
      } else if (region === 'legs') {
        if (y < 0.25) bone(side + 'Foot', side + 'LowerLeg', smooth(y, 0.105, 0.184))
        else if (y < 0.71) bone(side + 'LowerLeg', side + 'UpperLeg', smooth(y, 0.421, 0.576))
        else bone(side + 'UpperLeg', 'Hips', smooth(y, 0.77, 0.957))
      } else if (y < 0.9165) bone('Hips', side + 'UpperLeg', 0.67 * (1 - smooth(y, 0.58, 0.9165)))
      else if (y < 1.08) bone('Hips', 'Spine', smooth(y, 0.9165, 1.08))
      else if (y < 1.26) bone('Spine', 'Chest', smooth(y, 1.08, 1.26))
      else bone('Chest', 'UpperChest', smooth(y, 1.26, 1.35))
    }
    g.scale(scale, scale, scale)
    g.setAttribute('skinIndex', new T.Uint16BufferAttribute(ids, 4))
    g.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
    const out = new T.SkinnedMesh(g, mesh.material)
    out.name = mesh.name
    out.castShadow = out.receiveShadow = true
    out.bind(skeleton, new T.Matrix4())
    out.boundingSphere = new T.Sphere(V(0, 1, 0), 1.4)
    mesh.removeFromParent()
    root.add(out)
    return out
  }
  return { bones: byName, bind }
}

const angles = (x, y, z = 0) => new T.Quaternion().setFromEuler(new T.Euler(x, y, z, 'YXZ'))
function solve(upper, lower, tip, offset, bend, scale) {
  const a = lower.position.length() * scale,
    b = tip.position.length() * scale
  const d = T.MathUtils.clamp(offset.length(), Math.abs(a - b) + 0.0001, a + b - 0.0001)
  const axis = offset.clone().normalize()
  const along = (d * d + a * a - b * b) / (2 * d)
  const elbow = bend
    .addScaledVector(axis, -axis.dot(bend))
    .normalize()
    .multiplyScalar(Math.sqrt(Math.max(0, a * a - along * along)))
    .addScaledVector(axis, along)
  upper.quaternion.setFromUnitVectors(lower.position.clone().normalize(), elbow.clone().normalize())
  const fore = new T.Quaternion().setFromUnitVectors(
    tip.position.clone().normalize(),
    axis.multiplyScalar(d).sub(elbow).normalize(),
  )
  lower.quaternion.copy(upper.quaternion).invert().multiply(fore)
  return fore
}
export function exercise(t, side = 1) {
  const band = (a, b, c, d) => smooth(t, a, b) * (1 - smooth(t, c, d))
  return {
    side,
    guard: band(0.08, 0.27, 0.54, 0.79),
    ready: band(0.65, 1.09, 1.17, 1.38),
    cut: band(1.17, 1.38, 1.47, 1.98),
    flinch: band(2.06, 2.18, 2.27, 2.56),
  }
}
export function motion(b, weapon, eyes, id) {
  const phase = Object.keys(profiles).indexOf(id) * 0.419
  // Grip coordinates are relative to UpperChest. Both hands solve against
  // the same rotating handle, accounting for Alex's nested limb scales.
  return (t, d, a, speech = 0, clock = t, storm = 0, action = null) => {
    const { ready = 0, guard = 0, cut = 0, side = 1, flinch = 0, step = 0 } = action ?? {}
    const active = !!action
    const breath = Math.sin(t * 2.6 + phase)
    const crouch = active ? 0.047 + 0.041 * cut + 0.022 * flinch : 0.006 + 0.002 * breath
    b.Hips.position.set(0, 0.9165 - crouch, active ? 0.068 * cut - 0.032 * flinch : 0)
    const turn = active
      ? side * (0.39 * ready - 0.56 * cut - 0.23 * guard)
      : 0.038 * Math.sin(t + phase)
    b.Spine.rotation.set(0.027 + 0.117 * cut - 0.16 * flinch, 0.39 * turn, 0)
    b.Chest.rotation.set(0.047 * cut - 0.028 * ready, 0.61 * turn, 0.077 * side * (ready - cut))
    b.Head.rotation.set(
      0.021 * breath + speech * (0.044 + 0.036 * Math.sin(4 * clock)) - 0.055 * flinch,
      -0.79 * turn + (active ? 0 : 0.127 * Math.sin(0.71 * t + phase) * (1 - speech)),
      0.023 * Math.sin(t * 0.92 + phase),
    )
    b.Hair.rotation.x = 0.03 * breath + 0.075 * cut + 0.055 * storm
    b.Jaw.rotation.x = speech * 0.061 * (1 + Math.sin(clock * 13))
    eyes.scale.y = 0.045 + 0.955 * smooth(Math.abs(((clock + phase) % 4.37) - 0.28), 0, 0.096)
    const grip = V(
      side * (0.05 * ready - 0.041 * cut + 0.058 * guard),
      -0.036 + 0.265 * ready + 0.077 * guard - 0.021 * flinch,
      0.353 + 0.088 * cut - 0.044 * flinch,
    )
    const aim = angles(
      -0.75 - 1.12 * ready + 0.88 * cut,
      side * (0.29 * cut - 0.16 * ready - 0.96 * guard),
      side * 0.07 * guard,
    )
    weapon.position.copy(grip)
    weapon.quaternion.copy(aim)
    weapon.scale.setScalar(active ? 1 : 0.00001)
    for (const s of [-1, 1]) {
      const name = s > 0 ? 'Left' : 'Right'
      const leg = b[name + 'UpperLeg'],
        knee = b[name + 'LowerLeg'],
        foot = b[name + 'Foot']
      const stride = active
        ? s * (0.134 + 0.036 * cut) + s * 0.064 * step * Math.sin(t * 10)
        : s * 0.033
      const lift = active ? 0.038 * step * Math.max(0, s * Math.cos(t * 10)) : 0
      const ankle = V(
        s * (active ? 0.084 : 0.028),
        0.09 + lift - b.Hips.position.y,
        stride - b.Hips.position.z,
      )
      const shin = solve(leg, knee, foot, ankle, V(s * 0.18, 0, 1), 1)
      foot.quaternion
        .copy(shin)
        .invert()
        .multiply(angles(0, s * 0.14))
      const upper = b[name + 'UpperArm'],
        lower = b[name + 'LowerArm'],
        hand = b[name + 'Hand']
      const shoulder = b[name + 'Shoulder'].position.clone().add(upper.position)
      const gesture = s > 0 ? speech * (0.5 + 0.5 * Math.sin(clock * 2.71 + phase)) : 0
      const palm = active
        ? aim.clone().multiply(angles(-0.16 * cut, 0, -s * 0.31))
        : angles(-0.13 - gesture * 0.67, 0, s * 0.04)
      const wrist = active
        ? V(0, 0, s < 0 ? 0 : -0.131)
            .applyQuaternion(aim)
            .add(grip)
            .sub(
              V(-s * 0.025, -0.068, 0)
                .multiplyScalar(upper.scale.x * hand.scale.x)
                .applyQuaternion(palm),
            )
        : V(
            s * (0.286 + 0.036 * gesture),
            -0.447 + 0.119 * gesture,
            0.071 + 0.235 * gesture + 0.019 * breath,
          )
      const fore = solve(
        upper,
        lower,
        hand,
        wrist.sub(shoulder),
        V(s * 0.78, -1, -0.46),
        upper.scale.x,
      )
      hand.quaternion.copy(fore).invert().multiply(palm)
      for (const finger of ['Index', 'Middle', 'Ring', 'Little', 'Thumb'])
        for (let j = 0; j < 3; j++) {
          const joint = b[name[0] + finger + j]
          joint.rotation.z =
            -s * (active ? (finger === 'Thumb' ? 0.5 : j === 0 ? 1.22 : 0.97) : 0.14)
        }
    }
    return weapon
  }
}
