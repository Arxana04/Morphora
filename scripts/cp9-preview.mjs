import { unzipSync } from 'three/addons/libs/fflate.module.js'

export const archive = 'review/cp9-animals/CP9-Animals-Review.zip'
export function animalFiles(bytes) {
  return unzipSync(bytes, {
    filter: (entry) =>
      entry.originalSize <= 4 * 1024 * 1024 &&
      (entry.name === 'validation.json' ||
        /^(Rob_Lucci_Leopard|Kaku_Giraffe|Jabra_Wolf)_Full\.glb$/.test(entry.name)),
  })
}
