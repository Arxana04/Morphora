// Water Seven and Enies Lobby residents from Anime World 697e766, src/sea/people.js.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { cuts, portrait, wardrobe } from './tailor.js'
import { gold, cream, iron, pi } from './kit.js'
import { workday } from './workday.js'
function rig(index, role, close = false, civic = false) {
  let seed = index * 797 + 234
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const choose = (xs) => xs[Math.floor(random() * xs.length)]
  const hair = choose([0x2f2331, 0x6a3925, 0xc18037, 0x462d23, 0x293550, 0x90372e])
  const skin = choose([0xf6bb89, 0xc17751, 0xe29865, 0x93523a, 0xffc796])
  const uniform = role === 'watch'
  const dye = uniform
    ? 0x17437d
    : choose([0x137d77, 0x3876a6, 0xbb4a3c, 0xa44b6d, 0x7e74a7, 0xd98b32, 0x417060])
  const worker = role === 'carpenter' || role === 'porter'
  const sailor = role === 'sailor' || uniform
  const apron = role === 'merchant'
  const shirt = sailor ? cream : worker ? choose([cream, dye, iron]) : dye
  const belt = 0x542c27
  const trousers = choose([0x25354b, 0x574437, 0x334955, 0x372942])
  const broad = worker
    ? 1.04 + random() * 0.387 + (index % 3 === 2 ? 0.21 : 0)
    : 0.79 + random() * 0.23 + (index % 7 === 0 ? 0.145 : 0)
  const pieces = []
  const root = new T.Object3D()
  root.scale.setScalar((worker ? 0.963 : 0.906) + random() * 0.143)
  function joint(parent, x, y, z) {
    const bone = new T.Object3D()
    bone.position.set(x, y, z)
    parent.add(bone)
    return bone
  }
  function shape(parent, geometry, color, x, y, z, w, h, d, rz = 0, rx = 0) {
    const m = new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, 0, rz))
    m.scale(new T.Vector3(w, h, d)).setPosition(x, y, z)
    pieces.push({ parent, geometry, color: new T.Color(color), m })
  }
  const oval = (p, c, ...v) => shape(p, 'oval', c, ...v)
  const tube = (p, c, ...v) => shape(p, 'tube', c, ...v)
  const box = (p, c, ...v) => shape(p, 'box', c, ...v)
  const hips = joint(root, 0, 0.89, 0),
    chest = joint(hips, 0, 0.04, 0)
  const head = joint(chest, 0, 0.67, 0.008)
  const limbs = []
  const tools = { joint, shape, oval, tube, box }
  const look = {
    index,
    profile: index % 6,
    uniform,
    worker,
    apron,
    sailor,
    dye,
    skin,
    hair,
    shirt,
    belt,
    trousers,
    close,
    broad,
  }
  const coat = wardrobe(tools, { ...look, chest, hips })
  if (uniform) {
    for (const side of [-1, 1]) {
      box(chest, dye, side * 0.172, 0.49, 0.031, 0.136, 0.041, 0.223)
      for (let i = -1; i <= 1; i++)
        box(chest, gold, side * 0.164, 0.515, 0.04 + i * 0.044, 0.118, 0.014, 0.013)
    }
    shape(chest, close ? 'wave' : 'oval', dye, 0, 0.401, 0.189, 0.065, 0.237, 0.026, 0.13)
    box(chest, dye, 0.137, 0.356, 0.154, 0.074, 0.039, 0.018)
    for (let i = -1; i <= 1; i++) box(chest, gold, 0.137 + i * 0.017, 0.357, 0.17, 0.009, 0.028, 0.008)
  }
  if (civic && close) {
    // Individually fastened shoulder cords, chain and lapel insignia.
    const accent = [0xefbc43, 0xeb6452, 0x6bd2d4][index % 3]
    if (sailor) {
      for (let j = 0; j < 9; j++) {
        const t = j / 8
        oval(
          chest,
          j % 2 ? gold : cream,
          -0.193 + 0.125 * t,
          0.455 - 0.128 * Math.sin(t * Math.PI * 0.85),
          0.119 + 0.058 * t,
          0.023,
          0.026,
          0.022,
        )
      }
      oval(chest, iron, -0.077, 0.393, 0.183, 0.054, 0.055, 0.017)
      oval(chest, accent, -0.077, 0.394, 0.194, 0.037, 0.039, 0.012)
      for (const s of [-1, 1]) {
        box(chest, dye, s * 0.084, 0.406, -0.119, 0.17, 0.18, 0.037)
        box(chest, cream, s * 0.084, 0.332, -0.143, 0.151, 0.009, 0.009)
      }
    }
    if (worker) {
      // Set of brass gauges and a dark leather keeper on the tool belt.
      for (const s of [-1, 1]) {
        box(hips, belt, s * 0.164, 0.054, 0.105, 0.069, 0.129, 0.064)
        oval(hips, gold, s * 0.164, 0.087, 0.141, 0.024, 0.024, 0.013)
      }
      if (role === 'carpenter') {
        for (const s of [-1, 1]) {
          shape(head, 'hoop', belt, s * 0.077, 0.222, 0.139, 0.137, 0.132, 0.038)
          oval(head, 0x29586a, s * 0.077, 0.222, 0.146, 0.116, 0.11, 0.033)
          oval(head, 0xabe1ee, s * 0.077 - 0.021, 0.242, 0.164, 0.045, 0.018, 0.003)
        }
        box(head, gold, 0, 0.222, 0.153, 0.056, 0.019, 0.02)
      }
    }

    if (uniform) {
      // Rank bars on a folded lapel, brass buttons and a belt pouch.
      for (const s of [-1, 1]) {
        box(chest, dye, s * 0.086, 0.439, 0.158, 0.054, 0.203, 0.031, -s * 0.49)
        for (let j = 0; j < 3; j++)
          oval(chest, gold, s * 0.079, 0.116 + j * 0.071, 0.167, 0.028, 0.029, 0.017)
      }
      box(hips, belt, 0.16, 0.038, 0.128, 0.114, 0.137, 0.086)
      box(hips, 0x96552f, 0.16, 0.079, 0.17, 0.118, 0.061, 0.022)
      oval(hips, gold, 0.16, 0.064, 0.185, 0.024, 0.024, 0.014)
    } else if (role === 'passenger') {
      // Leather mailbag with a folded flap and a wax seal.
      box(chest, belt, 0.013, 0.273, 0.185, 0.051, 0.61, 0.026, -0.61)
      box(hips, belt, -0.15, 0.021, 0.144, 0.236, 0.198, 0.092)
      box(hips, 0xa55b35, -0.15, 0.062, 0.194, 0.242, 0.102, 0.023)
      oval(hips, gold, -0.15, 0.039, 0.218, 0.052, 0.051, 0.023)
      if (index % 2 === 0) {
        for (const s of [-1, 1]) shape(head, 'hoop', iron, 0.084 * s, 0.114, 0.174, 0.137, 0.123, 0.021)
        box(head, iron, 0, 0.122, 0.177, 0.053, 0.011, 0.012)
      }
    } else if (worker) {
      for (const s of [-1, 1])
        box(chest, 0xa56739, s * 0.138, 0.286, 0.16, 0.044, 0.423, 0.036, -s * 0.127)
      if (role === 'porter') {
        for (const s of [-1, 1]) box(chest, iron, s * 0.221, 0.042, 0.37, 0.032, 0.419, 0.497)
        box(chest, cream, 0, 0.068, 0.617, 0.165, 0.112, 0.016)
        oval(chest, 0xba3532, 0.046, 0.061, 0.631, 0.061, 0.061, 0.013)
      }
    }
  }
  const { eyes, mouth, brows, hairTie, pupils } = portrait(tools, { ...look, head })
  for (const s of [-1, 1]) {
    const arm = joint(chest, s * 0.239 * broad, 0.437, 0)
    arm.rotation.z = s * 0.124
    const fore = joint(arm, 0, -0.315, 0)
    const muscle = worker ? 0.162 : 0.113
    shape(arm, close ? 'limb' : 'oval', skin, 0, -0.157, 0, muscle, 0.39, muscle)
    const wide = worker ? 0.19 : 0.137
    shape(
      arm,
      close ? 'sleeve' : 'tube',
      coat,
      0,
      worker ? -0.047 : -0.097,
      0,
      wide,
      worker ? 0.258 : 0.369,
      wide,
    )
    tube(arm, worker ? iron : cream, 0, worker ? -0.144 : -0.252, 0, wide * 0.946, 0.042, wide * 0.971)
    shape(fore, close ? 'limb' : 'oval', skin, 0, -0.144, 0, muscle * 0.943, 0.381, muscle * 0.94)
    tube(fore, worker ? belt : cream, 0, -0.243, 0, 0.119, 0.068, 0.127)
    oval(fore, skin, 0, -0.336, 0.018, 0.115, 0.161, 0.13)
    if (close) {
      if (!worker && index % 2) {
        for (let i = 0; i < 3; i++)
          tube(arm, i === 1 ? dye : cream, 0, -0.105 + i * 0.033, 0, wide * 1.038, 0.017, wide * 1.034)
      } else {
        oval(arm, iron, s * wide * 0.481, -0.06, 0.012, 0.027, 0.093, 0.089)
        oval(arm, gold, s * wide * 0.516, -0.06, 0.012, 0.026, 0.066, 0.061)
        oval(arm, dye, s * wide * 0.57, -0.06, 0.012, 0.023, 0.045, 0.04)
      }
      for (let j = -1; j <= 2; j++)
        oval(fore, skin, 0, -0.389 - 0.011 * Math.cos(j), j * 0.026, 0.071, 0.095, 0.027)
      oval(fore, skin, -s * 0.046, -0.337, 0.063, 0.045, 0.086, 0.048, -s * 0.31)
      tube(fore, gold, 0, -0.227, 0, 0.124, 0.018, 0.128)
      tube(arm, gold, 0, worker ? -0.116 : -0.22, 0, wide, 0.009, wide)
    }
    if (close && worker) {
      for (let j = 0; j < 5; j++) {
        tube(
          fore,
          j % 2 ? 0xb39076 : cream,
          0,
          -0.132 - j * 0.021,
          0,
          0.147 - j * 0.004,
          0.023,
          0.149 - j * 0.004,
          0.076 * Math.sin(j + index),
        )
      }
      for (let j = 0; j < 4; j++)
        oval(arm, 0x944934, s * 0.071, -0.208 - 0.012 * j, 0.03, 0.018, 0.006, 0.042, 0, -0.466)
    }
    const thigh = joint(hips, 0.113 * s * broad, -0.018, 0)
    const knee = joint(thigh, 0, -0.394, 0)
    shape(thigh, close ? 'leg' : 'tube', trousers, 0, -0.181, 0, worker ? 0.238 : 0.192, 0.476, 0.222)
    oval(thigh, trousers, 0, -0.378, 0, 0.174, 0.18, 0.179)
    shape(knee, close ? 'leg' : 'tube', trousers, 0, -0.131, 0, 0.177, 0.36, 0.185)
    tube(knee, belt, 0, -0.318, 0, 0.161, 0.21, 0.178)
    tube(knee, worker ? 0x9f653c : trousers, 0, -0.231, 0, 0.185, 0.069, 0.201)
    const foot = joint(knee, 0, -0.404, 0)
    oval(foot, belt, 0, 0, 0.054, 0.184, 0.137, 0.318)
    box(foot, 0x251a21, 0, -0.047, 0.056, 0.176, 0.038, 0.283)
    if (close)
      for (let j = 0; j < 3; j++)
        box(foot, 0xcaa577, 0, 0.061 - j * 0.008, 0.066 + j * 0.033, 0.148, 0.012, 0.016)
    limbs.push({ s, thigh, knee, arm, fore, foot })
  }
  const hands = workday(tools, limbs, role, close, dye)
  if (role === 'porter') {
    box(chest, 0x975d31, 0, 0.043, 0.373, 0.67, 0.4, 0.416)
    for (let j = 0; j < 3; j++) box(chest, 0xe5aa6e, 0, -0.08 + j * 0.132, 0.59, 0.66, 0.105, 0.033)
  }
  const moving = [head, chest, ...limbs.flatMap(({ arm, fore }) => [arm, fore])]
  const previous = moving.map(() => new T.Quaternion())
  let posed
  function pose(t, p, seated = false) {
    const task = p.task ?? 'walk'
    const localTime = t + index * 1.31
    const wave = (p.stride ?? t * 6.2) / root.scale.x + index * 43
    root.position.set(p.x, p.y, p.z)
    // Take the short way around when facing a speaker or returning to the route.
    if (p.lastPose === undefined || t - p.lastPose > 0.38) p.heading = p.yaw
    const delta = p.yaw - p.heading
    const lag = Math.exp(-Math.max(0, t - (p.lastPose ?? t)) * (p.talking ? 14 : 9))
    p.heading += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - lag)
    p.lastPose = t
    root.rotation.y = p.heading
    const speaking = p.talking || p.speech ? 1 : 0
    const work = 1 - p.gait
    const beat = Math.sin(t * 3.4 + index)
    const rest = task === 'drink' ? 1 : 0
    const sip = rest * (0.5 + 0.5 * Math.sin(t * 1.68 + index)) ** 3
    const watch = p.shift === 3 && !speaking && !rest
    brows.position.y = 0.171 + speaking * (0.006 + 0.009 * Math.sin(t * 4.16 + index))
    brows.rotation.z = speaking * 0.069 * Math.sin(t * 1.73)
    mouth.scale.x = 1 + (p.speech ? 0.27 * Math.sin(t * 9.6) : 0)
    const working = work * (1 - speaking) * (1 - rest) * (watch ? 0.25 : 1)
    const attending = [
      'write',
      'stamp',
      'read',
      'paint',
      'knead',
      'plane',
      'splice',
      'hammer',
      'stitch',
      'pour',
    ].includes(task)
    const lean =
      working * (attending ? 0.153 + 0.043 * beat : task === 'brace' ? 0.176 : 0.044 + 0.027 * beat)
    const surprise = p.mood === 'news' ? 1 : 0
    const smile = p.mood === 'welcome' || p.mood === 'the mandolin'
    brows.position.y += 0.021 * surprise + 0.005 * Number(smile)
    mouth.position.y = 0.013 - (p.speech ? 0.004 * (1 + Math.sin(t * 13.8)) : 0.0)
    mouth.rotation.z = 0.038 * Math.sin(index) + 0.065 * Number(smile) * Math.sin(t * 2.13)
    mouth.scale.x *= smile ? 1.23 : surprise ? 0.83 : 1
    head.rotation.z = speaking * (0.06 * Math.sin(localTime * 1.23) + 0.063 * surprise)
    // Swimming pitches the pelvis and splays the thighs. Restore the
    // land pose before applying any motion on this frame.
    hips.rotation.x = 0
    hips.rotation.y = -Math.cos(wave) * 0.057 * p.gait
    chest.rotation.z = -0.042 * Math.cos(wave) * p.gait + 0.033 * Math.sin(localTime) * work
    hips.position.y = 0.886 - 0.027 * Math.cos(wave) ** 2 * p.gait - 0.046 * lean
    hips.position.x = 0.025 * Math.cos(wave) * p.gait
    chest.rotation.y = Math.cos(wave) * 0.117 * p.gait + working * 0.074 * beat - hips.rotation.y
    chest.rotation.x = lean + 0.014 * Math.sin(t * 2) + p.gait * 0.031
    chest.position.y = 0.04 + 0.005 * Math.sin(t * 2.2 + index)
    hips.rotation.z = 0.025 * Math.sin(wave) * p.gait + 0.016 * work * Math.sin(localTime * 1.67)
    hips.position.x += 0.024 * work * Math.sin(localTime * 1.67)
    const glance = Math.sin(Math.floor(localTime * 1.23) * 2.31)
    pupils.position.x = 0.0043 * glance + 0.007 * (p.look ?? 0)
    pupils.position.y = attending ? -0.0034 : 0.0017 * Math.sin(localTime)
    brows.scale.x = 1 - 0.05 * surprise + 0.018 * beat
    head.rotation.y = speaking ? 0.035 * beat : Math.sin(t * 1.1 + index) * 0.214 + (p.look ?? 0)
    head.rotation.x =
      (attending ? 0.216 : task === 'lookout' ? -0.17 : lean * 0.57) -
      sip * 0.174 +
      speaking * 0.058 * Math.sin(t * 5.1)
    hairTie.rotation.x = 0.08 * beat + 0.1 * p.gait * Math.sin(wave - 0.53)
    hairTie.rotation.z = 0.122 * Math.sin(0.98 * t + index) + 0.043 * Math.sin(wave)
    eyes.scale.y =
      (1 + surprise * 0.17) *
      Math.max(0.055, Math.min(1, Math.abs(((t + index * 0.67) % 4.18) - 0.12) * 12))
    const phrase = 0.5 + 0.5 * Math.sin(localTime * 3.41 + 0.63 * Math.cos(t * 6.7))
    const syllable =
      Math.max(0, Math.sin(t * 18.1 + 1.27 * Math.sin(t * 5.1)) * 0.48 + 0.44) * (0.51 + 0.49 * phrase)
    mouth.scale.y = 1 + (p.speech ? syllable * 5.92 : surprise * 0.43)
    if (p.speech) {
      mouth.scale.x *= 1 - 0.21 * syllable
      head.rotation.x += 0.042 * phrase
      brows.position.y += 0.007 * syllable
    }
    for (const { s, arm, fore, thigh, knee, foot } of limbs) {
      // Solve the two leg lengths against a moving contact and a lifted return.
      const phase = (((wave + (s < 0 ? Math.PI : 0)) % (Math.PI * 2)) + 2 * pi) % (2 * pi)
      const step = phase / Math.PI
      const travel = step < 1 ? 1 - 2 * step : -Math.cos((step - 1) * Math.PI)
      const height = step < 1 ? 0 : 0.113 * Math.sin((step - 1) * Math.PI)
      const dz = 0.285 * travel * p.gait
      const dy = hips.position.y - 0.089 - height * p.gait
      const bend = Math.acos(
        T.MathUtils.clamp((dy * dy + dz * dz - 0.394 ** 2 - 0.404 ** 2) / (2 * 0.394 * 0.404), -1, 1),
      )
      thigh.rotation.z = 0
      thigh.rotation.x = -Math.atan2(dz, dy) - bend * 0.502
      knee.rotation.x = bend
      foot.rotation.x = -knee.rotation.x - thigh.rotation.x + 0.36 * height * p.gait * Math.sin(wave * 2)
      arm.rotation.x = role === 'porter' ? -0.19 : 0.379 * travel * p.gait
      fore.rotation.x = role === 'porter' ? -1.23 : -0.247 + 0.11 * travel * p.gait
      arm.rotation.z = s * 0.124
      arm.rotation.y = 0
    }
    hands(task, localTime, lean, wave, sip)
    if (p.sitting) {
      const bend = p.sitting
      hips.position.y = T.MathUtils.lerp(hips.position.y, 0.599, bend)
      chest.rotation.x += 0.19 * Math.sin(Math.PI * bend)
      for (const { thigh, knee, foot, arm, fore } of limbs) {
        thigh.rotation.x = T.MathUtils.lerp(thigh.rotation.x, -1.46, bend)
        knee.rotation.x = T.MathUtils.lerp(knee.rotation.x, 1.51, bend)
        foot.rotation.x = T.MathUtils.lerp(foot.rotation.x, -0.05, bend)
        arm.rotation.x = T.MathUtils.lerp(arm.rotation.x, -0.37, bend)
        fore.rotation.x = T.MathUtils.lerp(fore.rotation.x, -0.89, bend)
      }
    }
    if (p.chair) {
      hips.position.y = 0.589
      for (const { thigh, knee, foot } of limbs) {
        thigh.rotation.x = -1.47
        knee.rotation.x = 1.514
        foot.rotation.x = -0.044
      }
      head.rotation.y += p.glance
    }
    if (seated) {
      hips.position.y = 0.19
      for (const { thigh, knee, arm, fore } of limbs) {
        thigh.rotation.x = -1.43
        knee.rotation.x = 1.44
        arm.rotation.x = -0.41
        fore.rotation.x = -0.72
      }
    }
    if (p.run || p.air) {
      const run = p.run || 0,
        air = p.air || 0
      chest.rotation.x += run * 0.18 + air * 0.14
      hips.position.y += 0.054 * run * Math.abs(Math.sin(wave))
      for (const { s, thigh, knee, arm, fore, foot } of limbs) {
        const cycle = s * Math.cos(wave)
        const blend = (v, goal) => v * (1 - air) + goal * air
        thigh.rotation.x = blend(thigh.rotation.x - 0.27 * run * cycle, s > 0 ? -1.14 : 0.13)
        knee.rotation.x = blend(knee.rotation.x + 0.38 * run * Math.max(0, cycle), s > 0 ? 1.32 : 0.88)
        foot.rotation.x = blend(foot.rotation.x, 0.41)
        arm.rotation.x = blend(arm.rotation.x + 0.5 * run * cycle, s > 0 ? 0.88 : -0.93)
        arm.rotation.z += s * 0.52 * air
        fore.rotation.x = blend(fore.rotation.x - 0.84 * run, -0.51)
      }
    }
    if (p.swimmer) {
      const { cycle, motion, entry } = p.swimmer
      const roll = Math.sin(cycle) * motion
      const tilt = 0.12 + 1.22 * motion
      hips.position.set(0, -0.567 + 0.486 * motion + 0.038 * Math.sin(cycle * 2) + entry * 0.7, 0)
      hips.rotation.set(tilt + 0.22 * entry, 0, 0.14 * roll)
      chest.rotation.set(-0.058, 0.056 * roll, 0.32 * roll)
      head.rotation.set(-tilt * 0.74, -0.56 * Math.max(0, roll), -0.24 * roll)
      hairTie.rotation.x = motion * 1.21
      for (const { s, arm, fore, thigh, knee, foot } of limbs) {
        // A half turn separates the arms. Recover with a high elbow, then
        // extend past the head and pull down underneath the chest.
        const a = cycle + (s < 0 ? Math.PI : 0)
        const reach = Math.cos(a),
          recovery = Math.max(0, Math.sin(a))
        const paddle = 0.32 * Math.sin(a + 1.2)
        arm.rotation.set(-0.52 + paddle, 0, s * (1.13 + 0.23 * Math.cos(a)))
        const stroke = new T.Quaternion().setFromEuler(
          new T.Euler(-Math.PI - a, 0, s * (0.18 + 0.59 * recovery)),
        )
        arm.quaternion.slerp(stroke, motion)
        fore.rotation.x =
          -(0.67 + Math.sin(a) * 0.22) * (1 - motion) +
          motion * (-1.17 * recovery + 0.61 * Math.max(0, -Math.sin(a)))
        thigh.rotation.x = -0.36 * (1 - motion) + 0.245 * Math.sin(3 * a)
        thigh.rotation.z = s * (0.17 - 0.1 * motion)
        knee.rotation.x = 0.18 + 0.38 * Math.max(0, Math.sin(3 * a - 0.81)) + 0.26 * (1 - motion)
        foot.rotation.x = 0.38 + 0.12 * reach
      }
    }
    if (close) {
      head.rotation.y += Math.sin(delta) * 0.197
      head.rotation.z += 0.036 * Math.sin(localTime * 1.19)
      eyes.scale.y *= smile ? 0.84 : attending ? 0.88 : 1
      brows.rotation.z += 0.037 * Math.sin(localTime * 2.49)
      const blend =
        posed === undefined || t - posed > 0.32 ? 1 : 1 - Math.exp(-Math.max(0, t - posed) * 16)
      for (let i = 0; i < moving.length; i++) {
        const q = moving[i].quaternion
        q.copy(previous[i].slerp(q, blend))
      }
      posed = t
    }
    root.updateMatrixWorld()
  }
  root.name = 'Body'
  hips.name = 'Hips'
  chest.name = 'Chest'
  head.name = 'Head'
  for (const { s, arm, fore, thigh, knee, foot } of limbs) {
    const side = s > 0 ? 'Left' : 'Right'
    for (const [part, node] of Object.entries({
      Arm: arm,
      Forearm: fore,
      Thigh: thigh,
      Knee: knee,
      Foot: foot,
    }))
      node.name = side + part
  }
  return { pieces, pose, root }
}

