import { joint, sides, tau } from './sculpt.js'

const ink = 0x272337,
  leather = 0x493238,
  buckle = 0xc7b79a,
  white = 0xeee9e0,
  sage = 0x326049
const strip = (s, parent, c, points, width, depth = 0) => {
  s.panel(parent, c, 2, points.length - 1, (u, v, i, j) => {
    const [x, y, z] = points[j]
    return [x + (u - 0.5) * width, y, z + depth]
  })
}

function hood(s, body, c, edge) {
  // A single folded tube, pulled down at the zipper in front and
  // draped over the shoulder blades at the back.
  const fold = (u, v) => {
    const a = tau * u,
      z = Math.cos(a),
      x = Math.sin(a)
    const front = Math.max(0, z),
      back = Math.max(0, -z)
    const radius = 0.041 + 0.011 * back
    const bend = radius * Math.cos(v * tau)
    return [
      (0.132 + bend) * x,
      0.466 -
        0.103 * front ** 4 -
        0.034 * back ** 4 +
        (0.049 + 0.039 * back) * Math.sin(v * tau) +
        0.011 * Math.sin(3 * a),
      (0.126 + 0.014 * back + bend) * z,
    ]
  }
  s.panel(body, c, 56, 18, fold, (i, x, y) => 0.9 + 0.075 * Math.sin(y * 100 + x * 29))
  s.seam(
    body,
    edge,
    Array.from({ length: 49 }, (_, i) => fold(i / 49, 0.108)),
    0.004,
    true,
  )
  for (const k of sides)
    s.seam(
      body,
      c,
      [
        [0, 0.343, 0.148],
        [0.073 * k, 0.396, 0.146],
        [0.135 * k, 0.467, 0.092],
        [0.127 * k, 0.493, -0.052],
      ],
      0.017,
    )
}

function hyuga(s, body, coat) {
  const { rings, seam, ball } = s
  rings(
    body,
    coat,
    [
      [-0.09, 0.206, 0.161],
      [-0.061, 0.205, 0.157],
      [0.026, 0.202, 0.143],
      [0.162, 0.171, 0.128],
      [0.305, 0.186, 0.138, 0.006],
      [0.382, 0.19, 0.129, 0.007],
      [0.434, 0.193, 0.116],
      [0.502, 0.085, 0.083],
    ],
    0.018,
  )
  rings(body, 0x85769f, [
    [-0.091, 0.207, 0.164],
    [-0.078, 0.209, 0.163],
  ])
  hood(s, body, 0xe9e3e6, 0xf6f3ed)
  // The mesh insert and engraved neck plate sit inside the open hood.
  s.patch(
    body,
    0x82798c,
    [
      [-0.089, 0.468],
      [0.089, 0.468],
      [0, 0.336],
    ],
    (x, y) => [x, y, 0.149],
  )
  for (const k of sides) {
    for (let j = -4; j <= 4; j++) {
      const x = j * 0.017
      seam(
        body,
        ink,
        [
          [x, 0.463, 0.15],
          [x * 0.52 + k * 0.03, 0.407, 0.15],
          [k * 0.021 + x * 0.18, 0.369, 0.15],
        ],
        0.00085,
      )
    }
    seam(
      body,
      white,
      [
        [k * 0.134, 0.482, 0.086],
        [k * 0.085, 0.447, 0.145],
        [k * 0.046, 0.384, 0.151],
        [0, 0.331, 0.152],
      ],
      0.011,
    )
  }
  const line = [
    [0, -0.087, 0.165],
    [0, 0.031, 0.147],
    [0, 0.155, 0.133],
    [0, 0.29, 0.148],
    [0, 0.345, 0.152],
  ]
  strip(s, body, 0x645a77, line, 0.013)
  seam(
    body,
    white,
    line.map(([x, y, z]) => [x, y, z + 0.002]),
    0.0017,
  )
  for (let j = 0; j < 34; j++) {
    const y = 0.328 - 0.012 * j,
      i = line.findIndex((p) => p[1] >= y),
      [, , z] = line[i],
      p = line[i - 1]
    ball(
      body,
      0xc2b7ca,
      0.002 * (j % 2 ? 1 : -1),
      y,
      p[2] + ((z - p[2]) * (y - p[1])) / (line[i][1] - p[1]) + 0.002,
      0.003,
      0.0015,
      0.001,
    )
  }
  ball(body, buckle, 0, 0.322, 0.157, 0.006, 0.015, 0.003)
  const neckPlate=s.native?joint(body,0,0,0,'item:neckPlate'):body
  rings(neckPlate, 0x35354a, [
    [0.45, 0.096, 0.112, 0.036],
    [0.51, 0.091, 0.109, 0.036],
  ])
  const plate = (x, y, d = 0) => [x, y, 0.16 - 3 * x * x + d]
  s.panel(neckPlate, 0xb7bfcc, 18, 3, (u, v) => plate((u - 0.5) * 0.142, 0.453 + v * 0.052))
  for (const k of sides)
    for (let j = 0; j < 3; j++)
      ball(neckPlate, 0x52576a, ...plate(k * 0.062, 0.462 + j * 0.016, 0.002), 0.0027, 0.0027, 0.002)
  const leaf = Array.from({ length: 25 }, (_, i) => {
    const t = i / 24,
      a = t * 7.2
    return plate(-0.003 + 0.02 * t * Math.sin(a), 0.479 - 0.016 * t * Math.cos(a), 0.002)
  })
  seam(neckPlate, ink, [...leaf, plate(0.026, 0.498, 0.002)], 0.0018)
  seam(
    neckPlate,
    ink,
    [plate(-0.017, 0.483, 0.002), plate(-0.032, 0.467, 0.002), plate(-0.004, 0.465, 0.002)],
    0.0017,
  )
}

