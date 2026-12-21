import * as T from 'three'
import { alexRig, appearance, motion } from './alex-rig.js'

// Name, stature, hair roots, hair ends, iris, haori.
export const corps = {
  tanjiro: ['Tanjiro Kamado', 1.65, 0x311528, 0x9b3344, 0x953755, 0x189479],
  nezuko: ['Nezuko Kamado', 1.55, 0x24182a, 0xcb582b, 0xf78bbf, 0x422c39],
  zenitsu: ['Zenitsu Agatsuma', 1.645, 0xffdd62, 0xf67b28, 0xcc7026, 0xffbc27],
  inosuke: ['Inosuke Hashibira', 1.64, 0x78655d, 0xb9a494, 0x43caff, 0x765444],
  flame: ['Kyojuro Rengoku', 1.77, 0xffd54b, 0xe93818, 0xe86821, 0xfff5df],
  mist: ['Muichiro Tokito', 1.6, 0x111728, 0x4ebfb3, 0x3fc4c5, 0x1a2732],
  sound: ['Tengen Uzui', 1.98, 0xf5f2f7, 0xa6a5c6, 0xb62960, 0x313144],
  butterfly: ['Shinobu Kocho', 1.51, 0x231e39, 0x8352bb, 0x8353bd, 0xe2f6e4],
  love: ['Mitsuri Kanroji', 1.67, 0xf48bac, 0xb1db50, 0x94c96a, 0xfff5ee],
  serpent: ['Obanai Iguro', 1.62, 0x181722, 0x403648, 0x35aa9b, 0xfff8e6],
  stone: ['Gyomei Himejima', 2.2, 0x181726, 0x322b34, 0xf9f6fa, 0x696c3c],
  water: ['Giyu Tomioka', 1.76, 0x101526, 0x293353, 0x3455a5, 0x7e2437],
  wind: ['Sanemi Shinazugawa', 1.79, 0xfaf2e9, 0xb1a7b3, 0x7b5584, 0xf4efe5],
}
export const guests = [
  ['tanjiro', -22.45, -80],
  ['nezuko', -17.55, -80],
  ['zenitsu', -22.45, -88],
  ['inosuke', -17.55, -88],
  ['flame', -22.45, -152],
]
const V = (...args) => new T.Vector3(...args)
const ink = 0x161321,
  uniform = 0x222337,
  paper = 0xfff7ea,
  gold = 0xfcc261,
  pi = Math.PI
