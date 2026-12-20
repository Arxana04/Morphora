import { cream, gold, brick, iron } from './kit.js'

// Independent wrist pivots keep the cup level as the elbow flexes.
export function workday({ joint, tube, shape, box, oval }, limbs, role, close, cloth) {
  const props = []
  function grip(side, ...actions) {
    const limb = limbs[side]
    const hand = joint(limb.fore, 0, -0.347, 0.015)
    props.push({ hand, limb, actions })
    return hand
  }
  if (close && role !== 'porter') {
    const cup = grip(0, 'drink', 'pour')
    tube(cup, cream, 0.078, 0.044, 0, 0.118, 0.128, 0.127)
    tube(cup, cloth, 0.078, 0.058, 0, 0.122, 0.017, 0.131)
    tube(cup, 0x542413, 0.078, 0.109, 0, 0.099, 0.004, 0.108)
    shape(cup, 'hoop', gold, 0.01, 0.028, 0, 0.076, 0.081, 0.084)
    const pot = grip(1, 'pour')
    oval(pot, 0xb66227, -0.129, 0.041, 0, 0.193, 0.188, 0.193)
    tube(pot, gold, -0.129, 0.135, 0, 0.135, 0.031, 0.135)
    tube(pot, iron, -0.129, 0.167, 0, 0.047, 0.041, 0.047)
    tube(pot, gold, -0.242, 0.094, 0, 0.06, 0.178, 0.06, 0.871)
    shape(pot, 'hoop', iron, -0.014, 0.057, 0, 0.11, 0.139, 0.125)
    const light = grip(0, 'lantern')
    tube(light, 0xffcd59, 0, -0.19, 0, 0.146, 0.198, 0.151)
    for (const y of [-0.305, -0.082]) tube(light, iron, 0, y, 0, 0.178, 0.047, 0.181)
    for (const a of [-1, 1]) box(light, iron, a * 0.067, -0.169, 0, 0.013, 0.282, 0.016)
    const page = grip(0, 'read', 'write', 'stitch', 'stamp', 'wrap', 'fold', 'paint')
    box(page, cream, 0.108, 0.014, 0, 0.254, 0.024, 0.266)
    for (let j = -2; j <= 2; j++)
      box(page, iron, 0.094, 0.028, 0.035 * j, 0.131 + 0.02 * Math.sin(j), 0.003, 0.006)
    box(page, brick, 0.184, 0.016, 0.065, 0.043, 0.031, 0.089)
    const pen = grip(1, 'write', 'paint', 'stitch')
    tube(pen, 0x673841, 0.017, 0.032, 0, 0.021, 0.3, 0.021, -0.417)
    tube(pen, gold, 0.065, 0.142, 0, 0.026, 0.038, 0.026, -0.417)
    const hammer = grip(1, 'hammer')
    box(hammer, 0x864125, 0, 0, 0.068, 0.047, 0.046, 0.398)
    box(hammer, iron, 0, 0, 0.245, 0.106, 0.23, 0.109)
    box(hammer, 0x9fa9b9, 0, -0.105, 0.245, 0.118, 0.035, 0.124)
    const stamp = grip(1, 'stamp')
    tube(stamp, iron, 0, -0.081, 0.008, 0.037, 0.168, 0.039)
    tube(stamp, brick, 0, -0.161, 0.008, 0.109, 0.042, 0.113)
    const plane = grip(1, 'plane')
    box(plane, 0x784022, -0.069, -0.061, 0.035, 0.142, 0.096, 0.329)
    box(plane, iron, -0.069, -0.109, 0.035, 0.149, 0.017, 0.338)
    tube(plane, gold, -0.049, 0.019, 0.141, 0.061, 0.101, 0.049)
    const cord = grip(0, 'splice')
    for (let i = 0; i < 4; i++)
      shape(cord, 'hoop', 0xca935b, 0.114, -0.045, 0.026 * i, 0.218, 0.287, 0.235)
    const rag = grip(1, 'polish')
    box(rag, cream, -0.028, -0.074, 0.016, 0.196, 0.046, 0.219)
    const parcel = grip(1, 'serve', 'weigh', 'inspect', 'knead')
    oval(parcel, cream, -0.068, 0.006, 0, 0.219, 0.032, 0.205)
    oval(parcel, role === 'merchant' ? 0xc87b3e : cloth, -0.068, 0.048, 0, 0.177, 0.091, 0.127)
    if (role === 'sailor' || role === 'passenger') {
      const mail = grip(1, 'walk')
      box(mail, cream, -0.077, 0.044, 0, 0.192, 0.147, 0.022)
      box(mail, brick, -0.067, 0.044, 0, 0.019, 0.147, 0.031)
    }
  }
  return (task, t, lean, step, sip) => {
    const slow = Math.sin(t * 1.97)
    const beat = Math.sin(t * 4.33)
    const lift = 0.5 - 0.5 * Math.cos(t * 5.31)
    const tap = 1 - (1 - lift) ** 3
    // Angles in radians. The second pitch is measured from the elbow.
    function reach(i, upper, elbow, yaw = 0, roll = 0) {
      const { arm, fore } = limbs[i]
      arm.rotation.set(-upper, yaw, roll)
      fore.rotation.x = -elbow
    }
    switch (task) {
      case 'drink':
        reach(0, 0.25 + 0.76 * sip, 1.27 + 0.824 * sip, 0.1 + 0.34 * sip, 0.074)
        break
      case 'lantern':
        reach(0, 0.43, 1.08 + 0.106 * slow, 0.01, -0.21)
        break
      case 'pour':
        reach(0, 0.27, 1.25, 0.19)
        reach(1, 0.741 + 0.142 * slow, 1.241, -0.097)
        break
      case 'hammer':
      case 'stamp':
        reach(0, 0.633, 0.986, 0.237)
        reach(1, 0.421 + 0.151 * tap, 0.981 + tap * 0.657, -0.1)
        break
      case 'read':
        reach(0, 0.42, 1.528, 0.217)
        reach(1, 0.54, 1.4, -0.422 + 0.054 * beat)
        break
      case 'write':
      case 'stitch':
      case 'paint':
        reach(0, 0.252, 1.171, 0.215)
        reach(1, 0.358 + 0.037 * beat, 1.28 + 0.051 * beat, -0.424 + 0.092 * slow)
        break
      case 'inspect':
      case 'weigh':
        reach(1, 0.73 + 0.135 * slow, 1.46, -0.292)
        reach(0, 0.322, 1.162, 0.21)
        break
      case 'lookout':
        reach(1, 1.225, 1.548, -0.31, 0.078)
        break
      case 'serve':
        reach(1, 0.874 + 0.269 * slow, 0.782 - 0.261 * slow, -0.166)
        break
      case 'fold':
      case 'wrap':
      case 'splice':
        reach(0, 0.461 + 0.13 * slow, 0.982, 0.382 + 0.156 * beat)
        reach(1, 0.538 - 0.13 * slow, 0.976, -0.435 - 0.143 * beat)
        break
      case 'plane':
      case 'knead':
      case 'polish':
        reach(0, 0.489 + 0.19 * beat, 0.845 - 0.216 * beat, 0.328)
        reach(1, 0.516 + 0.216 * beat, 0.862 - 0.231 * beat, -0.298)
        break
      case 'talk':
        if (role !== 'porter')
          reach(0, 0.102 + 0.108 * slow, 1.021 + 0.298 * slow, 0.146, -0.21 - 0.152 * slow)
        break
    }
    for (const { hand, limb, actions } of props) {
      hand.visible = actions.includes(task)
      if (!hand.visible) continue
      const angle =
        task === 'drink'
          ? -0.52 * sip
          : task === 'hammer'
            ? -0.913 * tap
            : task === 'read'
              ? -0.747
              : task === 'lantern'
                ? 0.093 * Math.sin(step)
                : 0
      hand.rotation.x = angle - limb.arm.rotation.x - limb.fore.rotation.x - lean
      hand.rotation.z = task === 'pour' && limb.s > 0 ? 0.59 + 0.459 * slow : 0
    }
  }
}