function hokage(s, body, coat) {
  const { rings, seam } = s
  rings(
    body,
    0xb3ac9f,
    [
      [-0.078, 0.201, 0.157],
      [0.009, 0.18, 0.129],
      [0.153, 0.139, 0.111],
      [0.235, 0.15, 0.13],
      [0.326, 0.186, 0.153, 0.014],
      [0.389, 0.182, 0.139, 0.011],
      [0.451, 0.17, 0.102],
      [0.475, 0.088, 0.073],
    ],
    0.018,
  )
  // Use the same neckline for the two overlapping facings and the inset.
  const neckline = [
    [0.283, 0.004, 0.165],
    [0.325, 0.024, 0.176],
    [0.37, 0.05, 0.171],
    [0.416, 0.062, 0.145],
    [0.449, 0.063, 0.116],
    [0.476, 0.059, 0.093],
    [0.49, 0.051, 0.065],
    [0.496, 0.044, 0.031],
  ]
  s.panel(body, 0xffd5b1, 18, neckline.length - 1, (u, v, i, j) => {
    const [y, w, z] = neckline[j],
      x = (u * 2 - 1) * w
    return [x, y, z - 2.2 * x * x]
  })
  for (const k of sides) {
    const lapel = neckline.map(([y, w, z]) => [k * w, y, z - 2.2 * w * w + 0.005])
    lapel.unshift([-k * 0.059, 0.207, 0.133])
    strip(s, body, 0x544f54, lapel, 0.026)
    seam(body, 0x847a72, lapel, 0.002)
  }
  const belt=s.native?joint(body,0,0,0,'item:belt'):body
  rings(belt, 0x383748, [
    [0.072, 0.169, 0.127],
    [0.14, 0.154, 0.126],
    [0.217, 0.162, 0.132],
  ])
  for (let i = 0; i < 3; i++)
    rings(belt, 0x514f61, [
      [0.093 + i * 0.04, 0.17 - i * 0.004, 0.131],
      [0.1 + i * 0.04, 0.17 - i * 0.004, 0.132],
    ])
  const outerwear=s.native?joint(body,0,0,0,'item:outerwear'):body
  const levels = [
    [-0.392, 0.279, 0.204],
    [-0.33, 0.268, 0.197],
    [-0.115, 0.22, 0.171],
    [0.032, 0.206, 0.155],
    [0.172, 0.182, 0.15],
    [0.305, 0.213, 0.161],
    [0.413, 0.218, 0.149],
    [0.464, 0.199, 0.117],
    [0.5, 0.104, 0.082],
  ]
  rings(outerwear, coat, levels, 0.026, 0.64, tau - 1.28)
  for (const k of sides) {
    const hem = levels.map(([y, w, d]) => [k * w * 0.597, y, d * 0.806])
    seam(outerwear, sage, hem, 0.012)
    seam(
      outerwear,
      0x77a080,
      hem.map(([x, y, z]) => [x + k * 0.012, y, z + 0.001]),
      0.003,
    )
  }
  // 賭 badge on the back of the coat. Draw each brush stroke on the curved surface.
  const xy = (x, y, z) => [-x, 0.31 + y, -0.166 + 1.65 * x * x + z]
  s.panel(outerwear, 0xbe4640, 40, 7, (u, v) =>
    xy(0.094 * v * Math.sin(tau * u), 0.099 * v * Math.cos(tau * u), 0),
  )
  const strokes = [
    [-5, 5, -5, -3, -1, -3, -1, 5, -5, 5],
    [-5, 2, -1, 2],
    [-5, 0, -1, 0],
    [-4, -3, -6, -6],
    [-2, -3, 0, -5],
    [0, 4, 5, 4],
    [3, 6, 3, 2],
    [-0.5, 2, 7, 2],
    [6, 5, 3, 1, 0, -1],
    [1, 0, 5, 0, 5, -5, 1, -5, 1, 0],
    [1, -2.5, 5, -2.5],
  ]
  for (const path of strokes)
    seam(
      outerwear,
      ink,
      Array.from({ length: path.length / 2 }, (_, i) =>
        xy(path[i * 2] * 0.011, path[i * 2 + 1] * 0.011, -0.003),
      ),
      0.0046,
    )
}

