import { eyeDetail, facePlanes, speakingMouth } from './features.js'
import { joint, sides, tau } from './sculpt.js'

const ink = 0x1b1520,
  lash = 0x281926
const profile = [
  [0, 0.012, 0.035, 0.066],
  [0.012, 0.041, 0.071, 0.032],
  [0.036, 0.075, 0.099, 0.01],
  [0.064, 0.096, 0.113, 0.002],
  [0.091, 0.108, 0.12],
  [0.118, 0.114, 0.12],
  [0.144, 0.117, 0.12],
  [0.177, 0.121, 0.123],
  [0.211, 0.12, 0.125],
  [0.24, 0.109, 0.114],
  [0.267, 0.075, 0.079],
  [0.281, 0.001, 0.001],
]
// Project markings onto the cheek rather than a flat plane.
function surface(x, y) {
  const j = Math.max(
    1,
    profile.findIndex((a) => a[0] >= y),
  )
  const a = profile[j - 1],
    b = profile[j]
  const t = (y - a[0]) / (b[0] - a[0])
  const mix = (k) => (a[k] || 0) * (1 - t) + (b[k] || 0) * t
  return mix(3) + mix(2) * Math.sqrt(Math.max(0, 1 - (x / mix(1)) ** 2))
}

function eyes(s, head, recipient, side) {
  const hero = recipient.eye ?? recipient
  const { ball, lock, seam, panel } = s
  const { id, iris } = hero
  const itachi = id === 'itachi',
    sakura = id === 'sakura',
    naruto = id === 'naruto'
  const pale = hero.role === 'witness',
    chief = hero.role === 'commander'
  const w = hero.studioSakura ? .033 : pale ? 0.032 : chief ? 0.031 : naruto || sakura || hero.soft ? 0.0305 : 0.029,
    h = hero.emerald ? 0.017 : pale
      ? 0.017
      : chief
        ? 0.0138
        : naruto || sakura || hero.soft
          ? 0.0158
          : itachi
            ? 0.011
            : 0.012
  const eye = joint(head, side * 0.048, hero.studioSakura ? .119 : 0.111, 0.113, 'eye')
  eye.rotation.y = side * 0.39
  eye.scale.x=hero.eyeRef?.eyeWidth??1
  const slope = hero.emerald ? .005 : hero.studioSakura ? .005 :
    hero.role === 'survivor'
      ? -0.0008
      : hero.soft
        ? 0.001
        : naruto
          ? 0.004
          : sakura
            ? 0.0025
            : 0.006
  const outline = (t, top) => [
    side * w * t,
    slope * t + (top ? h : -h * 0.87) * Math.pow(Math.max(0, 1 - t * t), 0.64),
    0.0025 - 0.004 * t * t,
  ]
  panel(eye, 0xfff8f3, 22, 6, (u, v) => {
    const t = u * 2 - 1,
      [x, y, z] = outline(t, false)
    return [x, y + (outline(t, true)[1] - y) * v, z + 0.0025 * Math.sin(v * Math.PI) * (1 - t * t)]
  })
  for (const top of [false, true]) {
    const pts = Array.from({ length: 13 }, (_, i) => outline(i / 6 - 1, top))
    seam(eye, top ? lash : 0x895856, pts, top ? (sakura ? 0.0028 : 0.00194) : 0.00083)
  }
  if (hero.emerald) {
    for (const t of [.46,.66,.84]) {
      const [x,y,z] = outline(t,true)
      lock(eye, ink, [x,y,z], [x+side*.005,y+.001,z+.001],
        [x+side*.009,y+.006,z+.001], .0018,.0012,[0,0,1])
    }
  } else if (sakura || hero.soft || chief)
    for (let i = 0; i < 3; i++)
      lock(
        eye,
        ink,
        [side * (0.018 + i * 0.004), 0.012 - i * 0.002, 0],
        [side * 0.029, 0.014, 0.001],
        [side * (0.033 + i * 0.002), 0.021 - i * 0.002, 0.002],
        0.0018,
        0.0012,
        [0, 0, 1],
      )
  const normal = joint(eye, -0.002 * side, 0, 0.0052)
  const power = joint(eye, -0.002 * side, 0, 0.0052)
  const r = h * 0.94
  if (hero.role && !hero.emerald) eyeDetail(s, eye, normal, hero, side, r, outline)
  const disk = (o, c, z, k) => ball(o, c, 0, 0, z, r * k, r * k, 0.00065)
  function wheel(o, mangekyo) {
    disk(o, ink, 0, 1.05)
    disk(o, 0xe01924, 0.0009, 0.92)
    for (let i = 0; i < 3; i++) {
      const ring = joint(o)
      ring.rotation.z = (i * tau) / 3
      if (mangekyo)
        lock(
          ring,
          ink,
          [0, 0, 0.002],
          [r * 0.74, r * 0.25, 0.002],
          [0, r * 0.99, 0.002],
          r * 0.32,
          0.0005,
        )
      else ball(ring, ink, 0, r * 0.59, 0.002, 0.0019, 0.0023, 0.0006)
    }
    disk(o, ink, 0.0027, 0.31)
  }
  if (hero.emerald) {
    disk(normal, 0x07090a, 0, .96)
    disk(normal, 0x357d5b, .001, .85)
    panel(normal, 0x72d88b, 24, 3, (u,v) => {
      const angle = Math.PI * (u * 1.08 - .04)
      const radius = r * (.36 + .37 * v)
      return [Math.cos(angle)*radius, -Math.sin(angle)*radius, .0019]
    })
    disk(normal, 0x050808, .0024, .22)
    for (const [x,y,k] of [[-.44,.36,.19],[.5,-.35,.115],[.43,.32,.05]])
      ball(normal, 0xffffff, x*r, y*r, .0034, k*r, k*r, .0004)
    for (const t of [.62,.76]) {
      const [x,y,z] = outline(t,false)
      seam(eye, ink, [[x,y,z],[x+side*.004,y-.002,z],[x+side*.006,y-.004,z]],.00055)
    }
  } else if (pale) {
    disk(normal, 0x766e96, 0, 1.02)
    disk(normal, iris, 0.001, 0.945)
    disk(normal, 0xe4e1f7, 0.0022, 0.47)
    disk(normal, 0xd3cde9, 0.0027, 0.388)
  } else if (itachi) wheel(normal, false)
  else {
    disk(normal, ink, 0, 1)
    disk(normal, iris, 0.0009, 0.86)
    ball(
      normal,
      sakura ? 0x8df5b8 : naruto ? 0x6de4ff : 0x736279,
      0,
      -r * 0.51,
      0.0016,
      r * 0.59,
      r * 0.273,
      0.00048,
    )
    disk(normal, ink, 0.0021, 0.475)
  }
  if (naruto) {
    disk(power, ink, 0, 1.05)
    disk(power, 0xffbb26, 0.001, 0.91)
    ball(power, ink, 0, 0, 0.002, 0.011, 0.0027, 0.0009)
  } else if (!sakura && id !== 'resident') wheel(power, true)
  if (!hero.emerald) ball(eye, 0xffffff, -0.004, 0.005, 0.0089, 0.00265, 0.00265, 0.00087)
  power.visible = false
  {
  const hero=recipient, {id}=hero, sakura=id==='sakura', naruto=id==='naruto', pale=hero.role==='witness',chief=hero.role==='commander'
  const arch = joint(head, side * 0.05, 0.136, 0.112, 'brow')
  const browY = sakura ? 0.144 : 0.136
  const brow = chief
    ? 0x76513d
    : hero.role === 'survivor'
      ? 0x896638
      : naruto
        ? 0x815121
        : id === 'kakashi'
          ? 0x555866
          : sakura
            ? 0x913b56
            : ink
  const pts = [
    [0.014, browY - (pale ? -0.005 : hero.role === 'survivor' ? 0.001 : sakura ? 0.004 : 0.008)],
    [0.044, browY + 0.003],
    [0.071, browY + 0.008],
    [0.091, browY + 0.004],
  ]
  if (hero.studioSakura) {
    panel(arch, 0xa84156, 24, 2, (u,v) => {
      const x=.016+.074*u
      const y=.141+.015*Math.sin(u*2.08)+.0055*(v-.5)*Math.pow(Math.sin(Math.PI*u),.52)
      return [(x-.05)*side,y-.136,surface(x,y)-.109]
    })
  } else for (let j = 0; j < 3; j++) {
    const a = pts[j],
      b = pts[j + 1]
    seam(
      arch,
      brow,
      [a, b].map(([x, y]) => [(x - 0.05) * side, y - 0.136, surface(x, y) - 0.109]),
      (pale ? 0.0021 : 0.0034) - j * (pale ? 0.00055 : 0.001),
    )
  }
  return (blink, active, time, expression) => {
    const { tension = 0, concern = 0, gaze = 0, widen = 0, lift = 0, glanceY = 0 } = expression
    if (hero.role) {
      normal.position.y = glanceY * 0.002
      normal.scale.setScalar(1 - 0.09 * widen)
      eye.rotation.z = side * (0.036 * widen - 0.062 * concern)
    }
    arch.rotation.z = side * (tension * 0.21 - concern * 0.39)
    arch.position.y =
      0.136 + concern * 0.007 + side * 0.003 * lift - tension * 0.004 + widen * 0.004
    normal.position.x = -0.002 * side + (pale ? 0.005 : 0.008) * gaze
    blink *= 1 + widen * 0.24 - tension * 0.19

    eye.scale.y = (recipient.eye?.eyeRef?.eyeHeight??1)*Math.max(0.07, blink * (hero.role === 'survivor' ? 0.83 : 1))
    eye.visible = !(id === 'kakashi' && side > 0 && !active)
    normal.visible = hero.emerald || !active || sakura
    power.visible = active && !sakura && !hero.emerald
    if (active && !naruto) power.rotation.z = time * 0.56
  }
}

  }
