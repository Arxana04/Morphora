import { anatomy } from './anatomy.js'
import * as T from 'three'
import { studio, joint, sides } from './sculpt.js'
import { portrait } from './portrait.js'
import { outfit } from './outfit.js'

export const cast = [
  {
    id: 'naruto',
    name: 'Naruto',
    skin: 0xffbf91,
    hair: 0xffca20,
    iris: 0x268ad8,
    size: 0.963,
    color: 0xffad27,
    forms: ['Sage Mode', 'Kurama Chakra Mode'],
  },
  {
    id: 'sasuke',
    name: 'Sasuke',
    skin: 0xffd2b3,
    hair: 0x24243b,
    iris: 0x403a4b,
    size: 0.988,
    color: 0xad7fff,
    forms: ['Eternal Mangekyō Sharingan', 'Susanoo'],
  },
  {
    id: 'kakashi',
    name: 'Kakashi',
    skin: 0xf6c39e,
    hair: 0xd8e1ec,
    iris: 0x383441,
    size: 1.034,
    color: 0x64dcff,
    forms: ['Dual Mangekyō Sharingan'],
  },
  {
    id: 'sakura',
    name: 'Sakura',
    skin: 0xffd1b1,
    hair: 0xff94ad,
    iris: 0x418266,
    size: 0.931,
    color: 0x62ffd4,
    forms: ['Strength of a Hundred'],
  },
  {
    id: 'itachi',
    name: 'Itachi',
    skin: 0xf7c8aa,
    hair: 0x232130,
    iris: 0xc11a29,
    size: 1.01,
    color: 0xff5136,
    forms: ['Mangekyō Sharingan', 'Susanoo'],
  },
]

export function skeleton(hero) {
  const actor = new T.Group()
  actor.name = hero.id
  actor.scale.setScalar(hero.size)
  const hip = joint(actor, 0, 0.957, 0, 'hip')
  const body = joint(hip, 0, 0, 0, 'body')
  const head = joint(body, 0, 0.557, 0, 'head')
  const limbs = sides.map((s) => {
    const thigh = joint(hip, s * 0.101)
    const shin = joint(thigh, 0, -0.443)
    const foot = joint(shin, 0, -0.444, 0, s === 1 ? 'foot-l' : 'foot-r')
    const arm = joint(body, s * (hero.id === 'sakura' ? 0.178 : 0.21), 0.434)
    const elbow = joint(arm, 0, -0.288)
    return { s, thigh, shin, foot, arm, elbow, tail: [] }
  })
  return { actor, hip, body, head, limbs }
}

import { costume } from './costume.js'
import { hairstyle } from './hairstyle.js'

const wardrobe = {
  Hinata: [0x242344, 0x494575, 0xb1a1ce, 0xd4c6fb, 0xd5d0ee, 0.925],
  Tsunade: [0xe5c789, 0xffe7ae, 0x488264, 0x76b98e, 0x926039, 0.976],
  Annie: [0xe5c577, 0xffe9ab, 0x986040, 0xbdd9ed, 0x74a7be, 0.91],
}
export const names = [...cast.map(h => h.name), ...Object.keys(wardrobe)]

export function build(name, native = false, emerald = false, eyeDonor,eyeRef) {
  let hero = cast.find(h => h.name === name)
  if (native && name === 'Sakura') hero = { ...hero, studioSakura: true, skin: 0xffdaca, iris: 0x438b66 }
  if (!hero) {
    const [hair,, coat,, iris, size] = wardrobe[name]
    hero = { id: 'resident', hair, coat, iris, size,
      skin: name === 'Tsunade' ? 0xffd5b1 : name === 'Hinata' ? 0xffdfc9 : 0xffd9bf,
      role: {Hinata:'witness', Tsunade:'commander', Annie:'survivor'}[name],
      soft: name !== 'Tsunade' }
  }
  if (emerald) hero = { ...hero, emerald }
  if(native && eyeDonor){
    const eye=cast.find(h=>h.name===eyeDonor) ?? (wardrobe[eyeDonor] ?
      {id:'resident',iris:wardrobe[eyeDonor][4],role:{Hinata:'witness',Tsunade:'commander',Annie:'survivor'}[eyeDonor],soft:eyeDonor!=='Tsunade'} :
      {id:'resident',iris:eyeDonor==='Alex'?0x355a96:0x649467,soft:eyeDonor==='Anya'})
    hero={...hero,eye:{...eye,...(eyeRef?.tint?{iris:eyeRef.tint}:{}),eyeRef,studioSakura:eyeDonor==='Sakura',skin:hero.skin}}
  }
  const rig = skeleton(hero)
  const { actor, head, limbs } = rig
  actor.name = name
  const s = studio()
  const hair = studio()
  hair.native=native
  const clothes = studio(false, native ? hero.skin : undefined)
  clothes.native = native
  const face = portrait(s, head, hero, hair, native)
  let dress
  if (hero.role) {
    costume(clothes, rig, hero)
    hairstyle(hair, rig, hero, wardrobe[name][1])
  } else dress = outfit(clothes, rig, hero)
  function bakeLayer(name, bake) {
    bake()
    actor.traverse(o => {
      if (o.isMesh && !o.userData.layer) {
        o.userData.layer = name
        o.name = name + '_' + (o.parent.name || 'detail')
      }
    })
  }
  bakeLayer('face', s.bake)
  bakeLayer('hair', hair.bake)
  bakeLayer('costume', clothes.bake)
  if (!native) bakeLayer('anatomy', () => anatomy(rig, hero))
  face(0, false, 0)
  if (native && hero.id === 'kakashi') {
    for (const child of head.children) if (child.name === 'eye') child.visible = true
  }
  dress?.({time:0, stride:0, air:0}, 0)
  for (const {s, arm, elbow, thigh, shin, foot} of limbs) {
    arm.rotation.z = s * 0.11
    for (const [key, part] of Object.entries({arm, elbow, thigh, shin, foot}))
      part.name = key + (s > 0 ? '-l' : '-r')
  }
  // Keep legacy traversal intact. New edits address a named component and a
  // fingerprint of its bind positions and topology, independent of sibling order.
  actor.traverse(o=>{
    if(!o.isMesh)return
    let hash=2166136261
    for(const attr of [o.geometry.attributes.position,o.geometry.index])if(attr){
      const data=new Uint8Array(attr.array.buffer,attr.array.byteOffset,attr.array.byteLength)
      for(const value of data) hash=Math.imul(hash^value,16777619)
    }
    const path=[]
    for(let n=o.parent;n&&n!==actor;n=n.parent)if(n.name)path.unshift(n.name)
    o.userData.partId=[name,o.userData.layer,...path,(hash>>>0).toString(16)].join('/')
    o.userData.topologyVersion=1
  })
  return actor
}
