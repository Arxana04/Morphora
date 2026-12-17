import * as T from 'three'
import { build } from './source/models.js'

export type Layer = 'hair'|'upper'|'lower'|'shoes'
export type Edit =
  | { kind:'layer', layer:Layer, visible:boolean }
  | { kind:'pose', joint:string, axis:'x'|'y'|'z', value:number }
  | { kind:'scale', joint:string, value:number }
  | { kind:'brush', part:number, partId?:string,topologyVersion?:1,point:number[], delta:number[], radius:number }
  | { kind:'tint', part:number, partId?:string,topologyVersion?:1,color:string }

export function meshes(actor:T.Group) {
  const result:T.Mesh[] = []
  actor.traverseVisible(o => { if (o instanceof T.Mesh) result.push(o) })
  return result
}

export function editedModel(name:string, edits:Edit[], original?:T.Group) {
  const actor = original ? original.clone() : build(name)
  // A session keeps one neutral source. Only editable buffers are copied.
  if (original) {
    if (original.name !== name) throw Error('Character source mismatch')
    actor.traverse(node => {
      if (node instanceof T.Mesh) node.geometry = node.geometry.clone()
    })
  }
  const parts = meshes(actor)
  const layers = {hair:true, upper:true, lower:true, shoes:true}
  parts.forEach((part,i)=>{part.userData.editIndex=i})
  const changed = new Set<T.BufferGeometry>()
  const v = new T.Vector3()
  for (const edit of edits) {
    if (edit.kind === 'layer') {
      layers[edit.layer] = edit.visible
      continue
    }
    if (edit.kind === 'pose' || edit.kind === 'scale') {
      const node = actor.getObjectByName(edit.joint)
      if (!node) continue
      if (edit.kind === 'pose') node.rotation[edit.axis] = T.MathUtils.degToRad(edit.value)
      else node.scale.setScalar(edit.value)
      continue
    }
    const matched=edit.partId?parts.filter(p=>p.userData.partId===edit.partId&&p.userData.topologyVersion===edit.topologyVersion):[parts[edit.part]]
    if(edit.partId&&matched.length!==1){
      actor.userData.editWarning='Skipped an edit with an incompatible or ambiguous mesh. Original project retained.'
      continue
    }
    const geometry = matched[0]?.geometry
    if (!geometry) continue
    if (edit.kind === 'tint') {
      const colors = geometry.getAttribute('color')
      const tint = new T.Color(edit.color)
      for (let i=0; i<colors.count; i++) {
        v.fromBufferAttribute(colors,i)
        const light = Math.max(v.x,v.y,v.z)
        colors.setXYZ(i, light*tint.r, light*tint.g, light*tint.b)
      }
      continue
    }
    const positions = geometry.getAttribute('position')
    const center = new T.Vector3().fromArray(edit.point)
    const delta = new T.Vector3().fromArray(edit.delta)
    for (let i=0; i<positions.count; i++) {
      v.fromBufferAttribute(positions,i)
      const t = v.distanceTo(center)/edit.radius
      if (t >= 1) continue
      v.addScaledVector(delta, (1-t*t)**2)
      positions.setXYZ(i,v.x,v.y,v.z)
    }
    changed.add(geometry)
  }
  changed.forEach(g => g.computeVertexNormals())
  actor.userData.layers = layers
  for (const part of parts) {
    const layer = part.userData.layer
    if (layer === 'hair') part.visible = layers.hair
    if (layer !== 'costume' && layer !== 'anatomy') continue
    let region:Layer = 'upper'
    for(let node=part.parent;node;node=node.parent) {
      if (/^foot-/.test(node.name)) {region='shoes';break}
      if (/^thigh-|^hip$|^hem$/.test(node.name)) {region='lower';break}
      if (node.name==='body') break
    }
    part.userData.region = region
    part.visible = layer === 'costume' ? layers[region] : !layers[region]
  }
  return actor
}