function plate(s, head, hero) {
  const { id } = hero
  const band = joint(head, 0, 0.19, 0, 'forehead protector')
  const { panel, seam, rings, ball } = s
  const xform = (x, y, d = 0) => [0.13 * Math.sin(x / 0.13), y, (0.134 + d) * Math.cos(x / 0.13)]
  rings(band, 0x1c2137, [
    [-0.038, 0.127, 0.13],
    [0, 0.13, 0.132],
    [0.04, 0.122, 0.128],
  ])
  panel(
    band,
    0xbfc5cf,
    24,
    8,
    (u, v) => {
      const y = (v - 0.5) * 0.061,
        w = 0.099 - 0.005 * Math.abs(2 * v - 1) ** 6
      return xform((2 * u - 1) * w, y)
    },
    (i, x, y) => 0.83 + 0.29 * Math.cos(x * 55 + y * 26),
  )
  for (const side of sides) {
    seam(
      band,
      0x515468,
      Array.from({ length: 15 }, (_, i) => xform((i - 7) * 0.0136, side * 0.03)),
      0.00145,
    )
    for (let i = -1; i <= 1; i++) {
      const p = xform(0.082 * side, 0.018 * i, 0.002)
      ball(band, 0x4b4d5e, ...p, 0.0035, 0.0035, 0.0028)
      ball(band, 0xf3f6ea, p[0], p[1] + 0.001, p[2] + 0.002, 0.0019, 0.0016, 0.0014)
    }
  }
  const symbol = []
  for (let j = 0; j < 24; j++) {
    const t = j / 23,
      a = t * 8.02 - 1.85,
      r = 0.002 + t * 0.016
    symbol.push(xform(Math.cos(a) * r, -0.001 + Math.sin(a) * r, 0.002))
  }
  symbol.push(xform(0.024, 0.022, 0.002))
  seam(band, 0x282a39, symbol, 0.0022)
  seam(
    band,
    0x282a39,
    [
      [-0.011, 0.008],
      [-0.031, -0.014],
      [0.003, -0.016],
    ].map(([x, y]) => xform(x, y, 0.002)),
    0.002,
  )
  if (id === 'itachi')
    seam(
      band,
      ink,
      Array.from({ length: 17 }, (_, i) => xform((i - 8) * 0.0115, 0.002 * Math.sin(i), 0.004)),
      0.002,
    )
  return band
}

