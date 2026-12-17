import React, { useEffect, useMemo, useState } from 'react'
import { Canvas, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as T from 'three'
import { names } from './source/models.js'
import { editedModel, meshes, type Edit } from './edits'
import { downloadModel } from './rig'
import './editor.css'

const joints = ['hand-l','hand-r','toes-l','toes-r','head','body','hip','arm-l','elbow-l','arm-r','elbow-r','thigh-l','shin-l','foot-l','thigh-r','shin-r','foot-r']

export default function AnimeModels({ close }:{close:()=>void}) {
  const [name, select] = useState(names[0]!)
  return <main className="cast-editor">
    <header><button onClick={close}>← Back</button><strong>Anime Models</strong>
      <span>8 characters</span></header>
    <nav>{names.map(n => <button key={n} aria-pressed={name===n} onClick={()=>select(n)}>{n}</button>)}</nav>
    <Editor key={name} name={name}/>
  </main>
}

function Editor({name}:{name:string}) {
  const key = 'morphora:cast:v2:' + name
  const [edits, setEdits] = useState<Edit[]>(()=>{
    try { return JSON.parse(localStorage.getItem(key) || '[]') } catch { return [] }
  })
  const [future, setFuture] = useState<Edit[]>([])
  const [tool, setTool] = useState('Orbit')
  const [joint, setJoint] = useState('head')
  const [radius, setRadius] = useState(45)
  const [strength, setStrength] = useState(4)
  const [color, setColor] = useState('#bc98ff')
  const [view, setView] = useState('Color')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const actor = useMemo(()=>editedModel(name,edits),[name,edits])
  const parts = useMemo(()=>meshes(actor),[actor])
  const pivot = actor.getObjectByName(joint)!
  useEffect(()=>{
    try { localStorage.setItem(key,JSON.stringify(edits)); setStatus('Saved on this device') }
    catch { setStatus('Local save failed. Export before leaving.') }
  },[key,edits])
  useEffect(()=>{
    const materials = new Set<T.Material>()
    actor.traverse(o=>{
      if (o instanceof T.Mesh) {
        o.material.vertexColors = view !== 'Clay'
        o.material.wireframe = view === 'Wire'
        o.material.needsUpdate = true
        materials.add(o.material)
      }
    })
    return ()=>{ materials.forEach(m=>m.dispose()) }
  },[actor,view])
  useEffect(()=>()=>actor.traverse(o=>{if(o instanceof T.Mesh) o.geometry.dispose()}),[actor])
  function add(edit:Edit) {
    setFuture([])
    setEdits([...edits,edit])
  }
  function click(e:ThreeEvent<MouseEvent>) {
    const mesh = e.object as T.Mesh
    const part = parts.includes(mesh) ? mesh.userData.editIndex : -1
    if (part<0 || !e.face || e.delta>3 || tool==='Orbit') return
    e.stopPropagation()
    if (tool==='Tint') return add({kind:'tint',part,color})
    const normal = e.face.normal.clone()
    if (normal.clone().transformDirection(mesh.matrixWorld).dot(e.ray.direction)>0) normal.negate()
    add({kind:'brush',part,point:mesh.worldToLocal(e.point.clone()).toArray(),
      delta:normal.multiplyScalar((tool==='Push'?-1:1)*strength/1000).toArray(), radius:radius/1000})
  }
  async function save() {
    setBusy(true)
    try { await downloadModel(actor); setStatus('GLB exported') }
    catch { setStatus('Export failed. Please retry.') }
    finally { setBusy(false) }
  }
  return <section>
    <div className="cast-stage">
      <Canvas camera={{position:[0,0.92,3.5],fov:34,near:0.01}} dpr={[1,1.6]}>
        <hemisphereLight intensity={1.65} groundColor="#aaa0c2"/>
        <directionalLight position={[3,5,4]} intensity={1.8}/>
        <primitive object={actor} onClick={click}/>
        <OrbitControls makeDefault target={[0,0.92,0]} minDistance={0.15} maxDistance={7}/>
      </Canvas>
      <footer>Drag to rotate · Scroll to zoom · Right-drag to pan</footer>
    </div>
    <aside>
      <h2>{name}</h2>
      <small>{parts.length} meshes · {parts.reduce((n,m)=>n+m.geometry.getAttribute('position').count,0).toLocaleString()} vertices</small>
      <div>{['Color','Clay','Wire'].map(v=><button key={v} aria-pressed={view===v} onClick={()=>setView(v)}>{v}</button>)}</div>
      <h3>Layers</h3>
      <div>{(['hair','upper','lower','shoes'] as const).map(layer=>
        <button key={layer} aria-pressed={actor.userData.layers[layer]}
          onClick={()=>add({kind:'layer',layer,visible:!actor.userData.layers[layer]})}>
          {layer}</button>)}</div>
      <button onClick={()=>{
        setFuture([])
        setEdits([...edits,...(['hair','upper','lower','shoes'] as const).map(layer=>({kind:'layer' as const,layer,visible:false}))])
        setView('Clay')
      }}>Body only · Clay</button>
      <small>Hand and toe controls affect the uncovered body. Costume sections replace the corresponding body preview.</small>
      <h3>Surface</h3>
      <div>{['Orbit','Pull','Push','Tint'].map(t=><button key={t} aria-pressed={tool===t} onClick={()=>setTool(t)}>{t}</button>)}</div>
      {tool==='Tint' ? <label>Click a mesh to tint it<input type="color" value={color} onChange={e=>setColor(e.target.value)}/></label> :
       tool!=='Orbit' && <><small>Click the surface to sculpt one mesh.</small>
       <label>Radius<input type="range" min="10" max="120" value={radius} onChange={e=>setRadius(+e.target.value)}/>{radius} mm</label>
       <label>Depth<input type="range" min="1" max="15" value={strength} onChange={e=>setStrength(+e.target.value)}/>{strength} mm</label></>}
      <h3>Pose & proportions</h3>
      <select aria-label="Joint" value={joint} onChange={e=>setJoint(e.target.value)}>
        {joints.map(j=><option key={j}>{j}</option>)}
      </select>
      {(['x','y','z'] as const).map(axis=><label key={axis}>{axis.toUpperCase()}
        <input type="range" min="-180" max="180" value={Math.round(T.MathUtils.radToDeg(pivot.rotation[axis]))}
          onChange={e=>add({kind:'pose',joint,axis,value:T.MathUtils.clamp(+e.target.value,-180,180)})}/>{Math.round(T.MathUtils.radToDeg(pivot.rotation[axis]))}°</label>)}
      <label>Scale<input type="range" min="60" max="150" value={Math.round(pivot.scale.x*100)}
        onChange={e=>add({kind:'scale',joint,value:T.MathUtils.clamp(+e.target.value,60,150)/100})}/>{Math.round(pivot.scale.x*100)}%</label>
      <div><button disabled={!edits.length} onClick={()=>{setFuture([...future,edits.at(-1)!]);setEdits(edits.slice(0,-1))}}>Undo</button>
      <button disabled={!future.length} onClick={()=>{setEdits([...edits,future.at(-1)!]);setFuture(future.slice(0,-1))}}>Redo</button>
      <button disabled={!edits.length} onClick={()=>{setFuture([...edits].reverse());setEdits([])}}>Reset</button></div>
      <button className="cast-export" disabled={busy} onClick={save}>{busy?'Exporting…':'Export GLB'}</button>
      <small role="status">{status}</small>
    </aside>
  </section>
}
