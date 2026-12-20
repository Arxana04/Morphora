import * as T from 'three'
import { cream, iron, gold, brick } from './kit.js'

// Each row traces an elliptical cross-section from the chin or hem upwards.
// Off-centre sections let the profile bend without adding a draw per tuft or fold.
function loft(rows, sides = 18, power = 1) {
  const v = [],
    indices = []
  for (const [j, [y, w, d, z = 0, x = 0]] of rows.entries()) {
    for (let i = 0; i < sides; i++) {
      const angle = (i * Math.PI * 2) / sides
      const u = Math.sin(angle),
        a = Math.cos(angle)
      v.push(
        x + w * Math.sign(u) * Math.abs(u) ** power,
        y,
        z + d * Math.sign(a) * Math.abs(a) ** power,
      )
      if (j) {
        const h = j * sides + i,
          k = j * sides + ((i + 1) % sides)
        indices.push(h - sides, k - sides, h, k - sides, k, h)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}
function skull(square) {
  return loft(
    [
      [-0.072, 0.002, 0.003, 0.087],
      [-0.067, square ? 0.071 : 0.031, 0.061, 0.076],
      [-0.031, square ? 0.127 : 0.089, 0.106, 0.039],
      [0.036, square ? 0.145 : 0.131, 0.137, 0.016],
      [0.093, 0.153, 0.152, 0.003],
      [0.151, 0.153, 0.154, 0],
      [0.208, 0.155, 0.153, -0.003],
      [0.276, 0.111, 0.105, -0.004],
      [0.306, 0.002, 0.003],
    ],
    32,
    0.74,
  )
}
export function cuts() {
  return {
    cheek: skull(false),
    jaw: skull(true),
    mariner: loft(
      [
        [-0.112, 0.009, 0.01, 0.073],
        [-0.099, 0.079, 0.063, 0.064],
        [-0.074, 0.126, 0.105, 0.043],
        [-0.011, 0.14, 0.134, 0.018],
        [0.041, 0.141, 0.142, 0.009],
        [0.084, 0.164, 0.151, 0.004],
        [0.131, 0.149, 0.15],
        [0.179, 0.158, 0.155],
        [0.232, 0.144, 0.141],
        [0.296, 0.079, 0.072],
        [0.317, 0.006, 0.006],
      ],
      32,
      0.67,
    ),
    curls: loft(
      [
        [-0.5, 0.02, 0.03, 0.12, 0.19],
        [-0.38, 0.34, 0.34, 0.11, -0.01],
        [-0.18, 0.38, 0.41, -0.02, -0.19],
        [0.04, 0.41, 0.41, 0.018, 0.026],
        [0.21, 0.46, 0.48, 0.04, 0.104],
        [0.387, 0.41, 0.39, -0.046, -0.07],
        [0.5, 0.03, 0.05, -0.04, -0.21],
      ],
      12,
    ),
    bridge: loft(
      [
        [0.05, 0.001, 0.004, 0.153],
        [0.061, 0.02, 0.018, 0.158],
        [0.073, 0.014, 0.027, 0.164],
        [0.097, 0.01, 0.016, 0.155],
        [0.156, 0.003, 0.004, 0.151],
      ],
      9,
    ),
    lock: loft(
      [
        [-0.5, 0.001, 0.001, 0.16, 0.16],
        [-0.22, 0.271, 0.269, 0.082, 0.018],
        [0.131, 0.49, 0.44, 0, -0.051],
        [0.35, 0.419, 0.424, -0.023, 0],
        [0.5, 0.008, 0.01, -0.02, 0.144],
      ],
      9,
    ),
    wave: loft(
      [
        [-0.5, 0.003, 0.002, 0.22, 0.28],
        [-0.35, 0.212, 0.19, 0.205, 0.021],
        [-0.16, 0.385, 0.36, 0.16, -0.163],
        [0.057, 0.49, 0.467, 0.067, -0.195],
        [0.238, 0.474, 0.46, -0.076, -0.101],
        [0.396, 0.31, 0.295, -0.124, 0.148],
        [0.5, 0.008, 0.01, -0.112, 0.297],
      ],
      12,
    ),
    blouse: loft(
      [
        [-0.5, 0.421, 0.418],
        [-0.45, 0.453, 0.453],
        [-0.38, 0.415, 0.408],
        [-0.33, 0.449, 0.43],
        [-0.2, 0.384, 0.386],
        [0.035, 0.427, 0.461],
        [0.216, 0.498, 0.517],
        [0.367, 0.505, 0.49],
        [0.427, 0.435, 0.424],
        [0.508, 0.192, 0.286],
        [0.515, 0.005, 0.005],
      ],
      22,
      0.9,
    ),
    sleeve: loft(
      [
        [-0.5, 0.388, 0.418],
        [-0.469, 0.466, 0.46],
        [-0.391, 0.466, 0.46],
        [-0.36, 0.412, 0.421],
        [-0.178, 0.47, 0.456],
        [0.132, 0.508, 0.49],
        [0.32, 0.436, 0.42],
        [0.455, 0.271, 0.275],
        [0.5, 0.003, 0.003],
      ],
      14,
    ),
    limb: loft(
      [
        [-0.5, 0.25, 0.27],
        [-0.39, 0.345, 0.37],
        [-0.25, 0.361, 0.396],
        [0.127, 0.494, 0.49],
        [0.27, 0.485, 0.5],
        [0.415, 0.418, 0.437],
        [0.5, 0.007, 0.007],
      ],
      14,
    ),
    leg: loft(
      [
        [-0.5, 0.341, 0.362],
        [-0.42, 0.386, 0.401],
        [-0.396, 0.343, 0.355],
        [-0.339, 0.414, 0.43],
        [-0.27, 0.368, 0.37],
        [0.18, 0.486, 0.5],
        [0.426, 0.488, 0.472],
        [0.5, 0.364, 0.356],
      ],
      14,
    ),
    lapel: loft(
      [
        [-0.5, 0.005, 0.003, 0, 0.2],
        [-0.09, 0.483, 0.19, 0, 0.061],
        [0.12, 0.233, 0.141, 0, 0.097],
        [0.18, 0.489, 0.143],
        [0.5, 0.205, 0.11, -0.06, -0.2],
      ],
      7,
    ),
    lid: loft(
      [
        [-0.5, 0.032, 0.018, 0, 0.041],
        [-0.39, 0.26, 0.31],
        [-0.154, 0.45, 0.415],
        [0.139, 0.502, 0.496],
        [0.346, 0.335, 0.344],
        [0.5, 0.078, 0.031],
      ],
      16,
    ),
  }
}

// Stepped shadows retain the local palette even under the port's orange lamps.
export function costumeMaterial() {
  const mat = new T.MeshLambertMaterial()
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float light=dot(normalize(normal),normalize(vec3(-.36,.66,.75)));
      float edge=abs(dot(normalize(normal),normalize(vViewPosition)));
      float band=smoothstep(.18,.24,light);
      vec3 tint=mix(vec3(.56,.48,.57),vec3(1.07,1.025,.99),band);
      tint+=.088*smoothstep(.79,.84,light);
      outgoingLight=mix(diffuseColor.rgb*tint,outgoingLight,.24);
      outgoingLight*=mix(.48,1.,smoothstep(.05,.19,edge));
      #include <opaque_fragment>
    `,
    )
  }
  return mat
}
const ink = 0x211528
export function portrait(
  tools,
  { head, profile, hair, skin, dye, worker, sailor, apron, index, close },
) {
  const { joint, shape, oval, tube, box } = tools
  const square = (worker && profile !== 2) || profile === 0 || (sailor && index % 3 === 1)
  const iris = [0x3b7184, 0x8a521c, 0x2c6457, 0x645487, 0x683b26, 0x384955][profile]
  const fringe = index % 7
  const style = Math.floor(index / 3) % 5
  const cut = worker ? index % 4 !== 1 : sailor || (apron && index % 3 === 0)
  const part = index % 2 ? 1 : -1
  const strand = new T.Color(hair).lerp(new T.Color(0xf9c497), 0.117).getHex()
  const shadow = new T.Color(hair).multiplyScalar(0.45).getHex()
  const warm = new T.Color(skin).multiplyScalar(0.51).getHex()
  head.scale.set(
    (square ? 0.765 : 0.689) + 0.063 * Math.sin(index * 3.69),
    (square ? 0.789 : 0.763) + 0.044 * Math.cos(index * 0.632),
    0.784,
  )
  if (close) {
    shape(head, square ? (index % 3 ? 'jaw' : 'mariner') : 'cheek', skin, 0, 0, 0, 1, 1, 1)
    shape(
      head,
      'bridge',
      skin,
      0,
      0,
      0,
      1,
      square ? 1 : 0.947,
      square ? 1.078 : 1 + 0.021 * Math.sin(index),
    )
  } else oval(head, skin, 0, 0.117, 0, 0.309, 0.375, 0.312)
  const eyes = joint(head, 0, 0.123, 0),
    brows = joint(head, 0, 0.171, 0)
  const pupils = joint(eyes, 0, 0, 0)
  const mouth = joint(head, 0, 0.013, 0.152)
  const lock = (p, c, ...v) => shape(p, close ? 'lock' : 'oval', c, ...v)
  const hairTie = joint(head, 0, 0.162, -0.106)
  const beard = worker && index % 3 !== 0
  const shade = new T.Color(hair).lerp(new T.Color(0xf7a076), 0.048).getHex()
  oval(head, hair, 0, 0.177, -0.059, 0.354, 0.358, 0.313)
  oval(head, hair, 0, 0.253, -0.013, 0.36, 0.211, 0.341)
  if (close) {
    // Draw strands along the temple and hairline and break up the blocky cap.
    for (const s of [-1, 1]) {
      for (let j = 0; j < 5; j++) {
        const length = (square ? 0.091 : 0.157) + 0.032 * Math.cos(index + j * 2.32)
        shape(
          head,
          'wave',
          j % 2 ? shadow : shade,
          s * (0.126 + 0.008 * j),
          0.182 - 0.012 * j,
          0.099 - 0.019 * j,
          0.034,
          length,
          0.051,
          s * (0.42 - j * 0.158),
        )
      }
      if (!cut && style === 3) {
        for (let j = 0; j < 5; j++) {
          shape(
            hairTie,
            'curls',
            j % 2 ? hair : shade,
            s * (0.154 + 0.031 * Math.sin(j * 1.5)),
            0.014 - 0.016 * j,
            0.147 - j * 0.068,
            0.138,
            0.411 + 0.109 * Math.sin(j + index),
            0.139,
            s * (0.21 + 0.164 * Math.cos(j * 7.8)),
          )
        }
      }
      if (square) {
        oval(head, warm, s * 0.081, 0.046, 0.14, 0.061, 0.003, 0.005, s * 0.33)
        for (let j = 0; j < 5; j++)
          oval(
            head,
            shadow,
            s * (0.112 + 0.004 * j),
            0.047 + 0.008 * j,
            0.116 - j * 0.006,
            0.003,
            0.021,
            0.004,
            s * 0.243,
          )
        if (index % 3 === 0) {
          for (let j = 0; j < 7; j++)
            shape(
              head,
              'lock',
              j % 2 ? shadow : hair,
              s * (0.006 + j * 0.013),
              -0.081 + 0.001 * j * j,
              0.137 - 0.00064 * j * j,
              0.028,
              0.065 + 0.02 * Math.sin(j),
              0.026,
              s * 0.19,
            )
        }
      }
    }
    if (style === 0 || style === 2) {
      // Fine raised stitching and a small healed diagonal mark.
      oval(head, warm, 0.086, 0.064, 0.148, 0.003, 0.048, 0.005, -0.58)
      for (let j = -1; j <= 1; j++)
        oval(head, warm, 0.086 + 0.005 * j, 0.064 + 0.009 * j, 0.149, 0.011, 0.002, 0.005, -0.39)
    }
    if (style === 4 || index % 9 === 2) {
      for (const s of [-1, 1])
        for (let j = 0; j < 2; j++)
          oval(head, warm, 0.051 * s, 0.194 + j * 0.011, 0.146, 0.077, 0.002, 0.008, -0.057 * s)
    }
  }
  const swept = fringe === 1 || fringe === 4
  if (close && !cut) {
    // Sweep the fringe away from the eyes with a separate, asymmetrical part.
    for (let j = -6; j <= 6; j++) {
      const a = j / 6,
        edge = Math.abs(a)
      const dir = style === 0 ? part : Math.sign(a - part * 0.31)
      const len = 0.128 + 0.106 * edge ** 2 + 0.047 * (0.5 + 0.5 * Math.sin(index + j * 4.73))
      const x = 0.159 * a,
        z = 0.163 - 0.087 * a * a
      const angle = dir * (style === 1 ? 0.23 : 0.67 - 0.29 * edge)
      const y = 0.288 - len * 0.19 + 0.012 * Math.sin(j * 2.5)
      shape(head, 'wave', j % 3 ? hair : shade, x, y, z, 0.086, len, 0.069, angle)
      shape(
        head,
        'wave',
        shadow,
        x + 0.011,
        y - 0.01,
        z + 0.019,
        0.01,
        len * 0.91,
        0.028,
        angle - 0.088,
      )
      shape(head, 'wave', strand, x - 0.009, y + 0.008, z + 0.034, 0.011, len * 0.45, 0.01, angle)
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const l =
          (style === 2 ? 0.31 : style === 3 ? 0.46 : 0.166) + 0.052 * Math.sin(i * 7.9 + index)
        shape(
          hairTie,
          'wave',
          i % 2 ? hair : shade,
          s * (0.162 + 0.012 * Math.sin(i)),
          0.028 - l * 0.29,
          0.167 - 0.046 * i,
          0.076,
          l,
          0.11,
          s * (0.13 - 0.083 * i),
        )
      }
    }
  } else
    for (let j = -4; j <= 4; j++) {
      const a = j / 4
      const length = (worker ? 0.083 : 0.176) + 0.043 * Math.sin(index + j * 7) + 0.059 * a * a
      lock(
        head,
        j % 4 === 0 ? shade : hair,
        (worker ? 0.117 : 0.144) * a,
        0.26 - length * 0.098,
        (worker ? 0.111 : 0.154) - 0.071 * a * a,
        0.093,
        length,
        0.059,
        swept ? 0.706 - 0.22 * a : -0.463 * a + 0.031 * j,
      )
    }
  // Overlapping side locks frame the ears without intersecting the eyes.
  for (const side of [-1, 1]) {
    const s = side
    const tilt = s * (square ? 0.162 : 0.077)
    const h = square ? 0.031 + 0.012 * (profile % 2) : profile === 2 ? 0.061 : 0.052
    const x = s * (0.062 + 0.005 * Math.sin(index * 5))
    oval(head, skin, s * 0.155, 0.092, -0.002, 0.057, 0.092, 0.044, -s * 0.247)
    if (close) {
      oval(head, 0xb76552, s * 0.158, 0.089, 0.02, 0.03, 0.054, 0.009)
      oval(head, skin, s * 0.154, 0.077, 0.027, 0.014, 0.027, 0.009)
    }
    lock(head, hair, s * 0.141, 0.169, 0.068, 0.066, 0.175, 0.068, -s * 0.181)
    if ((swept && !worker) || apron) {
      lock(hairTie, hair, s * 0.145, -0.087, 0.061, 0.105, 0.425, 0.172, -s * 0.164)
      lock(hairTie, hair, s * 0.124, -0.137, -0.053, 0.148, 0.489, 0.18, s * 0.074)
      if (close) shape(head, 'hoop', gold, s * 0.163, 0.021, 0.023, 0.047, 0.078, 0.066)
    }
    shape(eyes, close ? 'lid' : 'oval', 0xfff9ea, x, 0, 0.15, 0.089, h, 0.017, tilt)
    oval(pupils, ink, x - 0.003 * s, 0, 0.159, 0.035, h * 0.94, 0.009)
    if (close) {
      oval(pupils, iris, x - 0.003 * s, -0.002, 0.163, 0.029, h * 0.814, 0.008)
      oval(pupils, 0x160f22, x - 0.003 * s, 0.002, 0.167, 0.017, h * 0.71, 0.004)
      oval(pupils, 0xfffdeb, x - 0.01, 0.007, 0.17, 0.009, 0.009, 0.005)
      oval(pupils, 0xffefb6, x + 0.005, -0.24 * h, 0.169, 0.007, 0.005, 0.003)
      // A swept line, thicker at the temple and tapered at the nose.
      for (let k = -2; k <= 2; k++) {
        const a = k / 2
        oval(
          eyes,
          ink,
          x + s * a * 0.037,
          h * (0.436 - 0.132 * a * a) + 0.037 * s * a * tilt,
          0.161,
          0.025,
          0.007 + a * 0.002,
          0.008,
          tilt - s * h * 6 * a,
        )
      }
      oval(pupils, 0xefd793, x - 0.003 * s, -0.279 * h, 0.169, 0.012, h * 0.09, 0.002)
      if (index % 3 !== 1)
        for (let j = 0; j < 4; j++) {
          const u = 0.065 + j * 0.012
          oval(
            head,
            warm,
            s * u,
            0.067 + 0.006 * Math.sin(j * 8 + index),
            0.15 - (0.008 * j) / 3,
            0.004,
            0.004,
            0.004,
          )
        }
      oval(eyes, ink, x + s * 0.037, h * 0.413, 0.158, 0.042, 0.006, 0.007, s * 0.39)
      oval(eyes, 0x693727, x + s * 0.023, -h * 0.343, 0.157, 0.04, 0.004, 0.005, s * 0.204)
      oval(eyes, 0x88462d, x + s * 0.009, h * 0.748, 0.154, 0.067, 0.003, 0.009, tilt)
      if (!square) {
        for (let k = 0; k < 3; k++)
          oval(
            eyes,
            ink,
            x + s * (0.041 + 0.004 * k),
            0.39 * h + 0.004 * k,
            0.158,
            0.019,
            0.003,
            0.006,
            s * (0.45 + 0.205 * k),
          )
        if (style === 2 || style === 4)
          for (let k = 0; k < 4; k++)
            oval(
              head,
              warm,
              s * (0.059 + 0.01 * k),
              0.069 + 0.005 * Math.sin(k * 8),
              0.151 - 0.002 * k,
              0.005,
              0.004,
              0.006,
            )
      } else {
        oval(head, warm, s * 0.076, 0.089, 0.15, 0.058, 0.003, 0.009, s * 0.124)
        for (let k = 0; k < 6; k++)
          oval(
            head,
            shadow,
            s * (0.016 + 0.014 * k),
            -0.037 + (0.021 * k) / 5,
            0.142 - 0.002 * k,
            0.003,
            0.013,
            0.006,
            s * 0.29,
          )
        if (style === 1 || style === 3) {
          shape(head, 'wave', hair, s * 0.045, 0.036, 0.161, 0.034, 0.117, 0.025, -s * 1.24)
          shape(head, 'wave', shadow, s * 0.086, 0.039, 0.158, 0.013, 0.058, 0.017, -s * 1.91)
        }
      }
      oval(head, 0x703633, s * 0.011, 0.06, 0.17, 0.011, 0.003, 0.006, -s * 0.32)
      for (let i = 0; i < (square ? 2 : 3); i++) {
        const u = 0.082 + i * 0.009
        oval(
          head,
          square ? 0x91533d : 0xbc765e,
          s * u,
          0.075 - 0.005 * i,
          0.145 - i * 0.002,
          0.003,
          square ? 0.018 : 0.012,
          0.005,
          -s * 0.54,
        )
      }
    }
    oval(
      brows,
      hair,
      x,
      -0.002,
      0.153,
      0.091,
      square ? 0.016 : 0.01,
      0.012,
      s * (square ? 0.142 : 0.032),
    )
    oval(brows, hair, s * 0.114, 0.003, 0.137, 0.031, 0.006, 0.014, -s * 0.354)
    if (beard && close)
      for (let j = 0; j < 9; j++) {
        const a = j / 8
        lock(
          head,
          hair,
          s * (0.003 + 0.124 * a),
          -0.061 + 0.053 * a * a,
          0.128 - 0.066 * a * a,
          0.034,
          0.042 + 0.022 * a,
          0.041,
          -s * 0.39,
        )
      }
    if (close && profile === 4) {
      shape(head, 'hoop', 0x502631, x, 0.121, 0.174, 0.119, 0.094, 0.101, tilt)
      box(head, gold, 0, 0.128, 0.172, 0.022, 0.007, 0.007)
    }
  }
  oval(mouth, 0x421c25, 0, 0, 0, square ? 0.111 : 0.093, 0.006, 0.009)
  if (close) {
    oval(mouth, 0xffedd7, 0, 0.00136, 0.004, 0.068, 0.00143, 0.005)
    oval(mouth, 0xcd6964, 0, -0.0018, 0.004, 0.043, 0.0014, 0.004)
    for (const s of [-1, 1])
      oval(head, 0x713139, s * 0.042, 0.015, 0.15, 0.019, 0.004, 0.006, s * (square ? 0.062 : 0.36))
    oval(head, 0x974d3d, 0, -0.007, 0.147, 0.037, 0.004, 0.006)
  }
  if (close && sailor) {
    for (const s of [-1, 1]) {
      shape(head, 'wave', cream, s * 0.116, 0.376, 0.113, 0.084, 0.111, 0.097, s * 0.395)
      oval(head, gold, s * 0.047, 0.322, 0.212, 0.046, 0.006, 0.012, s * 0.281)
    }
  }
  if (worker) {
    // A knotted cloth follows the skull. Other workers wear their hair loose.
    if (index % 4 !== 1) {
      tube(head, dye, 0, 0.259, -0.011, 0.401, 0.081, 0.421)
      oval(head, dye, 0, 0.302, -0.024, 0.399, 0.153, 0.423)
      tube(head, cream, 0, 0.242, -0.011, 0.396, 0.009, 0.41)
      for (const s of [-1, 1]) lock(head, dye, 0.157, 0.093, -0.186, 0.092, 0.293, 0.095, s * 0.354)
      if (close)
        for (let i = -3; i <= 3; i++) {
          const a = i * 0.333
          box(
            head,
            cream,
            0.194 * Math.sin(a),
            0.267,
            0.202 * Math.cos(a) - 0.008,
            0.021,
            0.021,
            0.008,
            0.785,
          )
        }
    } else
      for (let j = -3; j <= 3; j++)
        lock(head, hair, j * 0.047, 0.351, -0.046, 0.112, 0.249, 0.154, Math.PI + j * 0.231)
  } else if (sailor || (apron && index % 3 === 0)) {
    const hue = sailor ? cream : 0xe3ac4d
    tube(head, hue, 0, 0.352, 0, 0.407, 0.148, 0.412)
    tube(head, dye, 0, 0.306, 0, 0.419, 0.053, 0.423)
    tube(head, hue, 0, 0.275, sailor ? 0.088 : 0, sailor ? 0.436 : 0.624, 0.022, 0.561)
    if (close) shape(head, 'hoop', gold, 0, 0.304, 0.213, 0.047, 0.051, 0.079)
  } else {
    if (close) {
      if (style === 1 || style === 4) {
        for (let i = 0; i < 9; i++) {
          const a = i * 0.699
          oval(
            head,
            i % 2 ? hair : shade,
            0.091 * Math.sin(a),
            0.354 + 0.049 * Math.cos(a),
            -0.137 + 0.065 * Math.sin(a),
            0.135,
            0.134,
            0.142,
          )
        }
        tube(head, dye, 0, 0.317, -0.107, 0.187, 0.035, 0.192)
      }
      for (let i = -4; i <= 4; i++) {
        const a = i * 0.25,
          y = style === 0 ? 0.329 : 0.284
        shape(
          head,
          'wave',
          i % 2 ? hair : shade,
          a * 0.146,
          y - 0.061 * a * a,
          -0.04,
          0.126,
          0.21 + 0.028 * Math.sin(i),
          0.284,
          part * 0.92 - a * 0.32,
        )
      }
    } else
      for (let i = -3; i <= 3; i++)
        lock(head, hair, i * 0.043, 0.304, -0.054, 0.133, 0.24, 0.223, Math.PI * 0.831 - 0.104 * i)
    if ((swept || apron) && style !== 1 && style !== 4) {
      oval(hairTie, hair, 0, 0.094, -0.146, 0.214, 0.211, 0.211)
      lock(hairTie, hair, 0, -0.101, -0.16, 0.206, 0.454, 0.208, 0.206)
      tube(hairTie, dye, 0, 0.021, -0.141, 0.161, 0.045, 0.179)
    }
  }
  if (close && !cut && (apron || style === 2)) {
    // Swept silhouette, articulated braids and enamel hairpins.
    for (const s of [-1, 1]) {
      const x = s * (0.155 + 0.014 * Math.sin(index))
      for (let i = 0; i < 8; i++) {
        const u = x + s * 0.017 * Math.sin(i * 1.4)
        const y = -0.033 - i * 0.053
        shape(
          hairTie,
          'wave',
          i % 2 ? shade : hair,
          u,
          y,
          0.137,
          0.078,
          0.114,
          0.088,
          s * (i % 2 ? 0.51 : -0.51),
        )
        shape(
          hairTie,
          'wave',
          strand,
          u - 0.012,
          y + 0.009,
          0.181,
          0.009,
          0.065,
          0.008,
          s * (i % 2 ? 0.51 : -0.51),
        )
      }
      tube(hairTie, gold, x, -0.434, 0.135, 0.077, 0.038, 0.081)
      lock(hairTie, hair, x, -0.496, 0.137, 0.091, 0.119, 0.083, 0.071 * s)
    }
    for (let i = 0; i < 3; i++)
      oval(
        head,
        gold,
        part * (0.133 + 0.007 * i),
        0.209 + 0.018 * i,
        0.128,
        0.066,
        0.007,
        0.012,
        part * 0.38,
      )
  }
  if (close && worker && index % 4 === 3) {
    for (const s of [-1, 1]) {
      oval(head, iron, s * 0.069, 0.28, 0.196, 0.132, 0.117, 0.043)
      oval(head, 0x428598, s * 0.069, 0.28, 0.211, 0.101, 0.091, 0.036)
      oval(head, cream, s * 0.069 - 0.014, 0.296, 0.229, 0.05, 0.009, 0.006, 0.68)
      shape(head, 'hoop', gold, s * 0.069, 0.28, 0.222, 0.11, 0.099, 0.11)
    }
    box(head, 0x633825, 0, 0.28, 0.206, 0.056, 0.041, 0.024)
  }
  return { eyes, brows, mouth, hairTie, pupils }
}

export function wardrobe(
  tools,
  {
    chest,
    hips,
    broad,
    apron,
    worker,
    sailor,
    uniform,
    index,
    skin,
    dye,
    shirt,
    belt,
    trousers,
    close,
  },
) {
  const { shape, oval, tube, box } = tools
  const vest = worker || index % 4 === 1
  const coat = uniform ? 0xf4f7ef : vest ? dye : apron ? shirt : sailor ? iron : shirt
  const accent = uniform ? 0x153974 : worker ? 0xc73c32 : sailor ? brick : 0x1a444b
  const w = 0.478 * broad
  oval(hips, trousers, 0, 0.01, 0, 0.388 * broad, 0.29, 0.291)
  shape(chest, close ? 'blouse' : 'tube', coat, 0, 0.289, 0, w, 0.567, 0.321)
  tube(chest, skin, 0, 0.598, 0, worker ? 0.152 : 0.128, 0.217, 0.135)
  if (close) {
    // Back yokes, sailor tape and laced waistcoats also read from the doorway.
    const thread = index % 2 ? cream : gold
    const fabric = new T.Color(coat).multiplyScalar(0.59).getHex()
    // Shoulder piping, diagonal seams and punched leather rivets.
    for (const side of [-1, 1]) {
      const u = side * 0.178 * broad
      for (let i = 0; i < 3; i++) {
        shape(
          chest,
          'wave',
          fabric,
          u,
          0.389 + i * 0.046,
          0.123,
          0.017,
          0.123,
          0.024,
          side * (1.12 + 0.16 * i),
          0.17,
        )
      }
      if (worker || uniform) {
        box(
          chest,
          uniform ? accent : belt,
          u,
          0.491,
          0.083,
          0.139 * broad,
          0.038,
          0.139,
          side * -0.17,
        )
        for (let j = -1; j <= 1; j++)
          oval(
            chest,
            gold,
            u + j * 0.038 * broad,
            0.491 - j * side * 0.006,
            0.158,
            0.015,
            0.014,
            0.01,
          )
      }
    }
    for (const s of [-1, 1]) {
      shape(
        chest,
        'lapel',
        fabric,
        s * 0.096 * broad,
        0.396,
        -0.156,
        0.129,
        0.31,
        0.045,
        -s * 0.38,
        0.18,
      )
      oval(chest, thread, s * 0.082 * broad, 0.353, -0.165, 0.009, 0.24, 0.016, -s * 0.42, 0.12)
      if (worker || index % 4 === 2) {
        box(chest, belt, s * 0.139 * broad, 0.333, -0.152, 0.049, 0.421, 0.019, s * 0.082)
        box(chest, gold, s * 0.139 * broad, 0.421, -0.167, 0.062, 0.032, 0.013)
      }
      for (let j = 0; j < 3; j++)
        oval(
          chest,
          fabric,
          s * 0.102 * broad,
          0.166 + 0.033 * j,
          -0.114,
          0.172 * broad,
          0.009,
          0.057,
          s * 0.246,
        )
    }
    if (sailor || index % 3 === 0) {
      shape(chest, 'hoop', thread, 0, 0.397, -0.171, 0.054, 0.054, 0.054)
      box(chest, thread, 0, 0.324, -0.173, 0.013, 0.107, 0.01)
      box(chest, thread, 0, 0.352, -0.174, 0.071, 0.013, 0.011)
      for (const s of [-1, 1])
        oval(chest, thread, s * 0.032, 0.282, -0.173, 0.087, 0.016, 0.011, s * 0.45)
    }
    if (apron && index % 3 !== 0) {
      const cloth = index % 2 ? 0xf6dba9 : 0x234753
      shape(chest, 'blouse', cloth, 0, 0.228, 0.122, 0.294 * broad, 0.292, 0.128)
      for (const s of [-1, 1]) {
        box(chest, cloth, s * 0.097 * broad, 0.437, 0.168, 0.037, 0.175, 0.018, -s * 0.2, -0.13)
        oval(chest, gold, s * 0.083 * broad, 0.363, 0.185, 0.023, 0.023, 0.01)
      }
      box(chest, accent, 0, 0.229, 0.191, 0.142, 0.068, 0.009)
      for (let j = -1; j <= 1; j++)
        oval(chest, cream, j * 0.028, 0.231, 0.199, 0.017, 0.03, 0.008, -0.32)
    }
  }
  // Front panels close around a contrasting inset, with an open V and folded revers.
  tube(chest, worker ? iron : cream, 0, 0.557, 0, 0.241, 0.069, 0.26)
  for (const s of [-1, 1]) {
    const panel = apron ? cream : vest ? 0x272a40 : cream
    shape(
      chest,
      close ? 'lapel' : 'box',
      panel,
      s * 0.105 * broad,
      0.419,
      0.163,
      0.088,
      0.267,
      0.051,
      -s * 0.486,
      -0.209,
    )
    if (close) {
      oval(chest, accent, s * 0.087 * broad, 0.406, 0.177, 0.017, 0.274, 0.018, -s * 0.44, -0.212)

      if (worker) {
        box(chest, 0x30314a, s * 0.149 * broad, 0.266, 0.144, 0.114, 0.116, 0.034)
        box(chest, coat, s * 0.149 * broad, 0.311, 0.167, 0.114, 0.027, 0.013)
        oval(chest, gold, s * 0.149 * broad, 0.304, 0.178, 0.017, 0.017, 0.009)
      }
      if (apron || sailor)
        for (let j = 0; j < 4; j++) {
          const y = 0.145 + 0.042 * j
          oval(
            chest,
            cream,
            s * 0.127 * broad,
            y,
            0.125 + 0.006 * j,
            0.151 * broad,
            0.011,
            0.047,
            s * 0.05,
          )
        }
    }
  }
  tube(chest, accent, 0, 0.086, 0, 0.443 * broad, 0.118, 0.324)
  tube(chest, belt, 0, 0.031, 0, 0.458 * broad, 0.069, 0.344)
  box(chest, gold, 0, 0.031, 0.174, 0.093, 0.061, 0.018)
  if (close) {
    box(chest, belt, 0, 0.031, 0.187, 0.066, 0.036, 0.009)
    for (let j = 0; j < 4; j++) oval(chest, gold, 0, 0.164 + j * 0.047, 0.164, 0.018, 0.018, 0.016)
    if (!worker && index % 3 !== 2)
      for (const s of [-1, 1])
        oval(chest, accent, 0.039 * s, 0.493, 0.18, 0.088, 0.053, 0.045, s * 0.336)
    if (worker) {
      if (index % 2 === 1) {
        for (let i = -6; i <= 6; i++) {
          const a = i / 6
          shape(
            chest,
            'hoop',
            gold,
            a * 0.143,
            0.396 + 0.123 * a * a,
            0.175 - 0.043 * a * a,
            0.031,
            0.038,
            0.048,
            a * 0.967,
          )
        }
        oval(chest, gold, 0, 0.371, 0.18, 0.062, 0.069, 0.019)
        oval(chest, iron, 0, 0.371, 0.193, 0.042, 0.049, 0.013)
      } else {
        for (const s of [-1, 1])
          oval(chest, brick, s * 0.042, 0.502, 0.158, 0.123, 0.063, 0.05, s * 0.396)
        shape(chest, 'lock', brick, 0.032, 0.412, 0.185, 0.079, 0.19, 0.045, 0.198)
      }
    } else {
      if (index % 3 === 2)
        for (const s of [-1, 1])
          shape(chest, 'wave', dye, s * 0.041, 0.438, 0.195, 0.059, 0.227, 0.038, s * 0.39)
      oval(chest, gold, 0, 0.486, 0.204, 0.035, 0.037, 0.018)
      shape(chest, 'lock', accent, 0.024, 0.432, 0.189, 0.044, 0.115, 0.038, 0.405)
    }
  }
  if (apron) {
    shape(hips, close ? 'blouse' : 'tube', cream, 0, -0.083, 0.002, 0.478 * broad, 0.281, 0.368)
    box(hips, accent, 0.076, -0.077, 0.185, 0.142, 0.109, 0.018)
    for (let j = 0; j < 3; j++)
      box(
        hips,
        [gold, dye, iron][j],
        0.039 + 0.035 * j,
        -0.014,
        0.184,
        0.021,
        0.09,
        0.013,
        -0.093 * j,
      )
  } else {
    box(hips, belt, 0.211 * broad, -0.067, 0.046, 0.128, 0.177, 0.208)
    box(hips, gold, 0.211 * broad, -0.053, 0.156, 0.064, 0.044, 0.016)
    if (!worker)
      shape(
        hips,
        close ? 'lock' : 'box',
        accent,
        -0.185,
        -0.071,
        0.139,
        0.098,
        0.323,
        0.069,
        -0.371,
      )
  }
  if (close) {
    if (worker) {
      for (const s of [-1, 1]) {
        const u = s * 0.181 * broad
        shape(chest, 'wave', coat, u, 0.419, 0.111, 0.164, 0.295, 0.097, -s * 0.342)
        for (let j = 0; j < 5; j++)
          box(chest, gold, u, 0.239 + 0.013 * j, 0.165, 0.021, 0.004, 0.007)
        for (let j = 0; j < 4; j++)
          oval(
            chest,
            0x4c2a28,
            s * (0.113 + 0.013 * j),
            0.18 + j * 0.011,
            0.146,
            0.069,
            0.004,
            0.012,
            s * 0.31,
          )
        // Bolted harness, separate welts and retaining loops.
        box(hips, belt, s * 0.18 * broad, 0.041, 0.134, 0.063, 0.124, 0.067)
        box(hips, gold, s * 0.18 * broad, 0.052, 0.171, 0.053, 0.023, 0.013)
      }
      if (index % 2 === 0) {
        for (let j = -2; j <= 2; j++) {
          const x = 0.223 * broad + 0.029 * j
          tube(hips, 0xb97335, x, -0.094, 0.11, 0.025, 0.321, 0.026, -0.08 * j)
          box(hips, iron, x + 0.018 * j, 0.063, 0.11, 0.033, 0.074, 0.041)
        }
        box(hips, belt, 0.222 * broad, -0.101, 0.154, 0.19, 0.153, 0.112)
      }
    } else if (index % 3 === 1) {
      // A long side-cut overcoat with brass double rows.
      for (const s of [-1, 1]) {
        shape(hips, 'wave', coat, s * 0.185 * broad, -0.124, -0.079, 0.219, 0.537, 0.288, s * 0.14)
        for (let j = 0; j < 4; j++) {
          oval(chest, gold, s * 0.051, 0.19 + j * 0.059, 0.174, 0.017, 0.017, 0.012)
          oval(chest, cream, s * 0.047, 0.194 + j * 0.059, 0.181, 0.005, 0.005, 0.005)
        }
      }
    }
    if (apron) {
      for (let j = 0; j < 13; j++)
        box(hips, accent, -0.099 + 0.016 * j, -0.174, 0.181, 0.01, 0.004, 0.008)
      for (let j = 0; j < 5; j++)
        shape(
          chest,
          'wave',
          j % 2 ? cream : gold,
          -0.134 + 0.014 * Math.cos(j * 1.257),
          0.446 + 0.014 * Math.sin(j * 1.257),
          0.193,
          0.018,
          0.032,
          0.017,
          j * 1.257,
        )
    }
  }
  return coat
}