function insignia(s, node, x, y, z, k) {
  const at = (u, v, d = 0) =>
    k === 0 ? [-u * 1.94, y + v * 1.86, z + u * u * 8 - d] : [x + k * d, y + v, z + u]
  const shield = [
    [-0.032, 0.039],
    [0.032, 0.039],
    [0.031, -0.017],
    [0, -0.044],
    [-0.031, -0.017],
  ]
  s.patch(node, 0xd8cdb2, shield, (u, v) => at(u, v))
  s.patch(node, 0x57685a, shield, (u, v) => at(u * 0.87, v * 0.87, 0.001))
  s.patch(
    node,
    0xe9e3cf,
    [
      [-0.013, -0.023],
      [0.008, -0.006],
      [0.016, -0.012],
      [0.023, -0.006],
      [0.011, 0.009],
      [0.023, 0.032],
      [0.006, 0.016],
      [-0.008, 0.021],
      [-0.019, 0.014],
      [-0.022, -0.005],
    ],
    (u, v) => at(u, v, 0.002),
  )
}

function police(s, body, coat) {
  const { rings, ball, seam } = s
  rings(
    body,
    white,
    [
      [0.017, 0.167, 0.12],
      [0.115, 0.137, 0.107],
      [0.26, 0.139, 0.114],
      [0.334, 0.168, 0.134, 0.007],
      [0.415, 0.174, 0.117],
      [0.478, 0.074, 0.072],
    ],
    0.014,
  )
  const belt=s.native?joint(body,0,0,0,'item:belt'):body
  rings(belt, leather, [
    [-0.047, 0.18, 0.136],
    [0.042, 0.17, 0.128],
    [0.091, 0.156, 0.122],
  ])
  rings(belt, ink, [
    [0.04, 0.172, 0.131],
    [0.077, 0.161, 0.128],
  ])
  for (const k of sides) {
    seam(
      belt,
      buckle,
      [
        [k * 0.027, 0.075, 0.132],
        [k * 0.027, 0.042, 0.135],
        [-k * 0.027, 0.042, 0.135],
      ],
      0.003,
    )
  }
  const shell = [
    [0.205, 0.161, 0.133],
    [0.226, 0.162, 0.135],
    [0.32, 0.183, 0.151, 0.005],
    [0.41, 0.19, 0.135],
    [0.445, 0.19, 0.116],
    [0.478, 0.11, 0.093],
  ]
  rings(body, coat, shell, 0.012, 0.44, tau - 0.88)
  for (const k of sides) {
    const edge = shell.slice(0, 4).map(([y, w, d, z = 0]) => [k * 0.426 * w, y, d * 0.906 + z])
    seam(body, 0x68412f, edge, 0.005)
    seam(
      body,
      0xd7a073,
      edge.map(([x, y, z]) => [x + 0.008 * k, y, z - 0.001]),
      0.0017,
    )
    const flap = (x, y, d = 0) => [k * x, y, 0.163 - 2.52 * x * x + d]
    s.patch(
      body,
      0xb47a4d,
      [
        [0.082, 0.37],
        [0.147, 0.37],
        [0.147, 0.294],
        [0.115, 0.283],
        [0.082, 0.294],
      ],
      (x, y) => flap(x, y, 0.002),
    )
    s.patch(
      body,
      0x7e4b30,
      [
        [0.079, 0.368],
        [0.148, 0.368],
        [0.146, 0.344],
        [0.115, 0.33],
        [0.082, 0.344],
      ],
      (x, y) => flap(x, y, 0.006),
    )
    ball(body, buckle, ...flap(0.112, 0.345, 0.008), 0.005, 0.005, 0.003)
    s.patch(
      body,
      0xbc8659,
      [
        [0.121, 0.429],
        [0.158, 0.412],
        [0.113, 0.404],
        [0.136, 0.397],
        [0.076, 0.33],
      ],
      (x, y) => flap(x, y, 0.011),
    )
  }
  insignia(s, body, 0, 0.295, -0.156, 0)
  // Fold the collar inside the leather facings so their upper corners
  // stay under the hood when she leans forward.
  rings(body, white, [
    [0.385, 0.108, 0.135],
    [0.413, 0.113, 0.137],
    [0.456, 0.103, 0.114],
    [0.485, 0.088, 0.085],
  ])
  hood(s, body, 0xeae4d8, 0xcec4b1)
  seam(
    body,
    leather,
    [
      [0, 0.36, 0.145],
      [0, 0.298, 0.14],
      [0, 0.219, 0.119],
      [0, 0.098, 0.113],
    ],
    0.0024,
  )
}