function locks(s, head, { id, hair }) {
  const { ball, lock, seam } = s
  const sakura = id === 'sakura',
    itachi = id === 'itachi',
    sasuke = id === 'sasuke'
  ball(head, hair, 0, 0.207, -0.024, 0.139, 0.106, 0.134)
  ball(head, hair, 0, 0.159, -0.074, 0.129, 0.137, 0.093)
  if (sasuke) {
    for (let j = -5; j <= 5; j++) {
      const x = 0.022 * j
      lock(
        head,
        hair,
        [x * 0.63, 0.24, -0.113],
        [x, 0.178, -0.178],
        [x * 1.18, 0.026 + Math.abs(j) * 0.007, -0.167],
        0.026,
        0.023,
      )
      lock(
        head,
        hair,
        [x * 0.56, 0.231, -0.077],
        [x * 0.91, 0.293, -0.133],
        [x * 1.47, 0.303 + 0.032 * Math.cos(j * 2.1), -0.181],
        0.045,
        0.036,
      )
    }
  }
  if (id === 'naruto' || id === 'kakashi') {
    for (let j = -6; j <= 6; j++) {
      const a = j * 0.241,
        dx = Math.sin(a),
        dz = -Math.cos(a)
      lock(
        head,
        hair,
        [dx * 0.072, 0.192, dz * 0.134],
        [dx * 0.124, 0.122, dz * 0.162],
        [dx * 0.133, 0.035 + 0.012 * Math.sin(5 * j), dz * 0.157],
        0.036,
        0.022,
        [-dz, 0, dx],
      )
    }
    const lean = id === 'kakashi' ? 0.063 : 0
    for (let row = 0; row < 3; row++) {
      const n = [17, 13, 8][row]
      for (let i = 0; i < n; i++) {
        const a = (tau * (i + 0.25 * row)) / n,
          dx = Math.sin(a),
          dz = Math.cos(a)
        const radius = 0.098 - 0.031 * row
        const tip = 0.189 - 0.04 * row + 0.027 * Math.sin(i * 17 + row)
        const y =
          0.236 + 0.043 * row + 0.031 * Math.cos(7 * i) + lean * 0.6 - Math.max(0, -dz) * 0.057
        lock(
          head,
          hair,
          [radius * dx, 0.203 + 0.019 * row, radius * dz - 0.023],
          [
            dx * (radius + 0.054) + lean * 0.23,
            0.248 + 0.031 * row - 0.041 * Math.max(0, -dz),
            dz * (radius + 0.04) - 0.03,
          ],
          [tip * dx + lean, y, tip * dz - 0.044],
          0.042 - row * 0.004,
          0.032,
          [dz, 0, -dx],
        )
      }
    }
    for (const side of sides)
      for (let i = 0; i < 6; i++) {
        const z = -0.11 + i * 0.036
        lock(
          head,
          hair,
          [side * 0.085, 0.177, z],
          [side * 0.128, 0.163, z - 0.012],
          [side * 0.137, 0.071 + i * 0.009, z - 0.024],
          0.035,
          0.022,
          [0, 0, 1],
        )
      }
    return
  }
  for (let j = -5; j <= 5; j++) {
    const x = 0.02 * j
    lock(
      head,
      hair,
      [x * 0.33, 0.288, -0.015],
      [x * 1.35, 0.213, -0.18],
      [x * 1.26, 0.075 + 0.017 * Math.cos(j * 3), -0.142],
      0.039,
      0.03,
    )
  }
  for (let i = -10; i <= 10; i++) {
    const a = i * 0.175,
      x = Math.sin(a),
      z = -Math.cos(a),
      r = 0.167 + 0.012 * Math.sin(i * 4)
    const end = sasuke
      ? 0.16 + 0.058 * Math.cos(i * 3.1)
      : itachi
        ? 0.021
        : -0.053 + 0.024 * Math.cos(i * 5)
    lock(
      head,
      hair,
      [x * 0.056, 0.258, z * 0.057 - 0.024],
      [x * 0.161, 0.17, z * 0.139 - 0.01],
      [x * r, end, z * (sasuke ? 0.217 : 0.169) - 0.027],
      0.046,
      0.031,
      [-z, 0, x],
    )
  }
  for (const side of sides) {
    for (let j = 0; j < 4; j++) {
      const dx = 0.087 + 0.015 * j
      lock(
        head,
        hair,
        [0.037 * side, 0.251, 0.062],
        [side * (0.123 + 0.006 * j), 0.153, 0.087 - j * 0.021],
        [
          side * (dx + 0.008 * Math.sin(j)),
          (sakura ? -0.009 : itachi ? -0.034 : 0.008) + 0.024 * Math.cos(4 * j),
          0.122 - 0.023 * j,
        ],
        0.031,
        0.018,
      )
    }
    if (sasuke) {
      lock(
        head,
        hair,
        [side * 0.036, 0.277, 0.04],
        [side * 0.019, 0.23, 0.126],
        [side * 0.024, 0.166, 0.113],
        0.047,
        0.023,
      )
      for (let j = 0; j < 6; j++) {
        lock(
          head,
          hair,
          [0.055 * side, 0.238, -0.017],
          [side * (0.142 - j * 0.017), 0.239, -0.046],
          [side * (0.179 - 0.023 * j), 0.225 + 0.017 * j + 0.013 * Math.sin(j * 4), -0.099],
          0.044,
          0.031,
        )
      }
      lock(
        head,
        hair,
        [0, 0.29, -0.019],
        [side * 0.038, 0.308, 0.102],
        [side * 0.082, 0.128, 0.128],
        0.052,
        0.025,
      )
      for (let j = 0; j < 3; j++)
        lock(
          head,
          hair,
          [0.039 * side, 0.273, 0.047],
          [side * (0.021 + j * 0.037), 0.223, 0.142],
          [side * (0.007 + j * 0.032), 0.137 - 0.019 * j, 0.139 - 0.009 * j],
          0.034,
          0.024,
        )
    } else if (sakura) {
      lock(
        head,
        hair,
        [side * 0.044, 0.265, 0.048],
        [side * 0.127, 0.21, 0.123],
        [side * 0.085, 0.047, 0.122],
        0.043,
        0.021,
      )
      lock(
        head,
        hair,
        [0.025 * side, 0.289, 0.036],
        [0.072 * side, 0.218, 0.153],
        [0.103 * side, 0.059, 0.107],
        0.039,
        0.018,
      )
    } else {
      lock(
        head,
        hair,
        [0.047 * side, 0.281, 0.042],
        [0.089 * side, 0.215, 0.132],
        [0.066 * side, 0.068, 0.127],
        0.021,
        0.013,
      )
    }
  }
  if (itachi) {
    ball(head, hair, 0, 0.238, 0.057, 0.095, 0.063, 0.066)
    for (const sign of sides)
      lock(
        head,
        hair,
        [sign * 0.034, 0.28, 0.078],
        [sign * 0.073, 0.228, 0.143],
        [sign * 0.079, 0.061, 0.12],
        0.023,
        0.017,
      )
    ball(head, 0x402439, 0, 0.054, -0.152, 0.05, 0.028, 0.044)
    lock(
      head,
      hair,
      [0, 0.071, -0.146],
      [0.015, -0.09, -0.215],
      [-0.045, -0.271, -0.197],
      0.061,
      0.044,
    )
  }
  if (sakura) {
    for (let i = 0; i < 4; i++)
      seam(
        head,
        0xa12740,
        Array.from({ length: 21 }, (_, j) => {
          const a = (j - 10) * 0.15
          return [0.142 * Math.sin(a), 0.156 + 0.16 * Math.cos(a), -0.004 - i * 0.009]
        }),
        0.006,
      )
  }
}

