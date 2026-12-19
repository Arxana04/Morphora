import { MathUtils, SkinnedMesh, type Group } from 'three'

// Neji v2 has two split coat panels over continuous trousers. The source
// transfer picked different knee and hip transitions on the two layers.
// Use the same bind-space falloff and anchor both waistlines under the sash.
export function fitNejiLayers(root: Group) {
  const shirt = root.getObjectByName('Neji_shirt')
  if (shirt instanceof SkinnedMesh) {
    // Add ease over the shoulder caps, fading out before the collar and elbows.
    const {position} = shirt.geometry.attributes
    if (position) {
      for (let i=0; i<position.count; i++) {
        const x = position.getX(i), y = position.getY(i)
        const ease = MathUtils.smoothstep(Math.abs(x), .07, .15) *
          MathUtils.smoothstep(y, 1.08, 1.23)
        position.setXYZ(i, x * (1 + .045 * ease), y + .012 * ease,
          position.getZ(i) * (1 + .12 * ease))
      }
      position.needsUpdate = true
    }
  }
  for (const name of ['Neji_trousers', 'Neji_outerwear']) {
    const part = root.getObjectByName(name)
    if (!(part instanceof SkinnedMesh)) continue
    const {position, skinIndex, skinWeight} = part.geometry.attributes
    if (!position || !skinIndex || !skinWeight) continue
    const joint = (name: string) => part.skeleton.bones.findIndex(b => b.name === name)
    const hips = joint('Hips')
    const legs = ['Left','Right'].map(side => ({
      thigh: joint(side+'UpperLeg'), shin: joint(side+'LowerLeg')
    }))
    if (hips < 0 || legs.some(l => l.thigh < 0 || l.shin < 0)) continue
    for (let i=0; i<position.count; i++) {
      const x = position.getX(i), y = position.getY(i)
      // Round the inside edge of the split over the knee. The flat
      // panel otherwise projects a sharp corner when the thigh lifts.
      if (name === 'Neji_outerwear') {
        const z = position.getZ(i)
        const inside = 1 - MathUtils.smoothstep(Math.abs(x), 0, .095)
        const bend = MathUtils.smoothstep(y, .30, .47) * (1 - MathUtils.smoothstep(y, .56, .78))
        position.setZ(i, z - .038 * inside * bend * MathUtils.smoothstep(z, .10, .15))
      }
      const { thigh, shin } = legs[x > 0 ? 0 : 1]!
      const pelvis = MathUtils.smoothstep(y, .51, .79)
      const calf = 1 - MathUtils.smoothstep(y, .35, .51)
      skinIndex.setXYZW(i, hips, thigh, shin, 0)
      skinWeight.setXYZW(i, pelvis, 1-pelvis-calf, calf, 0)
    }
    if (name === 'Neji_outerwear') position.needsUpdate = true
    skinIndex.needsUpdate = skinWeight.needsUpdate = true
  }
}