// Convert the game’s instanced parts to one editable batch per moving joint.
export function resident(role, index, civic, task) {
  const { pieces, pose, root } = rig(index, role, true, civic)
  const shapes = {
    ...cuts(),
    oval: new T.SphereGeometry(0.5, 19, 13),
    tube: new T.CylinderGeometry(0.5, 0.434, 1, 22),
    box: new T.BoxGeometry(),
    hoop: new T.TorusGeometry(0.5, 0.039, 6, 22),
  }
  const actor = new T.Group()
  actor.add(root)
  const joints = []
  root.traverse((node) => {
    node.name ||= 'Joint_' + joints.length
    joints.push(node)
  })
  const tracks = ['Idle', 'Walk_Forward', 'Run_Forward', 'Sprint_Forward', 'Jump', 'Talk', 'Work']
  actor.animations = tracks.map((name, i) => {
    const duration = [3, 1, 0.76, 0.57, 1.25, 3, 3][i]
    const frames = Math.ceil(duration * 30)
    const times = Array.from({ length: frames + 1 }, (_, k) => (duration * k) / frames)
    const values = joints.map(() => ({ position: [], quaternion: [], scale: [] }))
    const state = {
      x: 0,
      z: 0,
      yaw: 0,
      gait: Number(i >= 1 && i <= 3),
      run: i === 3 ? 1 : i === 2 ? 0.64 : 0,
      speech: i === 5,
      talking: i === 5,
      task: i === 6 ? task : i === 5 ? 'talk' : 'walk',
    }
    times.forEach((t) => {
      const phase = t / duration
      state.stride = phase * 2 * pi * root.scale.x
      state.air = i === 4 ? Math.sin(phase * pi) ** 2 : 0
      state.y = state.air * 0.45
      pose(t, state)
      joints.forEach((node, j) => {
        const v = values[j]
        v.position.push(...node.position.toArray())
        v.quaternion.push(...node.quaternion.toArray())
        v.scale.push(...(node.visible ? node.scale.toArray() : [0, 0, 0]))
      })
    })
    const channels = []
    joints.forEach((node, j) => {
      for (const [key, data] of Object.entries(values[j])) {
        const size = key === 'quaternion' ? 4 : 3
        // Close the loop with a short blend back into the first pose.
        const end = frames * size
        const fade = i === 0 || i >= 5 ? 7 : 1
        for (let k = 1; k <= fade; k++) {
          const at = end - (fade - k) * size
          if (size === 4)
            new T.Quaternion()
              .fromArray(data, at)
              .slerp(new T.Quaternion().fromArray(data), k / fade)
              .toArray(data, at)
          else
            for (let a = 0; a < size; a++)
              data[at + a] = T.MathUtils.lerp(data[at + a], data[a], k / fade)
        }
        if (data.every((value, k) => value === data[k % size]) && key !== 'scale') continue
        const Track = size === 4 ? T.QuaternionKeyframeTrack : T.VectorKeyframeTrack
        channels.push(new Track(node.name + '.' + key, times, data))
      }
    })
    return new T.AnimationClip(name, duration, channels)
  })
  pose(0, { x: 0, y: 0, z: 0, yaw: 0, gait: 0 })
  for (const joint of joints) {
    if (!joint.visible) joint.scale.setScalar(0)
    joint.visible = true
    const group = []
    for (const piece of pieces.filter((p) => p.parent === joint)) {
      const g = shapes[piece.geometry].clone().applyMatrix4(piece.m)
      g.deleteAttribute('uv')
      const colors = new Float32Array(g.attributes.position.count * 3)
      for (let k = 0; k < colors.length; k += 3) piece.color.toArray(colors, k)
      g.setAttribute('color', new T.BufferAttribute(colors, 3))
      group.push(g)
    }
    if (group.length) {
      const mesh = new T.Mesh(
        mergeGeometries(group),
        new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }),
      )
      joint.add(mesh)
      group.forEach((g) => g.dispose())
    }
  }
  Object.values(shapes).forEach((g) => g.dispose())
  return actor
}
