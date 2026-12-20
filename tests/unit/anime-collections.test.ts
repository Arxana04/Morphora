import { readFileSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import { collectionIds, collections, rigRecord } from '../../apps/creator/src/animeModels/collections'
import { names } from '../../apps/creator/src/animeModels/source/models.js'
import { previewReader } from '../../scripts/runtime-assets'

const slug = (s: string) => s.toLowerCase().replaceAll(' ', '-')
it('keeps each registered model in its series and version, with matching files and inventory pins', () => {
  const owner = new Map<string, string>()
  const builders: string[] = []
  const read = previewReader(process.cwd())
  for (const id of collectionIds) {
    const { label, editor, roster } = collections[id]
    const [series,version] = id.split('/')
    expect(slug(label)).toBe(series + '-' + version)
    expect(roster).toEqual(JSON.parse(readFileSync('review/anime/' + id + '/roster.json','utf8')))
    expect(roster.length).toBeGreaterThan(0)
    expect(new Set(roster).size).toBe(roster.length)
    for(const name of roster){
      expect(owner.get(slug(name)) ?? series).toBe(series)
      owner.set(slug(name),series!)
      if(editor==='builder') builders.push(name)
      if(editor==='rig'){
        const {url}=rigRecord(id,name)
        expect(read(url)).toBeDefined()
      }
    }
  }
  expect(builders.sort()).toEqual([...names].sort())
  expect(()=>rigRecord('naruto/v2','Luffy')).toThrow()
  expect(()=>rigRecord('one-piece/v2','Naruto')).toThrow()
  expect(rigRecord('one-piece/v2','Luffy').url).toBe('/assets/anime/one-piece/v2/Luffy.glb')
})

it('rejects unversioned uploads and mismatched model sidecars before deployment',()=>{
  const root='review/anime/'
  for(const file of readdirSync(root,{recursive:true,encoding:'utf8'})){
    if(!/\.(glb|vrm)$/i.test(file))continue
    expect(file).toMatch(/^[a-z0-9-]+\/v[1-9]\d*\/[A-Za-z0-9_-]+\.glb$/)
    const [series,version,model]=file.split('/')
    const sidecar=JSON.parse(readFileSync(root+file.replace(/\.glb$/,'.json'),'utf8'))
    expect(sidecar.id+'.glb').toBe(model)
    expect('v'+sidecar.version.split('.')[0]).toBe(version)
    for(const id of collectionIds){
      if(collections[id].roster.some(n=>slug(n)===slug(sidecar.id)))expect(id.split('/')[0]).toBe(series)
    }
  }
  const old = readdirSync('review/studio-cast').filter(f=>/\.(glb|vrm)$/i.test(f)).sort()
  expect(old).toEqual(['Hinata','Itachi','Kakashi','Luffy','Naruto','Neji','Sakura'].map(n=>n+'.glb'))
})
