import { joint, sides, tau } from './sculpt.js'

// A continuous scalp under the cut. Keep the hairline above the eyebrows
// and expose the ear on the tied side of the survivor's head.
export function hairstyle(s, rig, hero, shine) {
  const { head } = rig,
    { hair, role } = hero
  const straight = role === 'witness',
    chief = role === 'commander'
  const { sin, cos, abs, PI } = Math
  const dark = straight ? 0x191932 : chief ? 0x9b703f : 0x9c723d
  const scalp = (u, t, extra = 0) => {
    const a = tau * u,
      z = cos(a)
    const cut = straight
      ? 0.015 + 0.14 * Math.min(1, Math.max(0, z * 1.8))
      : 0.042 + 0.17 * Math.min(1, Math.max(0, z * 1.56)) + 0.009 * cos(5 * a)
    const b = 0.005 + t * Math.acos((cut - 0.144) / 0.162)
    const r = sin(b) * (1 + extra + 0.005 * sin(a * 34 + t * 2))
    return [0.138 * r * sin(a), 0.144 + 0.162 * cos(b), -0.009 + 0.156 * r * z]
  }
  s.panel(
    head,
    hair,
    96,
    20,
    (u, t) => scalp(u, t),
    (i, x, y) => 0.77 + Math.max(0, y) * 0.76 + 0.054 * cos((i % 97) * 2.2),
  )
  for (let i = 0; i < 34; i++) {
    const u = i / 34
    s.panel(head, i % 3 === 0 ? shine : dark, 2, 10, (p, t) =>
      scalp(u + 0.005 * (p - 0.5) * sin(t * PI), 0.06 + t * 0.94, 0.004),
    )
  }
  const sway = joint(head, 0, 0.09, -0.087, 'trailing hair')
  const fringe = joint(head, 0, 0.225, 0.107, 'fringe')
  // Sections are height, half-width, depth, forward and lateral offset.
  // Keep adjacent sections overlapping so that turns do not reveal the skull.
  const ribbon = (part, c, levels) => {
    // Round the corners of a section without smoothing away the tips.
    const curves = [levels[0]]
    for (let i = 1; i < levels.length; i++) {
      const a = levels[i - 1],
        b = levels[i]
      for (const t of [0.25, 0.75]) curves.push(a.map((v, j) => v + (b[j] - v) * t))
    }
    curves.push(levels.at(-1))
    s.panel(
      part,
      c,
      14,
      curves.length - 1,
      (u, v, i, j) => {
        const [y, w, d, z, x = 0] = curves[j]
        return [x + w * sin(tau * u), y, z + d * cos(tau * u)]
      },
      (i) => 0.94 + 0.048 * cos((i % 15) * 3.1),
    )
  }
  if (straight) {
    ribbon(sway, hair, [
      [-0.533, 0.117, 0.017, -0.145],
      [-0.491, 0.147, 0.05, -0.142],
      [-0.33, 0.16, 0.072, -0.109],
      [-0.165, 0.15, 0.079, -0.091],
      [-0.06, 0.134, 0.08, -0.027],
      [0.033, 0.132, 0.072, 0.013],
      [0.089, 0.113, 0.06, 0.015],
      [0.161, 0.064, 0.031, 0.028],
    ])
    for (let i = -10; i <= 10; i++) {
      const u = i / 10,
        y = -0.586 + 0.072 * u * u + 0.026 * sin(i * 7)
      s.lock(
        sway,
        i % 5 ? hair : dark,
        [u * 0.096, 0.112, -0.016],
        [u * 0.192, -0.165, -0.262],
        [u * 0.153, y, -0.17 + 0.035 * u * u],
        0.024,
        0.014,
      )
      s.lock(
        sway,
        shine,
        [u * 0.12, 0, -0.072],
        [u * 0.17, -0.22, -0.245],
        [u * 0.152, y + 0.052, -0.174 + 0.025 * u * u],
        0.0018,
        0.002,
      )
    }
    // Close the gap behind the ear as the head turns over the shoulder.
    for (const k of sides)
      ribbon(head, hair, [
        [-0.139, 0.017, 0.029, -0.128, 0.104 * k],
        [-0.035, 0.036, 0.057, -0.078, 0.107 * k],
        [0.087, 0.029, 0.072, -0.021, 0.116 * k],
        [0.182, 0.025, 0.054, -0.01, 0.116 * k],
        [0.264, 0.019, 0.036, -0.013, 0.074 * k],
      ])
    // Squared-off fringe. Each strip wraps over the forehead and turns under.
    for (let i = -6; i <= 6; i++) {
      const x = i * 0.016,
        y = 0.158 + 0.003 * sin(i * 5) + (0.004 * abs(i)) / 6
      const end = 0.144 - 4.45 * x * x
      ribbon(head, hair, [
        [y, 0.008, 0.006, end, x],
        [y + 0.002, 0.0083, 0.009, end, x],
        [0.19, 0.0096, 0.01, end + 0.002, x * 0.99],
        [0.23, 0.011, 0.015, end - 0.011, x * 0.93],
        [0.267, 0.01, 0.016, end - 0.04, x * 0.77],
        [0.291, 0.008, 0.009, 0.049, x * 0.49],
      ])
      s.lock(
        head,
        shine,
        [x * 0.84, 0.254, end - 0.011],
        [x, 0.231, end + 0.008],
        [x, 0.211 + 0.005 * cos(i), end + 0.01],
        0.005,
        0.0015,
      )
    }
    for (const k of sides) {
      ribbon(head, hair, [
        [-0.073, 0.014, 0.021, 0.096, k * 0.113],
        [-0.065, 0.021, 0.026, 0.094, k * 0.113],
        [0.064, 0.022, 0.04, 0.075, k * 0.119],
        [0.176, 0.025, 0.049, 0.057, k * 0.118],
        [0.235, 0.028, 0.041, 0.044, k * 0.099],
        [0.278, 0.01, 0.026, 0.028, k * 0.075],
      ])
      for (let j = 0; j < 4; j++)
        s.lock(
          head,
          j === 1 ? shine : hair,
          [k * 0.099, 0.221, 0.084],
          [k * (0.142 - j * 0.011), 0.094, 0.115],
          [k * (0.128 - j * 0.011), -0.073 - 0.009 * sin(j), 0.111],
          0.005,
          0.004,
        )
    }
  } else if (chief) {
    for (const k of sides) {
      // Two low ties sit below the ears and fan out over the back of the coat.
      for (let i = 0; i < 7; i++) {
        const q = (i - 3) * 0.008
        s.lock(
          head,
          i % 3 ? hair : shine,
          [k * 0.018, 0.276, -0.039],
          [k * (0.178 + q), 0.154, -0.119],
          [k * 0.083, 0.008, -0.118],
          0.036,
          0.024,
        )
      }
      s.ball(s.native?joint(sway,0,0,0,'item:ties'):sway, 0x363338, 0.085 * k, -0.072, -0.033, 0.033, 0.019, 0.035)
      ribbon(sway, hair, [
        [-0.496, 0.011, 0.015, -0.124, k * 0.126],
        [-0.448, 0.031, 0.026, -0.141, k * 0.134],
        [-0.315, 0.033, 0.032, -0.146, k * 0.122],
        [-0.183, 0.035, 0.036, -0.119, k * 0.111],
        [-0.092, 0.028, 0.03, -0.047, k * 0.086],
        [-0.051, 0.024, 0.022, -0.028, k * 0.084],
      ])
      for (let i = -2; i <= 2; i++)
        s.lock(
          sway,
          i === 0 ? shine : hair,
          [k * 0.085, -0.088, -0.055],
          [k * (0.112 + i * 0.018), -0.244, -0.213],
          [k * (0.14 + i * 0.012), -0.51 + 0.019 * i, -0.137],
          0.009,
          0.012,
        )
      for (let i = 0; i < 8; i++) {
        const u = i / 7
        const levels = [
          [
            -0.039 - 0.066 * u + 0.006 * sin(17 * u),
            0.001,
            0.001,
            0.103 + u * 0.023,
            0.108 + u * 0.018,
          ],
          [0.047, 0.009, 0.012, 0.091 - u * 0.026, 0.097 + u * 0.035],
          [0.151, 0.012, 0.016, 0.118 - u * 0.036, 0.088 + u * 0.033],
          [0.219, 0.016, 0.017, 0.132 - u * 0.027, 0.057 + u * 0.038],
          [0.263, 0.014, 0.014, 0.103 - u * 0.018, 0.019 + u * 0.032],
          [0.294, 0.009, 0.008, 0.058 - u * 0.015, 0.004 + u * 0.016],
        ]
        ribbon(
          head,
          i === 5 ? shine : hair,
          levels.map(([y, w, d, z, x]) => [y, w, d, z, x * k]),
        )
      }
      s.seam(
        head,
        dark,
        [
          [k * 0.004, 0.293, 0.059],
          [k * 0.026, 0.26, 0.117],
          [k * 0.069, 0.21, 0.14],
          [k * 0.087, 0.158, 0.131],
          [k * 0.097, 0.096, 0.112],
        ],
        0.0011,
      )
    }
  } else {
    // Fold overlapping arcs into the low bun and wrap a small strand around its base.
    s.ball(head, hair, 0, 0.125, -0.166, 0.098, 0.091, 0.078)
    for (let i = 0; i < 13; i++) {
      const a = (i * tau) / 13,
        x = sin(a),
        y = cos(a)
      s.lock(
        head,
        i % 4 ? hair : shine,
        [0.075 * x, 0.125 + 0.067 * y, -0.123],
        [0.167 * x, 0.124 + 0.143 * y, -0.203],
        [0.038 * y, 0.12 - 0.036 * x, -0.245],
        0.034,
        0.022,
        [y, -x, 0],
      )
    }
    for (const k of sides) {
      for (let i = 0; i < 10; i++) {
        const q = i / 9
        s.lock(
          head,
          i % 4 ? hair : shine,
          [k * 0.063, 0.275, 0.06 - q * 0.06],
          [k * (0.167 + 0.042 * q), 0.239 - 0.159 * q, -0.032],
          [k * 0.055, 0.118 - q * 0.044, -0.202],
          0.021,
          0.014,
          [0, 1, 0],
        )
      }
      s.lock(
        head,
        hair,
        [k * 0.102, 0.209, 0.079],
        [k * 0.148, 0.123, 0.055],
        [k * 0.121, 0.039, 0.036],
        0.016,
        0.012,
      )
    }
    for (let j = 0; j < 10; j++) {
      const u = j / 9
      // The part is offset. Long strands fall across one side of the face.
      ribbon(fringe, j === 7 ? shine : hair, [
        [
          -0.247 + 0.155 * u + 0.015 * sin(u * 12),
          0.001,
          0.001,
          0.021 - u * 0.056,
          -0.086 - 0.047 * u,
        ],
        [-0.115, 0.009, 0.01, 0.032 - u * 0.054, -0.075 - 0.053 * u],
        [-0.052, 0.012, 0.013, 0.046 - u * 0.034, -0.05 - 0.056 * u],
        [0.011, 0.014, 0.014, 0.045 - u * 0.026, -0.018 - 0.048 * u],
        [0.048, 0.017, 0.014, 0.002 - u * 0.023, 0.024 - 0.046 * u],
        [0.071, 0.011, 0.012, -0.056, 0.038 - 0.038 * u],
      ])
    }
    for (let i = 0; i < 5; i++)
      s.lock(
        head,
        i === 2 ? shine : hair,
        [0.039, 0.287, 0.059],
        [0.115, 0.235, 0.159 - i * 0.012],
        [0.126, 0.084 + i * 0.016, 0.051 - i * 0.018],
        0.023,
        0.013,
      )
    s.lock(
      fringe,
      hair,
      [0.043, 0.036, 0.006],
      [0.063, -0.047, 0.083],
      [0.109, -0.188, -0.01],
      0.005,
      0.003,
    )
    s.lock(
      fringe,
      hair,
      [0.007, 0.034, 0.012],
      [-0.035, -0.083, 0.07],
      [-0.042, -0.158, 0.032],
      0.004,
      0.003,
    )
  }
  // Sample the previous directed pose before stride resets the skeleton.
  return (dt, time, speed) => {
    const f = 1 - Math.exp(-dt * 9)
    sway.rotation.x +=
      f *
      (0.034 * sin(time * 2.3) +
        Math.min(0.44, speed * 0.086) -
        head.rotation.x * 0.79 -
        sway.rotation.x)
    sway.rotation.y += f * (-head.rotation.y * 0.56 + 0.048 * sin(time * 3) - sway.rotation.y)
    sway.rotation.z += f * (-0.22 * rig.body.rotation.y + 0.028 * cos(time * 2.1) - sway.rotation.z)
    fringe.rotation.x +=
      f * (Math.min(0.06, -0.17 * head.rotation.x) + 0.02 * sin(time * 3) - fringe.rotation.x)
    fringe.rotation.z += f * (-0.12 * head.rotation.y + 0.014 * cos(time * 2.8) - fringe.rotation.z)
  }
}
