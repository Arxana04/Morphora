import { joint, tau } from './sculpt.js'

// Eyelids and iris details share the eye's existing batches. Individual
// fibres follow the pupil, while the little catchlight stays on the cornea.
export function eyeDetail(s, eye, iris, hero, side, r, outline) {
  const { panel, seam, ball } = s
  panel(
    iris,
    hero.iris,
    48,
    4,
    (u, v) => {
      const a = u * tau,
        radius = r * (0.41 + v * 0.44)
      return [Math.cos(a) * radius, Math.sin(a) * radius, 0.0018 + 0.00012 * Math.sin(v * Math.PI)]
    },
    (i, x, y) => {
      const a = Math.atan2(y, x)
      if (hero.role === 'witness') return 0.96 - (y / r) * 0.135 + 0.038 * Math.sin(a * 31)
      return (0.94 - (0.44 * y) / r) * (0.9 + 0.19 * Math.cos(a * 17) + 0.13 * Math.sin(a * 29))
    },
  )
  ball(
    iris,
    hero.role === 'witness' ? 0xf7f7ff : 0xffefbc,
    r * 0.39,
    -0.48 * r,
    0.003,
    0.0014,
    0.0009,
    0.00034,
  )
  for (const top of [true, false]) {
    const points = []
    for (let j = 0; j < 13; j++) {
      const u = (j - 6) / 6
      const [x, y, z] = outline(u, top)
      points.push([x, y + (top ? 0.005 : -0.003) * (1 - u * u), z - 0.0004])
    }
    seam(eye, top ? 0x98564e : 0xe6997e, points, top ? 0.00076 : 0.0006)
  }
  panel(eye, 0x28181e, 24, 2, (u, v) => {
    const [x, y, z] = outline(2 * u - 1, true)
    return [x + v * u ** 5 * 0.005 * side, y + v * (0.001 + 0.003 * u), z + 0.0019]
  })
}

export function facePlanes(s, head, hero, profile) {
  const { panel, ball, seam } = s
  const strong = hero.role === 'commander'
  const width = strong ? 1.12 : hero.role === 'survivor' ? 0.97 : 1.23
  // Subtle temple shade, nose bridge, cheek light and a softer jawline.
  panel(
    head,
    hero.skin,
    64,
    profile.length - 1,
    (u, v, i, j) => {
      const [y, w, d, z = 0] = profile[j]
      const a = tau * u + Math.PI
      return [
        w * Math.sin(a) * (1 + (width - 1) * Math.max(0, 1 - y / 0.1)),
        y,
        z + Math.cos(a) * d,
      ]
    },
    (i, x, y, z) => {
      const cheek = Math.exp(-((Math.abs(x) - 0.061) ** 2 / 0.00062 + (y - 0.073) ** 2 / 0.00031))
      return (
        0.94 +
        0.09 * cheek +
        0.055 * Math.max(0, z / 0.12) -
        0.12 * Math.max(0, (y - 0.144) / 0.136)
      )
    },
  )
  panel(head, hero.skin, 16, 12, (u, v) => {
    const a = (u - 0.5) * Math.PI
    const y = 0.065 + v * 0.06
    const w = (strong ? 0.009 : 0.007) * (0.79 + 0.3 * Math.cos(v * 5))
    return [
      w * Math.sin(a),
      y,
      0.112 +
        0.007 * v +
        Math.cos(a) *
          ((hero.role === 'survivor' ? 0.011 : 0.006) +
            (hero.role === 'witness' ? 0.006 : 0.009) * Math.exp(-((v - 0.19) ** 2) / 0.029)),
    ]
  })
  for (const sign of [-1, 1]) {
    ball(head, 0xa65d51, sign * 0.0049, 0.068, 0.122, 0.0017, 0.00096, 0.0012)
    seam(
      head,
      0xffcc9f,
      [
        [sign * 0.119, 0.104, 0.014],
        [sign * 0.126, 0.091, 0.014],
        [sign * 0.122, 0.075, 0.013],
      ],
      0.0015,
    )
  }
}

// Deform the rim, teeth, and tongue together. The rest vertices are retained
// once and sampled by absolute pose to avoid drift between dialogue beats.
export function speakingMouth(s, head) {
  const lips = joint(head, 0, 0.042, 0.112, 'lips')
  const section = (u, v) => {
    const x = 2 * u - 1
    const arch = 1 - x * x
    return [x * 0.024, 0.009 * v * Math.sqrt(Math.max(0, arch)), 0.001 - 0.005 * x * x]
  }
  const layer = (color, lo, hi, z, span = 1) => {
    s.panel(lips, color, 24, 4, (u, v) => {
      const [x, y, d] = section(0.5 + (u - 0.5) * span, lo + v * (hi - lo))
      return [x, y, d + z]
    })
  }
  layer(0x471e26, -1, 1, 0)
  layer(0xa94b50, -0.89, -0.34, 0.00023, 0.64)
  layer(0xffe6cc, 0.48, 0.89, 0.00042, 0.82)
  layer(0x8c4849, 0.88, 1.15, 0.00057)
  layer(0xbd685a, -1.12, -0.82, 0.00047)
  let rest, previous
  return ({ open = 0, smile = 0, round = 0, concern = 0 }) => {
    const pos = lips.children[0]?.geometry.attributes.position
    if (!pos) return
    const curve = 0.0011 + smile * 0.004 - concern * 0.003
    if (previous === curve && lips.userData.open === open && lips.userData.round === round) return
    previous = curve
    lips.userData.open = open
    lips.userData.round = round
    rest ??= pos.array.slice()
    lips.scale.y = 0.125 + open * 1.035
    lips.position.y = 0.042 - 0.004 * open
    const width = 1 + 0.16 * smile - 0.29 * round
    for (let i = 0; i < pos.count; i++) {
      const x = rest[i * 3],
        u = x / 0.024
      pos.setXYZ(
        i,
        x * width,
        rest[i * 3 + 1] + (curve * u * u) / lips.scale.y,
        rest[i * 3 + 2] + 0.002 * round,
      )
    }
    pos.needsUpdate = true
  }
}