export function portrait(s, head, hero, hairStudio = s, native = false) {
  const { ball, seam, rings, lock } = s
  const { id, skin } = hero
  const naruto = id === 'naruto',
    kakashi = id === 'kakashi',
    sakura = id === 'sakura'
  let articulate
  if (hero.role) facePlanes(s, head, hero, profile)
  else if (hero.studioSakura) {
    // Continuous bridge, nose tip and chin in the editable portrait surface.
    const rows = [0,.003,.007,.012,.022,.036,.046,.052,.059,.064,.068,.071,.075,.081,.091,.103,.118,.144,.177,.211,.24,.267,.281]
    s.panel(head,skin,112,rows.length-1,(u,v,i,j)=>{
      const y=rows[j],a=tau*(u-.5)
      const k=Math.max(1,profile.findIndex(row=>row[0]>=y))
      const lo=profile[k-1],hi=profile[k],t=(y-lo[0])/(hi[0]-lo[0])
      const mix=n=>(lo[n]||0)*(1-t)+(hi[n]||0)*t
      const x=mix(1)*Math.sin(a),front=Math.max(0,Math.cos(a))
      const tip=.017*Math.exp(-((x/.010)**2)-(((y-.071)/(y<.071?.007:.021))**2))
      const chin=.004*Math.exp(-(((y-.015)/.018)**2))
      return [x,y,mix(3)+mix(2)*Math.cos(a)+(tip+chin)*front]
    })
  } else rings(head, skin, profile)
  const detail = (parent, c, p, r) =>
    seam(
      parent,
      c,
      p.map(([x, y]) => [x, y, surface(x, y) + 0.0025]),
      r,
    )
  const awakened = joint(head)
  if (hero.role === 'commander') {
    s.patch(
      head,
      0x563079,
      [
        [0, 0.196],
        [0.011, 0.177],
        [0, 0.158],
        [-0.011, 0.177],
      ],
      (x, y) => [x, y, surface(x, y) + 0.002],
    )
    s.patch(
      head,
      0x975cc7,
      [
        [0, 0.191],
        [0.008, 0.177],
        [0, 0.169],
      ],
      (x, y) => [x, y, surface(x, y) + 0.003],
    )
  }
  if (hero.role === 'witness') {
    awakened.name = 'Byakugan'
    for (const k of sides)
      for (let i = 0; i < 3; i++) {
        const y = 0.108 - i * 0.009
        detail(
          awakened,
          0xb99399,
          [
            [k * 0.078, y],
            [k * 0.088, y + 0.005],
            [k * 0.093, y - 0.002],
            [k * 0.102, y + 0.008 - i * 0.014],
          ],
          0.00089,
        )
      }
  }
  const eyesAt = []
  for (const side of sides) {
    ball(head, skin, side * 0.114, 0.09, hero.studioSakura ? .009 : -0.002, 0.021, 0.035, 0.019, -side * 0.36)
    ball(head, 0xc77c67, side * 0.12, 0.089, hero.studioSakura ? .021 : 0.009, 0.01, 0.022, 0.008, -side * 0.35)
    eyesAt.push(eyes(s, head, hero, side))
    if (naruto) {
      for (let j = 0; j < 3; j++) {
        const y = 0.081 - j * 0.012
        detail(
          head,
          0x49292b,
          [
            [side * 0.044, y],
            [side * 0.069, y + 0.003 - j * 0.004],
            [side * (0.093 - 0.005 * j), y + 0.008 - 0.009 * j],
          ],
          0.0016,
        )
      }
      detail(
        awakened,
        0xc84b23,
        [
          [side * 0.017, 0.113],
          [side * 0.033, 0.13],
          [side * 0.061, 0.132],
          [side * 0.083, 0.122],
          [side * 0.086, 0.11],
        ],
        0.006,
      )
    }
    if (id === 'itachi')
      detail(
        head,
        0x925a51,
        [
          [side * 0.019, 0.105],
          [side * 0.029, 0.085],
          [side * 0.065, 0.061],
        ],
        0.00136,
      )
    if (sakura) {
      detail(
        awakened,
        0x501744,
        [
          [0, 0.162],
          [side * 0.056, 0.155],
          [side * 0.087, 0.126],
          [side * 0.073, 0.096],
          [side * 0.045, 0.067],
          [side * 0.046, 0.022],
        ],
        0.0034,
      )
    }
  }
  if (naruto || kakashi) {
    ball(native ? joint(head, 0, 0, 0, 'forehead protector') : head, 0x212538, 0, 0.152, -0.168, 0.037, 0.027, 0.023)
    for (const side of sides) {
      const tie = joint(head, side * 0.018, 0.139, -0.169, 'tie')
      lock(
        tie,
        0x272537,
        [0, 0, 0],
        [side * 0.031, -0.061, -0.029],
        [side * 0.047, -(naruto ? 0.23 : 0.118), -0.068],
        0.017,
        0.006,
      )
    }
  }
  if (kakashi) {
    detail(
      head,
      0x884d50,
      [
        [0.047, 0.156],
        [0.045, 0.128],
      ],
      0.0015,
    )
    detail(
      head,
      0x884d50,
      [
        [0.046, 0.098],
        [0.05, 0.063],
      ],
      0.0017,
    )
    const mask = native ? joint(head, 0, 0, 0, 'mask') : head
    if (native) {
      // Inferred details under the covering. Keep separate from the mask.
      ball(head, skin, 0, 0.081, 0.117, 0.007, 0.014, 0.009)
      detail(head, 0x803e42, [[-.016,.044],[0,.043],[.016,.044]], .0012)
    }
    rings(mask, 0x20253d, [
      [-0.056, 0.073, 0.077],
      [-0.009, 0.071, 0.108, 0.01],
      [0.037, 0.089, 0.124, 0.009],
      [0.072, 0.112, 0.126],
    ])
    s.panel(mask, 0x20253d, 32, 5, (u, t) => {
      const a = (u - 0.5) * Math.PI
      return [
        0.112 * Math.sin(a),
        0.068 + 0.028 * t * Math.exp(-1.92 * Math.abs(a)),
        0.127 * Math.cos(a) + 0.011 * t * Math.exp(-2 * Math.abs(a)),
      ]
    })
  } else if (hero.studioSakura) {
    for(const side of sides) seam(head,0xad6b5b,[[side*.003,.067,.126],[side*.007,.069,.125]],.0008)
    const smile = Array.from({length:33},(_,i)=>{
      const t=i/16-1,x=t*.031,y=.044+.003*t**4
      return [x,y,surface(x,y)+.0018]
    })
    seam(head,0x853f3b,smile,.00084)
    detail(head,0xe69f8c,[[-.011,.034],[0,.033],[.011,.034]],.00085)
  } else if (hero.role) {
    articulate = speakingMouth(s, head)
  } else {
    ball(head, skin, 0, 0.081, 0.117, 0.007, 0.014, 0.009)
    seam(
      head,
      0xae6451,
      [
        [-0.004, 0.069, 0.122],
        [0.002, 0.066, 0.124],
        [0.006, 0.069, 0.12],
      ],
      0.0012,
    )
    // The lips curve around the jaw. Keep the teeth tucked under the top lip.
    const lips = joint(head, 0, 0.042, 0.112, 'lips')
    const lip = (u, v) => {
      const x = u * 2 - 1
      return [
        x * 0.024,
        0.003 * x * x + 0.009 * v * Math.sqrt(Math.max(0, 1 - x * x)),
        -0.004 * x * x,
      ]
    }
    s.panel(lips, 0x511e2e, 20, 6, (u, v) => lip(u, 2 * v - 1))
    s.panel(lips, 0xfff5dc, 18, 2, (u, v) => {
      const [x, y, z] = lip(0.08 + 0.84 * u, 0.52 + 0.34 * v)
      return [x, y, z + 0.0004]
    })
    ball(lips, 0xc66668, 0, -0.005, 0.00041, 0.014, 0.0027, 0.0004)
    for (const side of [-1, 1])
      seam(
        lips,
        0x803e42,
        Array.from({ length: 13 }, (_, i) => lip(i / 12, side)),
        0.0012,
      )
    if (sakura && !native)
      s.patch(
        head,
        0x542b68,
        [
          [0, 0.18],
          [0.007, 0.169],
          [0, 0.158],
          [-0.007, 0.169],
        ],
        (x, y) => [x, y, 0.124],
      )
    lock(
      head,
      0xd48a75,
      [-0.009, 0.033, 0.11],
      [0, 0.031, 0.112],
      [0.009, 0.033, 0.11],
      0.001,
      0.001,
      [0, 1, 0],
    )
  }
  if (id !== 'resident' && !(native && sakura)) locks(hairStudio, head, hero)
  const band = !sakura && id !== 'resident' && id !== 'sasuke' ? plate(s, head, hero) : null
  const ties = head.children.filter((o) => o.name === 'tie')
  const lips = head.getObjectByName('lips')
  return (time, active, speed, expression = {}) => {
    if (articulate) articulate(expression)
    else if (lips) {
      const { open = 0, smile = 0 } = expression
      lips.scale.y = 0.125 + open * 1.02
      lips.scale.x = 0.94 + smile * 0.28 - open * 0.13
      lips.position.y = 0.042 - open * 0.004
      lips.rotation.z = smile * 0.066
    }
    ties.forEach((o, j) => {
      o.rotation.x = 0.23 + 0.85 * speed + 0.16 * Math.sin(time * 4 + j)
      o.rotation.z = 0.23 * Math.cos(time * 3 + j)
    })
    let blink = 1 - Math.exp(-(((time % 4.38) - 3.93) ** 2) / 0.0026)
    if (hero.role) {
      const period = hero.role === 'witness' ? 3.28 : hero.role === 'survivor' ? 3.84 : 4.61
      const at = (time % period) - period + 0.27
      blink =
        (1 - (expression.close ?? 0)) * (1 - Math.exp(-(at * at) / (at < 0 ? 0.0014 : 0.0046)))
    }
    for (const eye of eyesAt) eye(blink, active, time, expression)
    awakened.visible = active || (hero.role === 'witness' && !!expression.byakugan)
    if (kakashi) {
      band.rotation.z = active ? 0 : -0.51
      band.position.y = active ? 0.192 : 0.149
      band.position.z = active ? 0 : 0.013
    }
  }
}