function lower(s, l, hero) {
  const { thigh, shin, foot, s: k } = l,
    { rings, ball, seam } = s
  const boots = hero.role === 'survivor',
    lilac = hero.role === 'witness'
  const pants = boots ? 0xdad4c9 : lilac ? 0x373454 : 0x393842
  rings(
    thigh,
    pants,
    [
      [-0.462, 0.071],
      [-0.407, 0.075],
      [-0.314, 0.087],
      [-0.16, 0.094, 0.102],
      [-0.096, 0.09, 0.092],
      [-0.048, 0.083, 0.076],
      [0.027, 0.076, 0.067],
    ],
    0.017,
  )
  ball(shin, pants, 0, 0, 0, 0.072, 0.073, 0.073)
  rings(
    s.native&&boots?joint(shin,0,0,0,'item:shoes'):shin,
    boots ? leather : pants,
    [
      [boots ? -0.457 : -0.238, 0.056],
      [-0.22, 0.069],
      [-0.14, 0.081],
      [-0.077, 0.075],
      [-0.023, 0.069],
    ],
    0.027,
  )
  if (boots) {
  const harness=s.native?joint(thigh,0,0,0,'item:harness'):thigh
    for (const y of [-0.309, -0.209]) {
      const r = y < -0.25 ? 0.091 : 0.097
      rings(harness, ink, [
        [y, r, r + 0.009],
        [y + 0.031, r + 0.003, r + 0.012],
      ])
      ball(harness, buckle, k * r, y + 0.016, 0, 0.006, 0.015, 0.022)
    }
    for (const side of sides)
      seam(
        harness,
        leather,
        [
          [k * 0.066, -0.317, side * 0.068],
          [k * 0.04, -0.173, side * 0.098],
          [-k * 0.063, -0.05, side * 0.101],
          [k * 0.03, 0.028, side * 0.098],
        ],
        0.011,
      )
    rings(s.native?joint(shin,0,0,0,"item:shoes"):shin, 0x382729, [
      [-0.058, 0.082],
      [-0.022, 0.08],
      [0.016, 0.079],
    ])
    rings(s.native?joint(shin,0,0,0,"item:shoes"):shin, 0x573730, [
      [-0.425, 0.062],
      [-0.392, 0.066],
    ])
  } else {
    rings(shin, hero.skin, [
      [-0.419, 0.047],
      [-0.203, 0.066],
    ])
    if (lilac) {
      rings(shin, ink, [
        [-0.451, 0.055],
        [-0.334, 0.059],
      ])
      if (k < 0)
        for (let j = 0; j < 5; j++)
          rings(s.native?joint(thigh,0,0,0,'item:wraps'):thigh, j % 2 ? 0xd0cbd0 : 0xe9e6e1, [
            [-0.323 + j * 0.022, 0.094 + j * 0.001, 0.106],
            [-0.3 + j * 0.022, 0.095 + j * 0.001, 0.107],
          ])
    }
  }
  ball(foot, ink, 0, -0.046, 0.043, 0.066, 0.023, 0.131)
  ball(foot, boots ? leather : ink, 0, -0.007, 0.027, 0.064, 0.05, boots ? 0.139 : 0.098)
  if (!boots) {
    for (let i = -2; i <= 2; i++)
      ball(foot, hero.skin, i * 0.021, -0.015, 0.136 - i * k * 0.006, 0.013, 0.016, 0.028)
    ball(foot, ink, 0, 0.001, 0.09, 0.064, 0.035, 0.042)
  }
}

