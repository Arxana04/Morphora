import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { joint, sides, tau } from './sculpt.js'

const black = 0x212231,
  navy = 0x242943,
  steel = 0x9ea6b0,
  bandage = 0xe2ded2,
  red = 0xbb1833,
  olive = 0x576447

function pouch(s, part, x, y, z, w, h, d, tint) {
  const sign = Math.sign(z)
  s.add(part, tint, new RoundedBoxGeometry(w, h, d, 2, 0.013).translate(x, y, z))
  s.add(
    part,
    tint,
    new RoundedBoxGeometry(w + 0.005, h * 0.44, d * 0.29, 2, 0.009).translate(
      x,
      y + 0.26 * h,
      z + sign * 0.44 * d,
    ),
  )
  s.ball(part, 0x353133, x, y + 0.18 * h, z + sign * d * 0.62, 0.008, 0.008, 0.003)
  s.seam(
    part,
    0x443836,
    [
      [x - w * 0.42, y + 0.04 * h, z + sign * d * 0.6],
      [x + w * 0.42, y + 0.04 * h, z + sign * d * 0.6],
    ],
    0.0014,
  )
}
function spiral(s, part, c, x, y, z, r) {
  s.seam(
    part,
    c,
    Array.from({ length: 51 }, (_, j) => {
      const a = j * 0.28
      return [x + ((r * j) / 50) * Math.sin(a), y + ((r * j) / 50) * Math.cos(a), z]
    }),
    r * 0.095,
  )
}