const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, side: T.DoubleSide })
mat.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    `
  float edge=1.-abs(dot(normal,normalize(vViewPosition)));
  float facing=dot(normal,mat3(viewMatrix)*normalize(vec3(-.65,.7,.5)));
  float band=smoothstep(-.14,-.06,facing);
  vec3 tint=mix(vec3(.76,.74,.95),vec3(1.08,1.03,.98),band);
  outgoingLight=outgoingLight*tint+diffuseColor.rgb*(.12+.19*band);
  outgoingLight+=smoothstep(.60,.93,edge)*(.015+.084*band)*vec3(1.,.83,.69);
  outgoingLight*=1.-.54*smoothstep(.84,.98,edge);
  #include <opaque_fragment>`,
  )
}
// One indexed buffer per moving region. Tapered sections also form the
// cheekbones, sleeves and locks. Dye gradients run along the strand.
function sculpt(parent) {
  const xyz = [],
    rgb = [],
    indices = []
  function vertex(x, y, z, c) {
    xyz.push(x, y, z)
    rgb.push(Math.min(1, c.r), Math.min(1, c.g), Math.min(1, c.b))
    return xyz.length / 3 - 1
  }
  function rings(rows, n) {
    const base = xyz.length / 3
    for (let j = 0; j < rows.length; j++) {
      const [x, y, z, rx, rz, c] = rows[j]
      const color = new T.Color(c)
      for (let i = 0; i < n; i++) {
        const a = (i * pi * 2) / n,
          k = vertex(x + rx * Math.sin(a), y, z + rz * Math.cos(a), color)
        if (j) {
          const next = base + j * n + ((i + 1) % n)
          indices.push(k - n, next - n, k, k, next - n, next)
        }
      }
    }
  }
  function oval(c, x, y, z, w, h, d) {
    rings(
      Array.from({ length: 9 }, (_, i) => {
        const a = pi * (i / 8 - 0.5),
          f = Math.max(0.001, Math.cos(a))
        return [x, y + h * Math.sin(a), z, w * f, d * f, c]
      }),
      12,
    )
  }
  function strand(c, p, q, r, width, end = c, tip = 0.001, segments = 7) {
    const curve = new T.QuadraticBezierCurve3(V(...p), V(...q), V(...r))
    const base = xyz.length / 3
    const axis = curve.getTangent(0)
    const u = V(0, 0, 1).cross(axis).normalize()
    for (let i = 0; i <= segments; i++) {
      const t = i / segments,
        pt = curve.getPoint(t),
        radius = width * (1 - t ** 2) + tip * t ** 2
      const tangent = curve.getTangent(t)
      u.addScaledVector(tangent, -tangent.dot(u)).normalize()
      const v = tangent.clone().cross(u)
      for (let k = 0; k < 8; k++) {
        const angle = (k * pi) / 4
        const pos = pt
          .clone()
          .addScaledVector(u, Math.cos(angle) * radius)
          .addScaledVector(v, Math.sin(angle) * radius * 0.68)
        const shade = new T.Color(c).lerp(new T.Color(end), Math.max(0, (t - 0.45) / 0.55))
        shade.multiplyScalar(
          1 + 0.18 * Math.sin(3 * angle) + 0.18 * Math.exp(-110 * (t - 0.38) ** 2),
        )
        const j = vertex(pos.x, pos.y, pos.z, shade),
          next = base + 8 * i + ((k + 1) % 8)
        if (i) indices.push(j - 8, next - 8, j, j, next - 8, next)
      }
    }
  }
  function line(c, p, q, width) {
    const delta = V(...q).sub(V(...p)),
      axis = delta.clone().normalize()
    const u = axis
        .clone()
        .cross(Math.abs(axis.y) < 0.92 ? V(0, 1, 0) : V(0, 0, 1))
        .normalize(),
      v = axis.clone().cross(u)
    const color = new T.Color(c),
      start = xyz.length / 3
    for (const pos of [p, q])
      for (let i = 0; i < 8; i++) {
        const a = (i * pi) / 4,
          d = V(...pos)
            .addScaledVector(u, width * Math.cos(a))
            .addScaledVector(v, width * Math.sin(a))
        vertex(d.x, d.y, d.z, color)
        const k = start + i,
          l = start + ((i + 1) % 8)
        if (pos === p) indices.push(k, l, k + 8, l, l + 8, k + 8)
      }
  }
  function panel(c, x, y, z, w, h, angle = 0, triangle = false) {
    const color = new T.Color(c),
      verts = []
    for (const [a, b] of triangle
      ? [
          [0, -0.5],
          [0.5, 0.5],
          [-0.5, 0.5],
        ]
      : [
          [-0.5, -0.5],
          [0.5, -0.5],
          [0.5, 0.5],
          [-0.5, 0.5],
        ]) {
      verts.push(
        vertex(
          x + w * a * Math.cos(angle) - h * b * Math.sin(angle),
          y + h * b * Math.cos(angle) + w * a * Math.sin(angle),
          z,
          color,
        ),
      )
    }
    indices.push(...verts.slice(0, 3))
    if (!triangle) indices.push(verts[0], verts[2], verts[3])
  }
  function patch(points, c) {
    const color = new T.Color(c)
    const vs = points.map((p) => vertex(...p, color))
    indices.push(vs[0], vs[1], vs[2], vs[0], vs[2], vs[3])
  }
  function finish(name) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
    g.setIndex(indices)
    g.computeVertexNormals()
    const mesh = new T.Mesh(g, mat)
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  return { oval, strand, rings, line, panel, finish, patch }
}
function portrait(head, id, skin) {
  const [, , hair, end, iris] = corps[id],
    { oval, strand, rings, line, panel, finish } = sculpt(head)
  const eyes = sculpt(head)
  const boar = id === 'inosuke',
    soft = ['love', 'nezuko', 'butterfly'].includes(id)
  const face = boar ? 0xa4978b : skin
  rings(
    [
      [-0.174, 0.006, 0.008],
      [-0.152, id === 'stone' ? 0.092 : soft ? 0.047 : 0.055, 0.07],
      [-0.088, soft ? 0.113 : 0.119, 0.116],
      [-0.018, 0.142, 0.134],
      [0.064, 0.143, 0.136],
      [0.138, 0.12, 0.109],
      [0.181, 0.05, 0.04],
    ].map(([y, x, z]) => [0, y, 0.016, x, z, face]),
    32,
  )
  oval(hair, 0, 0.079, -0.045, 0.17, 0.157, 0.154)
  oval(hair, 0, 0.148, 0.023, 0.156, 0.089, 0.139)
  for (const s of [-1, 1]) {
    oval(face, 0.136 * s, -0.024, 0, 0.028, 0.051, 0.025)
    const x = s * 0.062,
      y = 0.005
    const color = id === 'serpent' && s === 1 ? 0xe7b632 : iris
    const tall = soft || boar || id === 'wind'
    const lift = soft ? 0.005 : id === 'wind' ? 0.001 : 0.013
    const h = tall ? 0.034 : id === 'water' || id === 'sound' ? 0.021 : 0.027
    const w = boar ? 0.042 : 0.046
    const loc = (u, v, depth = 0) => [
      s * (0.062 + u * w),
      y + lift * u + v * h,
      0.156 - 0.021 * u - 0.014 * u * u + depth,
    ]
    // Almond sclera, limbal ring, radial iris and tapered lash line.
    for (let k = 0; k < 16; k++) {
      const u = k / 8 - 1,
        v = (k + 1) / 8 - 1
      const f = (a) => Math.sqrt(Math.max(0, 1 - a * a))
      const arc = (a) => loc(a, f(a), 0.002)
      for (let j = -3; j < 3; j++) {
        const at = (a, n) => loc(a, (n * f(a)) / 3)
        eyes.patch([at(u, j), at(v, j), at(v, j + 1), at(u, j + 1)], j === 2 ? 0xc9bdd2 : paper)
      }
      eyes.line(ink, arc(u), arc(v), 0.002 + 0.003 * f(u))
      if (k >= 10) eyes.line(0x773e43, loc(u, -f(u)), loc(v, -f(v)), 0.0017)
    }
    if (id !== 'stone') {
      const r = boar ? 0.029 : soft ? 0.026 : id === 'wind' ? 0.014 : 0.021
      for (let k = 0; k < 36; k++) {
        const at = (i, radius) => {
          const a = (i * pi) / 18
          const u = (Math.cos(a) * r * radius) / w
          return loc(u, Math.sin(a) * radius * 0.94 - ((lift * u) / h) * 0.45, 0.003)
        }
        const tone = new T.Color(color).multiplyScalar(
          0.84 - 0.55 * Math.sin(((k + 0.5) * pi) / 18) + 0.085 * Math.cos(13 * k),
        )
        eyes.patch([at(k, 0.32), at(k, 1), at(k + 1, 1), at(k + 1, 0.32)], tone)
        eyes.line(ink, at(k, 1), at(k + 1, 1), 0.0015)
      }
      eyes.oval(ink, x, y, 0.16, r * 0.48, h * 0.68, 0.004)
      eyes.oval(paper, x - s * 0.008, 0.014, 0.167, 0.0065, 0.007, 0.002)
      eyes.oval(paper, x + s * 0.008, -0.006, 0.159, 0.003, 0.003, 0.002)
    }
    if (soft)
      for (let i = 0; i < 4; i++)
        eyes.line(
          ink,
          loc(0.53 + i * 0.11, 0.82 - i * 0.12),
          loc(0.78 + i * 0.12, 1.02 - i * 0.1),
          0.0018,
        )
    const brow = id === 'flame' || id === 'stone' ? 0.011 : 0.005
    strand(
      id === 'flame' ? ink : hair,
      [s * 0.021, 0.046, 0.149],
      [s * 0.066, 0.074 + lift, 0.147],
      [s * 0.12, 0.056 + lift, 0.093],
      brow,
    )
    if (soft)
      for (let k = 0; k < 3; k++)
        line(
          0xdd8d85,
          [s * (0.072 + k * 0.01), -0.044, 0.128 - k * 0.006],
          [s * (0.077 + k * 0.01), -0.035, 0.13 - k * 0.006],
          0.002,
        )
    if (id === 'tanjiro') {
      panel(paper, s * 0.16, -0.113, 0.032, 0.032, 0.092)
      oval(0xc13232, s * 0.16, -0.092, 0.036, 0.012, 0.012, 0.003)
      for (let j = -1; j <= 1; j++)
        line(ink, [s * 0.16, -0.108, 0.036], [s * 0.16 + j * 0.012, -0.15, 0.036], 0.0015)
    }
    if (boar) {
      strand(0xe69897, [s * 0.112, 0.107, 0], [s * 0.185, 0.17, 0], [s * 0.22, 0.247, 0], 0.071)
      strand(
        paper,
        [s * 0.068, -0.099, 0.14],
        [s * 0.092, -0.066, 0.18],
        [s * 0.088, -0.028, 0.18],
        0.019,
      )
    }
  }
  if (boar) {
    for (const s of [-1, 1])
      for (let i = 0; i < 9; i++)
        strand(
          0x92857b,
          [s * 0.097, 0.082 - i * 0.022, 0.029],
          [s * 0.166, 0.08 - i * 0.023, 0.037],
          [s * (0.201 + i * 0.004), 0.116 - i * 0.038, 0.07],
          0.045,
          0xc4ac90,
        )
    oval(0xe98d9e, 0, -0.064, 0.153, 0.075, 0.054, 0.049)
    for (const s of [-1, 1]) oval(0x612e46, s * 0.03, -0.062, 0.197, 0.011, 0.021, 0.006)
  } else {
    oval(0xd18c74, 0, -0.04, 0.146, 0.011, 0.019, 0.011)
    for (const s of [-1, 1])
      line(0x803d44, [0, -0.087, 0.135], [s * 0.028, -0.085 + (soft ? 0.006 : 0), 0.129], 0.0025)
  }
  const hairMesh = sculpt(head)
  const lock = (color, p, q, r, width, dye, tip) => {
    hairMesh.strand(color, p, q, r, width, dye, tip)
    const axis = V(...r)
      .sub(V(...p))
      .cross(V(0, 0, 1))
      .normalize()
    for (const n of [-1, 1]) {
      const move = (a, w, z) =>
        V(...a)
          .addScaledVector(axis, w * n)
          .add(V(0, 0, z))
          .toArray()
      hairMesh.strand(
        new T.Color(color).lerp(new T.Color(dye), 0.28),
        move(p, width * 0.53, 0.003),
        move(q, width * 0.83, 0.009),
        move(r, width * 0.4, 0.004),
        0.008,
        dye,
        0.0003,
        6,
      )
    }
  }
  const spiky = ['flame', 'wind', 'tanjiro', 'stone', 'inosuke'].includes(id)
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4,
      x = Math.sin(a),
      z = Math.cos(a),
      f = (i % 5) / 5
    const reach = spiky ? 0.192 + 0.077 * f : 0.167 + 0.022 * f
    const y = spiky
      ? id === 'wind'
        ? 0.143 + 0.19 * f + 0.09 * z
        : id === 'stone'
          ? 0.134 + 0.063 * f
          : 0.123 * z + 0.29 * f - 0.022
      : z > 0.45
        ? 0.065 + f * 0.042
        : -0.074 - f * 0.09
    lock(
      hair,
      [0.084 * x, 0.155, 0.078 * z],
      [0.155 * x, 0.247 + 0.074 * f, 0.161 * z],
      [reach * x, y, reach * z],
      0.054,
      end,
      id === 'zenitsu' ? 0.022 : 0.001,
    )
  }
  if (id === 'flame')
    for (const s of [-1, 1])
      for (let j = 0; j < 9; j++) {
        lock(
          hair,
          [s * 0.12, 0.11 - j * 0.018, -j * 0.017],
          [s * 0.27, -0.01 - j * 0.04, -0.08],
          [s * (0.278 + 0.063 * Math.sin(j * 3)), -0.146 - j * 0.042, -0.174],
          0.063,
          end,
        )
      }
  if (!boar)
    for (let i = -3; i <= 3; i++) {
      if (['stone', 'tanjiro', 'flame'].includes(id) && Math.abs(i) < 2) continue
      lock(
        hair,
        [i * 0.031, 0.184, 0.113],
        [i * 0.045, 0.15, 0.197],
        [
          i * 0.047 + 0.024,
          (id === 'water' || id === 'serpent' ? 0.032 : 0.064) + 0.048 * Math.sin(i * 4 + 1),
          0.161,
        ],
        0.033,
        end,
        id === 'zenitsu' ? 0.019 : 0.001,
      )
    }
  for (const s of [-1, 1]) {
    if (['mist', 'serpent', 'sound', 'nezuko', 'flame', 'water'].includes(id)) {
      for (let i = 0; i < 6; i++) {
        const len = {
          mist: 0.66,
          nezuko: 0.8,
          sound: 0.48,
          serpent: 0.31,
          flame: 0.34,
          water: 0.28,
        }[id]
        lock(
          hair,
          [s * 0.125, 0.092, -i * 0.024],
          [s * (0.21 + i * 0.013), -0.19, -i * 0.041],
          [s * (0.129 + i * 0.032), -len + i * 0.021, i === 0 ? 0.12 : -0.19 - i * 0.02],
          0.047,
          end,
        )
      }
    }
    if (id === 'love')
      for (let j = 0; j < 10; j++) {
        const x = s * (0.182 + 0.023 * (j % 2)),
          y = -0.029 - j * 0.067,
          z = 0.041 + 0.17 * Math.min(1, j / 4)
        oval(j < 7 ? hair : end, x, y, z, 0.063 - j * 0.003, 0.069, 0.052)
        lock(
          j < 7 ? 0xdd6389 : 0x88a632,
          [x - 0.028, y + 0.045, z + 0.041],
          [x, y, z + 0.06],
          [x + 0.028, y - 0.022, z + 0.04],
          0.006,
        )
      }
    if (id === 'butterfly') {
      lock(
        hair,
        [s * 0.13, 0.101, 0.066],
        [s * 0.201, -0.035, 0.118],
        [s * 0.108, -0.179, 0.129],
        0.036,
        end,
      )
      for (const f of [0, 1]) {
        oval(ink, s * (0.179 - f * 0.026), 0.175 - f * 0.085, -0.096, 0.064, 0.078, 0.021)
        oval(
          f ? 0x6ed6c2 : 0xc68ae7,
          s * (0.179 - f * 0.026),
          0.175 - f * 0.085,
          -0.075,
          0.051,
          0.065,
          0.014,
        )
      }
    }
  }
  if (id === 'tanjiro' || id === 'stone' || id === 'wind') {
    const y = id === 'wind' ? -0.046 : 0.091
    for (let i = 0; i < 6; i++)
      line(
        id === 'tanjiro' ? 0x7c2d36 : 0xc18070,
        [0.01 + i * 0.016, y + 0.01 * (i % 2), 0.156 - i * 0.005],
        [0.045 + i * 0.013, y + 0.038, 0.148 - i * 0.006],
        id === 'tanjiro' ? 0.015 : 0.005,
      )
  }
  if (id === 'nezuko') {
    line(0x749f42, [-0.14, -0.082, 0.154], [0.14, -0.082, 0.154], 0.028)
    for (const s of [-1, 1]) {
      line(0x375130, [s * 0.105, -0.082, 0.154], [s * 0.115, -0.082, 0.154], 0.03)
      panel(0xff9eae, 0.137 + s * 0.029, 0.093, 0.139, 0.063, 0.056, s * 0.44, true)
    }
  }
  if (id === 'sound') {
    line(ink, [-0.14, 0.09, 0.133], [0.134, -0.04, 0.15], 0.017)
    oval(ink, 0.064, 0, 0.167, 0.058, 0.048, 0.02)
    oval(0xffcce0, 0.064, 0, 0.184, 0.035, 0.038, 0.013)
  }
  if (id === 'serpent') {
    for (let j = 0; j < 5; j++)
      line(
        j % 2 ? 0xd6dce4 : paper,
        [-0.113 + j * 0.01, -0.041 - j * 0.019, 0.12],
        [0.113 - j * 0.01, -0.048 - j * 0.019, 0.12],
        0.024,
      )
  }
  hairMesh.finish(id + ' layered hair')
  finish(id + ' portrait')
  return eyes.finish(id + ' eyes')
}
// Curved, pleated panels follow the waist and shoulders. Every pattern is
// evaluated in garment coordinates so embroidery bends with the fabric.
function haori(cloth, id, coat) {
  const hem = id === 'nezuko' ? 0.205 : id === 'mist' ? 0.803 : id === 'flame' ? 0.391 : 0.561
  const upper = 1.363
  function point(u, v) {
    const a = 0.43 + u * (2 * pi - 0.86),
      s = Math.sin(a),
      c = Math.cos(a)
    const y = hem + (upper - hem) * v
    const skirt = 1 - T.MathUtils.smoothstep(y, hem, 0.99)
    const seam = T.MathUtils.smoothstep(y, 1.285, upper)
    const fold = Math.sin(a * 16 + y * 3) * (0.006 + skirt * 0.013) + Math.cos(a * 9) * 0.006
    const rx = 0.21 + 0.073 * skirt + 0.016 * Math.sin(v * 7) - 0.102 * seam + fold
    return [
      rx * s,
      y + 0.019 * skirt * Math.cos(9 * a),
      (0.147 + fold + 0.062 * skirt - 0.052 * seam) * c - 0.046 * skirt,
    ]
  }
  const count = 48,
    rows = 24
  for (let i = 0; i < count; i++)
    for (let j = 0; j < rows; j++) {
      const u = i / count,
        v = j / rows,
        w = (i + 1) / count,
        h = (j + 1) / rows
      const p = point(u, v),
        q = point(w, v),
        r = point(w, h),
        s = point(u, h)
      let tone = coat
      if (id === 'tanjiro' && (Math.floor(i / 3) + Math.floor(j / 3)) % 2) tone = 0x14212d
      if (id === 'serpent' && i % 4 < 2) tone = ink
      if (id === 'water' && u < 0.5)
        tone = [0xdbab48, 0x265145, 0x345069][(Math.floor(i / 2) + Math.floor(j / 2)) % 3]
      if (id === 'flame' && j < 2 + 3 * Math.abs(Math.sin(i * 0.64)))
        tone = j < 2 ? 0xd82f14 : 0xff9a24
      if (id === 'butterfly') tone = j < 2 ? ink : j < 5 ? 0xf497bb : j < 10 ? 0x85dace : paper
      if (id === 'zenitsu')
        tone = new T.Color(0xef6326).lerp(new T.Color(0xffdc51), Math.min(1, v * 1.7))
      if (id === 'stone' && (i < 4 || i >= 44)) tone = paper
      const c = new T.Color(tone).multiplyScalar(
        0.91 + 0.067 * Math.sin(i * 2.5) + 0.034 * Math.sin(j * 1.9),
      )
      cloth.patch([p, q, r, s], c)
      if (j === 0 || i === 0 || i === count - 1)
        cloth.line(id === 'wind' ? 0xada6a7 : ink, p, j === 0 ? q : s, 0.003)
      if (i === count - 1) cloth.line(ink, q, r, 0.003)
      if (id === 'zenitsu' && i % 4 === j % 2 && j % 3 === 1) {
        const at = (a, b) => {
          const [x, y, z] = point(a, b)
          return [x * 1.04, y, z * 1.04]
        }
        const t = at((u + w) / 2, v - 0.009)
        cloth.patch([t, t, at(w, h), at(u, h)], paper)
      }
      if (id === 'butterfly' && (i % 6 === 0 || j === 4 || j === 10))
        cloth.line(0x503450, p, i % 6 === 0 ? s : q, 0.002)
      if (id === 'butterfly' && j === 1 && i % 2 === 0) cloth.oval(paper, ...p, 0.009, 0.015, 0.01)
    }
}
function sword(parent, id, dye) {
  const blade = sculpt(parent)
  blade.line(ink, [0, 0, -0.212], [0, 0, 0.115], 0.019)
  for (let k = 0; k < 14; k++) {
    const z = k * 0.021 - 0.198
    blade.line(k % 2 ? dye : gold, [0, 0, z], [0, 0, z + 0.008], 0.02)
  }
  for (let k = 0; k < 12; k++) {
    const a = (k * pi) / 6
    blade.oval(
      k % 2 ? gold : dye,
      0.047 * Math.cos(a),
      0.047 * Math.sin(a),
      0.097,
      0.023,
      0.023,
      0.009,
    )
  }
  for (let k = 0; k < 26; k++) {
    const edge = (i, s) => [
      0,
      0.067 * (i / 26) ** 2 + s * 0.017 * (1 - (i / 26) ** 12),
      0.11 + i * 0.034,
    ]
    blade.patch(
      [edge(k, -1), edge(k + 1, -1), edge(k + 1, 1), edge(k, 1)],
      id === 'tanjiro' ? 0x31445d : 0xabc6db,
    )
    blade.line(paper, edge(k, 1), edge(k + 1, 1), 0.0027)
    blade.line(dye, edge(k, -1), edge(k + 1, -1), 0.0034)
  }
  return blade.finish(id + ' blade')
}
export function makeCorps(root, id) {
  const [name, height, , , iris, coat] = corps[id]
  const { bind, bones } = alexRig(root, id)
  const fit = appearance(id)
  root.name = name
  const wide = 0.855 + fit.shoulderWidth * 0.344
  root.scale.set((wide * height) / 1.664, height / 1.664, height / 1.664)
  const skin = id === 'stone' || id === 'sound' ? 0xc88867 : 0xffc8a7
  const bare = id === 'inosuke',
    skirt = id === 'nezuko',
    sleeveless = bare || id === 'sound'
  const head = new T.Group()
  bones.Head.add(head)
  head.position.y = 0.069
  head.scale.set(0.706 / wide ** 0.6, 0.694, 0.727)
  const eyes = portrait(head, id, skin)
  const hair = head.getObjectByName(id + ' layered hair')
  bones.Hair.position.y = 0.13
  const legs = sculpt(root),
    shirt = sculpt(root),
    robe = sculpt(root)
  for (const s of [-1, 1]) {
    const x = s * 0.08
    legs.oval(ink, x, 0.067, 0.043, 0.067, 0.059, 0.144)
    legs.oval(0x533839, x, 0.026, 0.045, 0.069, 0.026, 0.146)
    legs.line(paper, [x - 0.05, 0.073, 0.104], [x, 0.113, 0.062], 0.009)
    legs.line(paper, [x + 0.05, 0.073, 0.104], [x, 0.113, 0.062], 0.009)
    legs.rings(
      Array.from({ length: 35 }, (_, i) => {
        const y = 0.086 + i * 0.025,
          wideLeg = T.MathUtils.smoothstep(y, 0.295, 0.391)
        const size =
          0.051 + 0.028 * wideLeg + 0.013 * Math.sin(i * 0.087) + 0.004 * Math.sin(2.71 * i)
        const color =
          id === 'mist' || y > 0.353
            ? uniform
            : id === 'love'
              ? 0x9ac946
              : id === 'zenitsu'
                ? 0xeda125
                : paper
        return [
          x,
          y,
          0,
          size,
          size * (1 + 0.21 * wideLeg),
          new T.Color(color).multiplyScalar(0.9 + 0.135 * Math.cos(2.7 * i)),
        ]
      }),
      18,
    )
    for (let i = 0; i < 6; i++) {
      const y = 0.137 + 0.032 * i
      legs.line(ink, [x - 0.052, y, 0.033], [x + 0.046, y + 0.021, 0.043], 0.003)
    }
    const limb = sculpt(root)
    const cloth = sleeveless ? skin : id === 'water' && s > 0 ? 0x386658 : coat
    limb.rings(
      Array.from({ length: 29 }, (_, i) => {
        const t = i / 28,
          y = 0.794 + 0.626 * t
        const flex = Math.sin(pi * t),
          fold = (sleeveless ? 0.00045 : 0.0024) * Math.sin(i * 2.74) * flex
        const radius =
          (sleeveless ? 0.036 + 0.026 * flex : 0.067 + 0.013 * flex + 0.014 * (1 - t) ** 6) + fold
        const cap = 1 - 0.93 * T.MathUtils.smoothstep(t, 0.844, 1)
        const dye = id === 'tanjiro' && Math.floor(i / 4) % 2 ? ink : cloth
        return [
          s * (0.213 - 0.023 * t),
          y,
          0,
          radius * cap,
          radius * cap * 1.1,
          new T.Color(dye).multiplyScalar(0.91 + 0.12 * Math.sin(i * 1.82)),
        ]
      }),
      20,
    )
    for (let k = 0; k < 3; k++) {
      const y = 0.808 + k * 0.012
      limb.line(
        id === 'sound' ? gold : bare ? coat : ink,
        [s * 0.212, y, 0],
        [s * 0.212, y + 0.008, 0],
        sleeveless ? 0.055 : 0.096,
      )
    }
    if (sleeveless)
      limb.line(bare ? coat : gold, [s * 0.194, 1.228, 0], [s * 0.194, 1.266, 0], 0.073)
    if (id === 'zenitsu')
      for (let j = 0; j < 5; j++)
        limb.panel(
          paper,
          s * (0.203 + 0.025 * Math.sin(3 * j)),
          0.86 + 0.102 * j,
          0.091,
          0.049,
          0.05,
          0,
          true,
        )
    bind(limb.finish(id + ' sleeve ' + s), 'arm', s)
    const hand = bones[s > 0 ? 'LeftHand' : 'RightHand']
    const palm = sculpt(hand)
    palm.oval(skin, 0, -0.04, 0, 0.029, 0.057, 0.044)
    for (let j = 0; j < 4; j++)
      palm.oval(skin, -s * 0.009, -0.088, 0.03 - j * 0.02, 0.02, 0.029, 0.012)
    palm.oval(skin, -s * 0.024, -0.058, 0.036, 0.014, 0.034, 0.014)
    palm.finish(id + ' palm ' + s)
  }
  bind(legs.finish(id + ' gait'), 'legs')
  shirt.rings(
    [
      [0, 0.815, 0, 0.177, 0.125, skirt ? 0xe998ae : uniform],
      [0, 0.95, 0, 0.149, 0.113, bare ? skin : uniform],
      [0, 1.071, 0, 0.14, 0.103, bare ? skin : uniform],
      [0, 1.237, 0, 0.186, 0.116, bare ? skin : uniform],
      [0, 1.325, 0, 0.177, 0.09, bare ? skin : uniform],
      [0, 1.365, 0, 0.076, 0.073, bare ? skin : uniform],
      [0, 1.405, 0, 0.077, 0.073, bare ? skin : uniform],
    ],
    32,
  )
  shirt.line(skin, [0, 1.314, 0], [0, 1.497, 0], 0.061)
  if (!bare) {
    for (const s of [-1, 1]) shirt.line(paper, [s * 0.064, 1.376, 0.055], [0, 1.284, 0.111], 0.008)
    for (let j = 0; j < 5; j++) shirt.oval(gold, 0, 1.244 - j * 0.052, 0.116, 0.009, 0.009, 0.007)
  }
  shirt.rings(
    [
      [0, 0.922, 0, 0.165, 0.13, bare ? coat : paper],
      [0, 0.979, 0, 0.157, 0.125, bare ? coat : paper],
    ],
    32,
  )
  shirt.panel(gold, 0, 0.953, 0.132, 0.077, 0.047)
  shirt.panel(ink, 0, 0.953, 0.135, 0.058, 0.029)
  if (!sleeveless) haori(robe, id, coat)
  if (bare || id === 'sound') {
    for (const s of [-1, 1]) {
      shirt.oval(bare ? skin : uniform, s * 0.072, 1.234, 0.06, 0.095, 0.074, 0.058)
    }
  }
  if (bare)
    for (let j = 0; j < 36; j++) {
      const a = j * 2.4
      robe.strand(
        coat,
        [0.16 * Math.sin(a), 0.97, 0.133 * Math.cos(a)],
        [0.215 * Math.sin(a), 0.878, 0.161 * Math.cos(a)],
        [0.217 * Math.sin(a), 0.749 - 0.054 * Math.sin(j * 1.36), 0.164 * Math.cos(a)],
        0.046,
        0x432e26,
      )
    }
  if (skirt) {
    robe.rings(
      [
        [0, 0.181, 0, 0.251, 0.182, 0xea98ad],
        [0, 0.98, 0, 0.161, 0.134, 0xffb4c3],
        [0, 1.333, 0, 0.18, 0.123, 0xf199ae],
      ],
      32,
    )
    for (let j = 0; j < 10; j++)
      for (const s of [-1, 1]) {
        const y = 0.291 + j * 0.064,
          z = 0.185 - 0.0039 * j
        robe.line(0xb7586b, [0, y, z], [s * 0.063, y + 0.032, z - 0.009], 0.002)
        robe.line(0xb7586b, [0, y, z], [s * 0.063, y - 0.032, z - 0.009], 0.002)
      }
    robe.panel(0xc5324a, 0, 0.993, 0.151, 0.215, 0.116)
    robe.panel(0xffc55a, 0, 0.995, 0.154, 0.216, 0.024)
  }
  if (id === 'stone')
    for (let j = 0; j <= 16; j++) {
      const t = (j * pi) / 16
      robe.oval(
        0xb52a31,
        0.169 * Math.cos(t),
        1.359 - 0.227 * Math.sin(t),
        0.149,
        0.031,
        0.031,
        0.032,
      )
    }
  if (id === 'serpent') {
    for (let i = 0; i < 27; i++) {
      const t = i * 0.23
      robe.oval(
        paper,
        0.173 * Math.cos(t),
        1.356 + 0.009 * t,
        0.114 * Math.sin(t),
        0.034,
        0.033,
        0.035,
      )
    }
    robe.oval(paper, -0.187, 1.356, 0.109, 0.046, 0.041, 0.07)
    for (const s of [-1, 1])
      robe.oval(0xc62639, -0.187 + s * 0.029, 1.365, 0.16, 0.009, 0.009, 0.009)
  }
  if (!skirt) {
    shirt.line(ink, [-0.161, 0.96, 0.164], [-0.286, 0.559, -0.526], 0.022)
    shirt.line(gold, [-0.161, 0.96, 0.164], [-0.164, 0.95, 0.146], 0.024)
  }
  bind(shirt.finish(id + ' uniform'), 'torso')
  if (id !== 'sound') bind(robe.finish(id + ' haori'), 'torso')
  const weapon = sword(bones.UpperChest, id, iris)
  const pose = motion(bones, weapon, eyes, id)
  const update = (t, d, a, speech = 0, clock = t, storm = 0, action) => {
    hair.rotation.x = 0.023 * Math.sin(2.9 * t) + 0.042 * storm + 0.072 * (action?.cut ?? 0)
    return pose(t, d, a, speech, clock, storm, action)
  }
  update(0)
  return update
}