export function costume(s, rig, hero) {
  const { body, hip, limbs } = rig,
    { role, skin, coat } = hero
  const chief = role === 'commander',
    witness = role === 'witness'
  s.rings(body, skin, [
    [0.408, 0.08],
    [0.477, 0.058],
    [0.607, 0.052],
  ])
  s.ball(hip, role === 'survivor' ? 0xdad4c9 : ink, 0, 0, 0, 0.174, 0.1, 0.119)
  if (witness) hyuga(s, body, coat)
  else if (chief) hokage(s, body, coat)
  else police(s, body, coat)
  for (const l of limbs) {
    const { s: k, thigh } = l
    const sleeveJoint=parent=>s.native&&chief?joint(parent,0,0,0,'item:outerwear'):parent
    const arm=sleeveJoint(l.arm), elbow=sleeveJoint(l.elbow)
    l.arm.position.x = k * (chief ? 0.195 : 0.181)
    thigh.position.x = k * 0.091
    const sleeve = witness ? 0xe6e0e5 : coat,
      w = chief ? 0.091 : witness ? 0.08 : 0.067
    s.ball(arm, sleeve, 0, 0, 0, w, w * 0.85, w)
    s.rings(
      arm,
      sleeve,
      [
        [-0.305, w * 0.95],
        [-0.25, w],
        [-0.138, w * 1.01],
        [-0.07, w * 1.07],
        [0.006, w],
      ],
      0.026,
    )
    s.ball(elbow, sleeve, 0, 0, 0, w * 0.97, w, w * 0.97)
    if (chief) {
      s.rings(elbow, skin, [
        [-0.3, 0.037],
        [-0.18, 0.048],
        [0, 0.061],
      ])
      s.rings(
        elbow,
        coat,
        [
          [-0.138, 0.111],
          [-0.05, 0.102],
          [0, 0.096],
        ],
        0.028,
      )
      s.rings(elbow, sage, [
        [-0.149, 0.112],
        [-0.131, 0.112],
      ])
    } else {
      s.rings(
        elbow,
        sleeve,
        [
          [-0.278, 0.052],
          [-0.245, 0.064],
          [-0.178, 0.063],
          [-0.101, w],
          [0.007, w * 0.96],
        ],
        0.024,
      )
      s.rings(elbow, witness ? 0xaaa0be : 0x68412f, [
        [-0.289, 0.05],
        [-0.25, 0.058],
      ])
      if (witness) {
        s.ball(arm, 0x9c505f, k * w, -0.104, 0, 0.007, 0.048, 0.047)
        s.seam(
          arm,
          0xd79357,
          Array.from({ length: 34 }, (_, i) => [
            k * (w + 0.008),
            -0.104 + 0.0013 * i * Math.cos(i * 0.37),
            0.0013 * i * Math.sin(i * 0.37),
          ]),
          0.004,
        )
      } else insignia(s, arm, k * (w + 0.005), -0.107, 0, k)
    }
    s.ball(elbow, skin, 0, -0.312, 0.005, 0.029, 0.055, 0.043)
    for (let i = 0; i < 4; i++) {
      const z = (i - 1.5) * 0.019 + 0.005,
        y = -0.391 + 0.007 * Math.abs(i - 2)
      s.seam(
        elbow,
        skin,
        [
          [0, -0.334, z],
          [-k * 0.005, -0.367, z],
          [-k * 0.016, y, z + 0.002],
        ],
        0.01,
      )
      s.ball(elbow, skin, -k * 0.016, y, z + 0.002, 0.01, 0.011, 0.01)
      if (chief) s.ball(elbow, 0x903044, -k * 0.008, y + 0.003, z + 0.002, 0.003, 0.006, 0.005)
    }
    s.ball(elbow, skin, -k * 0.021, -0.324, 0.043, 0.014, 0.037, 0.015, -k * 0.57)
    lower(s, l, hero)
  }
}
