import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { resolveAssetUrl, sha256 } from '@character-studio/shared-types'
import inventory from '../../../../styleguard/standards/preview-inventory.json'

export { default as agents } from '../../../../review/anime/one-piece/v1/roster.json'
const species: Record<string, string> = { 'Rob Lucci': 'Leopard', Kaku: 'Giraffe', Jabra: 'Wolf' }
export function forms(name: string) {
  const animal = species[name]
  const base = name.replaceAll(' ', '_')
  return animal
    ? ([
        ['Human', base],
        ['Hybrid', base + '_' + animal],
        [animal, base + '_' + animal + '_Full'],
      ] as const)
    : ([['Human', base]] as const)
}

type Resident = [role: string, seed: number, civic: boolean, task: string]
export const residents: Record<string, Resident> = {
  Shipwright: ['carpenter', 14, false, 'hammer'],
  Porter: ['porter', 6, false, 'brace'],
  Deckhand: ['sailor', 7, false, 'splice'],
  Courier: ['passenger', 9, false, 'read'],
  Trader: ['merchant', 17, false, 'weigh'],
  'Platform inspector': ['sailor', 12, true, 'stamp'],
  'Tide keeper': ['sailor', 20, true, 'lookout'],
  'Salvage diver': ['carpenter', 32, true, 'inspect'],
  'Gate guard': ['watch', 16, true, 'lookout'],
  'Dispatch runner': ['passenger', 21, true, 'read'],
  'Bonded porter': ['porter', 22, true, 'brace'],
  'Court reporter': ['passenger', 25, true, 'write'],
  'Bridge rigger': ['carpenter', 28, true, 'splice'],
  'Mess steward': ['merchant', 35, true, 'weigh'],
  'Falls surveyor': ['sailor', 41, true, 'lookout'],
}

export function modelRecord(id: string) {
  const url = '/assets/studio-cast/' + id + '.glb'
  const record = inventory.files[url as keyof typeof inventory.files]
  if (!record) throw Error('Missing preview for ' + id)
  return { url: resolveAssetUrl(url), hash: record.sha256 }
}

export async function loadOnePiece(id: string, signal: AbortSignal) {
  const npc = residents[id]
  if (npc) {
    const { resident } = await import('./source/sea/resident.js')
    signal.throwIfAborted()
    return resident(...npc)
  }
  const { url, hash } = modelRecord(id)
  const response = await fetch(url, { signal })
  if (!response.ok) throw Error('Missing model ' + id)
  const bytes = await response.arrayBuffer()
  if ((await sha256(bytes)) !== hash) throw Error('Incorrect revision for ' + id)
  signal.throwIfAborted()
  const gltf = await new GLTFLoader().parseAsync(bytes, '')
  gltf.scene.animations = gltf.animations
  return gltf.scene
}

export function copyActor(source: T.Group) {
  const actor = clone(source) as T.Group
  actor.animations = source.animations
  actor.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.geometry = o.geometry.clone()
      o.material = o.material.clone()
      o.frustumCulled = false
    }
  })
  return actor
}
export function releaseActor(root: T.Group) {
  const rigs = new Set<T.Skeleton>()
  root.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.geometry.dispose()
      o.material.dispose()
    }
    if (o instanceof T.SkinnedMesh) rigs.add(o.skeleton)
  })
  rigs.forEach((rig) => rig.dispose())
}

export const lucciId = 'rob_lucci_hybrid_v2'
export function studioForms(name: string) {
  const originals = forms(name)
  return name === 'Rob Lucci' ? [...originals, ['Hybrid V2', lucciId] as const] : originals
}