function cloud(s, parent, x, y, z, scale, ry = 0) {
  const o = joint(parent, x, y, z)
  o.scale.setScalar(scale)
  o.rotation.y = ry
  const border = [
    [-1, 0.14],
    [-0.88, 0.32],
    [-0.62, 0.36],
    [-0.54, 0.62],
    [-0.31, 0.75],
    [-0.08, 0.71],
    [0.11, 0.56],
    [0.32, 0.59],
    [0.47, 0.48],
    [0.55, 0.3],
    [0.77, 0.27],
    [0.92, 0.11],
    [0.93, -0.12],
    [0.81, -0.29],
    [0.59, -0.36],
    [0.46, -0.29],
    [0.3, -0.55],
    [0.06, -0.68],
    [-0.23, -0.66],
    [-0.43, -0.52],
    [-0.52, -0.33],
    [-0.77, -0.32],
    [-0.95, -0.16],
  ]
  s.patch(o, red, border, (a, b) => [a, b, 0])
  s.seam(
    o,
    0xf7f5ec,
    border.map(([a, b]) => [a, b, 0.008]),
    0.038,
    true,
  )
  s.seam(
    o,
    0xf7f5ec,
    [
      [0.46, -0.29, 0.009],
      [0.29, -0.24, 0.009],
      [0.25, -0.056, 0.009],
      [0.39, 0.012, 0.009],
    ],
    0.034,
  )
  s.seam(
    o,
    0xf7f5ec,
    [
      [-0.54, 0.61, 0.009],
      [-0.49, 0.23, 0.009],
      [-0.21, 0.175, 0.009],
      [-0.08, 0.34, 0.009],
      [-0.24, 0.45, 0.009],
    ],
    0.033,
  )
}
function fan(s, body) {
  const back = (x, y) => [x, 0.373 + y, -0.15]
  s.patch(
    body,
    bandage,
    [
      [-0.01, -0.098],
      [-0.01, -0.042],
      [-0.062, -0.015],
      [0.062, -0.015],
      [0.01, -0.042],
      [0.01, -0.098],
    ],
    back,
  )
  s.patch(
    body,
    red,
    Array.from({ length: 33 }, (_, i) => {
      const a = (i / 32 - 0.5) * 3.76
      return [0.068 * Math.sin(a), 0.068 * Math.cos(a)]
    }),
    back,
  )
}
function rope(s, hip) {
  const violet = 0x625175
  for (let j = 0; j < 3; j++) {
    const rope = Array.from({ length: 166 }, (_, i) => {
      const a = (tau * i) / 166,
        phase = 18 * a + (tau * j) / 3
      const d = 0.018 * Math.sin(phase)
      return [
        (0.205 + d) * Math.sin(a),
        0.054 + 0.019 * Math.cos(phase) - 0.019 * Math.cos(a),
        (0.166 + d) * Math.cos(a),
      ]
    })
    s.seam(hip, violet, rope, 0.023, true)
  }
  for (const side of sides) {
    s.seam(
      hip,
      0x594467,
      [
        [0, 0.031, 0.19],
        [0.085 * side, 0.052, 0.193],
        [0.154 * side, -0.023, 0.167],
        [0.108 * side, -0.111, 0.175],
        [0, 0.021, 0.193],
      ],
      0.026,
    )
    s.seam(
      hip,
      violet,
      [
        [0, 0.04, 0.194],
        [0.046 * side, -0.081, 0.186],
        [0.038 * side, -0.213, 0.198],
        [0.06 * side, -0.286, 0.209],
      ],
      0.021,
    )
  }
  s.ball(hip, 0x483959, 0, 0.016, 0.211, 0.056, 0.049, 0.041)
}
// Lower fabric in hip space. Bend only the unsupported part with each
// thigh and let the rear edge trail behind a sprint.
function skirt(s, hip, id) {
  const coat = id === 'itachi',
    sage = id === 'naruto'
  const panel = joint(hip, 0, 0, 0, 'hem')
  const tint = coat ? 0x242333 : sage ? 0xc63120 : id === 'sakura' ? 0xeab2a7 : 0x363655
  const length = coat ? 0.691 : sage ? 0.553 : id === 'sakura' ? 0.21 : 0.31
  const gap = coat ? 0.027 : sage ? 0.89 : id === 'sakura' ? 0.195 : 0.23
  const levels = []
  for (let j = 0; j <= 13; j++) {
    const v = j / 13
    levels.push([0.097 - v * (length + 0.097), 0.212 + v * 0.055, 0.164 + v * 0.052, -v * 0.016])
  }
  s.rings(panel, tint, levels, 0.024, gap, tau - 2 * gap)
  if (coat || sage) {
    for (const side of sides)
      s.seam(
        panel,
        sage ? black : 0xac1623,
        levels.map(([y, w, d, z]) => [side * w * Math.sin(gap), y, z + d * Math.cos(gap)]),
        0.006,
      )
    if (coat) {
      cloud(s, panel, 0, -0.174, -0.207, 0.117, Math.PI)
      cloud(s, panel, 0.182, -0.418, 0.151, 0.095, 0.74)
      cloud(s, panel, -0.232, -0.52, 0.113, 0.095, -1.1)
    } else {
      for (let i = 0; i < 21; i++) {
        const a = gap + 0.09 + ((tau - 2 * gap - 0.18) * i) / 20
        s.patch(
          panel,
          black,
          [
            [-0.028, 0],
            [-0.019, 0.059],
            [0, 0.093 + 0.031 * Math.sin(i * 7)],
            [0.006, 0.041],
            [0.023, 0.068],
            [0.024, 0],
          ],
          (u, v) => [0.277 * Math.sin(a + u * 4), -length + v, 0.228 * Math.cos(a + u * 4) - 0.012],
        )
      }
    }
  }
  const original = new Map()
  return {
    panel,
    move(limbs, stride, air, time) {
      for (const mesh of panel.children) {
        if (!mesh.isMesh) {
          const z = (mesh.userData.start ??= mesh.position.z)
          const r = limbs[mesh.position.x > 0 ? 1 : 0].thigh.rotation.x
          mesh.position.z =
            z +
            Math.max(0, -mesh.position.y) *
              ((z >= 0 ? Math.max(0, -Math.sin(r)) : Math.min(-0.08, -Math.sin(r))) -
                0.42 * stride * (z < 0 ? 1 : 0.22))
          continue
        }
        const p = mesh.geometry.attributes.position
        if (!original.has(mesh)) original.set(mesh, p.array.slice())
        const base = original.get(mesh)
        for (let i = 0; i < p.count; i++) {
          const x = base[i * 3],
            y = base[i * 3 + 1],
            z = base[i * 3 + 2]
          const v = Math.max(0, -y)
          const r = limbs[x > 0 ? 1 : 0].thigh.rotation.x
          const spread = z >= 0 ? Math.max(0, -Math.sin(r)) : Math.min(-0.08, -Math.sin(r))
          const wind =
            (0.42 * stride + 0.28 * air + 0.044 * Math.sin(time * 4 + 15 * x)) * (z < 0 ? 1 : 0.22)
          p.setXYZ(i, x * (1 + v * 0.13), y + v * 0.32 * spread * spread, z + v * (spread - wind))
        }
        p.needsUpdate = true
      }
    },
  }
}

