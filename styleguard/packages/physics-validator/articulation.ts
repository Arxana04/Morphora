import { MathUtils, Vector3, type SkinnedMesh } from 'three'

// Independent CPU evaluation of the optional humanoid lateral pose samples.
// Never execute a candidate's scripts or trust its reported morph weights.
export function correctiveSampler(mesh: SkinnedMesh) {
  const keys = mesh.morphTargetDictionary,
    values = mesh.morphTargetInfluences
  if (!keys || !values) return
  const jobs: (() => void)[] = []
  for (const side of ['Left', 'Right']) {
    const joint = (suffix: string) => mesh.skeleton.bones.find((b) => b.name === side + suffix)
    const arm = joint('UpperArm'),
      elbow = joint('LowerArm'),
      hip = joint('UpperLeg')
    const samples = ['abduct', 'reach', 'raise', 'high', 'overhead'].map((k) => keys[k + side])
    const shoulder = joint('Shoulder'),
      hand = joint('Hand')
    const coordinated = ['Abduct', 'Reach', 'Raise', 'High', 'Overhead', 'Peak'].map(
      (k) => keys['girdle' + k + side],
    )
    const adaptive = samples.every((i) => i !== undefined)
    const socket = keys['armhole' + side],
      fold = keys['sleeveFold' + side],
      trouser = keys['hipBreak' + side]
    if (!adaptive && socket === undefined && fold === undefined && trouser === undefined) continue
    const axis = new Vector3()
    const points = [0, 1.125, 1.6875, 2.25, 2.53, 2.78, Math.PI]
    jobs.push(() => {
      if (arm) {
        axis.set(0, -1, 0).applyQuaternion(arm.quaternion)
        const angle = Math.acos(MathUtils.clamp(-axis.y, -1, 1))
        const support=keys['swingSupport'+side]
        if(support!==undefined) values[support]=MathUtils.smoothstep(Math.hypot(arm.quaternion.x,arm.quaternion.y),.12,.46)
        if (adaptive) {
          const gain =
            Math.max(
              0,
              (side === 'Left' ? axis.x : -axis.x) / Math.max(0.001, Math.hypot(axis.x, axis.z)),
            ) ** 2
          const paired = coordinated.every((i) => i !== undefined)
          const shrug =
            shoulder && paired ? Math.max(0, (side === 'Left' ? 1 : -1) * shoulder.rotation.z) : 0
          const total = Math.min(3, angle + shrug)
          const share = Math.min(
            1,
            shrug / Math.max(0.015, 0.53 * MathUtils.smoothstep(total, 0.45, 2.9)),
          )
          function sample(bank: number[], knots: number[], value: number, strength: number) {
            bank.forEach((index, k) => {
              const a = knots[k],
                b = knots[k + 1],
                c = knots[k + 2]
              values![index] =
                strength * Math.max(0, Math.min((value - a) / (b - a), (c - value) / (c - b)))
            })
          }
          sample(samples, points, angle, gain * (1 - share))
          if (paired) sample(coordinated, [...points.slice(0, -1), 3, Math.PI], total, gain * share)
        }
        if (socket !== undefined)
          values[socket] = MathUtils.smoothstep(
            adaptive ? angle : Math.abs(arm.rotation.z),
            0.65,
            2.1,
          )
      }
      for (const [key, bone, peak, sign] of [
        ['forward', arm, 1.57, 1],
        ['elbow', elbow, 2.25, 1],
        ['wrist', hand, 1.05, 1],
        ['extend', hand, 1.05, -1],
      ] as const) {
        const index = keys[key + side]
        if (index === undefined || !bone) continue
        axis.set(0, -1, 0).applyQuaternion(bone.quaternion)
        const strength =
          Math.max(0, (sign * axis.z) / Math.max(0.001, Math.hypot(axis.x, axis.z))) ** 2
        values[index] =
          strength * MathUtils.smoothstep(Math.acos(MathUtils.clamp(-axis.y, -1, 1)), 0.05, peak)
      }
      if (elbow && fold !== undefined) {
        axis.set(0, -1, 0).applyQuaternion(elbow.quaternion)
        values[fold] = MathUtils.smoothstep(Math.acos(MathUtils.clamp(-axis.y, -1, 1)), 0.4, 1.85)
      }
      if (hip && trouser !== undefined) {
        axis.set(0, -1, 0).applyQuaternion(hip.quaternion)
        values[trouser] = MathUtils.smoothstep(Math.atan2(axis.z, -axis.y), 0.25, 1.14)
      }
    })
  }
  if (jobs.length)
    return () => {
      for (const job of jobs) job()
    }
}
