import slayers from '../../../../review/anime/demon-slayer/v1/roster.json'
import naruto from '../../../../review/anime/naruto/v1/roster.json'
import narutoV2 from '../../../../review/anime/naruto/v2/roster.json'
import pirates from '../../../../review/anime/one-piece/v1/roster.json'
import piratesV2 from '../../../../review/anime/one-piece/v2/roster.json'
import titan from '../../../../review/anime/attack-on-titan/v1/roster.json'
import inventory from '../../../../styleguard/standards/preview-inventory.json'

// Explicit membership only. A missing collection must never default to Naruto.
export const collections = {
  'naruto/v1': { label: 'Naruto V1', roster: naruto, editor: 'builder' },
  'naruto/v2': { label: 'Naruto V2', roster: narutoV2, editor: 'rig' },
  'one-piece/v1': { label: 'One Piece V1', roster: pirates, editor: 'crew' },
  'one-piece/v2': { label: 'One Piece V2', roster: piratesV2, editor: 'rig' },
  'attack-on-titan/v1': { label: 'Attack on Titan V1', roster: titan, editor: 'builder' },
  'demon-slayer/v1': { label: 'Demon Slayer V1', roster: slayers, editor: 'corps' },
} as const
export type Collection = keyof typeof collections
export const collectionIds = Object.keys(collections) as Collection[]

const legacyNaruto = new Set(['Naruto','Sakura','Kakashi','Itachi','Hinata','Neji'])
export function rigRecord(collection: Collection, name: string) {
  const group = collections[collection]
  if (group.editor !== 'rig' || !group.roster.includes(name)) throw Error('Wrong model collection')
  const legacy = collection === 'naruto/v2' && legacyNaruto.has(name)
  const path = legacy ? 'studio-cast/' + name : 'anime/' + collection + '/' + name
  const url = '/assets/' + path + '.glb'
  const entry = inventory.files[url as keyof typeof inventory.files]
  if (!entry || entry.source !== 'review/' + path + '.glb') throw Error('Missing collection pin for ' + name)
  return { url, revision: entry.sha256 }
}