export function outfit(s, rig, hero) {
  const { id, skin } = hero
  const { hip, body, limbs } = rig
  const component=(parent,key)=>s.native?joint(parent,0,0,0,'item:'+key):parent
  const { rings, ball, seam } = s
  const naruto = id === 'naruto',
    sakura = id === 'sakura',
    kakashi = id === 'kakashi',
    itachi = id === 'itachi',
    sasuke = id === 'sasuke'
  const upper =
    hero.coat ??
    (naruto ? black : sasuke ? 0xd1d2de : kakashi ? olive : sakura ? 0xa8203c : 0x242333)
  const lower = naruto ? 0xf17416 : kakashi ? navy : black
  const collar = itachi ? 0.615 : 0.547
  const width = sakura ? 0.157 : 0.195
  ball(hip, lower, 0, 0.009, 0, 0.187, 0.114, 0.121)
  rings(body, kakashi ? navy : skin, [
    [0.404, 0.087],
    [0.478, 0.061],
    [0.623, 0.061],
  ])
  const hem = kakashi || id === 'resident' ? null : skirt(s, hip, id)
  const back = joint(body, 0, 0, 0, 'sage coat')
  const jacket = [
    [sasuke || sakura ? -0.017 : -0.071, 0.193, 0.144],
    [0.045, 0.184, 0.141],
    [0.116, sakura ? 0.139 : 0.173, 0.122],
    [0.236, width * 0.96, 0.126],
    [0.32, width, 0.143],
    [0.414, width * 1.064, 0.136],
    [0.463, width, 0.122],
    [0.491, 0.112, 0.1],
  ]
  if (naruto) {
    rings(body, lower, [...jacket.slice(0, 4), [0.31, 0.198, 0.135]], 0.028)
    rings(body, black, [[0.267, 0.197, 0.137], ...jacket.slice(4)], 0.028)
    rings(hip, black, [
      [-0.075, 0.205, 0.15],
      [-0.042, 0.203, 0.15],
    ])
    ball(body, 0x9a1a24, 0, 0.319, -0.15, 0.092, 0.092, 0.009)
    spiral(s, body, 0x4c222a, 0, 0.319, -0.16, 0.078)
    rings(
      back,
      0xc63120,
      [
        [-0.03, 0.214, 0.168],
        [0.371, 0.222, 0.16],
        [0.46, 0.212, 0.139],
        [0.526, 0.126, 0.117],
      ],
      0.025,
      0.87,
      tau - 1.74,
    )
    const scroll = joint(back, 0, 0.217, -0.238)
    if(s.native)scroll.name='item:scroll'
    scroll.rotation.z = 1.47
    rings(scroll, 0xffdca0, [
      [-0.374, 0.098],
      [0.374, 0.098],
    ])
    for (const side of sides) {
      const y = side * 0.377
      rings(scroll, red, [
        [y - 0.023, 0.109],
        [y + 0.023, 0.109],
      ])
      ball(scroll, 0x78402e, 0, y * 1.06, 0, 0.099, 0.012, 0.099)
      rings(scroll, 0x443937, [
        [y * 0.44 - 0.015, 0.101],
        [y * 0.44 + 0.015, 0.101],
      ])
    }
  } else if (sasuke) {
    rings(
      body,
      skin,
      [
        [0, 0.157, 0.128],
        [0.332, 0.163, 0.129],
        [0.416, 0.169, 0.125],
        [0.445, 0.143, 0.108],
        [0.478, 0.064, 0.064],
      ],
      0.007,
    )
    s.panel(body, upper, 48, 14, (u, v) => {
      const a = 0.025 + v * v * 0.69 + (tau - 2 * (0.025 + v * v * 0.69)) * u
      return [(0.178 + 0.031 * v) * Math.sin(a), v * 0.469, 0.138 * Math.cos(a)]
    })
    fan(s, body)
    rings(hip, 0x303047, [
      [-0.013, 0.211, 0.164],
      [0.137, 0.189, 0.153],
    ])
    rope(s, component(hip,"belt"))
  } else {
    rings(body, upper, jacket, 0.024)
  }
  if (sakura || kakashi || naruto) {
    const coords = jacket.map(([y, , d]) => [0, y, d + 0.005])
    coords.push([0, 0.522, 0.111])
    seam(body, sakura ? 0xf4dbc0 : 0x414143, coords, 0.009)
    seam(
      body,
      sakura ? 0xc8a593 : steel,
      coords.map(([x, y, z]) => [x, y, z + 0.007]),
      0.0036,
    )
    ball(body, steel, 0, 0.466, 0.125, 0.009, 0.018, 0.007)
  }
  if (kakashi) {
    for (const side of sides) {
      for (let j = 0; j < 3; j++)
        pouch(
          s,
          body,
          side * (0.053 + j * 0.047),
          0.283,
          0.129 - 0.013 * j,
          0.045,
          0.177,
          0.048,
          0x667756,
        )
      seam(
        body,
        0x343e34,
        [
          [side * 0.143, 0.375, 0.091],
          [side * 0.139, 0.445, 0.097],
          [side * 0.094, 0.49, 0.07],
        ],
        0.008,
      )
    }
    rings(hip, 0x394435, [
      [-0.059, 0.205, 0.153],
      [0.025, 0.206, 0.155],
    ])
    ball(body, 0x932835, 0, 0.31, -0.149, 0.079, 0.079, 0.007)
    spiral(s, body, 0x582635, 0, 0.31, -0.16, 0.067)
  }
  if (itachi) {
    seam(
      body,
      red,
      [
        [-0.035, -0.047, 0.143],
        [-0.034, 0.143, 0.127],
        [-0.04, 0.316, 0.151],
        [-0.038, 0.478, 0.128],
        [-0.034, 0.59, 0.169],
      ],
      0.0057,
    )
    cloud(s, body, 0.025, 0.126, 0.149, 0.115)
  }
  if (sakura) {
    const line = Array.from({ length: 24 }, (_, i) => [
      0.058 * Math.sin((i * tau) / 24),
      0.337 + 0.058 * Math.cos((i * tau) / 24),
      -0.145,
    ])
    seam(body, 0xfff6e6, line, 0.014, true)
    rings(hip, 0x5a353d, [
      [0.09, 0.212, 0.168],
      [0.126, 0.204, 0.16],
    ])
  }
  const gap = sasuke ? 0.75 : itachi ? 0.32 : 0
  if (sasuke) {
    for (const sign of sides) {
      seam(
        body,
        0x7d8090,
        Array.from({ length: 13 }, (_, j) => {
          const v = j / 12,
            a = 0.025 + v * v * 0.69
          return [sign * (0.178 + 0.031 * v) * Math.sin(a), v * 0.469, 0.139 * Math.cos(a)]
        }),
        0.0031,
      )
      seam(
        body,
        0xcb967e,
        [
          [sign * 0.007, 0.408, 0.128],
          [sign * 0.059, 0.421, 0.118],
          [sign * 0.109, 0.422, 0.097],
        ],
        0.0016,
      )
    }
  }
  const edge = itachi ? 0.17 : sasuke ? 0.17 : kakashi ? 0.15 : 0.105
  rings(
    body,
    upper,
    [
      [0.451, edge * 0.91, edge * 0.86],
      [0.495, edge, edge],
      [collar, edge * 1.08, edge * 1.04],
    ],
    0.015,
    gap,
    tau - 2 * gap,
  )
  rings(
    body,
    itachi ? red : sasuke ? 0x797481 : kakashi ? 0x414b37 : black,
    [
      [0.48, edge * 0.96, edge * 0.97],
      [collar, edge * 1.055, edge * 1.033],
    ],
    0,
    gap,
    tau - 2 * gap,
  )
  if (itachi || sasuke) {
    for (const side of sides) {
      const x = Math.sin(gap) * edge * side,
        z = edge * Math.cos(gap)
      seam(
        body,
        itachi ? red : 0x797e94,
        [
          [x * 0.91, 0.451, z * 0.86],
          [x, 0.495, z],
          [x * 1.08, collar, z * 1.04],
        ],
        itachi ? 0.007 : 0.003,
      )
    }
  }
  if (naruto)
    for (let i = 0; i < 43; i++) {
      const a = (i * tau) / 43
      seam(
        body,
        0x454450,
        [
          [0.106 * Math.sin(a), 0.49, 0.106 * Math.cos(a)],
          [0.114 * Math.sin(a), collar, 0.111 * Math.cos(a)],
        ],
        0.0016,
      )
    }
  if (naruto || kakashi || sakura) {
    for (const side of sides)
      seam(
        body,
        naruto ? 0xbd5015 : sakura ? 0x751b32 : 0x414a32,
        [
          [side * 0.124, 0.005, 0.104],
          [side * 0.12, 0.128, 0.086],
          [side * 0.152, 0.229, 0.09],
        ],
        0.0022,
      )
  }
  if (naruto || kakashi || sakura)
    pouch(s, component(hip,"beltPouch"), 0.106, 0.009, -0.149, 0.165, 0.136, 0.081, 0xb7987f)
  for (const { s: side, thigh, shin, foot, arm, elbow } of limbs) {
    const sandal = kakashi || naruto ? navy : 0x302936
    const wide = kakashi || naruto ? 0.094 : 0.087
    const sleeve = sakura ? skin : kakashi ? navy : upper
    ball(thigh, lower, 0, 0, 0, wide, 0.094, 0.106)
    rings(
      thigh,
      sakura ? skin : lower,
      [
        [-0.476, wide * 0.78],
        [-0.425, wide * 0.93],
        [-0.383, wide],
        [-0.33, wide * 0.89],
        [-0.253, wide],
        [-0.132, wide * 1.032],
        [0.018, wide, 0.111],
      ],
      0.054,
    )
    if (sakura)
      rings(thigh, black, [
        [-0.311, 0.092],
        [-0.2, 0.095],
        [0.016, 0.095, 0.119],
      ])
    if (side < 0 && !itachi && !sasuke) {
      for (let j = 0; j < 2; j++) {
        const y = -0.314 + 0.077 * j
        rings(component(thigh,"wraps"), bandage, [
          [y, wide * 1.046],
          [y + 0.052, wide * 1.06],
        ])
      }
      pouch(s, component(thigh,"pouch"), -wide, -0.258, 0.004, 0.069, 0.166, 0.113, 0x39333b)
    }
    const bottom = itachi || kakashi ? bandage : sandal
    ball(shin, sakura ? skin : lower, 0, 0, 0, 0.073, 0.078, 0.078)
    if (sakura)
      rings(shin, skin, [
        [-0.107, 0.064],
        [0, 0.07],
      ])
    rings(
      component(shin,kakashi||itachi?'shinWraps':'shoes'),
      bottom,
      [
        [-0.452, 0.047],
        [-0.318, 0.048],
        [-0.165, 0.072],
        [-0.082, 0.076],
        [sakura ? -0.066 : -0.008, 0.062],
      ],
      0.025,
    )
    if (naruto || kakashi || sasuke)
      rings(
        shin,
        lower,
        [
          [-0.172, 0.078],
          [-0.143, 0.086],
          [-0.112, 0.077],
          [-0.054, 0.091],
          [0.017, 0.083],
        ],
        0.066,
      )
    if (kakashi || itachi)
      for (let j = 0; j < 10; j++) {
        const y = -0.374 + j * 0.024,
          r = 0.05 + 0.0029 * j
        rings(component(shin,"shinWraps"), 0xc7c5bc, [
          [y, r],
          [y + 0.004, r],
        ])
      }
    rings(component(shin,"shoes"), sandal, [
      [-0.462, 0.062],
      [-0.341, 0.062],
    ])
    ball(foot, black, 0, -0.08, 0.049, 0.067, 0.023, 0.139)
    ball(foot, sandal, 0, -0.041, 0.02, 0.064, 0.052, 0.096)
    ball(foot, skin, 0, -0.056, 0.11, 0.058, 0.022, 0.061)
    for (let j = 0; j < 5; j++)
      ball(
        foot,
        skin,
        side * (j - 2) * 0.021,
        -0.056,
        0.163 - 0.006 * j,
        0.014 - 0.00096 * j,
        0.017,
        0.019,
      )
    ball(foot, sandal, 0, -0.034, 0.091, 0.067, 0.031, 0.044)
    const r = sakura ? 0.053 : itachi ? 0.091 : 0.073
    ball(arm, sleeve, 0, 0, 0, r, r * 0.92, r)
    rings(
      arm,
      sleeve,
      [
        [naruto || sasuke ? -0.204 : -0.306, r * (itachi ? 1.12 : 0.86)],
        [naruto || sasuke ? -0.2 : -0.251, r],
        [-0.19, r * 0.94],
        [-0.101, r * 1.02],
        [-0.033, r],
        [0.01, r * 0.96],
      ],
      0.027,
    )
    if (naruto)
      rings(arm, lower, [
        [-0.318, 0.072],
        [-0.197, 0.079],
      ])
    if (sasuke)
      rings(arm, skin, [
        [-0.312, 0.055],
        [-0.198, 0.061],
      ])
    if (naruto || kakashi) {
      for (let j = 0; j < 3; j++) {
        const y = -0.148 - j * 0.019
        rings(arm, naruto ? 0x262637 : 0x202539, [
          [y - 0.004, 0.079],
          [y + 0.003, 0.08],
        ])
      }
    }
    const fore =
      id === 'resident'
        ? skin
        : sasuke
          ? black
          : sakura
            ? skin
            : itachi
              ? upper
              : kakashi
                ? navy
                : lower
    ball(elbow, sasuke ? black : fore, 0, 0, 0, r * 0.78, r * 0.87, r * 0.78)
    rings(
      elbow,
      fore,
      [
        [-0.29, 0.045],
        [-0.19, 0.051],
        [-0.073, 0.066],
        [0.01, r * 0.87],
      ],
      0.027,
    )
    if (itachi)
      rings(
        elbow,
        upper,
        [
          [-0.309, 0.122],
          [-0.27, 0.12],
          [-0.012, 0.104],
          [0.025, 0.104],
        ],
        0.018,
      )
    if (sasuke || kakashi || sakura || naruto) {
      const guard = naruto || sasuke ? black : sakura ? 0x432e39 : navy
      const bracer = component(elbow,'bracers')
      rings(bracer, guard, [
        [-0.285, 0.05],
        [-0.224, 0.054],
        [sasuke ? -0.016 : -0.179, sasuke ? 0.071 : 0.059],
      ])
      if (kakashi) ball(bracer, steel, side * 0.048, -0.292, 0, 0.007, 0.041, 0.032)
    }
    // The editor reconstructs glove shells from the canonical weighted fingers.
    if (!s.native) {
      const glove = kakashi ? navy : sakura ? 0x432e39 : skin
      ball(elbow, glove, 0, -0.313, 0.009, 0.036, 0.059, 0.049)
      for (let j = 0; j < 4; j++) {
        const z = (j - 1.5) * 0.021 + 0.006,
          y = -0.358 + Math.abs(j - 2) * 0.006
        ball(elbow, glove, -side * 0.008, y, z, 0.013, 0.036, 0.012, -side * 0.24)
        ball(elbow, glove, -side * 0.024, y - 0.021, z, 0.024, 0.013, 0.012, side * 0.04)
      }
      ball(elbow, glove, -side * 0.027, -0.321, 0.05, 0.016, 0.04, 0.018, -side * 0.62)
    }
    if (naruto || kakashi) {
      const o = joint(arm, side * 0.078, -0.095, 0)
      o.rotation.y = (side * Math.PI) / 2
      ball(o, naruto ? bandage : red, 0, 0, 0, 0.047, 0.047, 0.008)
      spiral(s, o, naruto ? 0x40232a : 0x711b28, 0, 0, 0.009, 0.036)
    }
  }
  return ({ time, stride, air }, mode) => {
    back.visible = naruto && mode === 1
    if (hem) {
      hem.panel.visible = !naruto || back.visible
      if (hem.panel.visible) hem.move(limbs, stride, air, time)
    }
  }
}
